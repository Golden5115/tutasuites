import { prisma } from "@/lib/prisma";
import { STAFF_ROLE } from "@/lib/oms/constants";
import { requireAuthenticatedStaff, hasOmsPermission } from "@/lib/oms/rbac";
import { ensureOmsSchema } from "@/lib/oms/schema-guard";

export const dynamic = "force-dynamic";

/**
 * Vercel-compatible PostgreSQL-backed SSE stream (short-lived 25s connection;
 * EventSource auto-reconnects cleanly, avoiding serverless timeout buildup).
 */
export async function GET(req: Request) {
  try {
    const staff = await requireAuthenticatedStaff();
    const canView =
      hasOmsPermission(staff.role, "VIEW_KITCHEN_DASHBOARD") ||
      staff.role === STAFF_ROLE.DELIVERY_RIDER;

    if (!canView) {
      return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 });
    }

    await ensureOmsSchema();

    const encoder = new TextEncoder();
    const url = new URL(req.url);
    let lastMarker = url.searchParams.get("since") || new Date(0).toISOString();

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        let closed = false;

        const close = () => {
          if (!closed) {
            closed = true;
            try {
              controller.close();
            } catch {
              // ignore double close
            }
          }
        };

        req.signal.addEventListener("abort", close);

        const pushEvent = (event: string, data: unknown) => {
          if (closed) return;
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
          );
        };

        pushEvent("connected", { serverTime: new Date().toISOString() });

        const deadline = Date.now() + 24_000;
        while (!closed && Date.now() < deadline) {
          try {
            const latestOrder = await prisma.grabAndGoOrder.findFirst({
              orderBy: { updatedAt: "desc" },
              select: { updatedAt: true, id: true, status: true },
            });
            const unreadAlerts = await prisma.grabAndGoOrder.count({
              where: { unreadAlert: true },
            });

            const latestIso = latestOrder?.updatedAt.toISOString() ?? lastMarker;
            if (latestIso > lastMarker) {
              lastMarker = latestIso;
              pushEvent("orders_updated", {
                latestUpdatedAt: latestIso,
                unreadAlerts,
              });
            } else {
              pushEvent("heartbeat", { unreadAlerts, ts: new Date().toISOString() });
            }
          } catch {
            // Keep SSE resilient across transient DB blips
          }

          await new Promise<void>((resolve) => {
            const t = setTimeout(resolve, 4000);
            req.signal.addEventListener(
              "abort",
              () => {
                clearTimeout(t);
                resolve();
              },
              { once: true },
            );
          });
        }

        close();
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch {
    return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
  }
}

