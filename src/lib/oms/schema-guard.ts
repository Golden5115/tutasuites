import { prisma } from "@/lib/prisma";
import {
  DEFAULT_DELIVERY_ZONES,
  OFFICIAL_MENU_CATALOG,
  type OmsMenuSeedItem,
} from "./constants";
import { findCatalogItem } from "./pricing";

let omsSchemaInitialized = false;
let omsSchemaInitPromise: Promise<void> | null = null;
let omsSeedSynced = false;
let omsSeedPromise: Promise<void> | null = null;

/**
 * Ensures Phase 2 OMS PostgreSQL columns, tables, and indexes exist idempotently.
 * Safe to invoke on cold serverless starts even if CLI migrations ran separately.
 */
export async function ensureOmsSchema(): Promise<void> {
  if (omsSchemaInitialized) return;
  if (omsSchemaInitPromise) return omsSchemaInitPromise;

  omsSchemaInitPromise = (async () => {
    const ddlStatements: string[] = [
      `ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'MANAGER'`,
      `ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'KITCHEN_STAFF'`,
      `ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'DISPATCHER'`,
      `ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'DELIVERY_RIDER'`,
      `ALTER TABLE "GrabAndGoItem" ADD COLUMN IF NOT EXISTS "slug" TEXT`,
      `ALTER TABLE "GrabAndGoItem" ADD COLUMN IF NOT EXISTS "description" TEXT`,
      `ALTER TABLE "GrabAndGoItem" ADD COLUMN IF NOT EXISTS "imageUrl" TEXT`,
      `ALTER TABLE "GrabAndGoItem" ADD COLUMN IF NOT EXISTS "itemKind" TEXT NOT NULL DEFAULT 'MAIN'`,
      `ALTER TABLE "GrabAndGoItem" ADD COLUMN IF NOT EXISTS "prepTimeMinutes" INTEGER NOT NULL DEFAULT 15`,
      `ALTER TABLE "GrabAndGoItem" ADD COLUMN IF NOT EXISTS "sortOrder" INTEGER NOT NULL DEFAULT 100`,
      `ALTER TABLE "GrabAndGoItem" ADD COLUMN IF NOT EXISTS "isCustomizable" BOOLEAN NOT NULL DEFAULT false`,
      `ALTER TABLE "GrabAndGoItem" ADD COLUMN IF NOT EXISTS "allowedAddonsJson" TEXT`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "GrabAndGoItem_slug_key" ON "GrabAndGoItem"("slug")`,
      `CREATE TABLE IF NOT EXISTS "DeliveryZone" (
        "id" TEXT NOT NULL,
        "slug" TEXT NOT NULL,
        "name" TEXT NOT NULL,
        "corridor" TEXT NOT NULL DEFAULT 'Mowe-Ibafo-Magboro',
        "deliveryFee" DOUBLE PRECISION NOT NULL,
        "etaMinMinutes" INTEGER NOT NULL DEFAULT 20,
        "etaMaxMinutes" INTEGER NOT NULL DEFAULT 40,
        "isActive" BOOLEAN NOT NULL DEFAULT true,
        "sortOrder" INTEGER NOT NULL DEFAULT 100,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "DeliveryZone_pkey" PRIMARY KEY ("id")
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "DeliveryZone_slug_key" ON "DeliveryZone"("slug")`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "DeliveryZone_name_key" ON "DeliveryZone"("name")`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "trackingToken" TEXT`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "pickupToken" TEXT`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "pickupTokenDate" TEXT`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "source" TEXT NOT NULL DEFAULT 'COUNTER_POS'`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "fulfillmentType" TEXT NOT NULL DEFAULT 'PICKUP'`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "customerPhone" TEXT`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "customerEmail" TEXT`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "paymentStatus" TEXT NOT NULL DEFAULT 'PAID'`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "paymentReference" TEXT`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "paymentVerifiedAt" TIMESTAMP(3)`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "paymentVerifiedById" TEXT`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "currency" TEXT NOT NULL DEFAULT 'NGN'`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "subtotalAmount" DOUBLE PRECISION NOT NULL DEFAULT 0`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "deliveryFee" DOUBLE PRECISION NOT NULL DEFAULT 0`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "serviceFee" DOUBLE PRECISION NOT NULL DEFAULT 0`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "packagingFee" DOUBLE PRECISION NOT NULL DEFAULT 0`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "discountAmount" DOUBLE PRECISION NOT NULL DEFAULT 0`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "customerNotes" TEXT`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "kitchenNotes" TEXT`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "deliveryZoneId" TEXT`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "deliveryZoneName" TEXT`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "deliveryAddress" TEXT`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "deliveryLandmark" TEXT`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "deliveryInstructions" TEXT`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "estimatedPrepMinutes" INTEGER`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "estimatedReadyAt" TIMESTAMP(3)`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "estimatedDeliveryAt" TIMESTAMP(3)`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "acceptedAt" TIMESTAMP(3)`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "preparingAt" TIMESTAMP(3)`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "readyAt" TIMESTAMP(3)`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "dispatchedAt" TIMESTAMP(3)`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "completedAt" TIMESTAMP(3)`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "rejectedAt" TIMESTAMP(3)`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "rejectedReason" TEXT`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "cancelledAt" TIMESTAMP(3)`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "cancelledByRole" TEXT`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "cancelledReason" TEXT`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "refundedAt" TIMESTAMP(3)`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "unreadAlert" BOOLEAN NOT NULL DEFAULT false`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "alertAcknowledgedAt" TIMESTAMP(3)`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "alertAcknowledgedById" TEXT`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1`,
      `ALTER TABLE "GrabAndGoOrder" ADD COLUMN IF NOT EXISTS "idempotencyKey" TEXT`,
      `UPDATE "GrabAndGoOrder" SET "subtotalAmount" = "totalAmount" WHERE "subtotalAmount" = 0 AND "totalAmount" > 0`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "GrabAndGoOrder_trackingToken_key" ON "GrabAndGoOrder"("trackingToken")`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "GrabAndGoOrder_idempotencyKey_key" ON "GrabAndGoOrder"("idempotencyKey")`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "GrabAndGoOrder_pickupTokenDate_pickupToken_key" ON "GrabAndGoOrder"("pickupTokenDate", "pickupToken")`,
      `CREATE INDEX IF NOT EXISTS "GrabAndGoOrder_status_createdAt_idx" ON "GrabAndGoOrder"("status", "createdAt")`,
      `CREATE INDEX IF NOT EXISTS "GrabAndGoOrder_source_status_idx" ON "GrabAndGoOrder"("source", "status")`,
      `CREATE INDEX IF NOT EXISTS "GrabAndGoOrder_fulfillmentType_status_idx" ON "GrabAndGoOrder"("fulfillmentType", "status")`,
      `CREATE INDEX IF NOT EXISTS "GrabAndGoOrder_createdAt_idx" ON "GrabAndGoOrder"("createdAt")`,
      `ALTER TABLE "GrabAndGoOrderItem" ADD COLUMN IF NOT EXISTS "addonsTotal" DOUBLE PRECISION NOT NULL DEFAULT 0`,
      `ALTER TABLE "GrabAndGoOrderItem" ADD COLUMN IF NOT EXISTS "addonsJson" TEXT`,
      `ALTER TABLE "GrabAndGoOrderItem" ADD COLUMN IF NOT EXISTS "addonsSummary" TEXT`,
      `ALTER TABLE "GrabAndGoOrderItem" ADD COLUMN IF NOT EXISTS "specialInstructions" TEXT`,
      `CREATE TABLE IF NOT EXISTS "OrderSequence" (
        "year" INTEGER NOT NULL,
        "lastValue" INTEGER NOT NULL DEFAULT 0,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "OrderSequence_pkey" PRIMARY KEY ("year")
      )`,
      `CREATE TABLE IF NOT EXISTS "OrderEvent" (
        "id" TEXT NOT NULL,
        "orderId" TEXT NOT NULL,
        "eventType" TEXT NOT NULL,
        "fromStatus" TEXT,
        "toStatus" TEXT,
        "actorType" TEXT NOT NULL,
        "actorId" TEXT,
        "actorName" TEXT,
        "actorRole" TEXT,
        "reason" TEXT,
        "metadataJson" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "OrderEvent_pkey" PRIMARY KEY ("id")
      )`,
      `CREATE INDEX IF NOT EXISTS "OrderEvent_orderId_createdAt_idx" ON "OrderEvent"("orderId", "createdAt")`,
      `CREATE INDEX IF NOT EXISTS "OrderEvent_createdAt_idx" ON "OrderEvent"("createdAt")`,
      `CREATE TABLE IF NOT EXISTS "PaymentTransaction" (
        "id" TEXT NOT NULL,
        "orderId" TEXT NOT NULL,
        "provider" TEXT NOT NULL,
        "reference" TEXT NOT NULL,
        "amount" DOUBLE PRECISION NOT NULL,
        "currency" TEXT NOT NULL DEFAULT 'NGN',
        "status" TEXT NOT NULL,
        "verifiedById" TEXT,
        "verifiedByName" TEXT,
        "verifiedAt" TIMESTAMP(3),
        "proofNote" TEXT,
        "rawPayloadJson" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "PaymentTransaction_pkey" PRIMARY KEY ("id")
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "PaymentTransaction_reference_key" ON "PaymentTransaction"("reference")`,
      `CREATE INDEX IF NOT EXISTS "PaymentTransaction_orderId_idx" ON "PaymentTransaction"("orderId")`,
      `CREATE TABLE IF NOT EXISTS "RiderProfile" (
        "id" TEXT NOT NULL,
        "userId" TEXT,
        "name" TEXT NOT NULL,
        "phone" TEXT NOT NULL,
        "vehicleType" TEXT NOT NULL DEFAULT 'Motorbike',
        "plateNumber" TEXT,
        "isActive" BOOLEAN NOT NULL DEFAULT true,
        "isAvailable" BOOLEAN NOT NULL DEFAULT true,
        "currentZone" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "RiderProfile_pkey" PRIMARY KEY ("id")
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "RiderProfile_userId_key" ON "RiderProfile"("userId")`,
      `CREATE TABLE IF NOT EXISTS "OrderAssignment" (
        "id" TEXT NOT NULL,
        "orderId" TEXT NOT NULL,
        "riderId" TEXT,
        "riderUserId" TEXT,
        "riderName" TEXT NOT NULL,
        "riderPhone" TEXT NOT NULL,
        "vehicleInfo" TEXT,
        "assignedById" TEXT,
        "assignedByName" TEXT,
        "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "pickedUpAt" TIMESTAMP(3),
        "deliveredAt" TIMESTAMP(3),
        "deliveryNote" TEXT,
        "confirmationPin" TEXT,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "OrderAssignment_pkey" PRIMARY KEY ("id")
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "OrderAssignment_orderId_key" ON "OrderAssignment"("orderId")`,
      `CREATE INDEX IF NOT EXISTS "OrderAssignment_riderId_idx" ON "OrderAssignment"("riderId")`,
      `CREATE INDEX IF NOT EXISTS "OrderAssignment_riderUserId_idx" ON "OrderAssignment"("riderUserId")`,
      `CREATE TABLE IF NOT EXISTS "CustomerNotification" (
        "id" TEXT NOT NULL,
        "customerId" TEXT NOT NULL,
        "orderId" TEXT,
        "orderNumber" TEXT,
        "title" TEXT NOT NULL,
        "body" TEXT NOT NULL,
        "type" TEXT NOT NULL DEFAULT 'ORDER_STATUS',
        "isRead" BOOLEAN NOT NULL DEFAULT false,
        "readAt" TIMESTAMP(3),
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "CustomerNotification_pkey" PRIMARY KEY ("id")
      )`,
      `CREATE INDEX IF NOT EXISTS "CustomerNotification_customerId_createdAt_idx" ON "CustomerNotification"("customerId", "createdAt")`,
      `CREATE INDEX IF NOT EXISTS "CustomerNotification_customerId_isRead_idx" ON "CustomerNotification"("customerId", "isRead")`,
      `CREATE TABLE IF NOT EXISTS "CustomerPushToken" (
        "id" TEXT NOT NULL,
        "customerId" TEXT NOT NULL,
        "expoPushToken" TEXT NOT NULL,
        "platform" TEXT NOT NULL DEFAULT 'android',
        "deviceName" TEXT,
        "isActive" BOOLEAN NOT NULL DEFAULT true,
        "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "CustomerPushToken_pkey" PRIMARY KEY ("id")
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "CustomerPushToken_expoPushToken_key" ON "CustomerPushToken"("expoPushToken")`,
      `CREATE INDEX IF NOT EXISTS "CustomerPushToken_customerId_idx" ON "CustomerPushToken"("customerId")`,
      `CREATE TABLE IF NOT EXISTS "NotificationOutbox" (
        "id" TEXT NOT NULL,
        "orderId" TEXT,
        "customerId" TEXT,
        "channel" TEXT NOT NULL,
        "recipient" TEXT,
        "dedupeKey" TEXT NOT NULL,
        "subject" TEXT,
        "title" TEXT NOT NULL,
        "body" TEXT NOT NULL,
        "payloadJson" TEXT,
        "status" TEXT NOT NULL DEFAULT 'PENDING',
        "attempts" INTEGER NOT NULL DEFAULT 0,
        "lastError" TEXT,
        "sentAt" TIMESTAMP(3),
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "NotificationOutbox_pkey" PRIMARY KEY ("id")
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "NotificationOutbox_dedupeKey_key" ON "NotificationOutbox"("dedupeKey")`,
      `CREATE INDEX IF NOT EXISTS "NotificationOutbox_status_createdAt_idx" ON "NotificationOutbox"("status", "createdAt")`,
    ];

    for (const sql of ddlStatements) {
      await prisma.$executeRawUnsafe(sql);
    }

    omsSchemaInitialized = true;
  })().catch((err) => {
    omsSchemaInitPromise = null;
    throw err;
  });

  return omsSchemaInitPromise;
}

/**
 * Syncs official Tuta Grab & Go menu items and Mowe corridor delivery zones into PostgreSQL.
 * Non-destructive: attaches canonical slugs to legacy rows once and inserts missing rows,
 * while preserving any manual Admin price or availability edits once `slug` is assigned.
 */
export async function ensureOmsCatalogAndZones(): Promise<void> {
  await ensureOmsSchema();
  if (omsSeedSynced) return;
  if (omsSeedPromise) return omsSeedPromise;

  omsSeedPromise = (async () => {
    // 1. Seed Delivery Zones if missing
    for (const z of DEFAULT_DELIVERY_ZONES) {
      await prisma.deliveryZone.upsert({
        where: { slug: z.slug },
        update: {
          corridor: z.corridor,
          sortOrder: z.sortOrder,
        },
        create: {
          slug: z.slug,
          name: z.name,
          corridor: z.corridor,
          deliveryFee: z.deliveryFee,
          etaMinMinutes: z.etaMinMinutes,
          etaMaxMinutes: z.etaMaxMinutes,
          sortOrder: z.sortOrder,
          isActive: true,
        },
      });
    }

    // 2. Sync official menu items without breaking legacy item IDs or admin price overrides
    const existingItems = await prisma.grabAndGoItem.findMany();
    const mappedExisting = existingItems.map((i) => ({
      id: i.id,
      name: i.name,
      slug: i.slug,
      price: i.price,
      category: i.category,
      itemKind: i.itemKind,
      prepTimeMinutes: i.prepTimeMinutes,
      isAvailable: i.isAvailable,
      stock: i.stock,
    }));

    for (const seed of OFFICIAL_MENU_CATALOG) {
      const match = findCatalogItem(mappedExisting, {
        slug: seed.slug,
        name: seed.name,
      });

      if (match) {
        // Only migrate legacy rows whose slug was null (pre-Phase-2 defaults)
        if (!match.slug) {
          await prisma.grabAndGoItem.update({
            where: { id: match.id },
            data: {
              slug: seed.slug,
              itemKind: seed.itemKind,
              category: seed.category,
              price: seed.price,
              prepTimeMinutes: seed.prepTimeMinutes,
              sortOrder: seed.sortOrder,
              isCustomizable: seed.isCustomizable,
              description: seed.description,
              imageUrl: seed.imageUrl ?? null,
            },
          });
          match.slug = seed.slug;
          match.price = seed.price;
        }
      } else {
        const created = await prisma.grabAndGoItem.create({
          data: {
            slug: seed.slug,
            name: seed.name,
            category: seed.category,
            itemKind: seed.itemKind,
            price: seed.price,
            prepTimeMinutes: seed.prepTimeMinutes,
            sortOrder: seed.sortOrder,
            isCustomizable: seed.isCustomizable,
            description: seed.description,
            imageUrl: seed.imageUrl ?? null,
            isAvailable: true,
            stock: 500,
          },
        });
        mappedExisting.push({
          id: created.id,
          name: created.name,
          slug: created.slug,
          price: created.price,
          category: created.category,
          itemKind: created.itemKind,
          prepTimeMinutes: created.prepTimeMinutes,
          isAvailable: created.isAvailable,
          stock: created.stock,
        });
      }
    }

    omsSeedSynced = true;
  })().catch((err) => {
    omsSeedPromise = null;
    throw err;
  });

  return omsSeedPromise;
}

export function resetOmsBootstrapCacheForTests() {
  omsSchemaInitialized = false;
  omsSchemaInitPromise = null;
  omsSeedSynced = false;
  omsSeedPromise = null;
}

export type { OmsMenuSeedItem };

