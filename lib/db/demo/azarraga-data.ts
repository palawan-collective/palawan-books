/**
 * Azarraga Glass & Aluminum — demo dataset (pure data, no DB).
 *
 * Puerto Princesa City, Palawan. Fabrication and installation of aluminum
 * windows/doors, tempered glass shower enclosures, screens and structural
 * glazing (gazebos).
 *
 * PROVENANCE — read this before trusting any number:
 *   • CLIENT-DOCUMENTED — business name, address, phones, email, product
 *     lines and unit prices are taken from the client's own quotations
 *     supplied for this build (Q2026-600, -905, -930, -940, -945, -950,
 *     -955, -965, -995, -1000), a sample aluminum takeoff, and two purchase
 *     orders received (Whiteport PO 6300000071 for Napsan Chapel, Tagumpay
 *     PO 97043 for TARA HOSTEL EL NIDO toilet partitions). Each such row
 *     is marked `source: "client"` and the document number is in its note.
 *   • MOCK — staff, suppliers, customer identities, material costs, opening
 *     inventory, payroll, loans, TINs, bank accounts. Invented to make the
 *     demo behave like a real shop. Every mock identity uses a fictional
 *     name, an @example.com address and a 010-prefixed TIN, and most carry
 *     "(MOCK)" in the name so nobody mistakes them for real counterparties.
 *
 * Customer names are deliberately FICTIONAL even where the underlying
 * quotation was addressed to a real person: this dataset backs a public demo
 * URL. The project SHAPE is real (contractor, hotel, hospital, resort,
 * homeowner, government engineer); the names are not.
 *
 * Money: integer centavos (₱1.00 = 100), like every money column in the
 * schema. `P(1710)` reads as ₱1,710.00.
 *
 * VAT: the client's quotations all state "VAT not applied", which usually
 * means a non-VAT (percentage tax) seller. The demo is seeded VAT-REGISTERED
 * so the BIR 2550Q / input-VAT screens have data to show. Flip
 * AZARRAGA_VAT_REGISTERED to false for an accurate non-VAT model.
 */

/** Convert pesos (may be fractional, e.g. P(12.5)) to integer centavos. */
export const P = (pesos: number): number => Math.round(pesos * 100);

/** The organization slug. URL-safe version of the trading name. */
export const AZARRAGA_SLUG = "azarraga-glass";

/**
 * The demo is VAT-registered so the BIR screens are populated. Set false to
 * model a non-VAT (3% percentage tax) seller, matching the "VAT not applied"
 * wording on the client's quotations.
 */
export const AZARRAGA_VAT_REGISTERED = true;

// ---------------------------------------------------------------------------
// Demo login
// ---------------------------------------------------------------------------

export const AZARRAGA_LOGIN = {
  email: "demo@azarraga.demo",
  /** Shared demo password. Published on purpose — this org holds mock data only. */
  password: "5309",
  requestedUsername: "azarraga",
  displayName: "Demo Owner (Azarraga Glass & Aluminum)",
} as const;

// ---------------------------------------------------------------------------
// Organization identity
// ---------------------------------------------------------------------------

export const AZARRAGA_ORG = {
  name: "Azarraga Glass & Aluminum",
  registeredName: "Azarraga Glass and Aluminum",
  country: "Philippines",
  businessType: "Glass & aluminum fabrication and installation",
  defaultCurrency: "PHP",
  fiscalYearStartMonth: 1,
  countryCode: "PH",
  // MOCK BIR identifiers — replaced before any real bookkeeping.
  tin: "010-482-693-000",
  branchCode: "00000",
  rdoCode: "076",
  psicCode: "43302",
  taxType: "VAT",
  birEnabled: true,
  bir2303Url: null as string | null,
  isBirVerified: false,
  businessRegistrationNumber: "DTI-2024-0193872 (MOCK)",
  legalEntityType: "Sole Proprietorship",
  addressStreet: "South National Highway",
  addressBarangay: "Brgy. San Pedro",
  addressCity: "Puerto Princesa City",
  addressState: "Palawan",
  addressPostalCode: "5300",
  addressCountry: "Philippines",
  contactPhone: "+63 917 894 1339",
  contactEmail: "azarragaglass@gmail.com",
  contactWebsite: null as string | null,
  /** 70% down, 30% on installation — the client's standard terms. */
  defaultPaymentTerms: "15",
  industrySector: "Construction — glass & aluminum fabrication",
  uiMode: "Simple",
} as const;

/** Extra facts from the client's paperwork that have no column of their own. */
export const AZARRAGA_FACTS = {
  secondaryPhone: "0915-535-5233",
  standardTerms: "70% down payment on approval, 30% balance on installation",
  leadTimes: "7–15 working days (small jobs) to 60–90 working days (imported series / large projects)",
  inclusions: "Delivery and installation labour are included in quoted prices",
  crating: "Crating, shipping and delivery are quoted as a separate line (₱6,500–₱25,000 typical)",
  downPaymentNote: "Down payment is non-refundable; lead time starts once the site is ready",
  quotationSeries: "Q2026-600 to Q2026-1000",
  scopeNote:
    "Fabricates to order from shop drawings. Glass is sometimes excluded from a scope (frames only) and priced separately.",
} as const;

// ---------------------------------------------------------------------------
// Demo user accounts (all MOCK people on @demo.com / @example.com)
// ---------------------------------------------------------------------------

export interface DemoUserSeed {
  key: string;
  name: string;
  email: string;
  role: "owner" | "admin" | "member";
  customRole?: string;
  isSiteAdmin?: boolean;
  note: string;
}

export const AZARRAGA_USERS: DemoUserSeed[] = [
  {
    key: "owner",
    name: AZARRAGA_LOGIN.displayName,
    email: AZARRAGA_LOGIN.email,
    role: "owner",
    isSiteAdmin: true,
    note: "The demo login. Full access, including period lock and billing.",
  },
  {
    key: "manager",
    name: "Rico Salvador (Demo Operations Manager)",
    email: "manager@azarraga.demo",
    role: "admin",
    note: "Runs the shop floor and site crews. Approves bills, expenses and payroll.",
  },
  {
    key: "bookkeeper",
    name: "Liza Fernandez (Demo Bookkeeper)",
    email: "bookkeeper@azarraga.demo",
    role: "member",
    customRole: "Bookkeeper (Azarraga)",
    note: "Day-to-day bookkeeping without owner powers.",
  },
  {
    key: "estimator",
    name: "Paolo Reyes (Demo Estimator)",
    email: "estimator@azarraga.demo",
    role: "member",
    customRole: "Estimator / Sales",
    note: "Prepares quotations from takeoffs. Can create quotes and customers, not post journals.",
  },
  {
    key: "viewer",
    name: "Grace Lim (Demo Partner, read-only)",
    email: "viewer@azarraga.demo",
    role: "member",
    customRole: "Read-only",
    note: "Silent partner with view-only access, to test that mutating actions are refused.",
  },
];

// ---------------------------------------------------------------------------
// Revenue accounts
//
// These reuse the standard Philippine chart's revenue codes (4000–4080, 4900)
// and the seeder RENAMES them for a fabrication business, so no new account
// codes are invented and reports keep working.
// ---------------------------------------------------------------------------

export const REVENUE = {
  /** 4000 — windows, doors, fixed glazing (the bulk of turnover). */
  fabrication: "4000",
  /** 4010 — installation labour billed separately on out-of-town jobs. */
  installation: "4010",
  /** 4020 — shower enclosures and glass partitions. */
  shower: "4020",
  /** 4030 — repair, re-glazing, hardware replacement. */
  repairs: "4030",
  /** 4040 — hard-mesh screens and specialty screening. */
  screens: "4040",
  /** 4050 — crating, shipping, hauling charged to the customer. */
  delivery: "4050",
  /** 4080 — gazebos and structural glazing contracts. */
  structural: "4080",
  /** 4900 — scrap aluminum/glass sales and miscellaneous. */
  otherIncome: "4900",
} as const;

/** Account-name overrides applied to this org only (see the seeder). */
export const AZARRAGA_ACCOUNT_NAMES: Record<string, string> = {
  "4000": "Fabrication Sales — Windows, Doors & Fixed Glazing",
  "4010": "Installation & Site Labour",
  "4020": "Shower Enclosures & Glass Partitions",
  "4030": "Repair, Re-glazing & Hardware",
  "4040": "Screens, Mesh & Specialty",
  "4050": "Crating, Delivery & Hauling",
  "4060": "Scrap & Offcut Sales",
  "4070": "Merchandise & Accessories",
  "4080": "Gazebo & Structural Glazing",
  "4900": "Other Income",
  // Display-name overrides for PH-template accounts that carry a fabrication
  // meaning here. Codes are untouched (several are addressed by code inside
  // journal-automation), only the printed names change.
  "1300": "Materials, Glass & Hardware Inventory",
  "1640": "Fabrication Plant & Equipment",
  "1650": "Delivery Truck & Service Vehicles",
  "1720": "Accumulated Depreciation — Fabrication Plant",
  "1730": "Accumulated Depreciation — Vehicles",
  "5070": "Subcontract & Direct Site Costs",
  "5210": "Utilities — Electricity (Shop 3-Phase)",
};

// ---------------------------------------------------------------------------
// Product catalogue — fabricated units the shop sells
//
// Every price below is the client's own quoted unit price for that exact
// size/series. Where a quotation listed a quantity, the unit price is the
// line subtotal divided by that quantity.
// ---------------------------------------------------------------------------

export interface ProductSeed {
  code: string;
  name: string;
  description: string;
  category: string;
  /** VAT-inclusive selling price, centavos. */
  priceCents: number;
  /** Estimated material + labour cost, centavos (MOCK-FILL, ~62–74% of price). */
  costCents: number;
  revenueAccountCode: string;
  unit: string;
  /** "client" = price taken from a quotation. "mock" = invented. */
  source: "client" | "mock";
  /** Quotation the price came from, for auditability. */
  sourceDoc?: string;
  isActive?: boolean;
}

export const AZARRAGA_PRODUCTS: ProductSeed[] = [
  // ─── 900 Series sliding windows (black frame, 6mm clear) ────────────────
  { code: "WIN-900-0606", name: "900 Series Sliding Window 0.60 × 0.60", description: "Black frame, 6mm clear glass, 2-panel slide", category: "Sliding Windows", priceCents: P(1710), costCents: P(1180), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "Q2026-945" },
  { code: "WIN-900-1211", name: "900 Series Sliding Window 1.20 × 1.10", description: "Black frame, 6mm clear glass, 2-panel slide", category: "Sliding Windows", priceCents: P(4440), costCents: P(3080), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "Q2026-945" },
  { code: "WIN-900-2511", name: "900 Series Sliding Window 2.50 × 1.10", description: "Black frame, 6mm clear glass, 3-panel slide", category: "Sliding Windows", priceCents: P(14950), costCents: P(10400), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "Q2026-945" },
  { code: "WIN-900-HM-1611", name: "900 Series Sliding Window w/ HardMesh 1.60 × 0.75", description: "Light Wengue frame, 6mm clear glass, hard-mesh screen", category: "Sliding Windows", priceCents: P(8710), costCents: P(6050), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "Q2026-905" },
  { code: "WIN-900-HM-1210", name: "900 Series Sliding Window w/ HardMesh 1.20 × 1.01", description: "Light Wengue frame, 6mm clear glass, hard-mesh screen", category: "Sliding Windows", priceCents: P(8710), costCents: P(6050), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "Q2026-905" },

  // ─── 798 Series sliding (heavy residential) ─────────────────────────────
  { code: "WIN-798-2409", name: "798 Series Sliding Window 2.40 × 0.90", description: "Black frame, 6mm clear glass, 3-panel slide", category: "Sliding Windows", priceCents: P(17280), costCents: P(12000), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "Q2026-965" },
  { code: "WIN-798-TR-1216", name: "798 Series Sliding Window w/ Transom 1.20 × 1.60", description: "Black frame on 1×3 tubular, 6mm clear, fixed transom above", category: "Sliding Windows", priceCents: P(4710), costCents: P(3270), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "Q2026-965" },
  { code: "WIN-798-SU-07512", name: "798 Series Slide-Up Window 0.75 × 1.20", description: "Black frame, 6mm reflective bronze, slide-up sash", category: "Sliding Windows", priceCents: P(2920), costCents: P(2030), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "Q2026-940" },

  // ─── 130 Series sliding (Golden Oak, 10mm reflective bronze) ────────────
  { code: "WIN-130-5147", name: "130 Series Sliding Window 51\" × 47\"", description: "Golden Oak frame, 10mm reflective bronze glass", category: "Sliding Windows", priceCents: P(22880), costCents: P(15900), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "Q2026-930" },
  { code: "WIN-130-7047", name: "130 Series Sliding Window 70\" × 47\"", description: "Golden Oak frame, 10mm reflective bronze glass, wide span", category: "Sliding Windows", priceCents: P(31295), costCents: P(21750), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "Q2026-930" },
  { code: "WIN-130-3527", name: "130 Series Sliding Window 35\" × 27\"", description: "Golden Oak frame, 10mm reflective bronze glass, small opening", category: "Sliding Windows", priceCents: P(13915), costCents: P(9670), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "Q2026-930" },

  // ─── 38 Series awning & casement ────────────────────────────────────────
  { code: "WIN-38-AWN-0604", name: "38 Series Awning Window 0.60 × 0.45", description: "Black frame, 6mm annealed clear, top-hinged vent", category: "Awning & Casement", priceCents: P(1720), costCents: P(1190), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "Q2026-965" },
  { code: "WIN-38-AWN-2424", name: "38 Series Awning Window 2.40 × 2.40", description: "Black frame on 1×3 tubular, 6mm annealed clear, multi-vent", category: "Awning & Casement", priceCents: P(34560), costCents: P(24000), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "Q2026-965" },
  { code: "WIN-38-AWN-HM-1504", name: "38 Series Awning w/ HardMesh 1.50 × 0.40", description: "Light Wengue frame, 6mm annealed clear, hard-mesh screen", category: "Awning & Casement", priceCents: P(7570), costCents: P(5260), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "Q2026-905" },
  { code: "WIN-38-CAS-1010", name: "38 Series Casement Window 1.00 × 1.01", description: "Light Wengue frame, 6mm annealed clear, side-hung casement", category: "Awning & Casement", priceCents: P(7110), costCents: P(4940), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "Q2026-905" },
  { code: "WIN-38-CAS-2010", name: "38 Series Casement Window 2.00 × 1.01", description: "Light Wengue frame, 6mm annealed clear, wide casement", category: "Awning & Casement", priceCents: P(16750), costCents: P(11640), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "Q2026-905" },

  // ─── Fixed glazing ──────────────────────────────────────────────────────
  { code: "WIN-FIX-13-1012", name: "Fixed Glass on 1×3 Tubular 1.00 × 1.20", description: "Black frame, 6mm annealed clear, non-opening lite", category: "Fixed Glazing", priceCents: P(2580), costCents: P(1790), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "Q2026-965" },
  { code: "WIN-FIX-13-2522", name: "Fixed Glass on 1¾×3 Tubular 2.50 × 2.20", description: "Light Wengue frame, 6mm annealed clear, large fixed panel", category: "Fixed Glazing", priceCents: P(20050), costCents: P(13930), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "Q2026-905" },
  { code: "WIN-FIX-174-4917", name: "Fixed Glass on 1¾×4 Tubular 4.90 × 1.70", description: "Black frame, 6mm annealed clear, full-height fixed panel", category: "Fixed Glazing", priceCents: P(31870), costCents: P(22140), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "Q2026-955" },
  { code: "WIN-FIX-SOBC-1817", name: "Fixed Window on SOBC 1.80 × 1.70", description: "Black square open channel, 6mm tempered frosted glass", category: "Fixed Glazing", priceCents: P(9680), costCents: P(6730), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "Q2026-955" },

  // ─── Jalouplus 4" jalousie windows — Napsan Chapel / The Miren Enclaves (Whitestone PO 6300000071) ───
  { code: "WIN-JALP-0614", name: "Jalouplus 4\" Jalousie Window 0.60 × 1.35 (15 blades, bronze)", description: "Jalouplus 4\" frame, 15 blades, 6mm bronze annealed glass, 6-month mechanism warranty", category: "Jalousie Windows", priceCents: P(1800), costCents: P(1224), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "PO 6300000071 / PR 80001905 (Whitestone / Napsan Chapel)" },
  { code: "WIN-JALP-10408", name: "Jalouplus 4\" Jalousie Window 1.04 × 0.80 (9 blades, black tubular jamb)", description: "Jalouplus 4\" frame, 9 blades, 6mm bronze annealed glass, tubular jamb black", category: "Jalousie Windows", priceCents: P(4450), costCents: P(3026), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "PO 6300000071 / PR 80001905 (Whitestone / Napsan Chapel)" },
  { code: "WIN-JALP-06806", name: "Jalouplus 4\" Jalousie Window 0.68 × 0.60 (7 blades, 4 panels, black)", description: "Jalouplus 4\" frame, 4 panels, 7 blades, 6mm bronze annealed glass, tubular jamb black", category: "Jalousie Windows", priceCents: P(9000), costCents: P(6120), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "PO 6300000071 / PR 80001905 (Whitestone / Napsan Chapel)" },

  // ─── Doors ──────────────────────────────────────────────────────────────
  { code: "DR-ED-S-0925", name: "Single Leaf ED Door w/ Transom 0.90 × 2.50", description: "1¾×4 tubular frame, black, 6mm annealed clear, fixed transom", category: "Doors", priceCents: P(11450), costCents: P(7950), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "Q2026-965" },
  { code: "DR-ED-D-1625", name: "Double Leaf ED Door w/ Transom 1.60 × 2.50", description: "1¾×4 tubular frame, black, 6mm annealed clear, pair + transom", category: "Doors", priceCents: P(23080), costCents: P(16030), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "Q2026-965" },
  { code: "DR-ED-D-1225", name: "Double Leaf ED Door w/ Transom 1.20 × 2.50", description: "1¾×4 tubular frame, black, 6mm annealed clear, narrow pair", category: "Doors", priceCents: P(15890), costCents: P(11040), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "Q2026-965" },
  { code: "DR-ALCO-0721", name: "Alco Door w/ YP200 0.70 × 2.10", description: "Light Wengue frame and body, YP200 panel, service door", category: "Doors", priceCents: P(12780), costCents: P(8880), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "Q2026-905" },
  { code: "DR-ALCO-D-1621", name: "Double Leaf Alco Door w/ YP200 1.65 × 2.10", description: "Light Wengue frame and body, YP200 panels, main entrance", category: "Doors", priceCents: P(25640), costCents: P(17810), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "Q2026-905" },
  { code: "DR-ALCO-LOUV-0821", name: "Alco Louver YP200 Door 0.80 × 2.10", description: "Light Wengue frame, louvered YP200 — utility / CR door", category: "Doors", priceCents: P(13800), costCents: P(9590), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "Q2026-905" },
  { code: "DR-SLD-900-2521", name: "900 Series Sliding Door w/ HardMesh 2.50 × 2.10", description: "Light Wengue frame, 6mm annealed clear, hard-mesh screen", category: "Doors", priceCents: P(33100), costCents: P(23000), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "Q2026-905" },
  { code: "DR-SLD-900-48521", name: "900 Series Sliding Door w/ HardMesh 4.85 × 2.10", description: "Light Wengue frame, 6mm annealed clear, wide 4-panel slide", category: "Doors", priceCents: P(53440), costCents: P(37130), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "Q2026-905" },
  { code: "DR-FRAMELESS-1228", name: "Frameless Double Leaf Swing Door + Transom 2.15 × 2.80", description: "12mm tempered clear, complete patch fittings, floor springs", category: "Doors", priceCents: P(60510), costCents: P(42000), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "client", sourceDoc: "Q2026-955" },

  // ─── Shower enclosures & glass partitions ───────────────────────────────
  { code: "SHW-FR-8316", name: "Frameless Frosted Shower Partition 0.83 × 1.645", description: "10mm tempered frosted glass, frameless, wall-mounted", category: "Shower & Partitions", priceCents: P(7150), costCents: P(4970), revenueAccountCode: REVENUE.shower, unit: "set", source: "client", sourceDoc: "Q2026-995" },
  { code: "SHW-SS-9521", name: "Shower Partition w/ Stainless Support 0.955 × 2.100", description: "10mm tempered clear glass, stainless tubular 2×2 support", category: "Shower & Partitions", priceCents: P(14560), costCents: P(10120), revenueAccountCode: REVENUE.shower, unit: "set", source: "client", sourceDoc: "Q2026-950" },
  { code: "SHW-SLD-7384", name: "Sliding Shower Enclosure 73\" × 84\"", description: "10mm tempered clear, sliding panels, complete accessories", category: "Shower & Partitions", priceCents: P(19500), costCents: P(13550), revenueAccountCode: REVENUE.shower, unit: "set", source: "mock", sourceDoc: "Q2026-930 (price MOCK — quotation left this line unpriced)" },

  // ─── Project-grade frameless shower enclosures — TARA HOSTEL EL NIDO (Tagumpay PO 97043) ───
  { code: "SHW-FR-SL-889", name: "Frameless Shower Enclosure — Swing + Sliding Door 8.89 m²", description: "10mm tempered frosted glass, frameless, toilet partitions 3F (TARA HOSTEL EL NIDO)", category: "Shower & Partitions", priceCents: P(56074.2), costCents: P(38130), revenueAccountCode: REVENUE.shower, unit: "set", source: "client", sourceDoc: "PO 97043 (Tagumpay / TARA HOSTEL EL NIDO) · MRS TCAT08090" },
  { code: "SHW-FR-SW-8934", name: "Frameless Shower Enclosure — Swing Door 8.934 m²", description: "10mm tempered frosted glass, frameless, toilet partitions 3F (TARA HOSTEL EL NIDO)", category: "Shower & Partitions", priceCents: P(56351.75), costCents: P(38319), revenueAccountCode: REVENUE.shower, unit: "set", source: "client", sourceDoc: "PO 97043 (Tagumpay / TARA HOSTEL EL NIDO) · MRS TCAT08090" },
  { code: "SHW-FR-SL-795", name: "Frameless Shower Enclosure — Swing + Sliding Door 7.95 m²", description: "10mm tempered frosted glass, frameless, toilet partitions 3F (TARA HOSTEL EL NIDO)", category: "Shower & Partitions", priceCents: P(50145.1), costCents: P(34099), revenueAccountCode: REVENUE.shower, unit: "set", source: "client", sourceDoc: "PO 97043 (Tagumpay / TARA HOSTEL EL NIDO) · MRS TCAT08090" },
  { code: "SHW-FR-2SW-897", name: "Frameless Shower Enclosure — Swing Door w/ 2 Swing Doors 8.97 m²", description: "10mm tempered frosted glass, frameless, toilet partitions 3F (TARA HOSTEL EL NIDO)", category: "Shower & Partitions", priceCents: P(56578.8), costCents: P(38473), revenueAccountCode: REVENUE.shower, unit: "set", source: "client", sourceDoc: "PO 97043 (Tagumpay / TARA HOSTEL EL NIDO) · MRS TCAT08090" },
  { code: "SHW-FR-SL-1125", name: "Frameless Shower Enclosure — Swing + Sliding Door 11.25 m²", description: "10mm tempered frosted glass, frameless, toilet partitions 3F (TARA HOSTEL EL NIDO)", category: "Shower & Partitions", priceCents: P(70960.45), costCents: P(48253), revenueAccountCode: REVENUE.shower, unit: "set", source: "client", sourceDoc: "PO 97043 (Tagumpay / TARA HOSTEL EL NIDO) · MRS TCAT08090" },

  // ─── Screens & specialties ──────────────────────────────────────────────
  { code: "SPL-HM-2730", name: "Screen Division w/ Swing Screen Door 2.70 × 3.00", description: "Black frame, hard mesh, swing screen door", category: "Screens & Specialty", priceCents: P(24820), costCents: P(17240), revenueAccountCode: REVENUE.screens, unit: "set", source: "client", sourceDoc: "Q2026-995" },
  { code: "SPL-COUNTER-0911", name: "Fixed Counter Glass w/ Speak-hole 0.90 × 1.10", description: "6mm reflective bronze, speak-hole and pass-through notch", category: "Screens & Specialty", priceCents: P(2920), costCents: P(2030), revenueAccountCode: REVENUE.screens, unit: "set", source: "client", sourceDoc: "Q2026-940" },

  // ─── Gazebo / structural glazing ────────────────────────────────────────
  { code: "SPL-GAZEBO-3170", name: "Gazebo — Fixed Glass + Single ED Door (31.70 m²)", description: "1¾×4 tubular frame, black, 6mm annealed clear/bronze", category: "Structural Glazing", priceCents: P(90660), costCents: P(63500), revenueAccountCode: REVENUE.structural, unit: "set", source: "client", sourceDoc: "Q2026-1000" },
  { code: "SPL-GAZEBO-WIN-3170", name: "Gazebo — Fixed Glass + ED Door + 3 Sliding Windows (31.70 m²)", description: "As above plus 3 sets of 1.00 × 1.00 sliding windows", category: "Structural Glazing", priceCents: P(98980), costCents: P(69300), revenueAccountCode: REVENUE.structural, unit: "set", source: "client", sourceDoc: "Q2026-1000" },

  // ─── Discontinued example (so the tester can see an inactive item) ───────
  { code: "WIN-OLD-JAL-0606", name: "Jalousie Window 0.60 × 0.60 (discontinued)", description: "No longer fabricated — kept inactive on purpose", category: "Sliding Windows", priceCents: P(1450), costCents: P(1100), revenueAccountCode: REVENUE.fabrication, unit: "set", source: "mock", isActive: false },
];

// ---------------------------------------------------------------------------
// Services — installation, delivery, repair
// ---------------------------------------------------------------------------

export interface ServiceSeed {
  code: string;
  name: string;
  description: string;
  category: string;
  priceCents: number;
  costCents: number;
  revenueAccountCode: string;
  unit: string;
  source: "client" | "mock";
}

export const AZARRAGA_SERVICES: ServiceSeed[] = [
  { code: "SVC-CRATING", name: "Crating, Shipping & Delivery", description: "Packing, crating and delivery to site. Quoted per job.", category: "Delivery", priceCents: P(6500), costCents: P(4200), revenueAccountCode: REVENUE.delivery, unit: "job", source: "client" },
  { code: "SVC-DELIVER-OUT", name: "Out-of-Town Delivery & Installation", description: "Hauling and installation outside Puerto Princesa proper (Narra, Port Barton, San Vicente)", category: "Delivery", priceCents: P(10000), costCents: P(7100), revenueAccountCode: REVENUE.installation, unit: "job", source: "client" },
  { code: "SVC-SITE-MEASURE", name: "Site Measurement & Final Measurement", description: "Site visit, template and final measurement before fabrication", category: "Site Work", priceCents: P(500), costCents: P(320), revenueAccountCode: REVENUE.installation, unit: "visit", source: "mock" },
  { code: "SVC-INSTALL-DAY", name: "Installation Crew (per day)", description: "Two-man installation crew, one day on site", category: "Site Work", priceCents: P(3500), costCents: P(2400), revenueAccountCode: REVENUE.installation, unit: "day", source: "mock" },
  { code: "SVC-REGLASS", name: "Re-glazing / Glass Replacement", description: "Supply and fit replacement glass into an existing frame", category: "Repair", priceCents: P(1800), costCents: P(1150), revenueAccountCode: REVENUE.repairs, unit: "m²", source: "mock" },
  { code: "SVC-REALIGN", name: "Sliding Panel Realignment & Roller Replacement", description: "Rehang panels, replace rollers and locks on a sliding unit", category: "Repair", priceCents: P(1200), costCents: P(680), revenueAccountCode: REVENUE.repairs, unit: "unit", source: "mock" },
  { code: "SVC-RESCREEN", name: "Hard-Mesh Re-screening", description: "Replace hard-mesh screen on one panel", category: "Repair", priceCents: P(850), costCents: P(430), revenueAccountCode: REVENUE.repairs, unit: "panel", source: "mock" },
  { code: "SVC-HARDWARE", name: "Hardware Replacement Visit", description: "Replace handles, hinges, locks or weatherstrip on site", category: "Repair", priceCents: P(800), costCents: P(450), revenueAccountCode: REVENUE.repairs, unit: "visit", source: "mock" },
  { code: "SVC-SCRAP", name: "Aluminum & Glass Offcut Buy-Back", description: "Scrap offcuts sold back to the recycler (other income)", category: "Other", priceCents: P(2500), costCents: P(0), revenueAccountCode: REVENUE.otherIncome, unit: "lot", source: "mock" },
];

// ---------------------------------------------------------------------------
// Materials & hardware (what the shop actually stocks)
// ---------------------------------------------------------------------------

export interface StockItemSeed {
  code: string;
  name: string;
  description: string;
  category: string;
  unit: string;
  purchasePriceCents: number;
  openingQty: number;
  reorderPoint: number;
  supplierKey: string;
  warehouseCode: string;
  costMethod?: "average" | "fifo";
  tracking?: "none" | "lot" | "serial" | "batch";
  lowStock?: boolean;
  isActive?: boolean;
}

export const AZARRAGA_STOCK: StockItemSeed[] = [
  // ─── Aluminum extrusions (6 m bars) ─────────────────────────────────────
  { code: "ALU-900-SLD", name: "900 Series Sliding Frame Extrusion (6m bar)", description: "Black anodized/powder-coated sliding frame, 6.0 m bar (MOCK cost)", category: "Aluminum Profiles", unit: "bar", purchasePriceCents: P(980), openingQty: 64, reorderPoint: 20, supplierKey: "alu-distributor", warehouseCode: "WH-SHOP" },
  { code: "ALU-798-SLD", name: "798 Series Sliding Frame Extrusion (6m bar)", description: "Heavy residential sliding series, 6.0 m bar (MOCK cost)", category: "Aluminum Profiles", unit: "bar", purchasePriceCents: P(1240), openingQty: 48, reorderPoint: 18, supplierKey: "alu-distributor", warehouseCode: "WH-SHOP" },
  { code: "ALU-38-AWN", name: "38 Series Awning/Casement Extrusion (6m bar)", description: "Awning and casement series, 6.0 m bar (MOCK cost)", category: "Aluminum Profiles", unit: "bar", purchasePriceCents: P(870), openingQty: 52, reorderPoint: 20, supplierKey: "alu-distributor", warehouseCode: "WH-SHOP" },
  { code: "ALU-130-SLD", name: "130 Series Sliding Extrusion (6m bar)", description: "Golden Oak finish, imported series, 6.0 m bar (MOCK cost)", category: "Aluminum Profiles", unit: "bar", purchasePriceCents: P(1680), openingQty: 22, reorderPoint: 12, supplierKey: "alu-distributor", warehouseCode: "WH-SHOP" },
  { code: "ALU-TUB-1X3", name: "Tubular Aluminum 1\" × 3\" (6m bar)", description: "General framing tube, black, 6.0 m bar (MOCK cost)", category: "Aluminum Profiles", unit: "bar", purchasePriceCents: P(690), openingQty: 78, reorderPoint: 30, supplierKey: "alu-distributor", warehouseCode: "WH-SHOP" },
  { code: "ALU-TUB-175X4", name: "Tubular Aluminum 1¾\" × 4\" (6m bar)", description: "Door/entrance framing tube, black, 6.0 m bar (MOCK cost)", category: "Aluminum Profiles", unit: "bar", purchasePriceCents: P(1150), openingQty: 44, reorderPoint: 20, supplierKey: "alu-distributor", warehouseCode: "WH-SHOP" },
  { code: "ALU-SOBC", name: "Square Open Black Channel (6m bar)", description: "SOBC for fixed glazing, 6.0 m bar (MOCK cost)", category: "Aluminum Profiles", unit: "bar", purchasePriceCents: P(520), openingQty: 36, reorderPoint: 15, supplierKey: "alu-distributor", warehouseCode: "WH-SHOP" },
  { code: "ALU-SASH", name: "Sash / Leaf Profile (6m bar)", description: "Operable sash and leaf framing, 6.0 m bar (MOCK cost)", category: "Aluminum Profiles", unit: "bar", purchasePriceCents: P(740), openingQty: 58, reorderPoint: 24, supplierKey: "alu-distributor", warehouseCode: "WH-SHOP" },
  { code: "ALU-CORNER", name: "90° Corner Post (6m bar)", description: "Corner mullion for corner window units, 6.0 m bar (MOCK cost)", category: "Aluminum Profiles", unit: "bar", purchasePriceCents: P(1420), openingQty: 6, reorderPoint: 8, supplierKey: "alu-distributor", warehouseCode: "WH-SHOP", lowStock: true },
  { code: "ALU-ALCO-YP200", name: "Alco YP200 Panel / Frame Set", description: "Pre-formed alco door panel with YP200 core (MOCK cost)", category: "Aluminum Profiles", unit: "set", purchasePriceCents: P(4300), openingQty: 10, reorderPoint: 4, supplierKey: "hardware-supplier", warehouseCode: "WH-SHOP" },
  { code: "STEEL-TUB-1X3", name: "Primered Steel Tubular 1\" × 3\" (6m bar)", description: "For primered-steel casement jobs (MOCK cost)", category: "Steel", unit: "bar", purchasePriceCents: P(540), openingQty: 24, reorderPoint: 10, supplierKey: "steel-supplier", warehouseCode: "WH-SHOP" },

  // ─── Glass (priced per square metre of cut glass) ───────────────────────
  { code: "GLS-6-CLEAR", name: "6mm Annealed Clear Glass (m²)", description: "Standard clear float, cut to size (MOCK cost)", category: "Glass", unit: "m²", purchasePriceCents: P(520), openingQty: 210, reorderPoint: 80, supplierKey: "glass-plant", warehouseCode: "WH-GLASS", costMethod: "fifo", tracking: "lot" },
  { code: "GLS-6-BRONZE", name: "6mm Annealed Bronze Glass (m²)", description: "Bronze-tinted annealed float (MOCK cost)", category: "Glass", unit: "m²", purchasePriceCents: P(610), openingQty: 96, reorderPoint: 40, supplierKey: "glass-plant", warehouseCode: "WH-GLASS", costMethod: "fifo", tracking: "lot" },
  { code: "GLS-6-REFL-BRZ", name: "6mm Reflective Bronze Glass (m²)", description: "Reflective coated bronze (MOCK cost)", category: "Glass", unit: "m²", purchasePriceCents: P(780), openingQty: 64, reorderPoint: 30, supplierKey: "glass-plant", warehouseCode: "WH-GLASS", costMethod: "fifo", tracking: "lot" },
  { code: "GLS-6-TEMP-FROST", name: "6mm Tempered Frosted Glass (m²)", description: "Tempered and acid-etched (MOCK cost)", category: "Glass", unit: "m²", purchasePriceCents: P(1180), openingQty: 42, reorderPoint: 20, supplierKey: "glass-plant", warehouseCode: "WH-GLASS", costMethod: "fifo", tracking: "lot" },
  { code: "GLS-10-TEMP-CLEAR", name: "10mm Tempered Clear Glass (m²)", description: "Shower and partition grade (MOCK cost)", category: "Glass", unit: "m²", purchasePriceCents: P(1850), openingQty: 38, reorderPoint: 18, supplierKey: "glass-plant", warehouseCode: "WH-GLASS", costMethod: "fifo", tracking: "lot" },
  { code: "GLS-10-TEMP-FROST", name: "10mm Tempered Frosted Glass (m²)", description: "Frosted shower grade (MOCK cost)", category: "Glass", unit: "m²", purchasePriceCents: P(2050), openingQty: 14, reorderPoint: 16, supplierKey: "glass-plant", warehouseCode: "WH-GLASS", costMethod: "fifo", tracking: "lot", lowStock: true },
  { code: "GLS-12-TEMP-CLEAR", name: "12mm Tempered Clear Glass (m²)", description: "Frameless door grade (MOCK cost)", category: "Glass", unit: "m²", purchasePriceCents: P(2600), openingQty: 22, reorderPoint: 10, supplierKey: "glass-plant", warehouseCode: "WH-GLASS", costMethod: "fifo", tracking: "lot" },
  { code: "GLS-34-IGU", name: "34mm Insulated Glass Unit (m²)", description: "Double-glazed unit for thermally broken frames (MOCK cost)", category: "Glass", unit: "m²", purchasePriceCents: P(3400), openingQty: 0, reorderPoint: 8, supplierKey: "glass-plant", warehouseCode: "WH-GLASS", costMethod: "fifo", tracking: "lot", lowStock: true },

  // ─── Hardware & accessories ─────────────────────────────────────────────
  { code: "HW-ROLLER", name: "Sliding Panel Roller Assembly", description: "Nylon roller pair with housing (MOCK cost)", category: "Hardware", unit: "set", purchasePriceCents: P(95), openingQty: 240, reorderPoint: 80, supplierKey: "hardware-supplier", warehouseCode: "WH-SHOP" },
  { code: "HW-LOCK-SLD", name: "Sliding Window / Door Lock", description: "Black mortise lock with keeper (MOCK cost)", category: "Hardware", unit: "set", purchasePriceCents: P(180), openingQty: 120, reorderPoint: 40, supplierKey: "hardware-supplier", warehouseCode: "WH-SHOP" },
  { code: "HW-HANDLE-BLK", name: "Black Handle Set", description: "Lever handle and rosette, matte black (MOCK cost)", category: "Hardware", unit: "set", purchasePriceCents: P(240), openingQty: 88, reorderPoint: 30, supplierKey: "hardware-supplier", warehouseCode: "WH-SHOP" },
  { code: "HW-HINGE-CONC", name: "Concealed Door Hinge", description: "3D adjustable concealed hinge (MOCK cost)", category: "Hardware", unit: "piece", purchasePriceCents: P(320), openingQty: 64, reorderPoint: 24, supplierKey: "hardware-supplier", warehouseCode: "WH-SHOP" },
  { code: "HW-FLOOR-SPRING", name: "Floor Spring / Patch Fitting Set", description: "Frameless door floor spring and patch fittings (MOCK cost)", category: "Hardware", unit: "set", purchasePriceCents: P(3850), openingQty: 8, reorderPoint: 4, supplierKey: "hardware-supplier", warehouseCode: "WH-SHOP" },
  { code: "HW-SS-SUPPORT", name: "Stainless Tubular Support 2\" × 2\" (m)", description: "Shower partition support bar, per metre (MOCK cost)", category: "Hardware", unit: "m", purchasePriceCents: P(680), openingQty: 42, reorderPoint: 15, supplierKey: "hardware-supplier", warehouseCode: "WH-SHOP" },
  { code: "HW-MESH", name: "Hard Mesh Screen Roll (m²)", description: "Stainless hard mesh for screens and awning windows (MOCK cost)", category: "Hardware", unit: "m²", purchasePriceCents: P(420), openingQty: 55, reorderPoint: 20, supplierKey: "hardware-supplier", warehouseCode: "WH-SHOP" },
  { code: "HW-WEATHER", name: "EPDM Weatherstrip (m)", description: "Seal for operable sashes and doors (MOCK cost)", category: "Hardware", unit: "m", purchasePriceCents: P(48), openingQty: 480, reorderPoint: 150, supplierKey: "hardware-supplier", warehouseCode: "WH-SHOP" },
  { code: "HW-SILICONE", name: "Structural Silicone Sealant (tube)", description: "Weatherproofing and glazing sealant (MOCK cost)", category: "Consumables", unit: "tube", purchasePriceCents: P(310), openingQty: 96, reorderPoint: 36, supplierKey: "hardware-supplier", warehouseCode: "WH-SHOP" },
  { code: "HW-RIVET", name: "Rivets & Self-Drilling Screws (box)", description: "Assembly fasteners, assorted (MOCK cost)", category: "Consumables", unit: "box", purchasePriceCents: P(420), openingQty: 30, reorderPoint: 12, supplierKey: "hardware-supplier", warehouseCode: "WH-SHOP" },
  { code: "CON-DISC-DIAMOND", name: "Diamond Cutting Disc (piece)", description: "Glass and aluminum cutting blades (MOCK cost)", category: "Consumables", unit: "piece", purchasePriceCents: P(560), openingQty: 18, reorderPoint: 8, supplierKey: "hardware-supplier", warehouseCode: "WH-SHOP" },
  { code: "CON-PAINT-RAL9005", name: "RAL 9005 Touch-Up Paint (can)", description: "Matte black touch-up for site repairs (MOCK cost)", category: "Consumables", unit: "can", purchasePriceCents: P(380), openingQty: 3, reorderPoint: 6, supplierKey: "hardware-supplier", warehouseCode: "WH-SHOP", lowStock: true },
  { code: "CON-GLOVES", name: "Cut-Resistant Gloves (pair)", description: "Glass-handling PPE (MOCK cost)", category: "Safety", unit: "pair", purchasePriceCents: P(180), openingQty: 36, reorderPoint: 15, supplierKey: "hardware-supplier", warehouseCode: "WH-SHOP" },
  { code: "CON-TARP", name: "Site Protection Tarp (piece)", description: "Floor and furniture protection during installation (MOCK cost)", category: "Safety", unit: "piece", purchasePriceCents: P(650), openingQty: 8, reorderPoint: 4, supplierKey: "hardware-supplier", warehouseCode: "WH-SHOP" },
  { code: "CON-OLD-CLEARSEAL", name: "Clear Sealant 300ml (discontinued)", description: "Replaced by structural silicone — inactive item example (MOCK)", category: "Consumables", unit: "tube", purchasePriceCents: P(240), openingQty: 5, reorderPoint: 0, supplierKey: "hardware-supplier", warehouseCode: "WH-SHOP", isActive: false },
];

/** Opening inventory value implied by the stock list. */
export const AZARRAGA_OPENING_INVENTORY_CENTS = AZARRAGA_STOCK.reduce(
  (s, i) => s + i.purchasePriceCents * i.openingQty,
  0
);

// ---------------------------------------------------------------------------
// Contacts — suppliers, customers (identities fictional, shapes real)
// ---------------------------------------------------------------------------

export interface ContactSeed {
  key: string;
  name: string;
  type: "customer" | "supplier" | "both";
  email: string;
  phone?: string;
  tin?: string;
  city?: string;
  paymentTermsDays: number;
  currencyCode?: string;
  creditLimitCents?: number;
  isTaxExempt?: boolean;
  defaultAccountCode?: string;
  notes: string;
  people?: { name: string; email: string; jobTitle: string; isPrimary?: boolean }[];
}

export const AZARRAGA_SUPPLIERS: ContactSeed[] = [
  { key: "alu-distributor", name: "Southline Aluminum Systems Inc. (MOCK)", type: "supplier", email: "orders@southlinealu.example.com", phone: "+63 917 000 0401", tin: "010400501", city: "Manila", paymentTermsDays: 30, defaultAccountCode: "5000", notes: "MOCK principal distributor for 38/798/900/130 series extrusions and tubular stock. Delivered by sea freight to Puerto Princesa, 10–14 days.", people: [{ name: "Dennis Uy (MOCK)", email: "dennis@southlinealu.example.com", jobTitle: "Account manager", isPrimary: true }] },
  { key: "glass-plant", name: "Batangas Float Glass Plant (MOCK)", type: "supplier", email: "sales@batangasfloat.example.com", phone: "+63 43 000 0402", tin: "010400502", city: "Batangas City", paymentTermsDays: 30, defaultAccountCode: "5000", notes: "MOCK glass plant: annealed, reflective, tempered and IGU supply. Cut-to-size orders ship 7–10 days; tempered work adds 5 days." },
  { key: "hardware-supplier", name: "Prime Hardware & Sealants Trading (MOCK)", type: "supplier", email: "sales@primehardware.example.com", phone: "+63 917 000 0403", tin: "010400503", city: "Puerto Princesa", paymentTermsDays: 15, defaultAccountCode: "5000", notes: "MOCK local supplier: rollers, locks, handles, hinges, floor springs, mesh, silicone, PPE." },
  { key: "steel-supplier", name: "Palawan Steel & Tubular Supply (MOCK)", type: "supplier", email: "orders@palawansteel.example.com", phone: "+63 917 000 0404", tin: "010400504", city: "Puerto Princesa", paymentTermsDays: 15, defaultAccountCode: "5000", notes: "MOCK supplier for primered steel tubular used on steel casement jobs." },
  { key: "trucking", name: "San Pedro Hauling Services (MOCK)", type: "supplier", email: "dispatch@sphaluing.example.com", phone: "+63 917 000 0405", tin: "010400505", city: "Puerto Princesa", paymentTermsDays: 7, defaultAccountCode: "5070", notes: "MOCK trucking for out-of-town deliveries (Narra, Port Barton, San Vicente, El Nido)." },
  { key: "subcontract-install", name: "Tagburos Installation Crew (MOCK subcontractor)", type: "supplier", email: "crew@tagburosinstall.example.com", phone: "+63 917 000 0406", tin: "010400506", city: "Puerto Princesa", paymentTermsDays: 7, defaultAccountCode: "5070", notes: "MOCK subcontracted installers for overflow and far-flung sites. Billed per crew-day." },
  { key: "landlord", name: "Vda. de Azarraga Properties (MOCK lessor)", type: "supplier", email: "properties@example.com", phone: "+63 917 000 0407", tin: "010400507", city: "Puerto Princesa", paymentTermsDays: 5, defaultAccountCode: "5200", notes: "MOCK lessor of the South National Highway shop and warehouse. Rent due every 5th." },
  { key: "PALECO", name: "PALECO — Palawan Electric Cooperative (demo)", type: "supplier", email: "billing@paleco.example.com", phone: "+63 48 000 0408", tin: "010400508", city: "Puerto Princesa", paymentTermsDays: 10, defaultAccountCode: "5210", notes: "Electricity for the shop. Three-phase supply runs the cutting and welding equipment. MOCK amounts." },
  { key: "water-district", name: "Puerto Princesa City Water District (demo)", type: "supplier", email: "billing@ppcwd.example.com", phone: "+63 48 000 0409", tin: "010400509", city: "Puerto Princesa", paymentTermsDays: 15, defaultAccountCode: "5220", notes: "Shop and site water. MOCK amounts." },
  { key: "PLDT", name: "PLDT Enterprise — Fibr Biz (demo account, MOCK)", type: "supplier", email: "bizcare@pldt.example.com", phone: "+63 48 000 0410", tin: "010400510", city: "Makati", paymentTermsDays: 20, defaultAccountCode: "5230", notes: "MOCK business fibre and landline for the office." },
  { key: "fuel", name: "National Highway Fuel Station (MOCK)", type: "supplier", email: "fleet@nhfuel.example.com", phone: "+63 917 000 0411", tin: "010400511", city: "Puerto Princesa", paymentTermsDays: 0, defaultAccountCode: "5240", notes: "MOCK fleet fuel for the delivery truck and service multicab." },
  { key: "accounting-firm", name: "Fernandez & Co., CPAs (MOCK)", type: "supplier", email: "office@fernandezcpa.example.com", phone: "+63 48 000 0412", tin: "010400512", city: "Puerto Princesa", paymentTermsDays: 15, defaultAccountCode: "5720", notes: "MOCK external accountants — monthly retainer for BIR filings and bookkeeping review." },
  { key: "scrap-buyer", name: "Palawan Scrap & Metals Recycling (MOCK)", type: "both", email: "buy@palawanscrap.example.com", phone: "+63 917 000 0413", tin: "010400513", city: "Puerto Princesa", paymentTermsDays: 0, defaultAccountCode: "4900", notes: "MOCK buyer of aluminum and glass offcuts (other income), and occasional supplier of reclaimed stock. both-type contact example." },
];

export const AZARRAGA_CUSTOMERS: ContactSeed[] = [
  { key: "walk-in", name: "Walk-In & Cash Customers", type: "customer", email: "counter@azarraga.example.com", paymentTermsDays: 0, defaultAccountCode: "4000", notes: "Umbrella contact for over-the-counter sales settled the same day (sales receipts)." },

  // Residential homeowners (the core retail trade)
  { key: "cust-tagburos", name: "Mr. I. Tagburos (MOCK homeowner)", type: "customer", email: "i.tagburos@example.com", phone: "+63 917 000 0501", tin: "010500601", city: "Puerto Princesa", paymentTermsDays: 0, defaultAccountCode: "4000", notes: "MOCK homeowner — full house package: fixed glazing, frameless door, shower partitions. 70/30 terms." },
  { key: "cust-balayong", name: "M. Azarraga Residence — Balayong (MOCK homeowner)", type: "customer", email: "balayong@example.com", phone: "+63 917 000 0502", tin: "010500602", city: "Puerto Princesa", paymentTermsDays: 0, defaultAccountCode: "4000", notes: "MOCK homeowner — awning windows, slide-up windows and a counter glass with a speak-hole for a home café." },
  { key: "cust-gazebo", name: "M. Tan Residence — Nadayao Rd (MOCK homeowner)", type: "customer", email: "m.tan@example.com", phone: "+63 917 000 0503", tin: "010500603", city: "Puerto Princesa", paymentTermsDays: 15, defaultAccountCode: "4080", notes: "MOCK homeowner — two glass gazebos. Highest-value residential job in the demo." },
  { key: "cust-oak", name: "J. Arquisola Residence (MOCK homeowner)", type: "customer", email: "j.arquisola@example.com", phone: "+63 917 000 0504", tin: "010500604", city: "Puerto Princesa", paymentTermsDays: 15, defaultAccountCode: "4000", notes: "MOCK homeowner — Golden Oak 130 series windows plus a sliding shower enclosure." },

  // Contractors & developers (trade accounts, larger volumes)
  { key: "cust-powerserve", name: "Summit PowerServe Trading & Engineering Services (MOCK contractor)", type: "customer", email: "purchasing@summitpowerserve.example.com", phone: "+63 917 000 0510", tin: "010500610", city: "Puerto Princesa", paymentTermsDays: 30, creditLimitCents: P(300000), defaultAccountCode: "4000", notes: "MOCK electrical/engineering contractor buying primered steel casements for its own fit-out projects. Trade account, 30 days.", people: [{ name: "Eng. R. Mabini (MOCK)", email: "rmabini@summitpowerserve.example.com", jobTitle: "Project engineer", isPrimary: true }] },
  { key: "cust-narra", name: "Eng. G. Ferido — Narra Project (MOCK)", type: "customer", email: "g.ferido@example.com", phone: "+63 917 000 0511", tin: "010500611", city: "Narra, Palawan", paymentTermsDays: 30, defaultAccountCode: "4000", notes: "MOCK project engineer, Narra. Hard-mesh awning windows, casements and alco doors. Out-of-town delivery + installation." },
  { key: "cust-hospital", name: "Roxas District Hospital Fit-Out (MOCK)", type: "customer", email: "engineering@roxashospital.example.com", phone: "+63 917 000 0512", tin: "010500612", city: "Roxas City, Capiz", paymentTermsDays: 45, creditLimitCents: P(500000), defaultAccountCode: "4000", notes: "MOCK hospital fit-out won through a contractor. Large multi-line order (ED doors, awning windows, fixed glazing) with 60–90 day lead time. Slow payer — one overdue invoice lives here." },

  // Hospitality (the trade the client actually serves in Palawan)
  { key: "cust-lionsbridge", name: "Lionsbridge Hotel — Nagtabon (MOCK)", type: "customer", email: "projects@lionsbridgehotel.example.com", phone: "+63 917 000 0520", tin: "010500620", city: "Puerto Princesa", paymentTermsDays: 30, defaultAccountCode: "4000", notes: "MOCK hotel project — 900 series sliding windows in bulk for a room-block renovation." },
  { key: "cust-portbarton", name: "Port Barton Beach Cottages (MOCK resort)", type: "customer", email: "owner@portbartoncottages.example.com", phone: "+63 917 000 0521", tin: "010500621", city: "San Vicente, Palawan", paymentTermsDays: 30, defaultAccountCode: "4020", notes: "MOCK resort — four stainless-supported shower partitions. Far site, so crating and hauling is a big line." },
  { key: "cust-wescom", name: "Wescom Residence & Screen Works (MOCK)", type: "customer", email: "j.wescom@example.com", phone: "+63 917 000 0522", tin: "010500622", city: "Puerto Princesa", paymentTermsDays: 15, defaultAccountCode: "4040", notes: "MOCK customer — large hard-mesh screen division with swing door plus a frosted shower partition." },

  // Institutional / exempt / export-style examples
  { key: "cust-ngo", name: "Tubbataha Youth Volunteers Inc. (MOCK, VAT-exempt example)", type: "customer", email: "programs@tubbatahayouth.example.com", phone: "+63 917 000 0530", tin: "010500630", city: "Puerto Princesa", paymentTermsDays: 30, isTaxExempt: true, defaultAccountCode: "4080", notes: "MOCK non-profit. Marked tax-exempt ONLY so the VAT-Exempt rate can be demonstrated — verify any real exemption against BIR rules." },
  { key: "cust-peza", name: "Irawan Ecozone Logistics Inc. (MOCK, zero-rated example)", type: "customer", email: "admin@irawanecozone.example.com", tin: "010500631", city: "Irawan Ecozone (mock)", paymentTermsDays: 30, defaultAccountCode: "4080", notes: "MOCK PEZA-style buyer used for the VAT Zero-Rated (0%) example. Zero-rated ≠ exempt: input VAT stays recoverable." },

  // Cash-basis retail examples
  { key: "cust-isaac", name: "Isaac R. (MOCK walk-in client)", type: "customer", email: "isaac.r@example.com", phone: "+63 917 000 0540", paymentTermsDays: 0, notes: "MOCK walk-in — paid 70% down on a window and door package, balance on installation." },
  { key: "cust-sheena", name: "Sheena V. (MOCK walk-in client)", type: "customer", email: "sheena.v@example.com", phone: "+63 917 000 0541", paymentTermsDays: 0, notes: "MOCK walk-in — shower partition replacement, settled in full on the day." },
  { key: "cust-overdue", name: "Balinsasayaw Builders (MOCK — overdue account)", type: "customer", email: "accounts@balinsasayawbuilders.example.com", phone: "+63 917 000 0542", tin: "010500642", city: "Puerto Princesa", paymentTermsDays: 30, creditLimitCents: P(180000), defaultAccountCode: "4000", notes: "MOCK contractor with a deliberately overdue invoice and a part-paid balance, so the collections screens have something to chase." },

  // Project accounts from the client's two purchase orders (shapes real, names fictional)
  { key: "cust-whitestone", name: "Whitestone Builders Inc. (MOCK contractor)", type: "customer", email: "purchasing@whitestonebuilders.example.com", phone: "+63 917 000 0550", tin: "010500650", city: "Mandaluyong City", paymentTermsDays: 30, creditLimitCents: P(250000), defaultAccountCode: "4000", notes: "MOCK contractor (Whiteport Inc. on the source PO). PO 6300000071 / PR 80001905 for The Miren Enclaves — Napsan Chapel, BM Rd., Brgy. San Pedro. Terms 40% down, 30% on delivery, 30% after installation. 6-month mechanism warranty.", people: [{ name: "Procurement Officer (MOCK)", email: "purchasing@whitestonebuilders.example.com", jobTitle: "Purchasing", isPrimary: true }] },
  { key: "cust-tagumpay", name: "Tagumpay Construction and Trading Inc. (MOCK contractor)", type: "customer", email: "admin@tagumpayct.example.com", phone: "+63 917 000 0551", tin: "010500651", city: "Puerto Princesa", paymentTermsDays: 30, creditLimitCents: P(800000), defaultAccountCode: "4020", notes: "MOCK contractor (Tagusao Construction on the source PO). PO 97043 / MRS TCAT08090 for TARA HOSTEL-ELNIDO, toilet partitions 3F — 38 sets of 10mm tempered frameless shower enclosures. Net terms, delivery 2026-07-24.", people: [{ name: "Site Purchasing — Tagumpay (MOCK)", email: "purchasing@tagumpayct.example.com", jobTitle: "Purchasing / MRS", isPrimary: true }] },
];

// ---------------------------------------------------------------------------
// People — employees (all MOCK)
// ---------------------------------------------------------------------------

export interface EmployeeSeed {
  key: string;
  name: string;
  email: string;
  position: string;
  department: string;
  monthlyCents: number;
  payFrequency: "monthly" | "biweekly" | "weekly";
  compensationType: "salary" | "hourly";
  hourlyRateCents?: number;
  costCenterCode: string;
  band?: string;
  userKey?: string;
  isActive?: boolean;
  endedMonthsAgo?: number;
  note: string;
}

/**
 * A fabrication shop with two installation crews needs roughly this headcount.
 * Pay levels are MOCK but plausible for Puerto Princesa construction trades in
 * 2026 — confirm against the current MIMAROPA wage order before real payroll.
 */
export const AZARRAGA_EMPLOYEES: EmployeeSeed[] = [
  { key: "owner", name: "Demo Owner", email: "owner@azarraga.demo", position: "Proprietor / General Manager", department: "Admin", monthlyCents: P(48000), payFrequency: "monthly", compensationType: "salary", costCenterCode: "ADMIN", band: "Manager", userKey: "owner", note: "MOCK. Signs off quotations and releases down payments." },
  { key: "ops-manager", name: "Rico Salvador", email: "rico.salvador@example.com", position: "Operations Manager", department: "Operations", monthlyCents: P(36000), payFrequency: "monthly", compensationType: "salary", costCenterCode: "ADMIN", band: "Manager", userKey: "manager", note: "MOCK. Runs shop floor, site scheduling and installer deployment." },
  { key: "bookkeeper", name: "Liza Fernandez", email: "liza.fernandez@example.com", position: "Bookkeeper / Admin", department: "Admin", monthlyCents: P(24000), payFrequency: "monthly", compensationType: "salary", costCenterCode: "ADMIN", band: "Senior Staff", userKey: "bookkeeper", note: "MOCK. BIR filings, payroll, supplier payments." },
  { key: "estimator", name: "Paolo Reyes", email: "paolo.reyes@example.com", position: "Estimator / Sales", department: "Sales", monthlyCents: P(28000), payFrequency: "monthly", compensationType: "salary", costCenterCode: "SALES", band: "Senior Staff", userKey: "estimator", note: "MOCK. Prices takeoffs, prepares quotations, does site measurement." },
  { key: "fabrication-lead", name: "Nestor Bautista", email: "nestor.bautista@example.com", position: "Fabrication Supervisor", department: "Fabrication", monthlyCents: P(32000), payFrequency: "monthly", compensationType: "salary", costCenterCode: "FABRICATION", band: "Supervisor", note: "MOCK. Owns the cutting list and the BOM accuracy." },
  { key: "fabricator-1", name: "Jomar Dizon", email: "jomar.dizon@example.com", position: "Aluminum Fabricator", department: "Fabrication", monthlyCents: P(19500), payFrequency: "monthly", compensationType: "salary", costCenterCode: "FABRICATION", band: "Staff", note: "MOCK. Cutting, milling, assembly." },
  { key: "fabricator-2", name: "Arnel Cortez", email: "arnel.cortez@example.com", position: "Aluminum Fabricator", department: "Fabrication", monthlyCents: P(19000), payFrequency: "monthly", compensationType: "salary", costCenterCode: "FABRICATION", band: "Staff", note: "MOCK. Assembly and hardware fitting." },
  { key: "welder", name: "Reymart Ocampo", email: "reymart.ocampo@example.com", position: "Welder / Steel Fabricator", department: "Fabrication", monthlyCents: P(20500), payFrequency: "monthly", compensationType: "salary", costCenterCode: "FABRICATION", band: "Senior Staff", note: "MOCK. Steel tubular frames and gazebo structures." },
  { key: "glazier", name: "Benjie Santos", email: "benjie.santos@example.com", position: "Glazier", department: "Fabrication", monthlyCents: P(20000), payFrequency: "monthly", compensationType: "salary", costCenterCode: "FABRICATION", band: "Senior Staff", note: "MOCK. Glass cutting, tempering orders, shower fittings." },
  { key: "install-lead", name: "Danny Villamor", email: "danny.villamor@example.com", position: "Installation Team Leader", department: "Installation", monthlyCents: P(23000), payFrequency: "monthly", compensationType: "salary", costCenterCode: "INSTALLATION", band: "Supervisor", note: "MOCK. Leads site crews, signs off the 30% collection on completion." },
  { key: "installer-1", name: "Marlon Aquino", email: "marlon.aquino@example.com", position: "Installer", department: "Installation", monthlyCents: P(17000), payFrequency: "monthly", compensationType: "salary", costCenterCode: "INSTALLATION", band: "Staff", note: "MOCK." },
  { key: "installer-2", name: "Edwin Ramos", email: "edwin.ramos@example.com", position: "Installer", department: "Installation", monthlyCents: P(17000), payFrequency: "monthly", compensationType: "salary", costCenterCode: "INSTALLATION", band: "Staff", note: "MOCK." },
  { key: "driver", name: "Rolando Cruz", email: "rolando.cruz@example.com", position: "Driver / Delivery", department: "Logistics", monthlyCents: P(16000), payFrequency: "monthly", compensationType: "salary", costCenterCode: "LOGISTICS", band: "Staff", note: "MOCK. Truck deliveries and out-of-town hauls." },
  { key: "helper", name: "Toto Manalo", email: "toto.manalo@example.com", position: "Shop Helper", department: "Fabrication", monthlyCents: P(14500), payFrequency: "monthly", compensationType: "salary", costCenterCode: "FABRICATION", band: "Staff", note: "MOCK. Material handling, cleanup. Has an SSS loan deduction." },
  { key: "casual-installer", name: "Aira Diaz", email: "aira.diaz@example.com", position: "On-Call Installer (weekly)", department: "Installation", monthlyCents: P(0), payFrequency: "weekly", compensationType: "hourly", hourlyRateCents: P(85), costCenterCode: "INSTALLATION", band: "Casual", note: "MOCK hourly casual — paid from approved timesheets, so the timesheet flow has data." },
  { key: "resigned-fabricator", name: "Bryan Ortiz", email: "bryan.ortiz@example.com", position: "Fabricator (resigned)", department: "Fabrication", monthlyCents: P(18500), payFrequency: "monthly", compensationType: "salary", costCenterCode: "FABRICATION", band: "Staff", isActive: false, endedMonthsAgo: 3, note: "MOCK resigned employee — inactive record with a final-pay run, so leaver handling can be tested." },
];

export const AZARRAGA_COMP_BANDS = [
  { name: "Casual", level: "C1", minMonthlyCents: P(0), midMonthlyCents: P(8000), maxMonthlyCents: P(14000) },
  { name: "Staff", level: "S1", minMonthlyCents: P(14000), midMonthlyCents: P(17000), maxMonthlyCents: P(21000) },
  { name: "Senior Staff", level: "S2", minMonthlyCents: P(19500), midMonthlyCents: P(22500), maxMonthlyCents: P(27000) },
  { name: "Supervisor", level: "S3", minMonthlyCents: P(24000), midMonthlyCents: P(30000), maxMonthlyCents: P(36000) },
  { name: "Manager", level: "M1", minMonthlyCents: P(35000), midMonthlyCents: P(48000), maxMonthlyCents: P(65000) },
] as const;

export interface ContractorSeed {
  key: string;
  name: string;
  company?: string;
  email: string;
  hourlyRateCents?: number;
  note: string;
}

export const AZARRAGA_CONTRACTORS: ContractorSeed[] = [
  { key: "sub-crew", name: "Tagburos Installation Crew (MOCK)", company: "Subcontracted installers", email: "crew@tagburosinstall.example.com", hourlyRateCents: P(320), note: "MOCK. Overflow and far-flung installation, billed per crew-day." },
  { key: "crane", name: "Puerto Princesa Crane & Lift (MOCK)", company: "Boom truck / manlift hire", email: "hire@ppccrane.example.com", hourlyRateCents: P(1800), note: "MOCK. Manlift hire for second-storey and gazebo glazing." },
  { key: "welding-sub", name: "San Pedro Welding Works (MOCK)", company: "Steel fabrication subcontract", email: "welding@sampedro.example.com", hourlyRateCents: P(450), note: "MOCK. Heavy steel frames beyond in-house capacity." },
  { key: "surveyor", name: "Eng. Lito Ramos (MOCK, site survey)", email: "lito.ramos@example.com", note: "MOCK. Site verification and as-built measurement for big projects." },
  { key: "photographer", name: "Shutter Palawan Studio (MOCK)", company: "Project photography", email: "studio@shutterpalawan.example.com", note: "MOCK. Completed-project photos for the quotation portfolio and Facebook page." },
];

// ---------------------------------------------------------------------------
// Fixed assets (opening register; the shop opened in 2024)
// ---------------------------------------------------------------------------

export interface FixedAssetSeed {
  name: string;
  category: string;
  assetAccountCode: string;
  depreciationAccountCode: string;
  accumulatedAccountCode: string;
  costCents: number;
  openingAccumulatedCents: number;
  residualCents: number;
  lifeMonths: number;
  method: "straight_line" | "declining_balance";
  purchasedMonthsAgo: number;
  status?: "active" | "disposed" | "in_progress";
  isCwip?: boolean;
}

export const AZARRAGA_FIXED_ASSETS: FixedAssetSeed[] = [
  { name: "Shop & Warehouse Fit-Out — South National Highway (2024)", category: "Building & Leasehold Improvements", assetAccountCode: "1620", depreciationAccountCode: "5500", accumulatedAccountCode: "1700", costCents: P(680000), openingAccumulatedCents: P(68000), residualCents: P(0), lifeMonths: 120, method: "straight_line", purchasedMonthsAgo: 16 },
  { name: "Double-Mitre Aluminum Cutting Saw", category: "Fabrication Equipment", assetAccountCode: "1640", depreciationAccountCode: "5530", accumulatedAccountCode: "1720", costCents: P(385000), openingAccumulatedCents: P(77000), residualCents: P(38500), lifeMonths: 60, method: "straight_line", purchasedMonthsAgo: 15 },
  { name: "Glass Cutting Table & Cutting Bridge", category: "Fabrication Equipment", assetAccountCode: "1640", depreciationAccountCode: "5530", accumulatedAccountCode: "1720", costCents: P(245000), openingAccumulatedCents: P(49000), residualCents: P(24500), lifeMonths: 60, method: "straight_line", purchasedMonthsAgo: 15 },
  { name: "A-Frame Glass Racks & Transport Trolleys ×6", category: "Fabrication Equipment", assetAccountCode: "1640", depreciationAccountCode: "5530", accumulatedAccountCode: "1720", costCents: P(96000), openingAccumulatedCents: P(19200), residualCents: P(9600), lifeMonths: 60, method: "straight_line", purchasedMonthsAgo: 14 },
  { name: "MIG Welding Machine & Steel Workbench", category: "Fabrication Equipment", assetAccountCode: "1640", depreciationAccountCode: "5530", accumulatedAccountCode: "1720", costCents: P(128000), openingAccumulatedCents: P(32000), residualCents: P(12800), lifeMonths: 48, method: "straight_line", purchasedMonthsAgo: 15 },
  { name: "Elf Delivery Truck (aluminum body, glass rack)", category: "Vehicles", assetAccountCode: "1650", depreciationAccountCode: "5540", accumulatedAccountCode: "1730", costCents: P(920000), openingAccumulatedCents: P(184000), residualCents: P(92000), lifeMonths: 60, method: "declining_balance", purchasedMonthsAgo: 14 },
  { name: "Service Multicab (site measurement & repairs)", category: "Vehicles", assetAccountCode: "1650", depreciationAccountCode: "5540", accumulatedAccountCode: "1730", costCents: P(385000), openingAccumulatedCents: P(77000), residualCents: P(38500), lifeMonths: 60, method: "straight_line", purchasedMonthsAgo: 13 },
  { name: "Installation Tool Sets (drills, grinders, levels) ×4", category: "Tools & Equipment", assetAccountCode: "1670", depreciationAccountCode: "5530", accumulatedAccountCode: "1750", costCents: P(145000), openingAccumulatedCents: P(36250), residualCents: P(7250), lifeMonths: 48, method: "straight_line", purchasedMonthsAgo: 14 },
  { name: "Scaffolding & Manlift Cage Set", category: "Tools & Equipment", assetAccountCode: "1670", depreciationAccountCode: "5530", accumulatedAccountCode: "1750", costCents: P(118000), openingAccumulatedCents: P(23600), residualCents: P(5900), lifeMonths: 60, method: "straight_line", purchasedMonthsAgo: 12 },
  { name: "Office Computers, Printer & Quotation Workstation", category: "Office Equipment", assetAccountCode: "1670", depreciationAccountCode: "5530", accumulatedAccountCode: "1750", costCents: P(132000), openingAccumulatedCents: P(44000), residualCents: P(6600), lifeMonths: 36, method: "straight_line", purchasedMonthsAgo: 12 },
  { name: "Showroom Extension — under construction (CWIP)", category: "Building & Leasehold Improvements", assetAccountCode: "1620", depreciationAccountCode: "5500", accumulatedAccountCode: "1700", costCents: P(0), openingAccumulatedCents: P(0), residualCents: P(0), lifeMonths: 120, method: "straight_line", purchasedMonthsAgo: 3, status: "in_progress", isCwip: true },
  { name: "Old Single-Head Cutting Saw (disposed)", category: "Fabrication Equipment", assetAccountCode: "1640", depreciationAccountCode: "5530", accumulatedAccountCode: "1720", costCents: P(95000), openingAccumulatedCents: P(76000), residualCents: P(4750), lifeMonths: 60, method: "straight_line", purchasedMonthsAgo: 22, status: "disposed" },
];

/** CWIP costs for the showroom extension. */
export const AZARRAGA_CWIP_COSTS = [
  { description: "Structural steel and roofing materials (MOCK)", amountCents: P(145000), monthsAgo: 3 },
  { description: "Masonry and finishing — contractor progress billing #1 (MOCK)", amountCents: P(98000), monthsAgo: 2 },
  { description: "Electrical rough-in and lighting (MOCK)", amountCents: P(46500), monthsAgo: 1 },
] as const;

// ---------------------------------------------------------------------------
// Bills of material — what each fabricated unit consumes
//
// This is the heart of a fabrication business: quote from the takeoff, then
// consume the BOM. Quantities are in the stock item's unit; the BOM table
// stores whole numbers, so the seeder stores quantities ×100.
// ---------------------------------------------------------------------------

export interface BomSeed {
  assemblyCode: string;
  name: string;
  description: string;
  laborCostCents: number;
  components: { stockCode: string; quantity: number; wastagePercent?: number }[];
}

export const AZARRAGA_BOMS: BomSeed[] = [
  {
    assemblyCode: "WIN-900-1211",
    name: "BOM — 900 Series Sliding Window 1.20 × 1.10",
    description: "Frame, sash, glass and hardware per unit (MOCK quantities, derived from cut length)",
    laborCostCents: P(420),
    components: [
      { stockCode: "ALU-900-SLD", quantity: 3.4, wastagePercent: 8 },
      { stockCode: "ALU-SASH", quantity: 2.2, wastagePercent: 8 },
      { stockCode: "GLS-6-CLEAR", quantity: 1.32, wastagePercent: 10 },
      { stockCode: "HW-ROLLER", quantity: 2 },
      { stockCode: "HW-LOCK-SLD", quantity: 1 },
      { stockCode: "HW-WEATHER", quantity: 4.2, wastagePercent: 5 },
      { stockCode: "HW-SILICONE", quantity: 0.25 },
    ],
  },
  {
    assemblyCode: "WIN-798-2409",
    name: "BOM — 798 Series Sliding Window 2.40 × 0.90",
    description: "Heavy residential 3-panel slide (MOCK quantities)",
    laborCostCents: P(680),
    components: [
      { stockCode: "ALU-798-SLD", quantity: 4.8, wastagePercent: 8 },
      { stockCode: "ALU-SASH", quantity: 3.6, wastagePercent: 8 },
      { stockCode: "GLS-6-CLEAR", quantity: 2.16, wastagePercent: 10 },
      { stockCode: "HW-ROLLER", quantity: 3 },
      { stockCode: "HW-LOCK-SLD", quantity: 1 },
      { stockCode: "HW-WEATHER", quantity: 6.4, wastagePercent: 5 },
      { stockCode: "HW-SILICONE", quantity: 0.4 },
    ],
  },
  {
    assemblyCode: "WIN-38-AWN-2424",
    name: "BOM — 38 Series Awning Window 2.40 × 2.40",
    description: "Multi-vent awning on 1×3 tubular (MOCK quantities)",
    laborCostCents: P(980),
    components: [
      { stockCode: "ALU-38-AWN", quantity: 6.2, wastagePercent: 8 },
      { stockCode: "ALU-TUB-1X3", quantity: 2.4, wastagePercent: 8 },
      { stockCode: "GLS-6-CLEAR", quantity: 5.76, wastagePercent: 10 },
      { stockCode: "HW-HINGE-CONC", quantity: 6 },
      { stockCode: "HW-HANDLE-BLK", quantity: 3 },
      { stockCode: "HW-WEATHER", quantity: 9.6, wastagePercent: 5 },
      { stockCode: "HW-SILICONE", quantity: 0.8 },
    ],
  },
  {
    assemblyCode: "DR-ED-D-1625",
    name: "BOM — Double Leaf ED Door w/ Transom 1.60 × 2.50",
    description: "Entrance pair on 1¾×4 tubular with fixed transom (MOCK quantities)",
    laborCostCents: P(1150),
    components: [
      { stockCode: "ALU-TUB-175X4", quantity: 5.6, wastagePercent: 8 },
      { stockCode: "GLS-6-CLEAR", quantity: 3.8, wastagePercent: 10 },
      { stockCode: "HW-HINGE-CONC", quantity: 6 },
      { stockCode: "HW-HANDLE-BLK", quantity: 2 },
      { stockCode: "HW-WEATHER", quantity: 8.4, wastagePercent: 5 },
      { stockCode: "HW-SILICONE", quantity: 0.6 },
    ],
  },
  {
    assemblyCode: "DR-FRAMELESS-1228",
    name: "BOM — Frameless Double Leaf Swing Door + Transom 2.15 × 2.80",
    description: "12mm tempered with patch fittings and floor springs (MOCK quantities)",
    laborCostCents: P(2400),
    components: [
      { stockCode: "GLS-12-TEMP-CLEAR", quantity: 6.02, wastagePercent: 12 },
      { stockCode: "HW-FLOOR-SPRING", quantity: 2 },
      { stockCode: "HW-HANDLE-BLK", quantity: 2 },
      { stockCode: "HW-SILICONE", quantity: 0.9 },
    ],
  },
  {
    assemblyCode: "SHW-SS-9521",
    name: "BOM — Shower Partition w/ Stainless Support 0.955 × 2.100",
    description: "10mm tempered clear with stainless tubular support (MOCK quantities)",
    laborCostCents: P(780),
    components: [
      { stockCode: "GLS-10-TEMP-CLEAR", quantity: 2.01, wastagePercent: 12 },
      { stockCode: "HW-SS-SUPPORT", quantity: 2.4 },
      { stockCode: "HW-SILICONE", quantity: 0.5 },
    ],
  },
  {
    assemblyCode: "SHW-FR-8316",
    name: "BOM — Frameless Frosted Shower Partition 0.83 × 1.645",
    description: "10mm tempered frosted, wall-mounted (MOCK quantities)",
    laborCostCents: P(520),
    components: [
      { stockCode: "GLS-10-TEMP-FROST", quantity: 1.37, wastagePercent: 12 },
      { stockCode: "HW-SS-SUPPORT", quantity: 1.2 },
      { stockCode: "HW-SILICONE", quantity: 0.35 },
    ],
  },
  {
    assemblyCode: "SPL-HM-2730",
    name: "BOM — Screen Division w/ Swing Screen Door 2.70 × 3.00",
    description: "Black frame, hard mesh, swing screen door (MOCK quantities)",
    laborCostCents: P(1450),
    components: [
      { stockCode: "ALU-TUB-1X3", quantity: 6.8, wastagePercent: 8 },
      { stockCode: "HW-MESH", quantity: 8.1, wastagePercent: 10 },
      { stockCode: "HW-HINGE-CONC", quantity: 3 },
      { stockCode: "HW-RIVET", quantity: 0.4 },
    ],
  },
  {
    assemblyCode: "SPL-GAZEBO-3170",
    name: "BOM — Gazebo, Fixed Glass + Single ED Door (31.70 m²)",
    description: "Structural glazing structure on tubular frame (MOCK quantities)",
    laborCostCents: P(8500),
    components: [
      { stockCode: "ALU-TUB-175X4", quantity: 22.5, wastagePercent: 10 },
      { stockCode: "ALU-SOBC", quantity: 14.0, wastagePercent: 10 },
      { stockCode: "GLS-6-CLEAR", quantity: 31.7, wastagePercent: 12 },
      { stockCode: "HW-HINGE-CONC", quantity: 3 },
      { stockCode: "HW-HANDLE-BLK", quantity: 1 },
      { stockCode: "HW-SILICONE", quantity: 4.5 },
      { stockCode: "HW-RIVET", quantity: 2 },
    ],
  },
  {
    assemblyCode: "WIN-FIX-174-4917",
    name: "BOM — Fixed Glass on 1¾×4 Tubular 4.90 × 1.70",
    description: "Large fixed panel (MOCK quantities)",
    laborCostCents: P(920),
    components: [
      { stockCode: "ALU-TUB-175X4", quantity: 6.6, wastagePercent: 8 },
      { stockCode: "GLS-6-CLEAR", quantity: 8.33, wastagePercent: 10 },
      { stockCode: "HW-SILICONE", quantity: 0.7 },
    ],
  },
  {
    assemblyCode: "WIN-JALP-0614",
    name: "BOM — Jalouplus 4\" Jalousie 0.60 × 1.35 (15 blades)",
    description: "Jalousie frame, blades and bronze glass for the Napsan Chapel order (MOCK quantities)",
    laborCostCents: P(310),
    components: [
      { stockCode: "ALU-SASH", quantity: 1.9, wastagePercent: 8 },
      { stockCode: "GLS-6-BRONZE", quantity: 0.95, wastagePercent: 10 },
      { stockCode: "HW-SILICONE", quantity: 0.15 },
    ],
  },
  {
    assemblyCode: "SHW-FR-SL-889",
    name: "BOM — Frameless Shower Enclosure 8.89 m² (swing + sliding)",
    description: "10mm tempered frosted panels, patch fittings and supports (MOCK quantities)",
    laborCostCents: P(3600),
    components: [
      { stockCode: "GLS-10-TEMP-FROST", quantity: 9.96, wastagePercent: 12 },
      { stockCode: "HW-SS-SUPPORT", quantity: 3.2 },
      { stockCode: "HW-HANDLE-BLK", quantity: 2 },
      { stockCode: "HW-SILICONE", quantity: 1.6 },
    ],
  },
  {
    assemblyCode: "SHW-FR-SL-1125",
    name: "BOM — Frameless Shower Enclosure 11.25 m² (swing + sliding)",
    description: "10mm tempered frosted panels, patch fittings and supports (MOCK quantities)",
    laborCostCents: P(4400),
    components: [
      { stockCode: "GLS-10-TEMP-FROST", quantity: 12.6, wastagePercent: 12 },
      { stockCode: "HW-SS-SUPPORT", quantity: 3.8 },
      { stockCode: "HW-HANDLE-BLK", quantity: 2 },
      { stockCode: "HW-SILICONE", quantity: 2.0 },
    ],
  },
];

// ---------------------------------------------------------------------------
// Opening balances, trading shape and payroll assumptions (all MOCK)
// ---------------------------------------------------------------------------

export const AZARRAGA_PAYROLL_ASSUMPTIONS = {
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

export const AZARRAGA_OPENING = {
  cashOnHandCents: P(45000),
  pettyCashCents: P(15000),
  bankCurrentCents: P(1250000),
  bankSavingsCents: P(650000),
  gcashCents: P(85000),
  mayaCents: P(12000),
  /** Two months of shop rent paid ahead at the opening date. */
  prepaidRentMonths: 2,
  prepaidInsuranceCents: P(36000), // 12-month fire & equipment policy
  /** 70% down payments received on fabrication jobs not yet installed. */
  customerDepositsHeldCents: P(185000),
  /** Prior-month statutory contributions & withholding payable at opening. */
  statutoryPayableCents: P(41200),
  withholdingCompPayableCents: P(7850),
  /** Proprietor's capital (shop fit-out and equipment, 2024–2025). */
  ownerCapitalCents: P(3500000),
  monthlyRentCents: P(55000),
  /** Shop fit-out and equipment investment (2024-2025). */
  shopFitOutCents: P(680000),
} as const;

/**
 * Monthly trading shape (before seasonal factor and ±6% jitter).
 * Fabrication is lumpy: jobs are invoiced when a quotation converts and the
 * 70% down payment is received; installation billings follow 3–6 weeks later.
 */
export const AZARRAGA_MONTHLY = {
  /** Over-the-counter sales receipts: repairs, re-screening, small units. */
  walkInReceiptsCents: P(215000),
  electricityCents: P(58000),
  waterCents: P(4500),
  internetCents: P(3500),
  fuelCents: P(26000),
  accountingRetainerCents: P(15000),
  truckingCents: P(18000),
  subcontractInstallCents: P(36000),
  /** Monthly bugeted targets used in the demo budget. */
  budgetRevenueCents: P(1650000),
} as const;

/** Construction season in Palawan: slower in the dry-hot months, busiest Q4. */
export const AZARRAGA_SEASONAL: Record<number, number> = {
  1: 0.9, 2: 0.88, 3: 0.95, 4: 1.0, 5: 1.02, 6: 1.05,
  7: 1.06, 8: 1.0, 9: 1.02, 10: 1.08, 11: 1.14, 12: 1.2,
};

// ---------------------------------------------------------------------------
// Validation — fails the seed loudly instead of writing a broken demo
// ---------------------------------------------------------------------------

export interface AzarragaDataIssue {
  dataset: string;
  message: string;
}

export function validateAzarragaData(): AzarragaDataIssue[] {
  const issues: AzarragaDataIssue[] = [];
  const codes = new Set<string>();
  const addCode = (dataset: string, code: string) => {
    if (codes.has(code)) issues.push({ dataset, message: `duplicate code ${code}` });
    codes.add(code);
  };

  for (const p of AZARRAGA_PRODUCTS) addCode("products", p.code);
  for (const s of AZARRAGA_SERVICES) addCode("services", s.code);
  for (const s of AZARRAGA_STOCK) addCode("stock", s.code);

  const stockCodes = new Set(AZARRAGA_STOCK.map((s) => s.code));
  const supplierKeys = new Set(AZARRAGA_SUPPLIERS.map((s) => s.key));
  const accountCodes = new Set<string>(Object.values(REVENUE) as string[]);
  const warehouseCodes = new Set(["WH-SHOP", "WH-GLASS"]);

  for (const item of AZARRAGA_STOCK) {
    if (!supplierKeys.has(item.supplierKey))
      issues.push({ dataset: "stock", message: `${item.code}: unknown supplierKey ${item.supplierKey}` });
    if (!warehouseCodes.has(item.warehouseCode))
      issues.push({ dataset: "stock", message: `${item.code}: unknown warehouseCode ${item.warehouseCode}` });
    if (item.purchasePriceCents <= 0)
      issues.push({ dataset: "stock", message: `${item.code}: purchase price must be > 0` });
    if (item.lowStock && item.openingQty >= item.reorderPoint)
      issues.push({ dataset: "stock", message: `${item.code}: marked lowStock but opening qty is above the reorder point` });
  }

  for (const p of AZARRAGA_PRODUCTS) {
    if (!accountCodes.has(p.revenueAccountCode))
      issues.push({ dataset: "products", message: `${p.code}: unknown revenue account ${p.revenueAccountCode}` });
    if (p.costCents >= p.priceCents)
      issues.push({ dataset: "products", message: `${p.code}: cost (${p.costCents}) is not below price (${p.priceCents})` });
  }

  for (const s of AZARRAGA_SERVICES) {
    if (!accountCodes.has(s.revenueAccountCode))
      issues.push({ dataset: "services", message: `${s.code}: unknown revenue account ${s.revenueAccountCode}` });
  }

  const productCodes = new Set(AZARRAGA_PRODUCTS.map((p) => p.code));
  for (const bom of AZARRAGA_BOMS) {
    if (!productCodes.has(bom.assemblyCode))
      issues.push({ dataset: "boms", message: `${bom.assemblyCode}: assembly is not a product` });
    for (const c of bom.components) {
      if (!stockCodes.has(c.stockCode))
        issues.push({ dataset: "boms", message: `${bom.assemblyCode}: unknown component ${c.stockCode}` });
      if (c.quantity <= 0)
        issues.push({ dataset: "boms", message: `${bom.assemblyCode}/${c.stockCode}: quantity must be > 0` });
    }
  }

  const contactKeys = new Set([...AZARRAGA_SUPPLIERS, ...AZARRAGA_CUSTOMERS].map((c) => c.key));
  if (contactKeys.size !== AZARRAGA_SUPPLIERS.length + AZARRAGA_CUSTOMERS.length)
    issues.push({ dataset: "contacts", message: "duplicate contact key between suppliers and customers" });

  const emails = new Set<string>();
  for (const u of AZARRAGA_USERS) {
    if (emails.has(u.email)) issues.push({ dataset: "users", message: `duplicate user email ${u.email}` });
    emails.add(u.email);
  }

  const employeeKeys = new Set<string>();
  for (const e of AZARRAGA_EMPLOYEES) {
    if (employeeKeys.has(e.key)) issues.push({ dataset: "employees", message: `duplicate employee key ${e.key}` });
    employeeKeys.add(e.key);
    if (e.compensationType === "hourly" && !e.hourlyRateCents)
      issues.push({ dataset: "employees", message: `${e.key}: hourly employee without an hourly rate` });
    if (e.compensationType === "salary" && e.monthlyCents <= 0)
      issues.push({ dataset: "employees", message: `${e.key}: salaried employee without monthly pay` });
    if (e.userKey && !AZARRAGA_USERS.some((u) => u.key === e.userKey))
      issues.push({ dataset: "employees", message: `${e.key}: unknown userKey ${e.userKey}` });
  }

  return issues;
}
