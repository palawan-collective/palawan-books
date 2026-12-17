# SUSI — outcome home for SUSIBooks

`/dashboard` is now SUSI's blank canvas: a greeting, one live line from
yesterday's books, four outcome chips and a single composer. Every answer is a
finished **outcome card** (numbers, short takeaway, next action) computed from
the organisation's posted ledger and operational documents. The full dashboard
lives one click away at `/dashboard/classic` ("Open books") and every other
route keeps the normal sidebar layout.

## Files

| File | Role |
|---|---|
| `SUSI.md` | Product playbook: voice, outcome definitions, guardrails, free-text routing (MerQato-owned) |
| `memory/<org-slug>.md` | Per-business memory (owner greeting name, context, habits); read server-side, listed in each card's "Read from" footer |
| `lib/susi/dates.ts` | Asia/Manila date helpers, comparison windows, BIR due date helper |
| `lib/susi/types.ts` | Outcome card types and starter chips |
| `lib/susi/queries.ts` | Org-scoped read-only SQL (posted, non-deleted entries; amounts in integer cents) |
| `lib/susi/memory.ts` | Loads the playbook and business memory from the repo root |
| `lib/susi/outcomes.ts` | The four outcome builders + deterministic intent router + home payload |
| `app/api/v1/susi/route.ts` | `GET` home payload; `POST` `{ outcome, params }` or `{ text }` → card |
| `components/susi/susi-home.tsx` | Client canvas: chips, composer, outcome cards, error/retry states |
| `app/(dashboard)/dashboard/page.tsx` | Renders SUSI home; `dashboard/classic/page.tsx` is the old dashboard |
| `lib/mcp/tools/susi.ts` | MCP tools: `susi_morning_brief`, `susi_last_night_close`, `susi_period_compare`, `susi_supplier_invoices` |

`next.config.ts` includes `SUSI.md` and `memory/**/*.md` in the output file
trace for `/api/v1/susi` so the standalone build can read them at runtime.

## Outcomes (v1)

1. **Morning brief** — cash & bank ledger balances through yesterday, yesterday's
   close (net sales, receipts, labor share), open receivables + overdue, open
   payables + due in 7 days, next open BIR period and statutory due date, and
   bills due soon.
2. **Last night's close** — yesterday (Asia/Manila) by default; net sales
   (VAT-excluded posted revenue), gross tendered + VAT from that day's POS
   receipts, revenue mix, labor (daily prorated share of the covering payroll
   run, gross + employer statutory; flagged when the run is still draft),
   invoices issued that day, open receivables, tender mix.
3. **This period vs last** — 1st of this month through yesterday vs the same
   number of days in the previous month (on the 1st: last full month vs the
   month before): revenue, gross profit, operating expenses, net income, labor,
   with `%` changes and revenue movers.
4. **Supplier invoices** — suppliers with open bills ranked by open balance, or
   one supplier's bills with open due, overdue, aging buckets and recent
   invoices. Open bills exclude draft, pending approval, void and paid.

Free text is routed deterministically (`resolveIntent`) to one of the four
outcomes; anything else returns the starter chips with a one-line note. No LLM
key is required. A hosted model can later sit in front of the router to choose
the outcome name and parameters — amounts are always computed by the outcome
functions, never by the model.

## Conventions

- Posted, non-deleted journal entries only; amounts are integer cents in the
  database and formatted with `formatMoney` in the org's default currency.
- Org scoping comes from `getAuthContext(request)` + `requireRole(ctx, "view:data")`;
  the UI forwards the active org header via `localStorage.activeOrgId`, matching
  the rest of the dashboard.
- MCP tools call the same outcome functions directly (no HTTP self-calls) and
  are wrapped with `wrapTool()`; inputs use `.describe()`.

## Verify

```powershell
cd "C:\Users\growp\Documents\Default Project\palawan-books"
pnpm exec tsc --noEmit
pnpm exec eslint lib/susi app/api/v1/susi components/susi lib/mcp/tools/susi.ts
```

Local stack (loopback only): Postgres `127.0.0.1:5439` (`dubbl`), MinIO/S3
`127.0.0.1:9002`, Next `http://127.0.0.1:3200`. Sign in at `/sign-in` with
`cafemoto@demo.com` / `CafeMoto150XR!` for the Cafe Moto demo.
