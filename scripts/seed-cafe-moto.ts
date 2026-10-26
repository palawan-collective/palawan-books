/**
 * Seed the 100% Cafe Moto demo organization.
 *
 *   pnpm db:seed:cafe-moto
 *
 * Optional environment variables:
 *   CAFE_MOTO_ANCHOR_DATE=2026-12-01   build the demo as of this date
 *   CAFE_MOTO_PASSWORD=...             override the default demo password
 *
 * The script refuses to run against a database whose name looks like a
 * production database (…prod/production…) unless CAFE_MOTO_ALLOW=1 is set:
 * this seed creates logins with a published password.
 */
// Environment is loaded by the package script (tsx --env-file=.env), like db:seed.
import { seedCafeMotoDemo } from "@/lib/db/demo/cafe-moto";

async function main() {
  const url = process.env.DATABASE_URL ?? "";
  if (!url) {
    console.error("DATABASE_URL is not set. Point it at a development/demo database and run the migrations first (pnpm db:migrate).");
    process.exit(1);
  }
  if (/prod/i.test(url) && process.env.CAFE_MOTO_ALLOW !== "1") {
    console.error(
      "Refusing to seed: DATABASE_URL looks like a PRODUCTION database, and this demo creates logins with a published password.\n" +
        "Use a development/demo database, or re-run with CAFE_MOTO_ALLOW=1 if you are absolutely sure."
    );
    process.exit(1);
  }

  console.log("== 100% Cafe Moto demo seed ==");
  const result = await seedCafeMotoDemo({
    anchorDate: process.env.CAFE_MOTO_ANCHOR_DATE || undefined,
    password: process.env.CAFE_MOTO_PASSWORD || undefined,
  });

  console.log("");
  console.log("Demo ready.");
  console.log(`  Organization : ${result.organizationId}`);
  console.log(`  Sign in      : ${result.loginEmail}  (requested username: ${result.requestedUsername})`);
  console.log(`  Password     : ${process.env.CAFE_MOTO_PASSWORD ? "(your CAFE_MOTO_PASSWORD)" : "150XR!"}`);
  console.log("  Other logins : manager@ / bookkeeper@ / frontdesk@ / viewer@ / accountant@ …palawan-books.demo (same password)");
  console.log(`  Already seeded next time? It is safe to re-run — the seeder will detect the org and stop.`);
  console.log("  Counts       :", JSON.stringify(result.counts, null, 2));
  if (result.apiKeyPlain) {
    console.log(`  Demo API key (shown once, keep it if you want to test the API): ${result.apiKeyPlain}`);
  }
  if (result.portalLinks.length) {
    console.log("  Customer-portal links (open your app base URL + /portal/<token>):");
    for (const link of result.portalLinks) console.log(`    - ${link.contact}: /portal/${link.token}`);
  }
  console.log("\nSee docs/CAFE_MOTO_DEMO.md for the full testing guide and checklist.");
  process.exit(0);
}

main().catch((err) => {
  console.error("Cafe Moto demo seed failed:", err);
  process.exit(1);
});
