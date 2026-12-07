export const OMS_CURRENCY = "NGN" as const;
export const OMS_TIMEZONE = "Africa/Lagos" as const;

export const ORDER_STATUS = {
  PENDING_PAYMENT: "PENDING_PAYMENT",
  PAYMENT_REVIEW: "PAYMENT_REVIEW",
  PLACED: "PLACED",
  ACCEPTED: "ACCEPTED",
  PREPARING: "PREPARING",
  READY: "READY",
  OUT_FOR_DELIVERY: "OUT_FOR_DELIVERY",
  COMPLETED: "COMPLETED",
  REJECTED: "REJECTED",
  CANCELLED: "CANCELLED",
  REFUND_PENDING: "REFUND_PENDING",
  REFUNDED: "REFUNDED",
} as const;

export type OmsOrderStatus = (typeof ORDER_STATUS)[keyof typeof ORDER_STATUS];

export const ALL_ORDER_STATUSES: readonly OmsOrderStatus[] = Object.values(ORDER_STATUS);

export const TERMINAL_ORDER_STATUSES: ReadonlySet<OmsOrderStatus> = new Set([
  ORDER_STATUS.COMPLETED,
  ORDER_STATUS.REJECTED,
  ORDER_STATUS.CANCELLED,
  ORDER_STATUS.REFUNDED,
]);

export const ACTIVE_OMS_STATUSES: ReadonlySet<OmsOrderStatus> = new Set([
  ORDER_STATUS.PENDING_PAYMENT,
  ORDER_STATUS.PAYMENT_REVIEW,
  ORDER_STATUS.PLACED,
  ORDER_STATUS.ACCEPTED,
  ORDER_STATUS.PREPARING,
  ORDER_STATUS.READY,
  ORDER_STATUS.OUT_FOR_DELIVERY,
  ORDER_STATUS.REFUND_PENDING,
]);

export const KITCHEN_VISIBLE_STATUSES: readonly OmsOrderStatus[] = [
  ORDER_STATUS.PAYMENT_REVIEW,
  ORDER_STATUS.PLACED,
  ORDER_STATUS.ACCEPTED,
  ORDER_STATUS.PREPARING,
  ORDER_STATUS.READY,
  ORDER_STATUS.OUT_FOR_DELIVERY,
  ORDER_STATUS.COMPLETED,
  ORDER_STATUS.REJECTED,
  ORDER_STATUS.CANCELLED,
  ORDER_STATUS.REFUND_PENDING,
  ORDER_STATUS.REFUNDED,
];

export const FULFILLMENT_TYPE = {
  PICKUP: "PICKUP",
  DELIVERY: "DELIVERY",
} as const;

export type OmsFulfillmentType =
  (typeof FULFILLMENT_TYPE)[keyof typeof FULFILLMENT_TYPE];

export const ORDER_SOURCE = {
  MOBILE_APP: "MOBILE_APP",
  COUNTER_POS: "COUNTER_POS",
  WEB_DIRECT: "WEB_DIRECT",
} as const;

export type OmsOrderSource = (typeof ORDER_SOURCE)[keyof typeof ORDER_SOURCE];

export const PAYMENT_METHOD = {
  CASH: "CASH",
  BANK_TRANSFER: "BANK_TRANSFER",
  POS: "POS",
  PAYSTACK: "PAYSTACK",
  CARD: "CARD",
  ROOM_CHARGE: "ROOM_CHARGE",
} as const;

export type OmsPaymentMethod =
  (typeof PAYMENT_METHOD)[keyof typeof PAYMENT_METHOD];

export const PAYMENT_STATUS = {
  UNPAID: "UNPAID",
  PENDING_VERIFICATION: "PENDING_VERIFICATION",
  PAID: "PAID",
  FAILED: "FAILED",
  REFUND_PENDING: "REFUND_PENDING",
  REFUNDED: "REFUNDED",
} as const;

export type OmsPaymentStatus =
  (typeof PAYMENT_STATUS)[keyof typeof PAYMENT_STATUS];

export const STAFF_ROLE = {
  ADMIN: "ADMIN",
  MANAGER: "MANAGER",
  FRONT_DESK: "FRONT_DESK",
  KITCHEN_STAFF: "KITCHEN_STAFF",
  DISPATCHER: "DISPATCHER",
  DELIVERY_RIDER: "DELIVERY_RIDER",
} as const;

export type OmsStaffRole = (typeof STAFF_ROLE)[keyof typeof STAFF_ROLE];
export type OmsActorRole = OmsStaffRole | "CUSTOMER" | "SYSTEM" | "WEBHOOK";

export interface OmsDeliveryZoneSeed {
  slug: string;
  name: string;
  corridor: string;
  deliveryFee: number;
  etaMinMinutes: number;
  etaMaxMinutes: number;
  sortOrder: number;
}

/**
 * Authoritative Mowe Corridor Delivery Zones for Tuta Grab & Go.
 * Combines the primary Mowe corridor zones with verified pricing tiers.
 */
export const DEFAULT_DELIVERY_ZONES: readonly OmsDeliveryZoneSeed[] = [
  {
    slug: "mowe-assurance-cda",
    name: "Mowe Assurance CDA",
    corridor: "Mowe Corridor",
    deliveryFee: 1200,
    etaMinMinutes: 15,
    etaMaxMinutes: 30,
    sortOrder: 10,
  },
  {
    slug: "mowe-bus-stop",
    name: "Mowe Bus Stop",
    corridor: "Mowe Corridor",
    deliveryFee: 1200,
    etaMinMinutes: 15,
    etaMaxMinutes: 25,
    sortOrder: 20,
  },
  {
    slug: "owonikoko-orimerunmu",
    name: "Owonikoko / Orimerunmu",
    corridor: "Mowe Corridor",
    deliveryFee: 1000,
    etaMinMinutes: 15,
    etaMaxMinutes: 25,
    sortOrder: 25,
  },
  {
    slug: "lotto",
    name: "Lotto",
    corridor: "Mowe Corridor",
    deliveryFee: 1400,
    etaMinMinutes: 20,
    etaMaxMinutes: 30,
    sortOrder: 30,
  },
  {
    slug: "asese",
    name: "Asese",
    corridor: "Mowe Corridor",
    deliveryFee: 1500,
    etaMinMinutes: 20,
    etaMaxMinutes: 35,
    sortOrder: 35,
  },
  {
    slug: "olowotedo",
    name: "Olowotedo",
    corridor: "Mowe Corridor",
    deliveryFee: 1500,
    etaMinMinutes: 20,
    etaMaxMinutes: 35,
    sortOrder: 40,
  },
  {
    slug: "christ-embassy",
    name: "Christ Embassy",
    corridor: "Ibafo Corridor",
    deliveryFee: 1800,
    etaMinMinutes: 25,
    etaMaxMinutes: 40,
    sortOrder: 45,
  },
  {
    slug: "ibafo",
    name: "Ibafo",
    corridor: "Ibafo Corridor",
    deliveryFee: 1800,
    etaMinMinutes: 25,
    etaMaxMinutes: 40,
    sortOrder: 50,
  },
  {
    slug: "magboro",
    name: "Magboro",
    corridor: "Magboro Corridor",
    deliveryFee: 2200,
    etaMinMinutes: 30,
    etaMaxMinutes: 45,
    sortOrder: 60,
  },
  {
    slug: "arepo",
    name: "Arepo",
    corridor: "Magboro Corridor",
    deliveryFee: 2500,
    etaMinMinutes: 30,
    etaMaxMinutes: 50,
    sortOrder: 70,
  },
  {
    slug: "wawa",
    name: "Wawa",
    corridor: "OPIC Corridor",
    deliveryFee: 2800,
    etaMinMinutes: 35,
    etaMaxMinutes: 55,
    sortOrder: 80,
  },
  {
    slug: "opic",
    name: "OPIC",
    corridor: "OPIC Corridor",
    deliveryFee: 3000,
    etaMinMinutes: 40,
    etaMaxMinutes: 60,
    sortOrder: 90,
  },
];

export interface OmsMenuSeedItem {
  slug: string;
  name: string;
  category: "Rice" | "Swallow" | "Soup" | "Protein" | "Specialty" | "Side" | "Drink" | "Packaging";
  itemKind: "MAIN" | "SOUP" | "PROTEIN" | "SPECIALTY" | "SIDE" | "DRINK" | "PACK";
  price: number;
  prepTimeMinutes: number;
  isCustomizable: boolean;
  sortOrder: number;
  description: string;
  imageUrl?: string;
  aliases: readonly string[];
}

/**
 * Single authoritative Tuta Grab & Go catalog aligned with Phase 2 verified pricing.
 * Aliases guarantee backward compatibility with historical Counter POS names and legacy mobile IDs.
 */
export const OFFICIAL_MENU_CATALOG: readonly OmsMenuSeedItem[] = [
  // 1. Rice & Combos
  {
    slug: "smokey-jollof-rice",
    name: "Smokey Jollof Rice",
    category: "Rice",
    itemKind: "MAIN",
    price: 500,
    prepTimeMinutes: 10,
    isCustomizable: true,
    sortOrder: 10,
    description: "Signature firewood-smoked Nigerian party jollof rice.",
    imageUrl: "https://images.unsplash.com/photo-1604329760661-e71dc83f8f26?w=600&q=80",
    aliases: ["rice-jollof", "Jollof Rice", "Smokey Party Jollof Rice", "jollof rice"],
  },
  {
    slug: "fried-rice",
    name: "Fried Rice",
    category: "Rice",
    itemKind: "MAIN",
    price: 500,
    prepTimeMinutes: 10,
    isCustomizable: true,
    sortOrder: 20,
    description: "Golden basmati fried rice tossed with liver, sweet corn, and garden veggies.",
    imageUrl: "https://images.unsplash.com/photo-1603133872878-684f208fb84b?w=600&q=80",
    aliases: ["rice-fried", "Golden Fried Rice", "fried rice"],
  },
  {
    slug: "white-rice-and-stew",
    name: "White Rice & Stew",
    category: "Rice",
    itemKind: "MAIN",
    price: 500,
    prepTimeMinutes: 10,
    isCustomizable: true,
    sortOrder: 30,
    description: "Steamed white rice paired with rich slow-simmered ata dindin peppered stew.",
    imageUrl: "https://images.unsplash.com/photo-1516684732162-798a0062be99?w=600&q=80",
    aliases: ["rice-white", "White Rice", "white rice & stew", "white rice"],
  },

  // 2. Swallow (₦500 each, 1 complimentary soup included)
  {
    slug: "pounded-yam",
    name: "Pounded Yam",
    category: "Swallow",
    itemKind: "MAIN",
    price: 500,
    prepTimeMinutes: 12,
    isCustomizable: true,
    sortOrder: 40,
    description: "Hot smooth pounded yam served with one complimentary homemade Nigerian soup.",
    imageUrl: "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=600&q=80",
    aliases: ["swallow-poundo", "swallow-pounded-yam", "Poundo Yam", "pounded yam"],
  },
  {
    slug: "eba",
    name: "Eba",
    category: "Swallow",
    itemKind: "MAIN",
    price: 500,
    prepTimeMinutes: 8,
    isCustomizable: true,
    sortOrder: 50,
    description: "Silky golden garri swallow served with one complimentary homemade soup.",
    imageUrl: "https://images.unsplash.com/photo-1512058564366-18510be2db19?w=600&q=80",
    aliases: ["swallow-eba", "Eba (Yellow Garri)", "eba"],
  },
  {
    slug: "amala",
    name: "Amala",
    category: "Swallow",
    itemKind: "MAIN",
    price: 500,
    prepTimeMinutes: 12,
    isCustomizable: true,
    sortOrder: 60,
    description: "Classic smooth yam-flour amala served with one complimentary soup.",
    imageUrl: "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=600&q=80",
    aliases: ["swallow-amala", "amala"],
  },
  {
    slug: "semovita",
    name: "Semovita",
    category: "Swallow",
    itemKind: "MAIN",
    price: 500,
    prepTimeMinutes: 10,
    isCustomizable: true,
    sortOrder: 70,
    description: "Soft lump-free semovita wrap served with one complimentary soup.",
    imageUrl: "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=600&q=80",
    aliases: ["swallow-semo", "swallow-semovita", "semovita"],
  },
  {
    slug: "fufu",
    name: "Fufu",
    category: "Swallow",
    itemKind: "MAIN",
    price: 500,
    prepTimeMinutes: 10,
    isCustomizable: true,
    sortOrder: 80,
    description: "Freshly prepared smooth fufu served with one complimentary soup.",
    imageUrl: "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=600&q=80",
    aliases: ["swallow-fufu", "fufu"],
  },

  // 3. Complimentary Soups (₦0)
  {
    slug: "egusi-soup",
    name: "Egusi Soup",
    category: "Soup",
    itemKind: "SOUP",
    price: 0,
    prepTimeMinutes: 5,
    isCustomizable: false,
    sortOrder: 90,
    description: "Melon seed soup cooked with palm oil, ugwu greens, and stockfish.",
    aliases: ["soup-egusi", "Egusi", "egusi"],
  },
  {
    slug: "efo-riro",
    name: "Efo Riro",
    category: "Soup",
    itemKind: "SOUP",
    price: 0,
    prepTimeMinutes: 5,
    isCustomizable: false,
    sortOrder: 100,
    description: "Rich Yoruba spinach stew simmered with locust beans and smoked fish.",
    aliases: ["soup-efo", "soup-efo-riro", "Efo Riro Soup", "efo riro"],
  },
  {
    slug: "afang-soup",
    name: "Afang Soup",
    category: "Soup",
    itemKind: "SOUP",
    price: 0,
    prepTimeMinutes: 5,
    isCustomizable: false,
    sortOrder: 110,
    description: "Hearty Calabar-style soup made with okazi and waterleaf greens.",
    aliases: ["soup-afang", "Afang", "afang"],
  },
  {
    slug: "edikaikong-soup",
    name: "Edikaikong Soup",
    category: "Soup",
    itemKind: "SOUP",
    price: 0,
    prepTimeMinutes: 5,
    isCustomizable: false,
    sortOrder: 120,
    description: "Nutrient-rich pumpkin & waterleaf vegetable delicacy.",
    aliases: ["soup-edikaikong", "Edikaikong", "edikaikong"],
  },
  {
    slug: "ogbono-soup",
    name: "Ogbono Soup",
    category: "Soup",
    itemKind: "SOUP",
    price: 0,
    prepTimeMinutes: 5,
    isCustomizable: false,
    sortOrder: 130,
    description: "Rich draw soup prepared with wild mango seeds and aromatic spices.",
    aliases: ["soup-ogbono", "Ogbono", "ogbono"],
  },
  {
    slug: "ewedu-soup",
    name: "Ewedu",
    category: "Soup",
    itemKind: "SOUP",
    price: 0,
    prepTimeMinutes: 5,
    isCustomizable: false,
    sortOrder: 140,
    description: "Fresh jute leaf soup whipped silky with iru.",
    aliases: ["soup-ewedu", "Ewedu Soup", "ewedu"],
  },
  {
    slug: "gbegiri-soup",
    name: "Gbegiri",
    category: "Soup",
    itemKind: "SOUP",
    price: 0,
    prepTimeMinutes: 5,
    isCustomizable: false,
    sortOrder: 150,
    description: "Slow-cooked spiced honey-bean soup, ideal on amala.",
    aliases: ["soup-gbegiri", "Gbegiri Soup", "gbegiri"],
  },

  // 4. Proteins
  {
    slug: "crispy-grilled-turkey",
    name: "Crispy Grilled Turkey",
    category: "Protein",
    itemKind: "PROTEIN",
    price: 4000,
    prepTimeMinutes: 12,
    isCustomizable: false,
    sortOrder: 160,
    description: "Chargrilled glazed turkey wing/mid-section tossed in chef pepper sauce.",
    imageUrl: "https://images.unsplash.com/photo-1598515214211-89d3c73ae83b?w=600&q=80",
    aliases: ["prot-turkey", "Peppered Turkey", "Turkey", "crispy grilled turkey"],
  },
  {
    slug: "peppered-chicken",
    name: "Peppered Chicken",
    category: "Protein",
    itemKind: "PROTEIN",
    price: 3000,
    prepTimeMinutes: 10,
    isCustomizable: false,
    sortOrder: 170,
    description: "Crispy golden hard/soft chicken quarter finished in spicy pepper sauce.",
    imageUrl: "https://images.unsplash.com/photo-1626082927389-6cd097cdc6ec?w=600&q=80",
    aliases: ["prot-chicken", "Chicken", "peppered chicken"],
  },
  {
    slug: "titus-fish",
    name: "Titus Fish",
    category: "Protein",
    itemKind: "PROTEIN",
    price: 2000,
    prepTimeMinutes: 10,
    isCustomizable: false,
    sortOrder: 180,
    description: "Succulent mackerel (Titus) cut pan-seared and stewed.",
    imageUrl: "https://images.unsplash.com/photo-1519708227418-c8fd9a32b7a2?w=600&q=80",
    aliases: ["prot-titus", "prot-titus-fish", "Titus", "titus fish"],
  },
  {
    slug: "croaker-fish",
    name: "Croaker Fish",
    category: "Protein",
    itemKind: "PROTEIN",
    price: 3000,
    prepTimeMinutes: 15,
    isCustomizable: false,
    sortOrder: 190,
    description: "Herb-marinated oven-grilled croaker steak.",
    imageUrl: "https://images.unsplash.com/photo-1519708227418-c8fd9a32b7a2?w=600&q=80",
    aliases: ["prot-croaker", "prot-croaker-fish", "Grilled Croaker", "croaker fish"],
  },
  {
    slug: "goat-meat",
    name: "Goat Meat",
    category: "Protein",
    itemKind: "PROTEIN",
    price: 1500,
    prepTimeMinutes: 10,
    isCustomizable: false,
    sortOrder: 200,
    description: "Tender slow-braised peppered goat meat cuts.",
    imageUrl: "https://images.unsplash.com/photo-1544025162-d76694265947?w=600&q=80",
    aliases: ["prot-goat", "Peppered Goat Meat", "goat meat"],
  },
  {
    slug: "assorted-meat",
    name: "Assorted Meat",
    category: "Protein",
    itemKind: "PROTEIN",
    price: 1500,
    prepTimeMinutes: 10,
    isCustomizable: false,
    sortOrder: 210,
    description: "Savory mix of shaki, round-about, cow foot, and beef in pepper sauce.",
    imageUrl: "https://images.unsplash.com/photo-1544025162-d76694265947?w=600&q=80",
    aliases: ["prot-assorted", "Assorted", "assorted meat"],
  },
  {
    slug: "beef",
    name: "Beef",
    category: "Protein",
    itemKind: "PROTEIN",
    price: 500,
    prepTimeMinutes: 8,
    isCustomizable: false,
    sortOrder: 220,
    description: "Tender braised beef piece in seasoned ata stew.",
    imageUrl: "https://images.unsplash.com/photo-1529692236671-f1f6cf9683ba?w=600&q=80",
    aliases: ["prot-beef", "Beef Chunk", "beef"],
  },
  {
    slug: "ponmo",
    name: "Ponmo",
    category: "Protein",
    itemKind: "PROTEIN",
    price: 500,
    prepTimeMinutes: 5,
    isCustomizable: false,
    sortOrder: 230,
    description: "Soft spiced cowhide (ponmo) simmered in spicy pepper sauce.",
    imageUrl: "https://images.unsplash.com/photo-1544025162-d76694265947?w=600&q=80",
    aliases: ["prot-ponmo", "Spiced Ponmo", "ponmo"],
  },
  {
    slug: "boiled-egg",
    name: "Boiled Egg",
    category: "Protein",
    itemKind: "PROTEIN",
    price: 500,
    prepTimeMinutes: 5,
    isCustomizable: false,
    sortOrder: 240,
    description: "Farm-fresh boiled egg.",
    imageUrl: "https://images.unsplash.com/photo-1582169296194-e4d644c48063?w=600&q=80",
    aliases: ["prot-egg", "boiled egg"],
  },

  // 5. Sides, Specialties, Drinks & Packaging
  {
    slug: "creamy-chicken-shawarma",
    name: "Creamy Chicken Shawarma",
    category: "Specialty",
    itemKind: "SPECIALTY",
    price: 2500,
    prepTimeMinutes: 15,
    isCustomizable: true,
    sortOrder: 250,
    description: "Loaded grilled chicken & beef sausage wrap with cabbage, creamy garlic mayo, and spice.",
    imageUrl: "https://images.unsplash.com/photo-1626700051175-6818013e1d4f?w=600&q=80",
    aliases: ["spec-shawarma", "Chicken Shawarma", "Shawarma", "creamy chicken shawarma"],
  },
  {
    slug: "fried-plantain-dodo",
    name: "Fried Plantain (Dodo)",
    category: "Side",
    itemKind: "SIDE",
    price: 500,
    prepTimeMinutes: 6,
    isCustomizable: false,
    sortOrder: 260,
    description: "Sweet golden caramelized ripe plantain slices.",
    imageUrl: "https://images.unsplash.com/photo-1528735602780-2552fd46c7af?w=600&q=80",
    aliases: ["side-dodo", "Fried Plantain", "Dodo", "fried plantain (dodo)"],
  },
  {
    slug: "coleslaw",
    name: "Coleslaw",
    category: "Side",
    itemKind: "SIDE",
    price: 500,
    prepTimeMinutes: 5,
    isCustomizable: false,
    sortOrder: 270,
    description: "Crisp chilled shredded cabbage & carrot salad in sweet cream dressing.",
    imageUrl: "https://images.unsplash.com/photo-1625938144755-652e08e359b7?w=600&q=80",
    aliases: ["side-coleslaw", "Creamy Coleslaw", "coleslaw"],
  },
  {
    slug: "chilled-zobo-special",
    name: "Chilled Zobo Special",
    category: "Drink",
    itemKind: "DRINK",
    price: 1000,
    prepTimeMinutes: 3,
    isCustomizable: false,
    sortOrder: 280,
    description: "Homemade hibiscus drink brewed with fresh pineapple, ginger, and cloves.",
    imageUrl: "https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?w=600&q=80",
    aliases: ["drink-zobo", "Zobo Drink", "Zobo", "chilled zobo special"],
  },
  {
    slug: "bottled-water",
    name: "Bottled Water",
    category: "Drink",
    itemKind: "DRINK",
    price: 300,
    prepTimeMinutes: 2,
    isCustomizable: false,
    sortOrder: 290,
    description: "Chilled 75cl spring table water.",
    imageUrl: "https://images.unsplash.com/photo-1548839140-29a749e1cf4d?w=600&q=80",
    aliases: ["drink-water", "Water", "bottled water"],
  },
  {
    slug: "thermal-takeaway-pack",
    name: "Thermal Takeaway Pack",
    category: "Packaging",
    itemKind: "PACK",
    price: 300,
    prepTimeMinutes: 2,
    isCustomizable: false,
    sortOrder: 300,
    description: "Insulated sealed microwave-safe takeaway food pack.",
    aliases: ["pack-takeaway", "Takeaway Pack", "thermal takeaway pack"],
  },
];

export const TAKEAWAY_PACK_SLUG = "thermal-takeaway-pack";
export const TAKEAWAY_PACK_FALLBACK_PRICE_NGN = 300;

