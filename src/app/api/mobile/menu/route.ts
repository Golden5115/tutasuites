import { prisma } from "@/lib/prisma";
import {
  DEFAULT_DELIVERY_ZONES,
  OFFICIAL_MENU_CATALOG,
} from "@/lib/oms/constants";
import { handleOmsOptions, omsJson } from "@/lib/oms/http";
import { ensureOmsCatalogAndZones } from "@/lib/oms/schema-guard";

export async function OPTIONS() {
  return handleOmsOptions();
}

export async function GET() {
  try {
    await ensureOmsCatalogAndZones();

    const [dbItems, dbZones] = await Promise.all([
      prisma.grabAndGoItem.findMany({
        orderBy: [{ sortOrder: "asc" }, { category: "asc" }, { name: "asc" }],
      }),
      prisma.deliveryZone.findMany({
        where: { isActive: true },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      }),
    ]);

    const items = dbItems.map((item) => ({
      id: item.id,
      slug: item.slug,
      name: item.name,
      description: item.description,
      imageUrl: item.imageUrl,
      price: item.price,
      category: item.category,
      itemKind: item.itemKind,
      prepTimeMinutes: item.prepTimeMinutes,
      isCustomizable: item.isCustomizable,
      isAvailable: item.isAvailable && item.stock > 0,
      stock: item.stock,
      sortOrder: item.sortOrder,
    }));

    const availableItems = items.filter((i) => i.isAvailable);

    const deliveryZones = dbZones.map((z) => ({
      id: z.id,
      slug: z.slug,
      name: z.name,
      corridor: z.corridor,
      deliveryFee: z.deliveryFee,
      etaMinMinutes: z.etaMinMinutes,
      etaMaxMinutes: z.etaMaxMinutes,
      isActive: z.isActive,
    }));

    return omsJson({
      success: true,
      source: "database",
      currency: "NGN",
      items,
      groups: {
        mains: availableItems.filter(
          (i) => i.category === "Rice" || i.category === "Swallow" || i.category === "Specialty",
        ),
        soups: availableItems.filter((i) => i.category === "Soup" || i.itemKind === "SOUP"),
        proteins: availableItems.filter(
          (i) => i.category === "Protein" || i.itemKind === "PROTEIN",
        ),
        sides: availableItems.filter((i) => i.category === "Side" || i.itemKind === "SIDE"),
        drinks: availableItems.filter((i) => i.category === "Drink" || i.itemKind === "DRINK"),
        takeawayPack:
          items.find((i) => i.slug === "thermal-takeaway-pack") ?? null,
      },
      deliveryZones,
      fulfillmentOptions: [
        {
          type: "PICKUP",
          label: "Express Counter Pickup",
          fee: 0,
          description: "Zero delivery fee — collect with your daily #TGG pickup code.",
        },
        {
          type: "DELIVERY",
          label: "Doorstep Delivery",
          fee: null,
          description: "Zone-priced Mowe corridor rider dispatch.",
        },
      ],
    });
  } catch (err) {
    console.error("[GET /api/mobile/menu] Falling back to authoritative constants:", err);
    const items = OFFICIAL_MENU_CATALOG.map((c) => ({
      id: c.slug,
      slug: c.slug,
      name: c.name,
      description: c.description,
      imageUrl: c.imageUrl ?? null,
      price: c.price,
      category: c.category,
      itemKind: c.itemKind,
      prepTimeMinutes: c.prepTimeMinutes,
      isCustomizable: c.isCustomizable,
      isAvailable: true,
      stock: 500,
      sortOrder: c.sortOrder,
    }));

    return omsJson({
      success: true,
      source: "canonical_fallback",
      currency: "NGN",
      items,
      groups: {
        mains: items.filter(
          (i) => i.category === "Rice" || i.category === "Swallow" || i.category === "Specialty",
        ),
        soups: items.filter((i) => i.category === "Soup"),
        proteins: items.filter((i) => i.category === "Protein"),
        sides: items.filter((i) => i.category === "Side"),
        drinks: items.filter((i) => i.category === "Drink"),
        takeawayPack: items.find((i) => i.slug === "thermal-takeaway-pack") ?? null,
      },
      deliveryZones: DEFAULT_DELIVERY_ZONES.map((z) => ({
        id: z.slug,
        slug: z.slug,
        name: z.name,
        corridor: z.corridor,
        deliveryFee: z.deliveryFee,
        etaMinMinutes: z.etaMinMinutes,
        etaMaxMinutes: z.etaMaxMinutes,
        isActive: true,
      })),
    });
  }
}
