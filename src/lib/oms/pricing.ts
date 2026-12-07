import {
  FULFILLMENT_TYPE,
  OMS_CURRENCY,
  OFFICIAL_MENU_CATALOG,
  TAKEAWAY_PACK_FALLBACK_PRICE_NGN,
  TAKEAWAY_PACK_SLUG,
  type OmsFulfillmentType,
} from "./constants";

export class OmsPricingError extends Error {
  readonly code: string;
  readonly statusCode: number;

  constructor(code: string, message: string, statusCode: number = 400) {
    super(message);
    this.name = "OmsPricingError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export function toKobo(naira: number): number {
  if (!Number.isFinite(naira)) {
    throw new OmsPricingError("INVALID_AMOUNT", "Monetary amount must be finite.");
  }
  return Math.round(naira * 100);
}

export function fromKobo(kobo: number): number {
  return Math.round(kobo) / 100;
}

export interface CatalogMenuItemRecord {
  id: string;
  name: string;
  slug: string | null;
  price: number;
  category: string;
  itemKind: string;
  prepTimeMinutes: number;
  isAvailable: boolean;
  stock: number;
}

export interface DeliveryZoneRecord {
  id: string;
  slug: string;
  name: string;
  corridor: string;
  deliveryFee: number;
  etaMinMinutes: number;
  etaMaxMinutes: number;
  isActive: boolean;
}

export interface AddonSelectionInput {
  itemId?: string;
  slug?: string;
  name?: string;
  quantity?: number;
}

export interface OrderItemInput {
  itemId?: string;
  slug?: string;
  name?: string;
  quantity: number;
  soup?: AddonSelectionInput | string | null;
  proteins?: AddonSelectionInput[];
  sides?: AddonSelectionInput[];
  drinks?: AddonSelectionInput[];
  includePack?: boolean;
  specialInstructions?: string;
}

export interface ResolvedAddonLine {
  addonType: "SOUP" | "PROTEIN" | "SIDE" | "DRINK" | "PACK";
  itemId: string;
  slug: string | null;
  name: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

export interface PricedOrderLine {
  itemId: string;
  slug: string | null;
  itemName: string;
  category: string;
  prepTimeMinutes: number;
  quantity: number;
  unitPrice: number;
  addonsTotal: number;
  lineTotal: number;
  addons: ResolvedAddonLine[];
  addonsJson: string | null;
  addonsSummary: string | null;
  specialInstructions: string | null;
  stockConsumptions: Array<{ itemId: string; quantity: number }>;
}

export interface PricedOrderSummary {
  currency: typeof OMS_CURRENCY;
  fulfillmentType: OmsFulfillmentType;
  items: PricedOrderLine[];
  subtotalAmount: number;
  packagingFee: number;
  deliveryFee: number;
  serviceFee: number;
  discountAmount: number;
  totalAmount: number;
  estimatedPrepMinutes: number;
  deliveryZone: DeliveryZoneRecord | null;
  stockDeductions: Array<{ itemId: string; quantity: number }>;
}

const ALIAS_TO_SLUG = new Map<string, string>();
for (const entry of OFFICIAL_MENU_CATALOG) {
  ALIAS_TO_SLUG.set(entry.slug.toLowerCase(), entry.slug);
  ALIAS_TO_SLUG.set(entry.name.toLowerCase(), entry.slug);
  for (const alias of entry.aliases) {
    ALIAS_TO_SLUG.set(alias.toLowerCase(), entry.slug);
  }
}

export function normalizeLookupKey(raw: string | null | undefined): string {
  return (raw ?? "").trim().toLowerCase();
}

export function findCatalogItem(
  catalog: readonly CatalogMenuItemRecord[],
  ref: { itemId?: string | null; slug?: string | null; name?: string | null },
): CatalogMenuItemRecord | null {
  const byId = ref.itemId
    ? catalog.find((c) => c.id === ref.itemId || c.slug === ref.itemId)
    : undefined;
  if (byId) return byId;

  const candidateKeys = [
    normalizeLookupKey(ref.itemId),
    normalizeLookupKey(ref.slug),
    normalizeLookupKey(ref.name),
  ].filter(Boolean);

  for (const key of candidateKeys) {
    const direct = catalog.find(
      (c) =>
        normalizeLookupKey(c.slug) === key ||
        normalizeLookupKey(c.name) === key,
    );
    if (direct) return direct;

    const canonicalSlug = ALIAS_TO_SLUG.get(key);
    if (canonicalSlug) {
      const aliased = catalog.find(
        (c) =>
          normalizeLookupKey(c.slug) === canonicalSlug ||
          normalizeLookupKey(c.name) === canonicalSlug ||
          ALIAS_TO_SLUG.get(normalizeLookupKey(c.name)) === canonicalSlug,
      );
      if (aliased) return aliased;
    }
  }

  return null;
}

export function findDeliveryZone(
  zones: readonly DeliveryZoneRecord[],
  ref: { deliveryZoneId?: string | null; deliveryZoneSlug?: string | null; deliveryZoneName?: string | null },
): DeliveryZoneRecord | null {
  if (ref.deliveryZoneId) {
    const exactId = zones.find((z) => z.id === ref.deliveryZoneId || z.slug === ref.deliveryZoneId);
    if (exactId) return exactId;
  }
  const slugKey = normalizeLookupKey(ref.deliveryZoneSlug);
  if (slugKey) {
    const bySlug = zones.find((z) => normalizeLookupKey(z.slug) === slugKey);
    if (bySlug) return bySlug;
  }
  const nameKey = normalizeLookupKey(ref.deliveryZoneName);
  if (nameKey) {
    const byName = zones.find(
      (z) =>
        normalizeLookupKey(z.name) === nameKey ||
        normalizeLookupKey(z.slug) === nameKey ||
        nameKey.includes(normalizeLookupKey(z.name)),
    );
    if (byName) return byName;
  }
  return null;
}

function validateQty(qty: unknown, label: string, max: number = 50): number {
  const n = typeof qty === "string" ? Number(qty) : qty;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > max) {
    throw new OmsPricingError(
      "INVALID_QUANTITY",
      `Quantity for ${label} must be a whole number between 1 and ${max}.`,
    );
  }
  return n;
}

function resolveAddonCollection(
  catalog: readonly CatalogMenuItemRecord[],
  inputs: readonly AddonSelectionInput[] | undefined,
  addonType: "PROTEIN" | "SIDE" | "DRINK",
  expectedCategories: readonly string[],
  parentQty: number,
  stockDemand: Map<string, number>,
): ResolvedAddonLine[] {
  if (!inputs || inputs.length === 0) return [];
  const results: ResolvedAddonLine[] = [];

  for (const raw of inputs) {
    const addonQtyPerUnit = validateQty(raw.quantity ?? 1, raw.name ?? addonType, 20);
    const catalogItem = findCatalogItem(catalog, raw);
    if (!catalogItem) {
      throw new OmsPricingError(
        "UNKNOWN_ADDON",
        `Selected ${addonType.toLowerCase()} add-on (${raw.name || raw.slug || raw.itemId || "unknown"}) does not exist.`,
      );
    }
    if (!expectedCategories.includes(catalogItem.category) && catalogItem.itemKind !== addonType) {
      throw new OmsPricingError(
        "INVALID_ADDON_CATEGORY",
        `"${catalogItem.name}" is not a valid ${addonType.toLowerCase()} add-on.`,
      );
    }
    if (!catalogItem.isAvailable) {
      throw new OmsPricingError(
        "ITEM_UNAVAILABLE",
        `"${catalogItem.name}" is currently out of stock.`,
        409,
      );
    }

    const totalAddonUnits = addonQtyPerUnit * parentQty;
    const prevDemand = stockDemand.get(catalogItem.id) ?? 0;
    const newDemand = prevDemand + totalAddonUnits;
    if (newDemand > catalogItem.stock) {
      throw new OmsPricingError(
        "INSUFFICIENT_STOCK",
        `Only ${catalogItem.stock} unit(s) of "${catalogItem.name}" left in stock.`,
        409,
      );
    }
    stockDemand.set(catalogItem.id, newDemand);

    const unitKobo = toKobo(catalogItem.price);
    const totalKobo = unitKobo * addonQtyPerUnit;

    results.push({
      addonType,
      itemId: catalogItem.id,
      slug: catalogItem.slug,
      name: catalogItem.name,
      quantity: addonQtyPerUnit,
      unitPrice: fromKobo(unitKobo),
      totalPrice: fromKobo(totalKobo),
    });
  }

  return results;
}

/**
 * Single authoritative server-side pricing calculation.
 * Never trusts client-supplied item prices, delivery fees, or totals.
 */
export function calculateServerOrderPricing(input: {
  fulfillmentType: OmsFulfillmentType;
  items: readonly OrderItemInput[];
  catalog: readonly CatalogMenuItemRecord[];
  zones: readonly DeliveryZoneRecord[];
  deliveryZoneId?: string | null;
  deliveryZoneSlug?: string | null;
  deliveryZoneName?: string | null;
  deliveryAddress?: string | null;
}): PricedOrderSummary {
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new OmsPricingError("EMPTY_CART", "At least one item is required to place an order.");
  }
  if (input.items.length > 50) {
    throw new OmsPricingError("CART_TOO_LARGE", "Maximum of 50 distinct line items per order.");
  }

  // Validate delivery zone & address strictly on DELIVERY orders
  let resolvedZone: DeliveryZoneRecord | null = null;
  let deliveryFeeKobo = 0;

  if (input.fulfillmentType === FULFILLMENT_TYPE.DELIVERY) {
    const trimmedAddress = (input.deliveryAddress ?? "").trim();
    if (trimmedAddress.length < 5) {
      throw new OmsPricingError(
        "DELIVERY_ADDRESS_REQUIRED",
        "A valid doorstep delivery address is required for delivery orders.",
      );
    }
    resolvedZone = findDeliveryZone(input.zones, {
      deliveryZoneId: input.deliveryZoneId,
      deliveryZoneSlug: input.deliveryZoneSlug,
      deliveryZoneName: input.deliveryZoneName,
    });
    if (!resolvedZone) {
      throw new OmsPricingError(
        "INVALID_DELIVERY_ZONE",
        "Please select a supported Mowe corridor delivery zone (Mowe Assurance CDA, Mowe Bus Stop, Magboro, Ibafo, Arepo, OPIC, etc.).",
      );
    }
    if (!resolvedZone.isActive) {
      throw new OmsPricingError(
        "DELIVERY_ZONE_INACTIVE",
        `Delivery to "${resolvedZone.name}" is temporarily paused.`,
        409,
      );
    }
    deliveryFeeKobo = toKobo(resolvedZone.deliveryFee);
  }

  const stockDemand = new Map<string, number>();
  const pricedLines: PricedOrderLine[] = [];
  let subtotalKobo = 0;
  let maxPrepMinutes = 10;

  const packCatalogItem = findCatalogItem(input.catalog, {
    slug: TAKEAWAY_PACK_SLUG,
    name: "Thermal Takeaway Pack",
  });

  for (const rawItem of input.items) {
    const qty = validateQty(rawItem.quantity, rawItem.name ?? rawItem.itemId ?? "item", 50);
    const catalogItem = findCatalogItem(input.catalog, {
      itemId: rawItem.itemId,
      slug: rawItem.slug,
      name: rawItem.name,
    });

    if (!catalogItem) {
      throw new OmsPricingError(
        "UNKNOWN_ITEM",
        `Menu item "${rawItem.name || rawItem.slug || rawItem.itemId || "unknown"}" does not exist.`,
      );
    }
    if (!catalogItem.isAvailable) {
      throw new OmsPricingError(
        "ITEM_UNAVAILABLE",
        `"${catalogItem.name}" is currently unavailable.`,
        409,
      );
    }

    const baseDemand = (stockDemand.get(catalogItem.id) ?? 0) + qty;
    if (baseDemand > catalogItem.stock) {
      throw new OmsPricingError(
        "INSUFFICIENT_STOCK",
        `Only ${catalogItem.stock} portion(s) of "${catalogItem.name}" remaining.`,
        409,
      );
    }
    stockDemand.set(catalogItem.id, baseDemand);

    if (catalogItem.prepTimeMinutes > maxPrepMinutes) {
      maxPrepMinutes = catalogItem.prepTimeMinutes;
    }

    const addons: ResolvedAddonLine[] = [];
    const itemStockConsumptions: Array<{ itemId: string; quantity: number }> = [
      { itemId: catalogItem.id, quantity: qty },
    ];

    // Validate complimentary soup selection (for Swallows)
    if (rawItem.soup) {
      const soupRef: AddonSelectionInput =
        typeof rawItem.soup === "string"
          ? { itemId: rawItem.soup, slug: rawItem.soup, name: rawItem.soup }
          : rawItem.soup;

      if (soupRef.itemId || soupRef.slug || soupRef.name) {
        const soupItem = findCatalogItem(input.catalog, soupRef);
        if (!soupItem || (soupItem.category !== "Soup" && soupItem.itemKind !== "SOUP")) {
          throw new OmsPricingError(
            "INVALID_SOUP_SELECTION",
            `Selected soup "${soupRef.name || soupRef.slug || soupRef.itemId}" is invalid.`,
          );
        }
        if (!soupItem.isAvailable) {
          throw new OmsPricingError(
            "ITEM_UNAVAILABLE",
            `Complimentary soup "${soupItem.name}" is currently unavailable.`,
            409,
          );
        }
        // Enforced complimentary ₦0 price for soups paired with a Swallow
        const isSwallow = catalogItem.category === "Swallow";
        const soupUnitKobo = isSwallow ? 0 : toKobo(soupItem.price);
        addons.push({
          addonType: "SOUP",
          itemId: soupItem.id,
          slug: soupItem.slug,
          name: soupItem.name,
          quantity: 1,
          unitPrice: fromKobo(soupUnitKobo),
          totalPrice: fromKobo(soupUnitKobo),
        });
      }
    }

    const proteins = resolveAddonCollection(
      input.catalog,
      rawItem.proteins,
      "PROTEIN",
      ["Protein", "Proteins"],
      qty,
      stockDemand,
    );
    const sides = resolveAddonCollection(
      input.catalog,
      rawItem.sides,
      "SIDE",
      ["Side", "Sides"],
      qty,
      stockDemand,
    );
    const drinks = resolveAddonCollection(
      input.catalog,
      rawItem.drinks,
      "DRINK",
      ["Drink", "Drinks"],
      qty,
      stockDemand,
    );

    addons.push(...proteins, ...sides, ...drinks);

    if (rawItem.includePack) {
      if (packCatalogItem) {
        if (!packCatalogItem.isAvailable) {
          throw new OmsPricingError(
            "ITEM_UNAVAILABLE",
            `"${packCatalogItem.name}" is currently out of stock.`,
            409,
          );
        }
        const packDemand = (stockDemand.get(packCatalogItem.id) ?? 0) + qty;
        if (packDemand > packCatalogItem.stock) {
          throw new OmsPricingError(
            "INSUFFICIENT_STOCK",
            `Insufficient thermal takeaway packs in stock.`,
            409,
          );
        }
        stockDemand.set(packCatalogItem.id, packDemand);
        const packKobo = toKobo(packCatalogItem.price);
        addons.push({
          addonType: "PACK",
          itemId: packCatalogItem.id,
          slug: packCatalogItem.slug,
          name: packCatalogItem.name,
          quantity: 1,
          unitPrice: fromKobo(packKobo),
          totalPrice: fromKobo(packKobo),
        });
      } else {
        addons.push({
          addonType: "PACK",
          itemId: TAKEAWAY_PACK_SLUG,
          slug: TAKEAWAY_PACK_SLUG,
          name: "Thermal Takeaway Pack",
          quantity: 1,
          unitPrice: TAKEAWAY_PACK_FALLBACK_PRICE_NGN,
          totalPrice: TAKEAWAY_PACK_FALLBACK_PRICE_NGN,
        });
      }
    }

    for (const addon of addons) {
      if (addon.addonType !== "SOUP" && addon.itemId !== TAKEAWAY_PACK_SLUG) {
        itemStockConsumptions.push({
          itemId: addon.itemId,
          quantity: addon.quantity * qty,
        });
      }
    }

    const baseUnitKobo = toKobo(catalogItem.price);
    const addonsTotalKobo = addons.reduce((acc, a) => acc + toKobo(a.totalPrice), 0);
    const lineTotalKobo = (baseUnitKobo + addonsTotalKobo) * qty;
    subtotalKobo += lineTotalKobo;

    const addonsSummaryParts = addons.map((a) => {
      if (a.addonType === "SOUP") return `Soup: ${a.name} (₦0)`;
      if (a.addonType === "PACK") return `${a.name}`;
      return a.quantity > 1 ? `${a.name} x${a.quantity}` : a.name;
    });

    const specialInstructions = rawItem.specialInstructions?.trim().slice(0, 300) || null;

    pricedLines.push({
      itemId: catalogItem.id,
      slug: catalogItem.slug,
      itemName: catalogItem.name,
      category: catalogItem.category,
      prepTimeMinutes: catalogItem.prepTimeMinutes,
      quantity: qty,
      unitPrice: fromKobo(baseUnitKobo),
      addonsTotal: fromKobo(addonsTotalKobo),
      lineTotal: fromKobo(lineTotalKobo),
      addons,
      addonsJson: addons.length > 0 ? JSON.stringify(addons) : null,
      addonsSummary: addonsSummaryParts.length > 0 ? addonsSummaryParts.join(" • ") : null,
      specialInstructions,
      stockConsumptions: itemStockConsumptions,
    });
  }

  const packagingFeeKobo = 0; // Per-portion pack charges are captured deterministically inside item addonsTotal
  const serviceFeeKobo = 0;
  const discountKobo = 0;
  const totalKobo =
    subtotalKobo + packagingFeeKobo + deliveryFeeKobo + serviceFeeKobo - discountKobo;

  return {
    currency: OMS_CURRENCY,
    fulfillmentType: input.fulfillmentType,
    items: pricedLines,
    subtotalAmount: fromKobo(subtotalKobo),
    packagingFee: fromKobo(packagingFeeKobo),
    deliveryFee: fromKobo(deliveryFeeKobo),
    serviceFee: fromKobo(serviceFeeKobo),
    discountAmount: fromKobo(discountKobo),
    totalAmount: fromKobo(Math.max(0, totalKobo)),
    estimatedPrepMinutes: maxPrepMinutes,
    deliveryZone: resolvedZone,
    stockDeductions: Array.from(stockDemand.entries()).map(([itemId, quantity]) => ({
      itemId,
      quantity,
    })),
  };
}

