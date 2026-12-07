import crypto from "crypto";
import { OMS_TIMEZONE } from "./constants";

export function toLagosDateKey(date: Date = new Date()): string {
  // en-CA formats YYYY-MM-DD consistently
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: OMS_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function getLagosYear(date: Date = new Date()): number {
  const yearStr = new Intl.DateTimeFormat("en-US", {
    timeZone: OMS_TIMEZONE,
    year: "numeric",
  }).format(date);
  return Number.parseInt(yearStr, 10) || date.getUTCFullYear();
}

export function formatLagosDateTime(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("en-NG", {
    timeZone: OMS_TIMEZONE,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(d);
}

/**
 * Cryptographically strong opaque token for customer-facing tracking URLs / queries.
 * Prevents enumeration of sequential order numbers.
 */
export function generateOpaqueTrackingToken(): string {
  return crypto.randomBytes(18).toString("base64url");
}

export function formatOrderNumber(year: number, seq: number): string {
  return `TGG-${year}-${String(seq).padStart(4, "0")}`;
}

export function generatePaymentReference(prefix: string = "TGGPAY"): string {
  const rand = crypto.randomBytes(6).toString("hex").toUpperCase();
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

export interface SequenceExecutor {
  $queryRawUnsafe<T = unknown>(query: string, ...values: unknown[]): Promise<T>;
}

/**
 * Generates collision-free sequential order numbers (TGG-YYYY-NNNN) inside an active transaction.
 */
export async function allocateNextOrderNumber(
  tx: SequenceExecutor,
  now: Date = new Date(),
): Promise<string> {
  const year = getLagosYear(now);
  const rows = await tx.$queryRawUnsafe<Array<{ lastValue: number | bigint }>>(
    `INSERT INTO "OrderSequence" ("year", "lastValue", "updatedAt")
     VALUES ($1, 1, NOW())
     ON CONFLICT ("year")
     DO UPDATE SET "lastValue" = "OrderSequence"."lastValue" + 1, "updatedAt" = NOW()
     RETURNING "lastValue"`,
    year,
  );

  const rawValue = rows?.[0]?.lastValue ?? 1;
  const seq = typeof rawValue === "bigint" ? Number(rawValue) : Number(rawValue);
  return formatOrderNumber(year, seq);
}

export interface PickupTokenStore {
  grabAndGoOrder: {
    findFirst(args: {
      where: { pickupTokenDate: string; pickupToken: string };
      select: { id: true };
    }): Promise<{ id: string } | null>;
  };
}

/**
 * Generates a daily unique counter pickup token (#TGG-XXXX) inside a transaction.
 */
export async function allocateUniquePickupToken(
  tx: PickupTokenStore,
  now: Date = new Date(),
): Promise<{ pickupToken: string; pickupTokenDate: string }> {
  const pickupTokenDate = toLagosDateKey(now);

  for (let attempt = 0; attempt < 25; attempt++) {
    const num = crypto.randomInt(1000, 10000);
    const candidate = `#TGG-${num}`;
    const existing = await tx.grabAndGoOrder.findFirst({
      where: { pickupTokenDate, pickupToken: candidate },
      select: { id: true },
    });
    if (!existing) {
      return { pickupToken: candidate, pickupTokenDate };
    }
  }

  // Fallback with 6-hex suffix if high-volume 4-digit space saturates
  const hex = crypto.randomBytes(3).toString("hex").toUpperCase();
  return {
    pickupToken: `#TGG-${hex}`,
    pickupTokenDate,
  };
}

