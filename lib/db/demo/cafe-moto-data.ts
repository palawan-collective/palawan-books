/**
 * 100% Cafe Moto Hostel Bar & Restaurant — demo dataset (pure data, no DB).
 *
 * Everything in this file is either:
 *   • CLIENT-PROVIDED — business name, address, phones, hours, the menu items
 *     and room types/prices supplied for the demo build-out (Oct 2026), or
 *   • MOCK-FILL — invented for the demo where the client brief was silent
 *     (staff, suppliers, customers, costs, TINs, bank accounts, loans…).
 *
 * Mock-fill is labelled as such, in the data (`source: "mock"`, "MOCK" in
 * notes, @example.com emails, 010-prefixed TINs) so nobody mistakes demo
 * figures for the real books of the business. Replace every mock value with
 * the real one before this organization is used for live bookkeeping.
 *
 * Money: all amounts are integer centavos (₱1.00 = 100), like every other
 * money column in the schema. `P(360)` reads as ₱360.00.
 *
 * Prices are the prices a guest pays, i.e. VAT-INCLUSIVE at 12% for a
 * VAT-registered seller — the seeder carves the VAT out with
 * `computeLineAmounts(..., isTaxInclusive=true)`, never adds it on top.
 */

/** Convert pesos (may be fractional, e.g. P(12.5)) to integer centavos. */
export const P = (pesos: number): number => Math.round(pesos * 100);

// ---------------------------------------------------------------------------
// Login
// ---------------------------------------------------------------------------

/**
 * The demo login the client asked for.
 *
 * The app signs in by EMAIL, not username, so the requested username
 * "100%cafemoto" cannot be an email address. Per the client, the login
 * email is kept as short and plain as possible, and the password keeps
 * their "CafeMoto150XR!" inside a longer word so it clears every 8-character
 * minimum the product (and its sign-up form) enforces:
 *
 *     email:    cafemoto@demo.com
 *     password: CafeMoto150XR!
 *
 * DEMO ONLY. This password is published in the repo and in the demo guide.
 * Never seed it into a production database and change it before any real use.
 */
export const CAFE_MOTO_LOGIN = {
  requestedUsername: "100%cafemoto",
  email: "cafemoto@demo.com",
  password: "CafeMoto150XR!",
  displayName: "Palawan Collective Community — Owner (Demo)",
} as const;

/** The organization slug. URL-safe version of the trading name. */
export const CAFE_MOTO_SLUG = "100-cafe-moto";

// ---------------------------------------------------------------------------
// Business profile (client-provided, with mock-fill marked)
// ---------------------------------------------------------------------------

export const CAFE_MOTO_ORG = {
  // Mock trading name used for public testing (the client's real name is not
  // shown in the demo).
  name: "Palawan Collective Community",
  // MOCK-FILL: the name on a (mock) Certificate of Registration. A registered
  // name is usually the owner's/corporation's legal name trading as the
  // business — replace with the real 2303 name before live use.
  registeredName: "Palawan Collective Community (MOCK)",
  countryCode: "PH",
  country: "PH",
  defaultCurrency: "PHP",
  // PH business-type code from lib/data/business-types.ts. MOCK-FILL: the
  // brief does not state the legal form; sole proprietorship is the most
  // common form for a business of this size. Confirm with the client.
  businessType: "SOLE_PROPRIETORSHIP",
  legalEntityType: "sole_proprietor",
  industrySector: "Accommodation and food service activities — hostel, café, bar and restaurant",
  // Address, as provided: North National Highway, Brgy. Tiniguiban,
  // Puerto Princesa, Palawan 5300 (across Robinsons Mall, behind Petron).
  addressStreet: "North National Highway (across Robinsons Mall, behind Petron Gas Station)",
  addressBarangay: "Tiniguiban",
  addressCity: "Puerto Princesa",
  addressState: "Palawan",
  addressPostalCode: "5300",
  addressCountry: "Philippines",
  // Restaurant phone as provided; the hostel phone is in the demo guide.
  contactPhone: "+63 915 334 3901",
  // MOCK-FILL emails on a reserved example domain — demo mail never leaves.
  contactEmail: "hello@palawancollective.example.com",
  contactWebsite: "https://palawancollective.example.com",
  defaultPaymentTerms: "Payable on checkout unless otherwise agreed (corporate accounts: 15 days)",
  fiscalYearStartMonth: 1,
  // Pro mode shows the full bookkeeping surface — required to test every
  // part of the software. Simple mode can be toggled in Settings.
  uiMode: "Pro" as const,
  // ─── BIR identity — ALL MOCK ──────────────────────────────────────────────
  // The brief contains no TIN/RDO/PSIC. These invented values exist so the
  // BIR screens (invoice numbering, Sales/Purchase Books, 2550Q, archive)
  // can be tested end-to-end. They are NOT the business's real identifiers.
  tin: "010100100", // prints as 010-100-100-00000 — obviously round = mock
  branchCode: "00000",
  rdoCode: "075", // Revenue District Office for Palawan (the format used in lib/bir/format.ts)
  psicCode: "55102", // MOCK-FILL: PSIC for short-stay accommodation (hostel); confirm vs 2303
  taxType: "VAT" as const, // MOCK assumption: VAT-registered (see demo guide)
  birEnabled: true,
  // Points at a demo metadata file (a `document` row); no real 2303 was
  // supplied. Seeded verified=true so the BIR features can be exercised.
  bir2303Url: "demo/100-cafe-moto/bir-form-2303-MOCK.pdf",
  isBirVerified: true,
  businessRegistrationNumber: "MOCK-DTI-2024-00100",
  yearOpened: 2024,
} as const;

/** Extra facts from the brief that have no column — printed in the guide. */
export const CAFE_MOTO_FACTS = {
  restaurantPhone: "+63 915 334 3901",
  hostelPhone: "+63 906 477 8923",
  restaurantHours: "Daily 7:00 AM – 10:30 PM",
  breakfastHours: "7:00 AM – 10:00 AM (a la carte)",
  checkIn: "2:00 PM – 10:00 PM",
  checkOut: "before 11:00 AM",
  frontDesk: "24/7",
  roomCount: 8,
  depositPesos: 500,
  petsAllowed: false,
  landmark: "Across Robinsons Mall, behind Petron Gas Station, North National Highway, Brgy. Tiniguiban",
} as const;

// ---------------------------------------------------------------------------
// Demo user accounts (all MOCK people on @demo.com)
// ---------------------------------------------------------------------------

export interface DemoUserSeed {
  key: string;
  name: string;
  email: string;
  role: "owner" | "admin" | "member";
  /** Custom role name to assign, if any (see CAFE_MOTO_CUSTOM_ROLES). */
  customRole?: string;
  isSiteAdmin?: boolean;
  note: string;
}

/**
 * One login per seat that needs testing (owner, manager, bookkeeper,
 * front desk, read-only owner-partner). Every account shares the demo
 * password above so the tester only has to remember one — demo only.
 */
export const CAFE_MOTO_USERS: DemoUserSeed[] = [
  {
    key: "owner",
    name: CAFE_MOTO_LOGIN.displayName,
    email: CAFE_MOTO_LOGIN.email,
    role: "owner",
    isSiteAdmin: true,
    note: "The requested login. Full access to everything, incl. period lock and billing.",
  },
  {
    key: "manager",
    name: "Marco Villanueva (Demo GM)",
    email: "manager@demo.com",
    role: "admin",
    note: "General manager. Approves bills, expenses and payroll. Linked to an employee record for self-service.",
  },
  {
    key: "bookkeeper",
    name: "Ana Dela Peña (Demo Bookkeeper)",
    email: "bookkeeper@demo.com",
    role: "member",
    customRole: "Bookkeeper (Cafe Moto)",
    note: "Day-to-day bookkeeping without owner powers. Linked to an employee record.",
  },
  {
    key: "frontdesk",
    name: "Jenny Mercado (Demo Front Desk)",
    email: "frontdesk@demo.com",
    role: "member",
    customRole: "Front Desk (Cafe Moto)",
    note: "Front-desk supervisor: invoices, receipts, contacts — no payroll, no posting.",
  },
  {
    key: "viewer",
    name: "Rico Tan (Demo Partner, read-only)",
    email: "viewer@demo.com",
    role: "member",
    customRole: "Read-only",
    note: "Silent partner with view-only access, to test that mutating actions are refused.",
  },
  {
    key: "accountant",
    name: "Maria Clara Reyes, CPA (Demo External Accountant)",
    email: "accountant@demo.com",
    role: "member",
    customRole: "Advisor",
    note: "External accountant. Also granted advisor access (Settings → Advisors) for the advisor screens.",
  },
];

// ---------------------------------------------------------------------------
// Menu (sellable food & beverage items)
// ---------------------------------------------------------------------------

/** Where a line's revenue belongs in the Philippine hostel chart. */
export const REVENUE = {
  room: "4000",
  roomFees: "4010",
  restaurant: "4020",
  // Custom sub-account the seeder adds under 4020, to demo a non-system
  // account and coffee-margin reporting.
  coffee: "4021",
  bar: "4030",
  tours: "4040",
  transfers: "4050",
  laundry: "4060",
  merchandise: "4070",
  events: "4080",
  otherIncome: "4900",
} as const;

export interface MenuItemSeed {
  code: string;
  name: string;
  description: string;
  category: string;
  /** VAT-inclusive price the guest pays, centavos. */
  priceCents: number;
  /** Estimated recipe cost per serving, centavos (MOCK-FILL ~28–35% food cost). */
  costCents: number;
  revenueAccountCode: string;
  source: "client" | "mock";
  isActive?: boolean;
}

/**
 * Rows marked `client` are the items and prices from the brief. Rows marked
 * `mock` fill the categories the brief named without pricing ("Burgers —
 * price varies", etc.) with plausible Puerto Princesa 2026 prices.
 */
export const CAFE_MOTO_MENU: MenuItemSeed[] = [
  // ─── Appetizers (client-provided) ────────────────────────────────────────
  { code: "APP-NACHOS", name: "Nachos", description: "Crispy corn tortilla, beef, salsa and cheese", category: "Appetizers", priceCents: P(360), costCents: P(122), revenueAccountCode: REVENUE.restaurant, source: "client" },
  { code: "APP-FRIES", name: "Homestyle Fries", description: "350 grams homestyle fries and seasoning", category: "Appetizers", priceCents: P(280), costCents: P(78), revenueAccountCode: REVENUE.restaurant, source: "client" },
  { code: "APP-DIRTY-FRIES", name: "Dirty Fries", description: "Homestyle fries, beef, ragu sauce, mozzarella and cheddar cheese", category: "Appetizers", priceCents: P(370), costCents: P(126), revenueAccountCode: REVENUE.restaurant, source: "client" },
  { code: "APP-ONION-RINGS", name: "Onion Rings", description: "Thick cut white onion, crumb-breaded rings, served with tomato ketchup", category: "Appetizers", priceCents: P(280), costCents: P(84), revenueAccountCode: REVENUE.restaurant, source: "client" },
  { code: "APP-CHIX-FINGERS", name: "Chicken Fingers", description: "Breaded chicken, homestyle fries & signature dip", category: "Appetizers", priceCents: P(340), costCents: P(112), revenueAccountCode: REVENUE.restaurant, source: "client" },
  { code: "APP-BIRRIA-TACOS", name: "Birria Soft Tacos", description: "Stewed beef meat in a tortilla, served with broth for dipping", category: "Appetizers", priceCents: P(320), costCents: P(118), revenueAccountCode: REVENUE.restaurant, source: "client" },
  // ─── Mains (client specialties + mock-fill) ──────────────────────────────
  { code: "MAIN-RENDANG", name: "Beef Rendang", description: "A fragrant, slow-cooked beef dish (specialty), served with rice", category: "Mains", priceCents: P(380), costCents: P(141), revenueAccountCode: REVENUE.restaurant, source: "client" },
  { code: "MAIN-WINGS", name: "Sriracha Chicken Wings", description: "Flavorful chicken wings (specialty)", category: "Mains", priceCents: P(350), costCents: P(116), revenueAccountCode: REVENUE.restaurant, source: "client" },
  { code: "MAIN-ADOBO", name: "Chicken Adobo Rice Meal", description: "Classic chicken adobo, garlic rice, salted egg (mock-fill)", category: "Mains", priceCents: P(290), costCents: P(93), revenueAccountCode: REVENUE.restaurant, source: "mock" },
  { code: "MAIN-SISIG", name: "Sizzling Pork Sisig", description: "Sizzling chopped pork, calamansi, chilli, egg, rice (mock-fill)", category: "Mains", priceCents: P(340), costCents: P(109), revenueAccountCode: REVENUE.restaurant, source: "mock" },
  { code: "MAIN-GRILLED-TUNA", name: "Grilled Tuna Belly", description: "Palawan yellowfin tuna belly, soy-calamansi, rice (mock-fill)", category: "Mains", priceCents: P(420), costCents: P(160), revenueAccountCode: REVENUE.restaurant, source: "mock" },
  { code: "MAIN-THAI-CURRY", name: "Thai Green Curry (Chicken)", description: "Green curry, coconut milk, Thai basil, jasmine rice (mock-fill)", category: "Mains", priceCents: P(360), costCents: P(119), revenueAccountCode: REVENUE.restaurant, source: "mock" },
  // ─── Burgers (brief: variety, "best burgers in town" — mock-fill) ───────
  { code: "BURG-CLASSIC", name: "Moto Classic Burger", description: "Beef patty, cheddar, house sauce, homestyle fries (mock-fill)", category: "Burgers", priceCents: P(320), costCents: P(112), revenueAccountCode: REVENUE.restaurant, source: "mock" },
  { code: "BURG-DOUBLE", name: "Double Smash Burger", description: "Two smashed beef patties, double cheese, pickles, fries (mock-fill)", category: "Burgers", priceCents: P(430), costCents: P(155), revenueAccountCode: REVENUE.restaurant, source: "mock" },
  { code: "BURG-BBQ-BACON", name: "BBQ Bacon Burger", description: "Beef patty, bacon, onion rings, BBQ sauce, fries (mock-fill)", category: "Burgers", priceCents: P(390), costCents: P(140), revenueAccountCode: REVENUE.restaurant, source: "mock" },
  { code: "BURG-CHICKEN", name: "Crispy Chicken Burger", description: "Fried chicken thigh, slaw, honey mustard, fries (mock-fill)", category: "Burgers", priceCents: P(300), costCents: P(99), revenueAccountCode: REVENUE.restaurant, source: "mock" },
  // ─── Pizza & Pasta (brief: variety — one client price, rest mock-fill) ──
  { code: "PASTA-NEGRA", name: "Seafood Pasta Negra", description: "Rich seafood pasta in squid ink sauce", category: "Pizza & Pasta", priceCents: P(345), costCents: P(131), revenueAccountCode: REVENUE.restaurant, source: "client" },
  { code: "PASTA-AGLIO", name: "Shrimp Aglio e Olio", description: "Garlic, chilli, olive oil, Palawan shrimp (mock-fill)", category: "Pizza & Pasta", priceCents: P(330), costCents: P(112), revenueAccountCode: REVENUE.restaurant, source: "mock" },
  { code: "PASTA-BOLOGNESE", name: "Beef Bolognese", description: "Slow beef ragu, parmesan (mock-fill)", category: "Pizza & Pasta", priceCents: P(310), costCents: P(102), revenueAccountCode: REVENUE.restaurant, source: "mock" },
  { code: "PIZZA-MARGHERITA", name: "Margherita Pizza (10in)", description: "Tomato, mozzarella, basil (mock-fill)", category: "Pizza & Pasta", priceCents: P(390), costCents: P(117), revenueAccountCode: REVENUE.restaurant, source: "mock" },
  { code: "PIZZA-PEPPERONI", name: "Pepperoni Pizza (10in)", description: "Pepperoni, mozzarella, tomato base (mock-fill)", category: "Pizza & Pasta", priceCents: P(490), costCents: P(162), revenueAccountCode: REVENUE.restaurant, source: "mock" },
  { code: "PIZZA-SEAFOOD", name: "Palawan Seafood Pizza (10in)", description: "Shrimp, squid, tuna flakes, mozzarella (mock-fill)", category: "Pizza & Pasta", priceCents: P(580), costCents: P(209), revenueAccountCode: REVENUE.restaurant, source: "mock" },
  // ─── Banh Mi (client: five fillings, ₱185–220) ───────────────────────────
  { code: "BM-BEEF", name: "Banh Mi — Beef", description: "Vietnamese sandwich, beef", category: "Sandwiches", priceCents: P(220), costCents: P(77), revenueAccountCode: REVENUE.restaurant, source: "client" },
  { code: "BM-CHORIZO", name: "Banh Mi — Smoked Chorizo", description: "Vietnamese sandwich, smoked chorizo", category: "Sandwiches", priceCents: P(210), costCents: P(71), revenueAccountCode: REVENUE.restaurant, source: "client" },
  { code: "BM-CHICKEN-LG", name: "Banh Mi — Chicken Lemongrass", description: "Vietnamese sandwich, chicken lemongrass", category: "Sandwiches", priceCents: P(200), costCents: P(64), revenueAccountCode: REVENUE.restaurant, source: "client" },
  { code: "BM-PORK-HOISIN", name: "Banh Mi — Pork Hoisin", description: "Vietnamese sandwich, pork hoisin", category: "Sandwiches", priceCents: P(200), costCents: P(66), revenueAccountCode: REVENUE.restaurant, source: "client" },
  { code: "BM-TOFU-EGG", name: "Banh Mi — Tofu & Egg", description: "Vietnamese sandwich, tofu & egg (vegetarian)", category: "Sandwiches", priceCents: P(185), costCents: P(52), revenueAccountCode: REVENUE.restaurant, source: "client" },
  { code: "SAND-CLUB", name: "Moto Club Sandwich", description: "Triple-deck chicken, egg, bacon, fries (mock-fill)", category: "Sandwiches", priceCents: P(280), costCents: P(92), revenueAccountCode: REVENUE.restaurant, source: "mock" },
  // ─── Breakfast 7:00–10:00 AM a la carte (brief) — mock-fill prices ──────
  { code: "BF-SILOG-TAPA", name: "Tapsilog", description: "Beef tapa, garlic rice, fried egg (mock-fill)", category: "Breakfast", priceCents: P(240), costCents: P(79), revenueAccountCode: REVENUE.restaurant, source: "mock" },
  { code: "BF-SILOG-BANGUS", name: "Bangsilog", description: "Daing na bangus, garlic rice, fried egg (mock-fill)", category: "Breakfast", priceCents: P(230), costCents: P(74), revenueAccountCode: REVENUE.restaurant, source: "mock" },
  { code: "BF-PANCAKES", name: "Banana Pancakes", description: "Banana pancakes, honey, butter — backpacker staple (mock-fill)", category: "Breakfast", priceCents: P(210), costCents: P(55), revenueAccountCode: REVENUE.restaurant, source: "mock" },
  { code: "BF-OMELETTE", name: "Loaded Omelette & Toast", description: "Three-egg omelette, vegetables, cheese, toast (mock-fill)", category: "Breakfast", priceCents: P(220), costCents: P(62), revenueAccountCode: REVENUE.restaurant, source: "mock" },
  { code: "BF-FRUIT-BOWL", name: "Tropical Fruit & Yogurt Bowl", description: "Seasonal Palawan fruit, yogurt, granola (mock-fill)", category: "Breakfast", priceCents: P(250), costCents: P(83), revenueAccountCode: REVENUE.restaurant, source: "mock" },
  // ─── Coffee (brief: specialty & Vietnamese coffee highlighted) ──────────
  { code: "COF-ESPRESSO", name: "Espresso", description: "Double shot, locally roasted beans (mock-fill)", category: "Coffee", priceCents: P(90), costCents: P(22), revenueAccountCode: REVENUE.coffee, source: "mock" },
  { code: "COF-AMERICANO", name: "Americano (Hot/Iced)", description: "Double espresso lengthened with water (mock-fill)", category: "Coffee", priceCents: P(110), costCents: P(24), revenueAccountCode: REVENUE.coffee, source: "mock" },
  { code: "COF-LATTE", name: "Café Latte", description: "Espresso with steamed milk (mock-fill)", category: "Coffee", priceCents: P(140), costCents: P(36), revenueAccountCode: REVENUE.coffee, source: "mock" },
  { code: "COF-CAPPUCCINO", name: "Cappuccino", description: "Espresso, steamed milk, foam (mock-fill)", category: "Coffee", priceCents: P(140), costCents: P(36), revenueAccountCode: REVENUE.coffee, source: "mock" },
  { code: "COF-VIET-HOT", name: "Vietnamese Coffee (Hot)", description: "Phin-drip robusta with condensed milk — house highlight", category: "Coffee", priceCents: P(130), costCents: P(31), revenueAccountCode: REVENUE.coffee, source: "client" },
  { code: "COF-VIET-ICED", name: "Vietnamese Iced Coffee", description: "Phin-drip robusta, condensed milk, over ice — house highlight", category: "Coffee", priceCents: P(150), costCents: P(35), revenueAccountCode: REVENUE.coffee, source: "client" },
  { code: "COF-SALTED", name: "Sea Salt Latte", description: "Iced latte with sea-salt cream (mock-fill)", category: "Coffee", priceCents: P(170), costCents: P(44), revenueAccountCode: REVENUE.coffee, source: "mock" },
  // ─── Smoothies / Juices (brief: all-natural; strawberry notable) ────────
  { code: "SMO-STRAWBERRY", name: "Strawberry Shake", description: "All-natural strawberry shake (notable item)", category: "Smoothies & Juices", priceCents: P(190), costCents: P(63), revenueAccountCode: REVENUE.restaurant, source: "client" },
  { code: "SMO-MANGO", name: "Palawan Mango Smoothie", description: "Fresh mango, yogurt, honey (mock-fill)", category: "Smoothies & Juices", priceCents: P(180), costCents: P(54), revenueAccountCode: REVENUE.restaurant, source: "mock" },
  { code: "SMO-BANANA-PB", name: "Banana Peanut Butter Smoothie", description: "Banana, peanut butter, milk, oats (mock-fill)", category: "Smoothies & Juices", priceCents: P(190), costCents: P(57), revenueAccountCode: REVENUE.restaurant, source: "mock" },
  { code: "JUI-CALAMANSI", name: "Fresh Calamansi Juice", description: "Hand-pressed calamansi, lightly sweetened (mock-fill)", category: "Smoothies & Juices", priceCents: P(110), costCents: P(28), revenueAccountCode: REVENUE.restaurant, source: "mock" },
  { code: "JUI-BUKO", name: "Fresh Buko Juice", description: "Young coconut water with buko strips (mock-fill)", category: "Smoothies & Juices", priceCents: P(120), costCents: P(42), revenueAccountCode: REVENUE.restaurant, source: "mock" },
  { code: "DRK-WATER-500", name: "Bottled Water 500ml", description: "Purified bottled water (mock-fill)", category: "Smoothies & Juices", priceCents: P(40), costCents: P(14), revenueAccountCode: REVENUE.restaurant, source: "mock" },
  { code: "DRK-SODA", name: "Soft Drink in Can", description: "Assorted sodas in can (mock-fill)", category: "Smoothies & Juices", priceCents: P(70), costCents: P(33), revenueAccountCode: REVENUE.restaurant, source: "mock" },
  // ─── Bar (brief: full bar — mock-fill prices) ────────────────────────────
  { code: "BAR-BEER-LOCAL", name: "Local Beer (San Miguel Pale Pilsen)", description: "320ml bottle, served ice-cold (mock-fill)", category: "Bar", priceCents: P(95), costCents: P(48), revenueAccountCode: REVENUE.bar, source: "mock" },
  { code: "BAR-BEER-LIGHT", name: "Local Beer Light", description: "330ml bottle (mock-fill)", category: "Bar", priceCents: P(100), costCents: P(50), revenueAccountCode: REVENUE.bar, source: "mock" },
  { code: "BAR-BUCKET", name: "Beer Bucket (6 bottles)", description: "Bucket of six local beers on ice (mock-fill)", category: "Bar", priceCents: P(520), costCents: P(288), revenueAccountCode: REVENUE.bar, source: "mock" },
  { code: "BAR-MOJITO", name: "Classic Mojito", description: "White rum, mint, lime, soda (mock-fill)", category: "Bar", priceCents: P(240), costCents: P(67), revenueAccountCode: REVENUE.bar, source: "mock" },
  { code: "BAR-MARGARITA", name: "Calamansi Margarita", description: "Tequila, calamansi, triple sec, salted rim (mock-fill)", category: "Bar", priceCents: P(280), costCents: P(84), revenueAccountCode: REVENUE.bar, source: "mock" },
  { code: "BAR-RUM-COKE", name: "Palawan Rum & Coke", description: "Local dark rum, cola, calamansi (mock-fill)", category: "Bar", priceCents: P(180), costCents: P(54), revenueAccountCode: REVENUE.bar, source: "mock" },
  { code: "BAR-GIN-TONIC", name: "Gin & Tonic", description: "Gin, tonic, cucumber (mock-fill)", category: "Bar", priceCents: P(230), costCents: P(69), revenueAccountCode: REVENUE.bar, source: "mock" },
  { code: "BAR-SHOT", name: "House Shot", description: "House spirit shot of the day (mock-fill)", category: "Bar", priceCents: P(120), costCents: P(38), revenueAccountCode: REVENUE.bar, source: "mock" },
  // ─── Desserts & extras (mock-fill) ───────────────────────────────────────
  { code: "DES-HALO", name: "Halo-Halo Special", description: "Shaved ice, ube, leche flan, beans, jackfruit (mock-fill)", category: "Desserts", priceCents: P(170), costCents: P(60), revenueAccountCode: REVENUE.restaurant, source: "mock" },
  { code: "DES-TURON", name: "Turon with Ice Cream", description: "Caramelised banana spring rolls, vanilla ice cream (mock-fill)", category: "Desserts", priceCents: P(150), costCents: P(45), revenueAccountCode: REVENUE.restaurant, source: "mock" },
  { code: "EXT-RICE", name: "Extra Rice", description: "One cup steamed rice (mock-fill)", category: "Extras", priceCents: P(40), costCents: P(12), revenueAccountCode: REVENUE.restaurant, source: "mock" },
  { code: "EXT-GARLIC-RICE", name: "Extra Garlic Rice", description: "One cup garlic fried rice (mock-fill)", category: "Extras", priceCents: P(50), costCents: P(15), revenueAccountCode: REVENUE.restaurant, source: "mock" },
  { code: "EXT-EGG", name: "Extra Fried Egg", description: "One egg, any style (mock-fill)", category: "Extras", priceCents: P(35), costCents: P(13), revenueAccountCode: REVENUE.restaurant, source: "mock" },
  { code: "EXT-OLD-MENU-SOU", name: "Soup of the Day (discontinued)", description: "Removed from the menu — kept inactive so the tester can see an inactive item (mock-fill)", category: "Extras", priceCents: P(160), costCents: P(48), revenueAccountCode: REVENUE.restaurant, source: "mock", isActive: false },
];

// ---------------------------------------------------------------------------
// Hostel rooms / beds (client-provided types; one indicative rate chosen
// inside each provided range)
// ---------------------------------------------------------------------------

export interface RoomTypeSeed {
  code: string;
  name: string;
  /** Short label for invoice lines. */
  label: string;
  beds: number;
  /** Room(s) of this type in the 8-room property (mock-fill allocation). */
  rooms: number;
  amenities: string;
  /** VAT-inclusive ₱ per bed per night, centavos. */
  priceCents: number;
  /** The price range stated in the brief, kept for the demo guide. */
  briefRange: string;
}

/**
 * The brief lists six dorm types totalling 36 beds and separately states
 * "8 rooms". The seeder models the six sellable bed-night types below and
 * records the eight physical rooms as fixed assets / in the guide, so both
 * numbers are visible and the discrepancy is documented rather than hidden.
 */
export const CAFE_MOTO_ROOMS: RoomTypeSeed[] = [
  { code: "BED-10MIX", name: "10-Bed Mixed Dorm — 1 Bunk Bed / Night", label: "10-bed mixed dorm bed-night", beds: 10, rooms: 1, amenities: "AC, free Wi-Fi, shared bathroom", priceCents: P(650), briefRange: "₱500–900" },
  { code: "BED-10FEM", name: "10-Bed Female Dorm — 1 Bunk Bed / Night", label: "10-bed female dorm bed-night", beds: 10, rooms: 1, amenities: "AC, free Wi-Fi, shared bathroom", priceCents: P(600), briefRange: "₱500–700" },
  { code: "BED-06FEM", name: "6-Bed Female Dorm (Ensuite) — 1 Bunk Bed / Night", label: "6-bed female dorm (ensuite) bed-night", beds: 6, rooms: 2, amenities: "AC, free Wi-Fi, private (ensuite) bathroom", priceCents: P(950), briefRange: "₱700–1,500" },
  { code: "BED-04MIX", name: "4-Bed Mixed Dorm — 1 Bunk Bed / Night", label: "4-bed mixed dorm bed-night", beds: 4, rooms: 2, amenities: "AC, free Wi-Fi, shared bathroom (≈269 ft²)", priceCents: P(1200), briefRange: "₱1,200+" },
  { code: "BED-03FEM", name: "3-Bed Female Dorm — 1 Bunk Bed / Night", label: "3-bed female dorm bed-night", beds: 3, rooms: 1, amenities: "AC, free Wi-Fi, shared bathroom (≈430 ft²)", priceCents: P(950), briefRange: "₱700–1,300" },
  { code: "BED-03MIX", name: "3-Bed Mixed Dorm — 1 Bunk Bed / Night", label: "3-bed mixed dorm bed-night", beds: 3, rooms: 1, amenities: "AC, free Wi-Fi, shared bathroom (≈430 ft²)", priceCents: P(950), briefRange: "₱700–1,300" },
];

/** Total sellable beds across the six dorm types (36). */
export const CAFE_MOTO_TOTAL_BEDS = CAFE_MOTO_ROOMS.reduce((s, r) => s + r.beds, 0);

// ---------------------------------------------------------------------------
// Other sellable services (hostel extras, tours, transfers, merchandise)
// ---------------------------------------------------------------------------

export interface ServiceItemSeed {
  code: string;
  name: string;
  description: string;
  category: string;
  priceCents: number;
  costCents: number;
  revenueAccountCode: string;
  unit: string;
}

export const CAFE_MOTO_SERVICES: ServiceItemSeed[] = [
  { code: "SVC-LATE-COUT", name: "Late Check-Out Fee", description: "Check-out after 11:00 AM, per bed (mock-fill)", category: "Hostel Services", priceCents: P(300), costCents: P(0), revenueAccountCode: REVENUE.roomFees, unit: "per bed" },
  { code: "SVC-EARLY-CIN", name: "Early Check-In Fee", description: "Check-in before 2:00 PM when the bed is ready, per bed (mock-fill)", category: "Hostel Services", priceCents: P(300), costCents: P(0), revenueAccountCode: REVENUE.roomFees, unit: "per bed" },
  { code: "SVC-TOWEL", name: "Towel Rental", description: "Bath towel rental per stay (mock-fill)", category: "Hostel Services", priceCents: P(50), costCents: P(8), revenueAccountCode: REVENUE.roomFees, unit: "per stay" },
  { code: "SVC-LOCKER", name: "Padlock Rental", description: "Locker padlock rental per stay (mock-fill)", category: "Hostel Services", priceCents: P(50), costCents: P(5), revenueAccountCode: REVENUE.roomFees, unit: "per stay" },
  { code: "SVC-LAUNDRY-KG", name: "Laundry Service (per kg)", description: "Wash-dry-fold, same-day when dropped before 9 AM (mock-fill)", category: "Hostel Services", priceCents: P(80), costCents: P(45), revenueAccountCode: REVENUE.laundry, unit: "kg" },
  { code: "SVC-DEPOSIT-LOSS", name: "Key/Card Loss Fee", description: "Lost key card replacement, charged against the ₱500 cash deposit (mock-fill)", category: "Hostel Services", priceCents: P(250), costCents: P(60), revenueAccountCode: REVENUE.roomFees, unit: "per card" },
  { code: "TOUR-UG-RIVER", name: "Underground River Day Tour", description: "Puerto Princesa Subterranean River tour incl. transfers & lunch, per person — resold for a partner operator (mock-fill)", category: "Tours & Transfers", priceCents: P(2500), costCents: P(2050), revenueAccountCode: REVENUE.tours, unit: "per person" },
  { code: "TOUR-HONDA-BAY", name: "Honda Bay Island Hopping", description: "Honda Bay island hopping incl. lunch, per person (mock-fill)", category: "Tours & Transfers", priceCents: P(1800), costCents: P(1450), revenueAccountCode: REVENUE.tours, unit: "per person" },
  { code: "TOUR-CITY", name: "Puerto Princesa City Tour", description: "Half-day city tour, per person (mock-fill)", category: "Tours & Transfers", priceCents: P(700), costCents: P(520), revenueAccountCode: REVENUE.tours, unit: "per person" },
  { code: "TOUR-FIREFLY", name: "Firefly Watching (Iwahig)", description: "Evening firefly river cruise, per person (mock-fill)", category: "Tours & Transfers", priceCents: P(1100), costCents: P(880), revenueAccountCode: REVENUE.tours, unit: "per person" },
  { code: "TRF-AIRPORT", name: "Airport Transfer (per person, shared van)", description: "Hostel ↔ Puerto Princesa Airport (mock-fill)", category: "Tours & Transfers", priceCents: P(300), costCents: P(180), revenueAccountCode: REVENUE.transfers, unit: "per person" },
  { code: "TRF-ELNIDO", name: "Shared Van to El Nido (per seat)", description: "Booked through a partner van operator (mock-fill)", category: "Tours & Transfers", priceCents: P(800), costCents: P(650), revenueAccountCode: REVENUE.transfers, unit: "per seat" },
  { code: "TRF-MOTOR-RENT", name: "Motorbike Rental Referral (per day)", description: "Partner motorbike rental booked at the front desk — the 'Moto' in Cafe Moto (mock-fill)", category: "Tours & Transfers", priceCents: P(500), costCents: P(400), revenueAccountCode: REVENUE.otherIncome, unit: "per day" },
  { code: "EVT-VENUE-HALF", name: "Function Area Rental (half day)", description: "Café garden/function area, 4 hours, up to 40 guests (mock-fill)", category: "Events", priceCents: P(8000), costCents: P(1200), revenueAccountCode: REVENUE.events, unit: "per booking" },
  { code: "EVT-CATER-HEAD", name: "Event Catering (per head)", description: "Buffet catering per guest, minimum 20 heads (mock-fill)", category: "Events", priceCents: P(550), costCents: P(248), revenueAccountCode: REVENUE.events, unit: "per head" },
  { code: "MERCH-TEE", name: "Cafe Moto T-Shirt", description: "Branded souvenir t-shirt (mock-fill)", category: "Merchandise", priceCents: P(450), costCents: P(220), revenueAccountCode: REVENUE.merchandise, unit: "piece" },
  { code: "MERCH-MUG", name: "Cafe Moto Enamel Mug", description: "Branded enamel camp mug (mock-fill)", category: "Merchandise", priceCents: P(250), costCents: P(120), revenueAccountCode: REVENUE.merchandise, unit: "piece" },
  { code: "MERCH-STICKER", name: "Cafe Moto Sticker Pack", description: "Set of 3 waterproof stickers (mock-fill)", category: "Merchandise", priceCents: P(80), costCents: P(25), revenueAccountCode: REVENUE.merchandise, unit: "pack" },
  { code: "MERCH-BEANS-250", name: "House Coffee Beans 250g", description: "Retail bag of the house roast (mock-fill)", category: "Merchandise", priceCents: P(380), costCents: P(210), revenueAccountCode: REVENUE.merchandise, unit: "bag" },
];

// ---------------------------------------------------------------------------
// Stock / ingredients (what the kitchen and bar actually hold)
// ---------------------------------------------------------------------------

export interface StockItemSeed {
  code: string;
  name: string;
  description: string;
  /** Matches an inventory category seeded by the seeder. */
  category: string;
  unit: string;
  /** Purchase cost per unit, centavos (mock-fill market prices). */
  purchasePriceCents: number;
  /** Opening quantity on hand (whole units). */
  openingQty: number;
  reorderPoint: number;
  /** Key of the preferred supplier in CAFE_MOTO_SUPPLIERS. */
  supplierKey: string;
  /** Warehouse the opening stock sits in: WH-KITCHEN | WH-BAR | WH-HOSTEL. */
  warehouseCode: string;
  costMethod?: "average" | "fifo";
  tracking?: "none" | "lot" | "serial" | "batch";
  /** Deliberately below the reorder point, so the low-stock screens light up. */
  lowStock?: boolean;
  isActive?: boolean;
}

export const CAFE_MOTO_STOCK: StockItemSeed[] = [
  // Kitchen — dry & fresh
  { code: "STK-RICE-25KG", name: "Rice — Dinorado (25kg sack)", description: "Premium local rice, 25kg sack (mock-fill)", category: "Dry Goods", unit: "sack", purchasePriceCents: P(1450), openingQty: 14, reorderPoint: 6, supplierKey: "public-market", warehouseCode: "WH-KITCHEN" },
  { code: "STK-FLOUR-AP", name: "All-Purpose Flour (kg)", description: "For pizza dough and breading (mock-fill)", category: "Dry Goods", unit: "kg", purchasePriceCents: P(58), openingQty: 60, reorderPoint: 20, supplierKey: "supermarket", warehouseCode: "WH-KITCHEN" },
  { code: "STK-PASTA-SPAG", name: "Spaghetti Pasta (kg)", description: "Dry spaghetti (mock-fill)", category: "Dry Goods", unit: "kg", purchasePriceCents: P(105), openingQty: 45, reorderPoint: 15, supplierKey: "supermarket", warehouseCode: "WH-KITCHEN" },
  { code: "STK-PASTA-SQUIDINK", name: "Squid-Ink Pasta (500g pack)", description: "For Seafood Pasta Negra (mock-fill)", category: "Dry Goods", unit: "pack", purchasePriceCents: P(165), openingQty: 4, reorderPoint: 10, supplierKey: "supermarket", warehouseCode: "WH-KITCHEN", lowStock: true },
  { code: "STK-TORTILLA-CORN", name: "Corn Tortillas (pack of 12)", description: "For nachos and birria tacos (mock-fill)", category: "Dry Goods", unit: "pack", purchasePriceCents: P(95), openingQty: 40, reorderPoint: 12, supplierKey: "supermarket", warehouseCode: "WH-KITCHEN" },
  { code: "STK-BAGUETTE", name: "Banh Mi Baguette (piece)", description: "Delivered fresh, par-baked stock (mock-fill)", category: "Bakery", unit: "piece", purchasePriceCents: P(18), openingQty: 120, reorderPoint: 40, supplierKey: "bakery", warehouseCode: "WH-KITCHEN", tracking: "lot" },
  { code: "STK-BURGER-BUN", name: "Burger Buns (pack of 6)", description: "Brioche-style buns (mock-fill)", category: "Bakery", unit: "pack", purchasePriceCents: P(72), openingQty: 36, reorderPoint: 12, supplierKey: "bakery", warehouseCode: "WH-KITCHEN" },
  { code: "STK-BEEF-CHUCK", name: "Beef Chuck (kg)", description: "For rendang, burgers, birria (mock-fill)", category: "Meat & Seafood", unit: "kg", purchasePriceCents: P(420), openingQty: 55, reorderPoint: 20, supplierKey: "meat-supplier", warehouseCode: "WH-KITCHEN", tracking: "lot" },
  { code: "STK-CHICKEN-WHOLE", name: "Whole Chicken (kg)", description: "Fresh dressed chicken (mock-fill)", category: "Meat & Seafood", unit: "kg", purchasePriceCents: P(210), openingQty: 70, reorderPoint: 25, supplierKey: "meat-supplier", warehouseCode: "WH-KITCHEN", tracking: "lot" },
  { code: "STK-PORK-BELLY", name: "Pork Belly / Liempo (kg)", description: "For sisig and grilling (mock-fill)", category: "Meat & Seafood", unit: "kg", purchasePriceCents: P(340), openingQty: 40, reorderPoint: 15, supplierKey: "meat-supplier", warehouseCode: "WH-KITCHEN" },
  { code: "STK-TUNA-BELLY", name: "Yellowfin Tuna Belly (kg)", description: "Palawan catch, market price varies (mock-fill)", category: "Meat & Seafood", unit: "kg", purchasePriceCents: P(480), openingQty: 18, reorderPoint: 8, supplierKey: "seafood-supplier", warehouseCode: "WH-KITCHEN", tracking: "lot" },
  { code: "STK-SHRIMP", name: "Shrimp — Suahe (kg)", description: "For pasta and pizza (mock-fill)", category: "Meat & Seafood", unit: "kg", purchasePriceCents: P(520), openingQty: 3, reorderPoint: 8, supplierKey: "seafood-supplier", warehouseCode: "WH-KITCHEN", lowStock: true },
  { code: "STK-SQUID", name: "Squid (kg)", description: "Fresh squid (mock-fill)", category: "Meat & Seafood", unit: "kg", purchasePriceCents: P(360), openingQty: 15, reorderPoint: 6, supplierKey: "seafood-supplier", warehouseCode: "WH-KITCHEN" },
  { code: "STK-EGGS-TRAY", name: "Eggs (tray of 30)", description: "Large eggs by the tray (mock-fill)", category: "Dairy & Eggs", unit: "tray", purchasePriceCents: P(255), openingQty: 22, reorderPoint: 8, supplierKey: "public-market", warehouseCode: "WH-KITCHEN" },
  { code: "STK-MILK-FRESH", name: "Fresh Milk (litre)", description: "For coffee and cooking (mock-fill)", category: "Dairy & Eggs", unit: "litre", purchasePriceCents: P(95), openingQty: 48, reorderPoint: 20, supplierKey: "supermarket", warehouseCode: "WH-KITCHEN", tracking: "lot" },
  { code: "STK-CONDENSED", name: "Condensed Milk (can 380g)", description: "For Vietnamese coffee (mock-fill)", category: "Dairy & Eggs", unit: "can", purchasePriceCents: P(62), openingQty: 72, reorderPoint: 24, supplierKey: "supermarket", warehouseCode: "WH-KITCHEN" },
  { code: "STK-MOZZARELLA", name: "Mozzarella Cheese (kg)", description: "Shredded mozzarella, frozen (mock-fill)", category: "Dairy & Eggs", unit: "kg", purchasePriceCents: P(460), openingQty: 16, reorderPoint: 6, supplierKey: "supermarket", warehouseCode: "WH-KITCHEN" },
  { code: "STK-CHEDDAR", name: "Cheddar Slices (pack 24)", description: "Burger cheese slices (mock-fill)", category: "Dairy & Eggs", unit: "pack", purchasePriceCents: P(145), openingQty: 20, reorderPoint: 8, supplierKey: "supermarket", warehouseCode: "WH-KITCHEN" },
  { code: "STK-POTATO", name: "Potatoes (kg)", description: "For homestyle fries (mock-fill)", category: "Produce", unit: "kg", purchasePriceCents: P(95), openingQty: 90, reorderPoint: 30, supplierKey: "public-market", warehouseCode: "WH-KITCHEN" },
  { code: "STK-ONION-WHITE", name: "White Onions (kg)", description: "For onion rings and cooking (mock-fill)", category: "Produce", unit: "kg", purchasePriceCents: P(120), openingQty: 35, reorderPoint: 12, supplierKey: "public-market", warehouseCode: "WH-KITCHEN" },
  { code: "STK-CALAMANSI", name: "Calamansi (kg)", description: "Juice, margaritas, sawsawan (mock-fill)", category: "Produce", unit: "kg", purchasePriceCents: P(80), openingQty: 25, reorderPoint: 10, supplierKey: "public-market", warehouseCode: "WH-KITCHEN" },
  { code: "STK-MANGO", name: "Ripe Mango — Carabao (kg)", description: "For smoothies, seasonal (mock-fill)", category: "Produce", unit: "kg", purchasePriceCents: P(160), openingQty: 20, reorderPoint: 8, supplierKey: "public-market", warehouseCode: "WH-KITCHEN" },
  { code: "STK-COOKING-OIL", name: "Cooking Oil (litre)", description: "Palm/vegetable oil for frying (mock-fill)", category: "Dry Goods", unit: "litre", purchasePriceCents: P(78), openingQty: 80, reorderPoint: 30, supplierKey: "supermarket", warehouseCode: "WH-KITCHEN" },
  { code: "STK-SUGAR", name: "Refined Sugar (kg)", description: "For drinks and desserts (mock-fill)", category: "Dry Goods", unit: "kg", purchasePriceCents: P(72), openingQty: 50, reorderPoint: 20, supplierKey: "supermarket", warehouseCode: "WH-KITCHEN" },
  { code: "STK-COFFEE-BEANS", name: "Coffee Beans — House Blend (kg)", description: "Locally roasted, FIFO by roast batch (mock-fill)", category: "Coffee & Tea", unit: "kg", purchasePriceCents: P(650), openingQty: 26, reorderPoint: 10, supplierKey: "coffee-roaster", warehouseCode: "WH-KITCHEN", costMethod: "fifo", tracking: "lot" },
  { code: "STK-COFFEE-ROBUSTA", name: "Coffee Beans — Vietnamese Robusta (kg)", description: "For phin-drip Vietnamese coffee (mock-fill)", category: "Coffee & Tea", unit: "kg", purchasePriceCents: P(540), openingQty: 18, reorderPoint: 8, supplierKey: "coffee-roaster", warehouseCode: "WH-KITCHEN", costMethod: "fifo", tracking: "lot" },
  // Bar
  { code: "STK-BEER-PILSEN-CASE", name: "San Miguel Pale Pilsen (case of 24)", description: "Mock-fill case price from the beverage distributor", category: "Bar Stock", unit: "case", purchasePriceCents: P(1150), openingQty: 28, reorderPoint: 10, supplierKey: "beverages", warehouseCode: "WH-BAR", tracking: "lot" },
  { code: "STK-BEER-LIGHT-CASE", name: "San Miguel Light (case of 24)", description: "Mock-fill", category: "Bar Stock", unit: "case", purchasePriceCents: P(1190), openingQty: 16, reorderPoint: 8, supplierKey: "beverages", warehouseCode: "WH-BAR" },
  { code: "STK-RUM-DARK-750", name: "Local Dark Rum 750ml (bottle)", description: "House rum for cocktails (mock-fill)", category: "Bar Stock", unit: "bottle", purchasePriceCents: P(210), openingQty: 24, reorderPoint: 8, supplierKey: "beverages", warehouseCode: "WH-BAR" },
  { code: "STK-GIN-700", name: "Gin 700ml (bottle)", description: "House gin (mock-fill)", category: "Bar Stock", unit: "bottle", purchasePriceCents: P(340), openingQty: 10, reorderPoint: 4, supplierKey: "beverages", warehouseCode: "WH-BAR" },
  { code: "STK-TEQUILA-750", name: "Tequila Blanco 750ml (bottle)", description: "Mock-fill", category: "Bar Stock", unit: "bottle", purchasePriceCents: P(890), openingQty: 2, reorderPoint: 3, supplierKey: "beverages", warehouseCode: "WH-BAR", lowStock: true },
  { code: "STK-VODKA-750", name: "Vodka 750ml (bottle)", description: "Mock-fill", category: "Bar Stock", unit: "bottle", purchasePriceCents: P(420), openingQty: 8, reorderPoint: 4, supplierKey: "beverages", warehouseCode: "WH-BAR" },
  { code: "STK-SODA-CANS", name: "Soft Drinks in Can (case of 24)", description: "Assorted sodas (mock-fill)", category: "Bar Stock", unit: "case", purchasePriceCents: P(790), openingQty: 18, reorderPoint: 8, supplierKey: "beverages", warehouseCode: "WH-BAR" },
  { code: "STK-WATER-500-CASE", name: "Bottled Water 500ml (case of 24)", description: "Mock-fill", category: "Bar Stock", unit: "case", purchasePriceCents: P(330), openingQty: 22, reorderPoint: 10, supplierKey: "beverages", warehouseCode: "WH-BAR" },
  { code: "STK-LPG-11KG", name: "LPG Tank 11kg (filled)", description: "Kitchen cooking gas, tank exchange (mock-fill)", category: "Kitchen Consumables", unit: "tank", purchasePriceCents: P(1050), openingQty: 6, reorderPoint: 3, supplierKey: "lpg-dealer", warehouseCode: "WH-KITCHEN" },
  { code: "STK-ICE-TUBE", name: "Tube Ice (20kg bag)", description: "For bar and seafood chilling (mock-fill)", category: "Kitchen Consumables", unit: "bag", purchasePriceCents: P(130), openingQty: 10, reorderPoint: 4, supplierKey: "ice-plant", warehouseCode: "WH-BAR" },
  // Hostel / housekeeping
  { code: "STK-LINEN-SET", name: "Dorm Bed Linen Set", description: "Fitted sheet, pillowcase, light blanket — one bunk set (mock-fill)", category: "Housekeeping", unit: "set", purchasePriceCents: P(620), openingQty: 54, reorderPoint: 12, supplierKey: "hotel-supplies", warehouseCode: "WH-HOSTEL" },
  { code: "STK-TOWEL-BATH", name: "Bath Towels", description: "Guest towels for rental pool (mock-fill)", category: "Housekeeping", unit: "piece", purchasePriceCents: P(180), openingQty: 80, reorderPoint: 20, supplierKey: "hotel-supplies", warehouseCode: "WH-HOSTEL" },
  { code: "STK-SOAP-AMENITY", name: "Guest Soap & Shampoo Sachets (pack 100)", description: "Shared-bath amenities (mock-fill)", category: "Housekeeping", unit: "pack", purchasePriceCents: P(480), openingQty: 12, reorderPoint: 4, supplierKey: "hotel-supplies", warehouseCode: "WH-HOSTEL" },
  { code: "STK-DETERGENT-5KG", name: "Laundry Detergent (5kg)", description: "For guest laundry service (mock-fill)", category: "Housekeeping", unit: "bag", purchasePriceCents: P(520), openingQty: 8, reorderPoint: 3, supplierKey: "supermarket", warehouseCode: "WH-HOSTEL" },
  { code: "STK-CLEANING-SET", name: "Cleaning Chemicals Set (monthly kit)", description: "Disinfectant, degreaser, glass cleaner (mock-fill)", category: "Housekeeping", unit: "kit", purchasePriceCents: P(2400), openingQty: 4, reorderPoint: 2, supplierKey: "hotel-supplies", warehouseCode: "WH-HOSTEL" },
  { code: "STK-TISSUE-CASE", name: "Toilet Tissue (case)", description: "Mock-fill", category: "Housekeeping", unit: "case", purchasePriceCents: P(980), openingQty: 9, reorderPoint: 4, supplierKey: "hotel-supplies", warehouseCode: "WH-HOSTEL" },
  { code: "STK-PADLOCK", name: "Locker Padlocks", description: "Rental-pool padlocks with two keys (mock-fill)", category: "Housekeeping", unit: "piece", purchasePriceCents: P(120), openingQty: 30, reorderPoint: 10, supplierKey: "hotel-supplies", warehouseCode: "WH-HOSTEL" },
  { code: "STK-KEYCARD", name: "RFID Key Cards (pack 50)", description: "Blank dorm door key cards (mock-fill)", category: "Housekeeping", unit: "pack", purchasePriceCents: P(1500), openingQty: 3, reorderPoint: 1, supplierKey: "hotel-supplies", warehouseCode: "WH-HOSTEL" },
  // Retail & rentals (incl. serial-tracked demo units)
  { code: "STK-MERCH-TEE", name: "Cafe Moto T-Shirt (retail stock)", description: "Souvenir shirts in assorted sizes (mock-fill)", category: "Merchandise Stock", unit: "piece", purchasePriceCents: P(220), openingQty: 64, reorderPoint: 20, supplierKey: "merch-printer", warehouseCode: "WH-HOSTEL" },
  { code: "STK-MERCH-MUG", name: "Cafe Moto Enamel Mug (retail stock)", description: "Mock-fill", category: "Merchandise Stock", unit: "piece", purchasePriceCents: P(120), openingQty: 48, reorderPoint: 16, supplierKey: "merch-printer", warehouseCode: "WH-HOSTEL" },
  { code: "STK-GOPRO-RENT", name: "Action Camera — Rental Unit", description: "Serial-tracked rental cameras for tours (mock-fill)", category: "Rentals", unit: "unit", purchasePriceCents: P(18500), openingQty: 3, reorderPoint: 0, supplierKey: "supermarket", warehouseCode: "WH-HOSTEL", tracking: "serial" },
  { code: "STK-SPEAKER-RENT", name: "Portable PA Speaker — Rental Unit", description: "Serial-tracked speaker for events (mock-fill)", category: "Rentals", unit: "unit", purchasePriceCents: P(12500), openingQty: 2, reorderPoint: 0, supplierKey: "supermarket", warehouseCode: "WH-BAR", tracking: "serial" },
  { code: "STK-OLD-SYRUP", name: "Hazelnut Syrup 750ml (discontinued)", description: "No longer ordered — inactive item example (mock-fill)", category: "Coffee & Tea", unit: "bottle", purchasePriceCents: P(320), openingQty: 3, reorderPoint: 0, supplierKey: "coffee-roaster", warehouseCode: "WH-KITCHEN", isActive: false },
];

/** Opening inventory value implied by the stock list (₱ inventory account). */
export const CAFE_MOTO_OPENING_INVENTORY_CENTS = CAFE_MOTO_STOCK.reduce(
  (s, i) => s + i.purchasePriceCents * i.openingQty,
  0
);

// ---------------------------------------------------------------------------
// Contacts — customers, channels, suppliers (mock-fill financials)
// ---------------------------------------------------------------------------

export interface ContactSeed {
  key: string;
  name: string;
  type: "customer" | "supplier" | "both";
  email: string;
  phone?: string;
  /** Mock 9-digit TIN (suppliers/customers who'd appear in BIR books). */
  tin?: string;
  city?: string;
  paymentTermsDays: number;
  currencyCode?: string;
  creditLimitCents?: number;
  isTaxExempt?: boolean;
  /** Chart code used as the contact's default revenue/expense account. */
  defaultAccountCode?: string;
  notes: string;
  people?: { name: string; email: string; jobTitle: string; isPrimary?: boolean }[];
}

export const CAFE_MOTO_SUPPLIERS: ContactSeed[] = [
  { key: "public-market", name: "Puerto Princesa Public Market — Aling Nena's Stall (MOCK)", type: "supplier", email: "aling-nena@example.com", phone: "+63 917 000 0201", tin: "010200301", city: "Puerto Princesa", paymentTermsDays: 0, defaultAccountCode: "5000", notes: "MOCK supplier. Wet/dry market runs 3x a week, paid cash/GCash on the day.", people: [{ name: "Nena Cruz (MOCK)", email: "nena@example.com", jobTitle: "Stall owner", isPrimary: true }] },
  { key: "supermarket", name: "Robinsons Supermarket — Puerto Princesa (demo account, MOCK)", type: "supplier", email: "orders.ppc@example.com", phone: "+63 48 000 0202", tin: "010200302", city: "Puerto Princesa", paymentTermsDays: 15, defaultAccountCode: "5000", notes: "MOCK trade account for dairy, dry goods and cleaning supplies. Demo figures only." },
  { key: "meat-supplier", name: "Palawan Fresh Meats Trading (MOCK)", type: "supplier", email: "sales@palawanfreshmeats.example.com", phone: "+63 927 000 0203", tin: "010200303", city: "Puerto Princesa", paymentTermsDays: 7, defaultAccountCode: "5000", notes: "MOCK supplier. Beef, pork, chicken delivered Mon/Wed/Fri.", people: [{ name: "Ramon Aquino (MOCK)", email: "ramon@example.com", jobTitle: "Sales agent", isPrimary: true }] },
  { key: "seafood-supplier", name: "Honda Bay Seafood Wholesaler (MOCK)", type: "supplier", email: "catch@hondabayseafood.example.com", phone: "+63 935 000 0204", tin: "010200304", city: "Puerto Princesa", paymentTermsDays: 7, defaultAccountCode: "5000", notes: "MOCK supplier. Tuna, shrimp, squid — prices follow the day's catch." },
  { key: "bakery", name: "Tiniguiban Panaderia (MOCK)", type: "supplier", email: "orders@tiniguibanpanaderia.example.com", phone: "+63 905 000 0205", tin: "010200305", city: "Puerto Princesa", paymentTermsDays: 15, defaultAccountCode: "5000", notes: "MOCK supplier. Banh mi baguettes and burger buns baked daily." },
  { key: "coffee-roaster", name: "Palawan Coffee Roasters (MOCK)", type: "both", email: "beans@palawancoffee.example.com", phone: "+63 916 000 0206", tin: "010200306", city: "Puerto Princesa", paymentTermsDays: 15, defaultAccountCode: "5000", notes: "MOCK supplier. House blend + Vietnamese robusta, roasted weekly. Also buys retail bags back as a both-type trade partner in peak season.", people: [{ name: "Kevin Lo (MOCK)", email: "kevin@example.com", jobTitle: "Head roaster", isPrimary: true }] },
  { key: "beverages", name: "San Vicente Beverage Distributors Inc. (MOCK)", type: "supplier", email: "orders@svbeverages.example.com", phone: "+63 48 000 0207", tin: "010200307", city: "Puerto Princesa", paymentTermsDays: 15, defaultAccountCode: "5000", notes: "MOCK distributor for beer, spirits, sodas and bottled water. Bottle-deposit scheme on cases." },
  { key: "lpg-dealer", name: "North Highway LPG Refilling Station (MOCK)", type: "supplier", email: "deliver@northlpg.example.com", phone: "+63 928 000 0208", tin: "010200308", city: "Puerto Princesa", paymentTermsDays: 0, defaultAccountCode: "5240", notes: "MOCK supplier. 11kg and 50kg tank exchange, delivered same day." },
  { key: "ice-plant", name: "PPC Tube Ice Plant (MOCK)", type: "supplier", email: "ice@ppcice.example.com", phone: "+63 919 000 0209", tin: "010200309", city: "Puerto Princesa", paymentTermsDays: 7, defaultAccountCode: "5000", notes: "MOCK supplier. 20kg tube-ice bags for the bar and seafood storage." },
  { key: "hotel-supplies", name: "Hospitality Supplies Palawan (MOCK)", type: "supplier", email: "sales@hospalawan.example.com", phone: "+63 48 000 0210", tin: "010200310", city: "Puerto Princesa", paymentTermsDays: 30, defaultAccountCode: "5030", notes: "MOCK supplier. Linen, amenities, cleaning chemicals, key cards." },
  { key: "merch-printer", name: "Rizal Ave. Print & Merch (MOCK)", type: "supplier", email: "print@rizalaveprint.example.com", phone: "+63 912 000 0211", tin: "010200311", city: "Puerto Princesa", paymentTermsDays: 15, defaultAccountCode: "5990", notes: "MOCK supplier. Souvenir t-shirts, mugs, stickers, menu printing." },
  { key: "landlord", name: "Joaquin S. Ferrer — Property Lessor (MOCK)", type: "supplier", email: "jsferrer.properties@example.com", phone: "+63 917 000 0212", tin: "010200312", city: "Puerto Princesa", paymentTermsDays: 5, defaultAccountCode: "5200", notes: "MOCK lessor of the North National Highway lot/building. Rent due every 5th of the month; 5% creditable withholding on rent applies in real life (see guide)." },
  { key: "PALECO", name: "PALECO — Palawan Electric Cooperative (demo)", type: "supplier", email: "billing@paleco.example.com", phone: "+63 48 000 0213", tin: "010200313", city: "Puerto Princesa", paymentTermsDays: 10, defaultAccountCode: "5210", notes: "Electricity provider for Palawan. All amounts in this demo are MOCK." },
  { key: "water-district", name: "Puerto Princesa City Water District (demo)", type: "supplier", email: "billing@ppcwd.example.com", phone: "+63 48 000 0214", tin: "010200314", city: "Puerto Princesa", paymentTermsDays: 15, defaultAccountCode: "5220", notes: "Water utility. All amounts in this demo are MOCK." },
  { key: "PLDT", name: "PLDT Enterprise — Fibr Biz (demo account, MOCK)", type: "supplier", email: "bizcare@pldt.example.com", phone: "+63 48 000 0215", tin: "010200315", city: "Makati", paymentTermsDays: 20, defaultAccountCode: "5230", notes: "MOCK business fibre account. Hostel-wide Wi-Fi is a core guest amenity." },
  { key: "accounting-firm", name: "Maria Clara Reyes & Co., CPAs (MOCK)", type: "both", email: "office@quejadas.example.com", phone: "+63 48 000 0216", tin: "010200316", city: "Puerto Princesa", paymentTermsDays: 15, defaultAccountCode: "5720", notes: "MOCK external accountants — monthly retainer for BIR filings. Also booked the café once for their year-end party (both-type contact)." },
  { key: "tour-operator", name: "Honda Bay Tours & Transport Cooperative (MOCK)", type: "both", email: "bookings@hondabaytours.example.com", phone: "+63 920 000 0217", tin: "010200317", city: "Puerto Princesa", paymentTermsDays: 7, defaultAccountCode: "5070", notes: "MOCK partner operator: the hostel resells their tours, and they refer guests to the café. Tour direct costs post to 5070." },
  { key: "van-operator", name: "Narra–El Nido Van Transport (MOCK)", type: "supplier", email: "dispatch@lexxus.example.com", phone: "+63 921 000 0218", tin: "010200318", city: "Puerto Princesa", paymentTermsDays: 7, defaultAccountCode: "5070", notes: "MOCK shared-van partner for El Nido seats and airport transfers." },
];

/** Customer contacts: OTAs/channels, corporate accounts, named mock guests. */
export const CAFE_MOTO_CUSTOMERS: ContactSeed[] = [
  { key: "walk-in", name: "Walk-In Guests (POS)", type: "customer", email: "pos@cafemoto.example.com", paymentTermsDays: 0, defaultAccountCode: "4020", notes: "Umbrella contact for counter/POS sales settled the same day (sales receipts)." },
  { key: "booking-com", name: "Booking.com (OTA channel — demo)", type: "customer", email: "payouts@booking-channel.example.com", tin: "010300401", city: "Amsterdam (channel)", paymentTermsDays: 15, currencyCode: "PHP", defaultAccountCode: "4000", notes: "DEMO channel account. Gross room revenue is invoiced monthly; the ~15% channel commission is booked as an EXPENSE (5600), never netted off revenue — netting understates VATable sales.", people: [{ name: "Channel Payouts Desk (MOCK)", email: "payouts@booking-channel.example.com", jobTitle: "Settlements", isPrimary: true }] },
  { key: "agoda", name: "Agoda (OTA channel — demo)", type: "customer", email: "payouts@agoda-channel.example.com", tin: "010300402", paymentTermsDays: 15, defaultAccountCode: "4000", notes: "DEMO channel account. Net-rate remittances in real life vary; demo invoices the gross." },
  { key: "hostelworld", name: "Hostelworld (OTA channel — demo)", type: "customer", email: "payouts@hostelworld-channel.example.com", tin: "010300403", paymentTermsDays: 15, defaultAccountCode: "4000", notes: "DEMO channel account. Guests typically pay a deposit to the channel and the balance at the hostel." },
  { key: "trip-com", name: "Trip.com (OTA channel — demo)", type: "customer", email: "payouts@trip-channel.example.com", tin: "010300404", paymentTermsDays: 15, defaultAccountCode: "4000", notes: "DEMO channel account (the brief lists a Trip.com listing with 24/7 front desk)." },
  { key: "grabfood", name: "GrabFood (delivery channel — demo)", type: "customer", email: "merchant@GrabFood-channel.example.com", tin: "010300405", paymentTermsDays: 7, defaultAccountCode: "4020", notes: "DEMO food-delivery channel. Weekly settlement net of commission in real life; demo keeps it simple." },
  { key: "riders-club", name: "Harbour City Riders Club (MOCK corporate account)", type: "customer", email: "events@harbourcityriders.example.com", phone: "+63 917 000 0301", tin: "010300406", city: "Puerto Princesa", paymentTermsDays: 15, creditLimitCents: P(150000), defaultAccountCode: "4080", notes: "MOCK motorcycle club — monthly meetups, one big anniversary event a year. 2% EWT is withheld on their corporate event invoice (BIR 2307 example).", people: [{ name: "Paolo Gutierrez (MOCK)", email: "paolo@example.com", jobTitle: "Club president", isPrimary: true }] },
  { key: "dive-shop", name: "Bahandi Dive Center (MOCK corporate account)", type: "both", email: "hello@bahandidive.example.com", phone: "+63 918 000 0302", tin: "010300407", city: "Puerto Princesa", paymentTermsDays: 15, defaultAccountCode: "4000", notes: "MOCK dive shop: books beds for its students (customer) and refers café guests (supplier of dive trips). both-type example." },
  { key: "ngo", name: "Tubbataha Youth Volunteers Inc. (MOCK, VAT-exempt example)", type: "customer", email: "programs@tubbatahayouth.example.com", phone: "+63 919 000 0303", tin: "010300408", city: "Puerto Princesa", paymentTermsDays: 30, isTaxExempt: true, defaultAccountCode: "4080", notes: "MOCK non-profit. Marked tax-exempt ONLY so the VAT-Exempt rate can be demonstrated — verify any real exemption against BIR rules." },
  { key: "peza-buyer", name: "Ecozone Logistics Services Inc. (MOCK, zero-rated example)", type: "customer", email: "admin@ecozonelogistics.example.com", tin: "010300409", city: "Irawan Ecozone (mock)", paymentTermsDays: 30, defaultAccountCode: "4080", notes: "MOCK PEZA-style buyer used for the VAT Zero-Rated (0%) example invoice. Zero-rated ≠ exempt: input VAT stays recoverable." },
  { key: "usd-wholesaler", name: "Backpacker Trail Wholesale Ltd (MOCK, USD account)", type: "customer", email: "partners@backpackertrail.example.com", city: "Bangkok (mock)", paymentTermsDays: 30, currencyCode: "USD", defaultAccountCode: "4000", notes: "MOCK foreign wholesaler invoiced in USD — exercises multi-currency invoicing and realised FX on settlement." },
  // Named individual guests (all fictional, @example.com).
  { key: "guest-ana", name: "Ana Sofia Torres (MOCK guest)", type: "customer", email: "ana.torres@example.com", phone: "+63 917 000 0311", paymentTermsDays: 0, notes: "MOCK guest — group of 6 backpackers, 4 nights." },
  { key: "guest-Jonas", name: "Jonas Weber (MOCK guest)", type: "customer", email: "Jonas.weber@example.com", paymentTermsDays: 0, notes: "MOCK guest (DE) — long stay, weekly laundry." },
  { key: "guest-emma", name: "Emma Smith (MOCK guest)", type: "customer", email: "emma.smith@example.com", paymentTermsDays: 0, notes: "MOCK guest (AU) — booked the Underground River tour for 4." },
  { key: "guest-kenji", name: "Kenji Tanaka (MOCK guest)", type: "customer", email: "kenji.tanaka@example.com", paymentTermsDays: 0, notes: "MOCK guest (JP) — motorbike trip around Palawan, café regular." },
  { key: "guest-Maria Clara", name: "Maria Clara Santos (MOCK guest)", type: "customer", email: "Maria Clara.santos@example.com", phone: "+63 927 000 0312", paymentTermsDays: 0, notes: "MOCK guest — family group, celebrated a birthday at the café." },
  { key: "guest-liam", name: "Liam O'Connor (MOCK guest)", type: "customer", email: "Liam.oconnor@example.com", paymentTermsDays: 0, notes: "MOCK guest (IE) — overdue balance example: extended stay charged to his folio." },
];

// ---------------------------------------------------------------------------
// People — employees & contractors (all MOCK)
// ---------------------------------------------------------------------------

export interface EmployeeSeed {
  key: string;
  name: string;
  email: string;
  position: string;
  department: string;
  /** Monthly basic pay in centavos. The schema stores ANNUAL salary; the seeder multiplies by 12. */
  monthlyCents: number;
  payFrequency: "monthly" | "biweekly" | "weekly";
  compensationType: "salary" | "hourly";
  hourlyRateCents?: number;
  /** Cost-center code this person's pay belongs to (for department reporting). */
  costCenterCode: string;
  /** Compensation band name in CAFE_MOTO_COMP_BANDS (optional). */
  band?: string;
  /** Demo user key to link for payroll self-service (optional). */
  userKey?: string;
  isActive?: boolean;
  /** Months before the demo "today" that employment ended (inactive only). */
  endedMonthsAgo?: number;
  note: string;
}

/**
 * A 36-bed hostel with a full café/bar, open 7:00 AM–10:30 PM with a 24/7
 * front desk, needs roughly this crew. Pay levels are MOCK but plausible for
 * Puerto Princesa hospitality in 2026 — confirm against the current
 * Region IV-B (MIMAROPA) wage order before any real payroll is run.
 */
export const CAFE_MOTO_EMPLOYEES: EmployeeSeed[] = [
  { key: "gm", name: "Marco Villanueva", email: "marco.villanueva@example.com", position: "General Manager", department: "Admin", monthlyCents: P(45000), payFrequency: "monthly", compensationType: "salary", costCenterCode: "ADMIN", band: "Manager", userKey: "manager", note: "MOCK. Approves payroll and expenses; also a system admin user." },
  { key: "hostel-manager", name: "Rhea Aquino", email: "rhea.Aquino@example.com", position: "Hostel & Front Office Manager", department: "Hostel", monthlyCents: P(32000), payFrequency: "monthly", compensationType: "salary", costCenterCode: "HOSTEL", band: "Supervisor", note: "MOCK. Owns OTA extranets, rates and rosters." },
  { key: "fb-supervisor", name: "Daniel Reyes", email: "Daniel Reyes@example.com", position: "F&B Supervisor", department: "Restaurant", monthlyCents: P(26000), payFrequency: "monthly", compensationType: "salary", costCenterCode: "RESTAURANT", band: "Supervisor", note: "MOCK. Raises most purchase requisitions." },
  { key: "bookkeeper", name: "Ana Dela Peña", email: "Ana Dela Peña@example.com", position: "Bookkeeper / Admin Assistant", department: "Admin", monthlyCents: P(23000), payFrequency: "monthly", compensationType: "salary", costCenterCode: "ADMIN", band: "Senior Staff", userKey: "bookkeeper", note: "MOCK. Also a system user with the Bookkeeper custom role." },
  { key: "head-chef", name: "Enzo Paredes", email: "Enzo Paredes@example.com", position: "Head Chef", department: "Kitchen", monthlyCents: P(34000), payFrequency: "monthly", compensationType: "salary", costCenterCode: "KITCHEN", band: "Supervisor", note: "MOCK. Owns recipes (BOMs) and food-cost targets." },
  { key: "cook-1", name: "Jenny Mercado", email: "Jenny Mercado@example.com", position: "Line Cook", department: "Kitchen", monthlyCents: P(18500), payFrequency: "monthly", compensationType: "salary", costCenterCode: "KITCHEN", band: "Staff", note: "MOCK." },
  { key: "cook-2", name: "Arjay Mendoza", email: "arjay.mendoza@example.com", position: "Line Cook (Grill & Pizza)", department: "Kitchen", monthlyCents: P(18500), payFrequency: "monthly", compensationType: "salary", costCenterCode: "KITCHEN", band: "Staff", note: "MOCK." },
  { key: "kitchen-helper", name: "Ronald Bautista", email: "ronald.Bautista@example.com", position: "Kitchen Helper / Dishwasher", department: "Kitchen", monthlyCents: P(14200), payFrequency: "monthly", compensationType: "salary", costCenterCode: "KITCHEN", band: "Staff", note: "MOCK. Has an SSS loan and a cash-advance deduction for the deduction screens." },
  { key: "head-barista", name: "Kevin Chua", email: "kevin.Chua@example.com", position: "Head Barista", department: "Coffee Bar", monthlyCents: P(19500), payFrequency: "monthly", compensationType: "salary", costCenterCode: "COFFEE", band: "Senior Staff", note: "MOCK." },
  { key: "bartender", name: "Marco Santos", email: "Marco Santos@example.com", position: "Bartender", department: "Bar", monthlyCents: P(19000), payFrequency: "monthly", compensationType: "salary", costCenterCode: "BAR", band: "Staff", note: "MOCK. Regular overtime on weekend bar nights." },
  { key: "server-1", name: "Grace Lim", email: "Grace Lim@example.com", position: "Server / Cashier", department: "Restaurant", monthlyCents: P(15800), payFrequency: "monthly", compensationType: "salary", costCenterCode: "RESTAURANT", band: "Staff", note: "MOCK." },
  { key: "server-2", name: "Paolo Navarro", email: "paolo.Navarro@example.com", position: "Server", department: "Restaurant", monthlyCents: P(15200), payFrequency: "monthly", compensationType: "salary", costCenterCode: "RESTAURANT", band: "Staff", note: "MOCK." },
  { key: "front-desk-1", name: "Jenny Mercado", email: "Jenny Mercado@example.com", position: "Front Desk Supervisor (Day)", department: "Hostel", monthlyCents: P(21000), payFrequency: "monthly", compensationType: "salary", costCenterCode: "HOSTEL", band: "Senior Staff", userKey: "frontdesk", note: "MOCK. Also a system user with the Front Desk custom role." },
  { key: "front-desk-2", name: "Carlo Dizon", email: "Carlo Dizon@example.com", position: "Front Desk Agent (Swing)", department: "Hostel", monthlyCents: P(16800), payFrequency: "monthly", compensationType: "salary", costCenterCode: "HOSTEL", band: "Staff", note: "MOCK." },
  { key: "night-auditor", name: "Ramon Grey", email: "Ramon Grey@example.com", position: "Night Auditor / Front Desk (Night)", department: "Hostel", monthlyCents: P(18200), payFrequency: "monthly", compensationType: "salary", costCenterCode: "HOSTEL", band: "Staff", note: "MOCK. Covers the 24/7 front desk at night — night-shift premium applied manually in demo payroll." },
  { key: "housekeeper-1", name: "Lorna Hughes", email: "lorna.Grey@example.com", position: "Housekeeper", department: "Housekeeping", monthlyCents: P(14500), payFrequency: "monthly", compensationType: "salary", costCenterCode: "HOUSEKEEPING", band: "Staff", note: "MOCK." },
  { key: "housekeeper-2", name: "Divine Rose Lim", email: "rose.Lim@example.com", position: "Housekeeper", department: "Housekeeping", monthlyCents: P(14500), payFrequency: "monthly", compensationType: "salary", costCenterCode: "HOUSEKEEPING", band: "Staff", note: "MOCK." },
  { key: "maintenance", name: "Elmer Colina", email: "Elmer Colina@example.com", position: "Maintenance Technician", department: "Maintenance", monthlyCents: P(19800), payFrequency: "monthly", compensationType: "salary", costCenterCode: "ADMIN", band: "Senior Staff", note: "MOCK. AC, plumbing, generator and the café's motorbikes." },
  { key: "security", name: "Joseph Barber", email: "joseph.Barber@example.com", position: "Security Guard (Night)", department: "Hostel", monthlyCents: P(16000), payFrequency: "monthly", compensationType: "salary", costCenterCode: "HOSTEL", band: "Staff", note: "MOCK." },
  { key: "casual-waiter", name: "Nico Ramos", email: "nico.ramos@example.com", position: "On-Call Server (Weekends)", department: "Restaurant", monthlyCents: P(0), payFrequency: "weekly", compensationType: "hourly", hourlyRateCents: P(75), costCenterCode: "RESTAURANT", band: "Casual", note: "MOCK hourly casual — paid from approved timesheets, so the timesheet flow has data." },
  { key: "casual-housekeeper", name: "Aira Kaiel Diaz", email: "aira.Diaz@example.com", position: "On-Call Housekeeper", department: "Housekeeping", monthlyCents: P(0), payFrequency: "weekly", compensationType: "hourly", hourlyRateCents: P(70), costCenterCode: "HOUSEKEEPING", band: "Casual", note: "MOCK hourly casual for high-occupancy weekends." },
  { key: "resigned-server", name: "Bryan Ortiz", email: "bryan.Ortiz@example.com", position: "Server (resigned)", department: "Restaurant", monthlyCents: P(15000), payFrequency: "monthly", compensationType: "salary", costCenterCode: "RESTAURANT", band: "Staff", isActive: false, endedMonthsAgo: 3, note: "MOCK resigned employee — inactive record with a termination/final-pay run, so leaver handling can be tested." },
];

export const CAFE_MOTO_COMP_BANDS = [
  { name: "Casual", level: "C1", minMonthlyCents: P(0), midMonthlyCents: P(6000), maxMonthlyCents: P(12000) },
  { name: "Staff", level: "S1", minMonthlyCents: P(13500), midMonthlyCents: P(16500), maxMonthlyCents: P(21000) },
  { name: "Senior Staff", level: "S2", minMonthlyCents: P(19000), midMonthlyCents: P(22500), maxMonthlyCents: P(27000) },
  { name: "Supervisor", level: "S3", minMonthlyCents: P(24000), midMonthlyCents: P(30000), maxMonthlyCents: P(36000) },
  { name: "Manager", level: "M1", minMonthlyCents: P(35000), midMonthlyCents: P(45000), maxMonthlyCents: P(60000) },
] as const;

export interface ContractorSeed {
  key: string;
  name: string;
  company?: string;
  email: string;
  hourlyRateCents?: number;
  note: string;
}

export const CAFE_MOTO_CONTRACTORS: ContractorSeed[] = [
  { key: "band", name: "The Moto Acoustic Trio (MOCK)", company: "Live band — weekend gigs", email: "trio@example.com", note: "MOCK. Friday/Saturday acoustic sets, paid per gig." },
  { key: "social-media", name: "Faye Villamor (MOCK freelancer)", company: "Social media & content", email: "faye@example.com", hourlyRateCents: P(350), note: "MOCK. Monthly content package: reels, menu photos, OTA listing photos." },
  { key: "electrician", name: "Rodel Electrician Services (MOCK)", email: "rodel@example.com", hourlyRateCents: P(500), note: "MOCK. On-call electrical works beyond in-house maintenance." },
  { key: "plumber", name: "Tubero ni Mang Domeng (MOCK)", email: "domeng@example.com", hourlyRateCents: P(450), note: "MOCK. On-call plumbing for the dorm bathrooms." },
  { key: "tour-guide", name: "Gilbert Tabangay (MOCK tour guide)", email: "Gilbert Tabangay@example.com", note: "MOCK. Licensed local guide engaged per tour." },
  { key: "photographer", name: "Shutter Palawan Studio (MOCK)", email: "studio@shutterpalawan.example.com", note: "MOCK. New menu/room photo shoot for the OTA listings." },
];

// ---------------------------------------------------------------------------
// Fixed assets (mock-fill opening register, opened 2024)
// ---------------------------------------------------------------------------

export interface FixedAssetSeed {
  name: string;
  category: string;
  /** GL asset account code in the PH chart. */
  assetAccountCode: string;
  depreciationAccountCode: string;
  accumulatedAccountCode: string;
  costCents: number;
  /** Accumulated depreciation already taken at the demo's opening date. */
  openingAccumulatedCents: number;
  residualCents: number;
  lifeMonths: number;
  method: "straight_line" | "declining_balance";
  /** Months before the opening date the asset was bought (demo is a 2024-opened business). */
  purchasedMonthsAgo: number;
  status?: "active" | "disposed" | "in_progress";
  isCwip?: boolean;
}

export const CAFE_MOTO_FIXED_ASSETS: FixedAssetSeed[] = [
  { name: "Leasehold Improvements — Café & Hostel Fit-Out (2024)", category: "Building & Leasehold Improvements", assetAccountCode: "1620", depreciationAccountCode: "5500", accumulatedAccountCode: "1700", costCents: P(2400000), openingAccumulatedCents: P(240000), residualCents: P(0), lifeMonths: 120, method: "straight_line", purchasedMonthsAgo: 14 },
  { name: "Dorm Bunk Beds & Lockers — 8 Rooms (36 beds)", category: "Furniture, Fixtures & Equipment", assetAccountCode: "1630", depreciationAccountCode: "5530", accumulatedAccountCode: "1710", costCents: P(540000), openingAccumulatedCents: P(108000), residualCents: P(27000), lifeMonths: 60, method: "straight_line", purchasedMonthsAgo: 14 },
  { name: "Café Tables, Chairs & Outdoor Seating", category: "Furniture, Fixtures & Equipment", assetAccountCode: "1630", depreciationAccountCode: "5530", accumulatedAccountCode: "1710", costCents: P(380000), openingAccumulatedCents: P(76000), residualCents: P(19000), lifeMonths: 60, method: "straight_line", purchasedMonthsAgo: 14 },
  { name: "Split-Type Aircon Units ×10 (dorms & café)", category: "Furniture, Fixtures & Equipment", assetAccountCode: "1630", depreciationAccountCode: "5530", accumulatedAccountCode: "1710", costCents: P(420000), openingAccumulatedCents: P(84000), residualCents: P(21000), lifeMonths: 60, method: "straight_line", purchasedMonthsAgo: 14 },
  { name: "Commercial Kitchen Line (range, ovens, prep)", category: "Kitchen & Bar Equipment", assetAccountCode: "1640", depreciationAccountCode: "5530", accumulatedAccountCode: "1720", costCents: P(460000), openingAccumulatedCents: P(115000), residualCents: P(23000), lifeMonths: 60, method: "straight_line", purchasedMonthsAgo: 15 },
  { name: "Espresso Machine — 2-Group Commercial", category: "Kitchen & Bar Equipment", assetAccountCode: "1640", depreciationAccountCode: "5530", accumulatedAccountCode: "1720", costCents: P(285000), openingAccumulatedCents: P(57000), residualCents: P(28500), lifeMonths: 60, method: "straight_line", purchasedMonthsAgo: 13 },
  { name: "Refrigeration Set (chiller, freezer, display)", category: "Kitchen & Bar Equipment", assetAccountCode: "1640", depreciationAccountCode: "5530", accumulatedAccountCode: "1720", costCents: P(235000), openingAccumulatedCents: P(47000), residualCents: P(11750), lifeMonths: 60, method: "straight_line", purchasedMonthsAgo: 14 },
  { name: "Solar PV System 8kW + Battery (mock-fill)", category: "Solar & Power Equipment", assetAccountCode: "1660", depreciationAccountCode: "5530", accumulatedAccountCode: "1740", costCents: P(350000), openingAccumulatedCents: P(35000), residualCents: P(35000), lifeMonths: 120, method: "straight_line", purchasedMonthsAgo: 12 },
  { name: "Service Motorbikes ×2 (market runs)", category: "Vehicles", assetAccountCode: "1650", depreciationAccountCode: "5540", accumulatedAccountCode: "1730", costCents: P(240000), openingAccumulatedCents: P(60000), residualCents: P(20000), lifeMonths: 48, method: "straight_line", purchasedMonthsAgo: 13 },
  { name: "Used Service Van (airport runs and supplies)", category: "Vehicles", assetAccountCode: "1650", depreciationAccountCode: "5540", accumulatedAccountCode: "1730", costCents: P(385000), openingAccumulatedCents: P(77000), residualCents: P(38500), lifeMonths: 60, method: "declining_balance", purchasedMonthsAgo: 12 },
  { name: "POS Terminals ×2, Office PC & Printer", category: "Office Equipment", assetAccountCode: "1670", depreciationAccountCode: "5530", accumulatedAccountCode: "1750", costCents: P(180000), openingAccumulatedCents: P(60000), residualCents: P(9000), lifeMonths: 36, method: "straight_line", purchasedMonthsAgo: 12 },
  { name: "CCTV & Hostel Wi-Fi Network Upgrade", category: "Office Equipment", assetAccountCode: "1670", depreciationAccountCode: "5530", accumulatedAccountCode: "1750", costCents: P(95000), openingAccumulatedCents: P(0), residualCents: P(4750), lifeMonths: 36, method: "straight_line", purchasedMonthsAgo: 2 },
  { name: "Rooftop Deck Extension — under construction (CWIP)", category: "Building & Leasehold Improvements", assetAccountCode: "1620", depreciationAccountCode: "5500", accumulatedAccountCode: "1700", costCents: P(0), openingAccumulatedCents: P(0), residualCents: P(0), lifeMonths: 120, method: "straight_line", purchasedMonthsAgo: 3, status: "in_progress", isCwip: true },
  { name: "Old Single-Group Espresso Machine (disposed)", category: "Kitchen & Bar Equipment", assetAccountCode: "1640", depreciationAccountCode: "5530", accumulatedAccountCode: "1720", costCents: P(85000), openingAccumulatedCents: P(68000), residualCents: P(5000), lifeMonths: 60, method: "straight_line", purchasedMonthsAgo: 20, status: "disposed" },
];

/** CWIP (construction-work-in-progress) costs for the rooftop deck project. */
export const CAFE_MOTO_CWIP_COSTS = [
  { description: "Structural steel and materials — first delivery (MOCK)", amountCents: P(185000), monthsAgo: 3 },
  { description: "Contractor progress billing #1 (MOCK)", amountCents: P(240000), monthsAgo: 2 },
  { description: "Roofing and waterproofing materials (MOCK)", amountCents: P(96500), monthsAgo: 1 },
] as const;

// ---------------------------------------------------------------------------
// Recipes / bills of materials (kitchen production)
// ---------------------------------------------------------------------------

export interface BomSeed {
  /** Inventory code of the finished sellable item. */
  assemblyCode: string;
  name: string;
  description: string;
  laborCostCents: number;
  components: { stockCode: string; quantity: number; wastagePercent?: number }[];
}

/**
 * Quantities are per serving in the stock item's unit; values under 1 are
 * fractions of a unit (e.g. 0.25 pack). The BOM table stores whole numbers,
 * so the seeder stores recipe quantities ×100 and says so in the guide.
 */
export const CAFE_MOTO_BOMS: BomSeed[] = [
  {
    assemblyCode: "APP-NACHOS",
    name: "Recipe — Nachos (1 serving)",
    description: "Kitchen standard recipe card (mock-fill quantities)",
    laborCostCents: P(25),
    components: [
      { stockCode: "STK-TORTILLA-CORN", quantity: 0.5 },
      { stockCode: "STK-BEEF-CHUCK", quantity: 0.12 },
      { stockCode: "STK-CHEDDAR", quantity: 0.15 },
    ],
  },
  {
    assemblyCode: "BURG-CLASSIC",
    name: "Recipe — Moto Classic Burger (1 serving)",
    description: "Kitchen standard recipe card (mock-fill quantities)",
    laborCostCents: P(30),
    components: [
      { stockCode: "STK-BEEF-CHUCK", quantity: 0.16 },
      { stockCode: "STK-BURGER-BUN", quantity: 0.17 },
      { stockCode: "STK-CHEDDAR", quantity: 0.08 },
      { stockCode: "STK-POTATO", quantity: 0.35 },
    ],
  },
  {
    assemblyCode: "COF-LATTE",
    name: "Recipe — Café Latte (1 cup)",
    description: "Coffee bar standard (mock-fill quantities)",
    laborCostCents: P(12),
    components: [
      { stockCode: "STK-COFFEE-BEANS", quantity: 0.02 },
      { stockCode: "STK-MILK-FRESH", quantity: 0.18 },
    ],
  },
  {
    assemblyCode: "PIZZA-MARGHERITA",
    name: "Recipe — Margherita Pizza 10in",
    description: "Kitchen standard recipe card (mock-fill quantities)",
    laborCostCents: P(35),
    components: [
      { stockCode: "STK-FLOUR-AP", quantity: 0.25 },
      { stockCode: "STK-MOZZARELLA", quantity: 0.12 },
    ],
  },
];

// ---------------------------------------------------------------------------
// Opening balances & monthly operating profile (mock-fill, ₱ centavos)
// ---------------------------------------------------------------------------

/** Opening balances at the first day of the demo window. Equity is the plug. */
export const CAFE_MOTO_OPENING = {
  cashOnHandCents: P(35000),
  pettyCashCents: P(10000),
  bankCurrentCents: P(850000),
  bankSavingsCents: P(400000),
  gcashCents: P(65000),
  mayaCents: P(20000),
  otaClearingCents: P(48000),
  prepaidRentMonths: 3, // 3 months of rent paid ahead (mock lease term)
  prepaidInsuranceCents: P(45000),
  /** ₱500 cash key/deposit held from guests in-house at the opening date. */
  guestDepositsHeldCents: P(500) * 24,
  unearnedBookingsCents: P(86000),
  /** Prior-month statutory contributions payable at opening (mock). */
  statutoryPayableCents: P(38250),
  withholdingCompPayableCents: P(6540),
  /** Owner's capital contribution; retained earnings take the remainder. */
  ownerCapitalCents: P(3500000),
  monthlyRentCents: P(85000),
} as const;

/**
 * Monthly trading shape. The seeder applies a seasonal factor (Puerto
 * Princesa: drier/high-season Dec–Apr, wet/low Jun–Sep) and a deterministic
 * jitter, then generates receipts, invoices, bills and journals to match.
 * Targets a believable ₱0.9M–₱1.1M gross month with a modest net profit —
 * profitable overall, thin in the rainy months, like a real hostel.
 */
export const CAFE_MOTO_MONTHLY = {
  // VAT-inclusive gross sales targets before seasonal adjustment.
  posRestaurantCents: P(385000),
  posCoffeeCents: P(96000),
  posBarCents: P(142000),
  posRoomsWalkInCents: P(176000),
  otaRoomsCents: P(205000),
  directRoomsCents: P(62000),
  toursCents: P(38000),
  deliveryChannelCents: P(34000),
  // Operating cost targets before seasonal adjustment.
  freshPurchasesCents: P(138000), // market/meat/seafood to COGS
  electricityCents: P(66400),
  waterCents: P(12400),
  internetCents: P(6299),
  lpgFuelCents: P(18200),
  marketingCents: P(12000),
  repairsCents: P(13500),
  housekeepingSuppliesCents: P(16800),
  guestAmenitiesCents: P(9400),
  laundryLinenCents: P(8600),
  accountingRetainerCents: P(12000),
  gatewayFeesCents: P(7600),
  miscCents: P(5200),
} as const;

/** Seasonal index by calendar month (1=Jan). 1.00 = the targets above. */
export const CAFE_MOTO_SEASONAL: Record<number, number> = {
  1: 1.12, 2: 1.15, 3: 1.18, 4: 1.2, 5: 1.08, 6: 0.92,
  7: 0.85, 8: 0.84, 9: 0.88, 10: 0.98, 11: 1.05, 12: 1.16,
};

/**
 * Philippine statutory payroll assumptions for the DEMO computation.
 *
 * These are simplified, round-number versions of the real rules (SSS
 * employee share, PhilHealth split, Pag-IBIG cap, TRAIN income-tax
 * brackets) so payslips look right. They are NOT the official tables —
 * the external accountant must confirm the current SSS/PhilHealth/
 * Pag-IBIG contribution tables and BIR withholding table before live
 * payroll. The app's built-in payroll-tax engine is US-shaped (FICA/FUTA),
 * so the seeder disables it and books PH contributions as deductions.
 */
export const CAFE_MOTO_PAYROLL_ASSUMPTIONS = {
  sssEmployeeRateBp: 500, // 5.00% of monthly salary credit (mock cap below)
  sssEmployerRateBp: 1000, // 10.00%
  sssSalaryCreditCapCents: P(35000),
  philHealthTotalRateBp: 500, // 5% of basic, split 50/50 → 2.5% each
  philHealthFloorCents: P(10000),
  philHealthCeilingCents: P(100000),
  pagIbigEmployeeRateBp: 200, // 2% up to the ₱10,000 salary-credit cap → ₱200
  pagIbigEmployerRateBp: 200,
  pagIbigSalaryCreditCapCents: P(10000),
  /** TRAIN annual brackets: [floor ₱, rate bp, base tax ₱ at the floor]. */
  trainBrackets: [
    { floorCents: P(0), rateBp: 0, baseCents: P(0) },
    { floorCents: P(250000), rateBp: 1500, baseCents: P(0) },
    { floorCents: P(400000), rateBp: 2000, baseCents: P(22500) },
    { floorCents: P(800000), rateBp: 2500, baseCents: P(102500) },
    { floorCents: P(2000000), rateBp: 3000, baseCents: P(402500) },
    { floorCents: P(8000000), rateBp: 3500, baseCents: P(2202500) },
  ],
} as const;

// ---------------------------------------------------------------------------
// Validation (pure — unit-tested without a database)
// ---------------------------------------------------------------------------

export interface CafeMotoDataIssue {
  dataset: string;
  message: string;
}

/** Sanity-check the dataset itself. Returns [] when the data is coherent. */
export function validateCafeMotoData(): CafeMotoDataIssue[] {
  const issues: CafeMotoDataIssue[] = [];
  const checkUnique = (dataset: string, codes: string[]) => {
    const seen = new Set<string>();
    for (const c of codes) {
      if (seen.has(c)) issues.push({ dataset, message: `duplicate code ${c}` });
      seen.add(c);
    }
  };

  checkUnique("menu", CAFE_MOTO_MENU.map((m) => m.code));
  checkUnique("rooms", CAFE_MOTO_ROOMS.map((r) => r.code));
  checkUnique("services", CAFE_MOTO_SERVICES.map((s) => s.code));
  checkUnique("stock", CAFE_MOTO_STOCK.map((s) => s.code));
  checkUnique("employees", CAFE_MOTO_EMPLOYEES.map((e) => e.key));
  checkUnique(
    "sellable codes across datasets",
    [
      ...CAFE_MOTO_MENU.map((m) => m.code),
      ...CAFE_MOTO_ROOMS.map((r) => r.code),
      ...CAFE_MOTO_SERVICES.map((s) => s.code),
    ]
  );

  for (const m of [...CAFE_MOTO_MENU]) {
    if (m.priceCents <= 0) issues.push({ dataset: "menu", message: `${m.code} has a non-positive price` });
    if (m.costCents < 0 || m.costCents >= m.priceCents)
      issues.push({ dataset: "menu", message: `${m.code} cost must be below price` });
    if (!Number.isInteger(m.priceCents) || !Number.isInteger(m.costCents))
      issues.push({ dataset: "menu", message: `${m.code} amounts must be integer centavos` });
  }
  for (const r of CAFE_MOTO_ROOMS) {
    if (r.beds <= 0 || r.priceCents <= 0)
      issues.push({ dataset: "rooms", message: `${r.code} must have beds and a price` });
  }
  if (CAFE_MOTO_TOTAL_BEDS !== 36)
    issues.push({ dataset: "rooms", message: `brief implies 36 beds, data has ${CAFE_MOTO_TOTAL_BEDS}` });

  const supplierKeys = new Set(CAFE_MOTO_SUPPLIERS.map((s) => s.key));
  for (const s of CAFE_MOTO_STOCK) {
    if (!supplierKeys.has(s.supplierKey))
      issues.push({ dataset: "stock", message: `${s.code} references unknown supplier ${s.supplierKey}` });
    if (s.purchasePriceCents <= 0 || s.openingQty < 0)
      issues.push({ dataset: "stock", message: `${s.code} has invalid price/quantity` });
    if (s.lowStock && s.openingQty >= s.reorderPoint)
      issues.push({ dataset: "stock", message: `${s.code} is flagged low-stock but is at/above its reorder point` });
  }

  const stockCodes = new Set(CAFE_MOTO_STOCK.map((s) => s.code));
  const sellableCodes = new Set([
    ...CAFE_MOTO_MENU.map((m) => m.code),
    ...CAFE_MOTO_SERVICES.map((s) => s.code),
  ]);
  for (const b of CAFE_MOTO_BOMS) {
    if (!sellableCodes.has(b.assemblyCode))
      issues.push({ dataset: "boms", message: `${b.name} assembly ${b.assemblyCode} is not a sellable item` });
    for (const c of b.components)
      if (!stockCodes.has(c.stockCode))
        issues.push({ dataset: "boms", message: `${b.name} references unknown stock ${c.stockCode}` });
  }

  for (const c of [...CAFE_MOTO_SUPPLIERS, ...CAFE_MOTO_CUSTOMERS]) {
    if (c.tin && !/^\d{9}$/.test(c.tin))
      issues.push({ dataset: "contacts", message: `${c.key} TIN must be exactly 9 digits` });
    if (!c.email.includes("@"))
      issues.push({ dataset: "contacts", message: `${c.key} has no email` });
  }

  const bandNames = new Set<string>(CAFE_MOTO_COMP_BANDS.map((b) => b.name));
  for (const e of CAFE_MOTO_EMPLOYEES) {
    if (e.band && !bandNames.has(e.band))
      issues.push({ dataset: "employees", message: `${e.key} references unknown band ${e.band}` });
    if (e.compensationType === "salary" && e.monthlyCents <= 0)
      issues.push({ dataset: "employees", message: `${e.key} is salaried with no monthly pay` });
    if (e.compensationType === "hourly" && !(e.hourlyRateCents && e.hourlyRateCents > 0))
      issues.push({ dataset: "employees", message: `${e.key} is hourly with no hourly rate` });
  }

  for (const a of CAFE_MOTO_FIXED_ASSETS) {
    if (a.openingAccumulatedCents > a.costCents && a.costCents > 0)
      issues.push({ dataset: "fixed-assets", message: `${a.name} accumulated depreciation exceeds cost` });
  }

  return issues;
}
