import { prisma } from "@/lib/prisma";
import { STAFF_ROLE } from "@/lib/oms/constants";
import { omsErrorResponse, omsJson } from "@/lib/oms/http";
import {
  hasOmsPermission,
  requireAuthenticatedStaff,
} from "@/lib/oms/rbac";
import { ensureOmsSchema } from "@/lib/oms/schema-guard";

export async function GET() {
  try {
    await ensureOmsSchema();
    const staff = await requireAuthenticatedStaff();
    if (!hasOmsPermission(staff.role, "VIEW_KITCHEN_DASHBOARD")) {
      return omsJson({ error: "Forbidden", code: "FORBIDDEN" }, 403, false);
    }

    const [profiles, riderUsers] = await Promise.all([
      prisma.riderProfile.findMany({ orderBy: { name: "asc" } }),
      prisma.user.findMany({
        where: { role: STAFF_ROLE.DELIVERY_RIDER, isActive: true },
        select: { id: true, name: true, email: true },
      }),
    ]);

    return omsJson(
      {
        success: true,
        riders: profiles,
        riderStaffAccounts: riderUsers,
      },
      200,
      false,
    );
  } catch (err) {
    return omsErrorResponse(err, false);
  }
}

export async function POST(req: Request) {
  try {
    await ensureOmsSchema();
    const staff = await requireAuthenticatedStaff("ASSIGN_RIDER");
    const body = (await req.json().catch(() => null)) as {
      name?: string;
      phone?: string;
      vehicleType?: string;
      plateNumber?: string;
      userId?: string;
      currentZone?: string;
    } | null;

    const name = body?.name?.trim() || "";
    const phone = body?.phone?.trim() || "";
    if (name.length < 2 || phone.length < 7) {
      return omsJson(
        { error: "Rider name and valid phone number are required.", code: "INVALID_RIDER" },
        400,
        false,
      );
    }

    const rider = await prisma.riderProfile.create({
      data: {
        name,
        phone,
        vehicleType: body?.vehicleType?.trim() || "Motorbike",
        plateNumber: body?.plateNumber?.trim() || null,
        userId: body?.userId?.trim() || null,
        currentZone: body?.currentZone?.trim() || null,
        isActive: true,
        isAvailable: true,
      },
    });

    return omsJson({ success: true, rider, createdBy: staff.name }, 201, false);
  } catch (err) {
    return omsErrorResponse(err, false);
  }
}

export async function PATCH(req: Request) {
  try {
    await ensureOmsSchema();
    await requireAuthenticatedStaff("ASSIGN_RIDER");
    const body = (await req.json().catch(() => null)) as {
      id?: string;
      isAvailable?: boolean;
      isActive?: boolean;
      currentZone?: string;
    } | null;

    if (!body?.id) {
      return omsJson({ error: "Rider ID is required.", code: "INVALID_RIDER" }, 400, false);
    }

    const rider = await prisma.riderProfile.update({
      where: { id: body.id },
      data: {
        ...(typeof body.isAvailable === "boolean" ? { isAvailable: body.isAvailable } : {}),
        ...(typeof body.isActive === "boolean" ? { isActive: body.isActive } : {}),
        ...(body.currentZone !== undefined ? { currentZone: body.currentZone } : {}),
      },
    });

    return omsJson({ success: true, rider }, 200, false);
  } catch (err) {
    return omsErrorResponse(err, false);
  }
}

