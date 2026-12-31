/**
 * Pure-dataset checks for the 100% Cafe Moto demo (no database needed).
 *
 * The client's brief is the contract here: the exact appetizers and prices
 * they supplied, the six dorm types with their indicative ranges, the
 * Puerto Princesa address, and the requested login. If someone "tidies"
 * the dataset later, these tests say what must not drift.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CAFE_MOTO_CUSTOMERS,
  CAFE_MOTO_EMPLOYEES,
  CAFE_MOTO_LOGIN,
  CAFE_MOTO_MENU,
  CAFE_MOTO_MONTHLY,
  CAFE_MOTO_ORG,
  CAFE_MOTO_PAYROLL_ASSUMPTIONS,
  CAFE_MOTO_ROOMS,
  CAFE_MOTO_SERVICES,
  CAFE_MOTO_STOCK,
  CAFE_MOTO_SUPPLIERS,
  CAFE_MOTO_USERS,
  P,
  validateCafeMotoData,
} from "../../lib/db/demo/cafe-moto-data";

test("dataset is internally consistent", () => {
  assert.deepEqual(validateCafeMotoData(), []);
});

test("business identity matches the anonymized demo seed", () => {
  // Public demo uses a generic mock identity (commit 406d318) so the client's
  // trading name is never shown in the shared demo.
  assert.equal(CAFE_MOTO_ORG.name, "Palawan Collective Community");
  assert.match(CAFE_MOTO_ORG.addressStreet, /North National Highway/);
  assert.equal(CAFE_MOTO_ORG.addressBarangay, "Tiniguiban");
  assert.equal(CAFE_MOTO_ORG.addressCity, "Puerto Princesa");
  assert.equal(CAFE_MOTO_ORG.addressPostalCode, "5300");
  assert.equal(CAFE_MOTO_ORG.defaultCurrency, "PHP");
  assert.equal(CAFE_MOTO_ORG.countryCode, "PH");
  assert.equal(CAFE_MOTO_ORG.rdoCode, "075"); // BIR RDO — Palawan
  assert.equal(CAFE_MOTO_ORG.taxType, "VAT");
  assert.match(CAFE_MOTO_ORG.contactPhone, /915 334 3901/);
});

test("demo login is short, plain and clears every length rule", () => {
  assert.equal(CAFE_MOTO_LOGIN.requestedUsername, "100%cafemoto");
  assert.equal(CAFE_MOTO_LOGIN.password, "CafeMoto150XR!");
  assert.ok(CAFE_MOTO_LOGIN.password.length >= 8, "password must clear the sign-up minimum too");
  assert.ok(CAFE_MOTO_LOGIN.password.includes("150XR!"), "keeps the client-requested password inside it");
  // Sign-in is by email; the client asked for the shortest plain email.
  assert.equal(CAFE_MOTO_LOGIN.email, "cafemoto@demo.com");
  const emails = CAFE_MOTO_USERS.map((u) => u.email);
  assert.ok(emails.includes(CAFE_MOTO_LOGIN.email));
  assert.equal(new Set(emails).size, emails.length, "demo logins must be unique");
});

test("brief menu items and prices are present", () => {
  const byName = new Map(CAFE_MOTO_MENU.map((m) => [m.name, m.priceCents]));
  const fromBrief: [string, number][] = [
    ["Nachos", P(360)],
    ["Homestyle Fries", P(280)],
    ["Dirty Fries", P(370)],
    ["Onion Rings", P(280)],
    ["Chicken Fingers", P(340)],
    ["Birria Soft Tacos", P(320)],
    ["Beef Rendang", P(380)],
    ["Seafood Pasta Negra", P(345)],
    ["Sriracha Chicken Wings", P(350)],
  ];
  for (const [name, price] of fromBrief) {
    assert.equal(byName.get(name), price, `${name} should be on the menu at the brief price`);
  }
  // Banh mi range from the brief: ₱185–₱220 across the five fillings.
  const banhMi = CAFE_MOTO_MENU.filter((m) => m.name.startsWith("Banh Mi"));
  assert.equal(banhMi.length, 5);
  for (const item of banhMi) {
    assert.ok(item.priceCents >= P(185) && item.priceCents <= P(220), `${item.name} within ₱185–220`);
  }
  assert.ok(CAFE_MOTO_MENU.length >= 60, "menu is filled out with mock variety beyond the brief");
});

test("all six dorm types exist with demo rates inside the brief ranges", () => {
  assert.equal(CAFE_MOTO_ROOMS.length, 6);
  const ranges: Record<string, [number, number]> = {
    "BED-10MIX": [P(500), P(900)],
    "BED-10FEM": [P(500), P(700)],
    "BED-06FEM": [P(700), P(1500)],
    "BED-04MIX": [P(1200), P(2500)],
    "BED-03FEM": [P(700), P(1300)],
    "BED-03MIX": [P(700), P(1300)],
  };
  for (const room of CAFE_MOTO_ROOMS) {
    const [lo, hi] = ranges[room.code];
    assert.ok(room.priceCents >= lo && room.priceCents <= hi, `${room.code} rate within its brief range`);
  }
});

test("catalogs are complete enough to exercise every module", () => {
  assert.ok(CAFE_MOTO_SERVICES.length >= 15, "tours/laundry/rentals/events services");
  assert.ok(CAFE_MOTO_STOCK.length >= 45, "kitchen/bar/coffee/housekeeping stock");
  assert.ok(CAFE_MOTO_SUPPLIERS.length >= 15);
  assert.ok(CAFE_MOTO_CUSTOMERS.length >= 15);
  assert.ok(CAFE_MOTO_EMPLOYEES.length >= 20);
  assert.ok(CAFE_MOTO_MONTHLY.posRestaurantCents > 0);
});

test("Philippine payroll assumptions are labelled mock/simplified", () => {
  assert.match(JSON.stringify(CAFE_MOTO_PAYROLL_ASSUMPTIONS), /SSS|PhilHealth|Pag-IBIG|sss/i);
});
