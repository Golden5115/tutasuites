import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_DELIVERY_ZONES,
  FULFILLMENT_TYPE,
  OFFICIAL_MENU_CATALOG,
} from "../../src/lib/oms/constants";
import {
  calculateServerOrderPricing,
  fromKobo,
  OmsPricingError,
  toKobo,
  type CatalogMenuItemRecord,
  type DeliveryZoneRecord,
} from "../../src/lib/oms/pricing";

function buildTestCatalog(overrides: Partial<CatalogMenuItemRecord>[] = []): CatalogMenuItemRecord[] {
  const base = OFFICIAL_MENU_CATALOG.map((item, idx) => ({
    id: `cat_${idx + 1}_${item.slug}`,
    name: item.name,
    slug: item.slug,
    price: item.price,
    category: item.category,
    itemKind: item.itemKind,
    prepTimeMinutes: item.prepTimeMinutes,
    isAvailable: true,
    stock: 100,
  }));

  for (const ov of overrides) {
    const target = base.find(
      (b) => (ov.id && b.id === ov.id) || (ov.slug && b.slug === ov.slug),
    );
    if (target) {
      Object.assign(target, ov);
    }
  }
  return base;
}

function buildTestZones(overrides: Partial<DeliveryZoneRecord>[] = []): DeliveryZoneRecord[] {
  const base = DEFAULT_DELIVERY_ZONES.map((z, idx) => ({
    id: `zone_${idx + 1}_${z.slug}`,
    slug: z.slug,
    name: z.name,
    corridor: z.corridor,
    deliveryFee: z.deliveryFee,
    etaMinMinutes: z.etaMinMinutes,
    etaMaxMinutes: z.etaMaxMinutes,
    isActive: true,
  }));

  for (const ov of overrides) {
    const target = base.find(
      (b) => (ov.id && b.id === ov.id) || (ov.slug && b.slug === ov.slug),
    );
    if (target) {
      Object.assign(target, ov);
    }
  }
  return base;
}

describe("OMS Server Pricing & Corridor Zone Calculator", () => {
  it("computes multi-item customized pickup order accurately in kobo with zero delivery fee", () => {
    const catalog = buildTestCatalog();
    const zones = buildTestZones();

    // 2 x (Smokey Jollof ₦500 + Crispy Grilled Turkey ₦4,000 + Chilled Zobo ₦1,000 + Takeaway Pack ₦300 = ₦5,800)
    const priced = calculateServerOrderPricing({
      fulfillmentType: FULFILLMENT_TYPE.PICKUP,
      items: [
        {
          slug: "smokey-jollof-rice",
          quantity: 2,
          proteins: [{ slug: "crispy-grilled-turkey", quantity: 1 }],
          drinks: [{ slug: "chilled-zobo-special", quantity: 1 }],
          includePack: true,
          specialInstructions: "Extra smokey aroma",
        },
      ],
      catalog,
      zones,
    });

    assert.equal(priced.currency, "NGN");
    assert.equal(priced.fulfillmentType, "PICKUP");
    assert.equal(priced.subtotalAmount, 11600);
    assert.equal(priced.deliveryFee, 0);
    assert.equal(priced.totalAmount, 11600);
    assert.equal(priced.items.length, 1);
    assert.equal(priced.items[0].unitPrice, 500);
    assert.equal(priced.items[0].addonsTotal, 5300);
    assert.equal(priced.items[0].lineTotal, 11600);
    assert.equal(priced.deliveryZone, null);
  });

  it("includes complimentary soups at ₦0 on swallow plates and resolves legacy aliases", () => {
    const catalog = buildTestCatalog();
    const zones = buildTestZones();

    const priced = calculateServerOrderPricing({
      fulfillmentType: FULFILLMENT_TYPE.PICKUP,
      items: [
        {
          itemId: "pounded-yam",
          quantity: 1,
          soup: { name: "Egusi Soup" },
          proteins: [{ name: "Goat Meat", quantity: 2 }],
          sides: [{ name: "Fried Plantain", quantity: 1 }],
          includePack: false,
        },
      ],
      catalog,
      zones,
    });

    // Pounded Yam ₦500 + Egusi ₦0 + 2x Goat Meat (2 * ₦1,500 = ₦3,000) + Fried Plantain (₦500) = ₦4,000
    assert.equal(priced.subtotalAmount, 4000);
    assert.equal(priced.totalAmount, 4000);
    const soupAddon = priced.items[0].addons.find((a) => a.addonType === "SOUP");
    assert.ok(soupAddon);
    assert.equal(soupAddon.name, "Egusi Soup");
    assert.equal(soupAddon.totalPrice, 0);
  });

  it("enforces official Mowe corridor zone fees for Doorstep Delivery", () => {
    const catalog = buildTestCatalog();
    const zones = buildTestZones();

    for (const z of zones) {
      const priced = calculateServerOrderPricing({
        fulfillmentType: FULFILLMENT_TYPE.DELIVERY,
        items: [{ slug: "creamy-chicken-shawarma", quantity: 1 }],
        catalog,
        zones,
        deliveryZoneSlug: z.slug,
        deliveryAddress: "Block B Plot 14, Estate Road",
      });

      assert.equal(priced.subtotalAmount, 2500);
      assert.equal(priced.deliveryFee, z.deliveryFee);
      assert.equal(priced.totalAmount, 2500 + z.deliveryFee);
      assert.equal(priced.deliveryZone?.slug, z.slug);
    }
  });

  it("rejects empty cart, unknown items, unavailable items, and stock over-allocation", () => {
    const catalog = buildTestCatalog([
      { slug: "croaker-fish", isAvailable: false },
      { slug: "boiled-egg", stock: 2 },
    ]);
    const zones = buildTestZones();

    assert.throws(
      () =>
        calculateServerOrderPricing({
          fulfillmentType: FULFILLMENT_TYPE.PICKUP,
          items: [],
          catalog,
          zones,
        }),
      (err: unknown) => err instanceof OmsPricingError && err.code === "EMPTY_CART",
    );

    assert.throws(
      () =>
        calculateServerOrderPricing({
          fulfillmentType: FULFILLMENT_TYPE.PICKUP,
          items: [{ slug: "non-existent-dish", quantity: 1 }],
          catalog,
          zones,
        }),
      (err: unknown) => err instanceof OmsPricingError && err.code === "UNKNOWN_ITEM",
    );

    assert.throws(
      () =>
        calculateServerOrderPricing({
          fulfillmentType: FULFILLMENT_TYPE.PICKUP,
          items: [{ slug: "croaker-fish", quantity: 1 }],
          catalog,
          zones,
        }),
      (err: unknown) => err instanceof OmsPricingError && err.code === "ITEM_UNAVAILABLE",
    );

    // 2 portions * 2 boiled eggs each = 4 eggs > stock(2)
    assert.throws(
      () =>
        calculateServerOrderPricing({
          fulfillmentType: FULFILLMENT_TYPE.PICKUP,
          items: [
            {
              slug: "white-rice-and-stew",
              quantity: 2,
              proteins: [{ slug: "boiled-egg", quantity: 2 }],
            },
          ],
          catalog,
          zones,
        }),
      (err: unknown) => err instanceof OmsPricingError && err.code === "INSUFFICIENT_STOCK",
    );
  });

  it("rejects invalid quantities, missing delivery address, unknown zone, and inactive zone", () => {
    const catalog = buildTestCatalog();
    const zones = buildTestZones([{ slug: "opic", isActive: false }]);

    for (const badQty of [0, -1, 1.5, 51, Number.NaN]) {
      assert.throws(
        () =>
          calculateServerOrderPricing({
            fulfillmentType: FULFILLMENT_TYPE.PICKUP,
            items: [{ slug: "smokey-jollof-rice", quantity: badQty }],
            catalog,
            zones,
          }),
        (err: unknown) => err instanceof OmsPricingError && err.code === "INVALID_QUANTITY",
      );
    }

    assert.throws(
      () =>
        calculateServerOrderPricing({
          fulfillmentType: FULFILLMENT_TYPE.DELIVERY,
          items: [{ slug: "smokey-jollof-rice", quantity: 1 }],
          catalog,
          zones,
          deliveryZoneSlug: "mowe-assurance-cda",
          deliveryAddress: "Mowe", // < 5 chars
        }),
      (err: unknown) =>
        err instanceof OmsPricingError && err.code === "DELIVERY_ADDRESS_REQUIRED",
    );

    assert.throws(
      () =>
        calculateServerOrderPricing({
          fulfillmentType: FULFILLMENT_TYPE.DELIVERY,
          items: [{ slug: "smokey-jollof-rice", quantity: 1 }],
          catalog,
          zones,
          deliveryZoneSlug: "unknown-state-city",
          deliveryAddress: "Plot 12 Valid Road, Mowe",
        }),
      (err: unknown) =>
        err instanceof OmsPricingError && err.code === "INVALID_DELIVERY_ZONE",
    );

    assert.throws(
      () =>
        calculateServerOrderPricing({
          fulfillmentType: FULFILLMENT_TYPE.DELIVERY,
          items: [{ slug: "smokey-jollof-rice", quantity: 1 }],
          catalog,
          zones,
          deliveryZoneSlug: "opic",
          deliveryAddress: "Plot 12 Valid Road, OPIC",
        }),
      (err: unknown) =>
        err instanceof OmsPricingError && err.code === "DELIVERY_ZONE_INACTIVE",
    );
  });

  it("verifies official Tuta Grab & Go catalog baseline prices & takeaway pack stock guards", () => {
    const expectedPrices: Record<string, number> = {
      "smokey-jollof-rice": 500,
      "fried-rice": 500,
      "white-rice-and-stew": 500,
      "pounded-yam": 500,
      "eba": 500,
      "amala": 500,
      "semovita": 500,
      "fufu": 500,
      "egusi-soup": 0,
      "efo-riro": 0,
      "afang-soup": 0,
      "edikaikong-soup": 0,
      "ogbono-soup": 0,
      "ewedu-soup": 0,
      "gbegiri-soup": 0,
      "crispy-grilled-turkey": 4000,
      "peppered-chicken": 3000,
      "croaker-fish": 3000,
      "titus-fish": 2000,
      "goat-meat": 1500,
      "assorted-meat": 1500,
      "beef": 500,
      "ponmo": 500,
      "boiled-egg": 500,
      "creamy-chicken-shawarma": 2500,
      "fried-plantain-dodo": 500,
      "coleslaw": 500,
      "chilled-zobo-special": 1000,
      "bottled-water": 300,
      "thermal-takeaway-pack": 300,
    };

    const catalog = buildTestCatalog();
    for (const [slug, price] of Object.entries(expectedPrices)) {
      const found = catalog.find((c) => c.slug === slug);
      assert.ok(found, `Missing official item: ${slug}`);
      assert.equal(found.price, price, `Price mismatch for ${slug}`);
    }

    const limitedPackCatalog = buildTestCatalog([
      { slug: "thermal-takeaway-pack", stock: 1 },
    ]);
    assert.throws(
      () =>
        calculateServerOrderPricing({
          fulfillmentType: FULFILLMENT_TYPE.PICKUP,
          items: [
            { slug: "smokey-jollof-rice", quantity: 1, includePack: true },
            { slug: "fried-rice", quantity: 1, includePack: true },
          ],
          catalog: limitedPackCatalog,
          zones: buildTestZones(),
        }),
      (err: unknown) => err instanceof OmsPricingError && err.code === "INSUFFICIENT_STOCK",
    );
  });

  it("performs exact integer kobo conversions without floating point drift", () => {
    assert.equal(toKobo(19.99), 1999);
    assert.equal(fromKobo(1999 + 3001), 50);
    assert.throws(
      () => toKobo(Number.POSITIVE_INFINITY),
      (err: unknown) => err instanceof OmsPricingError && err.code === "INVALID_AMOUNT",
    );
  });
});
