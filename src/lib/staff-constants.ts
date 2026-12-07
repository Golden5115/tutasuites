export interface ModuleDefinition {
  key: string
  label: string
  shortLabel: string
  description: string
  category: "operations" | "financial" | "admin"
}

export const SYSTEM_MODULES: ModuleDefinition[] = [
  {
    key: "RESERVATIONS",
    label: "Reservations & Bookings",
    shortLabel: "Reservations",
    description: "Create, view, check-in, and check-out guest room reservations.",
    category: "operations",
  },
  {
    key: "ROOMS",
    label: "Rooms Management",
    shortLabel: "Rooms",
    description: "Manage room inventory, maintenance statuses, and room pricing.",
    category: "operations",
  },
  {
    key: "CALENDAR",
    label: "Booking Calendar",
    shortLabel: "Calendar",
    description: "Visual room booking timeline and real-time occupancy scheduler.",
    category: "operations",
  },
  {
    key: "HOUSEKEEPING",
    label: "Housekeeping",
    shortLabel: "Housekeeping",
    description: "Room cleaning schedules, inspection checklists, and status tracking.",
    category: "operations",
  },
  {
    key: "LAUNDRY",
    label: "Laundry Services",
    shortLabel: "Laundry",
    description: "Guest and in-house laundry orders, pricing catalogs, and wash cycles.",
    category: "operations",
  },
  {
    key: "RESTAURANT",
    label: "Restaurant & Bar (POS)",
    shortLabel: "POS (Bar & Dining)",
    description: "Direct touch point-of-sale ordering, table tabs, and receipt printing.",
    category: "operations",
  },
  {
    key: "GRAB_AND_GO",
    label: "Tuta Grab & Go (Express Counter)",
    shortLabel: "Tuta Grab & Go",
    description: "Fast-casual restaurant counter POS for Tuta Grab & Go meals, takeaway packs, and portion pricing.",
    category: "operations",
  },
  {
    key: "EXPENSES",
    label: "Operating Expenses",
    shortLabel: "Expenses",
    description: "Log daily operational expenses (No access to company revenue or profit reports).",
    category: "financial",
  },
  {
    key: "FINANCE",
    label: "Finance & Analytics",
    shortLabel: "Finance & Analytics",
    description: "Full hotel revenue reports, profit & loss, charts, and financial statements.",
    category: "financial",
  },
  {
    key: "STAFF",
    label: "Staff Management",
    shortLabel: "Staff Accounts",
    description: "Manage staff team accounts, assign roles, credentials, and module permissions.",
    category: "admin",
  },
  {
    key: "SETTINGS",
    label: "Hotel Settings",
    shortLabel: "Settings",
    description: "Configure hotel contact information, VAT/taxes, service rates, and system preferences.",
    category: "admin",
  },
]

export const ROLE_DEFINITIONS = [
  {
    value: "FRONT_DESK",
    label: "Front Desk / Cashier",
    description: "Counter POS, check-ins, payment confirmation, and counter pickup handovers.",
    badgeClass: "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/20",
  },
  {
    value: "KITCHEN_STAFF",
    label: "Kitchen Staff",
    description: "Live kitchen queue management: accept/reject orders, start prep, mark ready, counter pickup.",
    badgeClass: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20",
  },
  {
    value: "DISPATCHER",
    label: "Dispatcher",
    description: "Payment transfer verification, rider assignment, and doorstep delivery dispatch tracking.",
    badgeClass: "bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border-cyan-500/20",
  },
  {
    value: "DELIVERY_RIDER",
    label: "Delivery Rider",
    description: "View assigned delivery orders and confirm en-route & doorstep delivery completion.",
    badgeClass: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20",
  },
  {
    value: "MANAGER",
    label: "Operations Manager",
    description: "Full Grab & Go operations, staff dispatch overrides, refunds, and financial analytics.",
    badgeClass: "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/20",
  },
  {
    value: "ADMIN",
    label: "Administrator",
    description: "Full system privileges across all modules, staff accounts, pricing catalog, and finances.",
    badgeClass: "bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/20",
  },
]
