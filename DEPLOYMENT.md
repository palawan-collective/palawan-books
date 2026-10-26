# Deploying SUSIBooks on Coolify

Target: **`https://susi.merqato.digital`** — a single Docker Compose stack on the
UpCloud VPS, deployed by [Coolify](https://coolify.io) and fronted by Cloudflare.

> **Spelling.** The brief said `susi.mergato.digital`. The existing zone is
> `merqato.digital` (it already serves `command.merqato.digital`), so this guide
> uses **`merqato`**. If you really own `mergato.digital`, swap the name
> everywhere below — nothing else changes.

---

## 1. What gets deployed

`docker-compose.prod.yml` defines five services. Three run permanently, two are
one-shot helpers.

| Service | Image / build | Purpose | Data |
|---|---|---|---|
| `web` | built from `./Dockerfile` | Next.js standalone server on port 3000 | none |
| `postgres` | `postgres:16-alpine` | database | volume `pgdata` → `/var/lib/postgresql/data` |
| `minio` | `pgsty/silo:RELEASE.2026-10-18T00-00-00Z` | S3 API for uploads (BIR 2303, receipts) | volume `miniodata` → `/data` |
| `minio-init` | same as `minio` | creates the bucket once, then exits | none |
| `migrate` | `./Dockerfile`, target `build` | runs the SQL migrations on demand | none |

**Why not `minio/minio`?** MinIO removed its images from Docker Hub and Quay in
September 2026; `minio/minio` and `quay.io/minio/minio` both fail to pull
(`repository does not exist` / `401 UNAUTHORIZED`, verified on this machine).
`pgsty/silo` is the maintained drop-in fork: same S3 API, same on-disk format,
same `MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD` variables, same
`/minio/health/live` probe. The tag is pinned, not `latest`.

Only `web` is reachable from outside, and only through Coolify's proxy. Nothing
is published on the host — no `5432`, no `9000`, no `3000`.

---

## 2. Before you start

- Coolify reachable on the VPS, with a project created.
- The GitHub repo connected to Coolify (`sanvicpalawan/palawan-books`), branch
  **`bir-compliance`**.
- Cloudflare access to `merqato.digital`.
- A generated `AUTH_SECRET`:

  ```bash
  openssl rand -base64 32
  ```

- Two S3 credentials. These double as the object-storage root user, so pick
  something real, not `minioadmin`:

  | Variable | Rule |
  |---|---|
  | `S3_ACCESS_KEY_ID` | 3+ characters, e.g. `susibooks-prod` |
  | `S3_SECRET_ACCESS_KEY` | **8+ characters** (the server refuses to start otherwise) |

---

## 3. Cloudflare DNS

1. DNS → Records → **Add record**
   - Type `A`, Name `susi`, IPv4 = your VPS public IP
   - Proxy status: **DNS only** (grey cloud) for the first deploy, so Let's
     Encrypt can issue the certificate over HTTP-01.
2. SSL/TLS → Overview → mode **Full (strict)** once the certificate exists.
3. After Coolify reports the certificate as issued, flip the record to
   **Proxied** (orange cloud). From then on Cloudflare sits in front.

Turn the proxy off only if you later move certificates around; a proxied record
during first issuance is the usual cause of "certificate never issued".

---

## 4. Create the resource in Coolify

1. **Project → + New Resource → Docker Compose** (public repository or GitHub
   App).
2. Fill in:
   - Repository: `sanvicpalawan/palawan-books`
   - Branch: `bir-compliance`
   - Base directory: `/`
   - Docker Compose file: `/docker-compose.prod.yml`
3. Do **not** deploy yet — set the environment first.

> Every push to `bir-compliance` rebuilds the stack. Deploy from a branch you
> control, not from a fork.

---

## 5. Environment variables

Paste these into Coolify's **Environment Variables** tab for the resource. The
values are used both by Compose and by the containers.

### Required

| Variable | Value | Notes |
|---|---|---|
| `DATABASE_URL` | `postgresql://dubbl:CHANGE_ME@postgres:5432/dubbl` | Host is the **compose service name `postgres`**, not `localhost`. Password must match `POSTGRES_PASSWORD`. |
| `AUTH_SECRET` | output of `openssl rand -base64 32` | Changing it logs everyone out. |
| `NEXT_PUBLIC_APP_URL` | `https://susi.merqato.digital` | No trailing slash. Used for links, OAuth callbacks and Stripe redirects. |
| `POSTGRES_PASSWORD` | strong password | Also part of `DATABASE_URL`. |
| `S3_ACCESS_KEY_ID` | e.g. `susibooks-prod` | Also the object-storage root user. |
| `S3_SECRET_ACCESS_KEY` | 8+ characters | Also the object-storage root password. |

If a password contains `@`, `:` or `/`, percent-encode it inside `DATABASE_URL`
(`@` → `%40`) or use an alphanumeric password. Simplest: alphanumeric.

### Optional defaults (safe to omit)

| Variable | Default | Effect when omitted |
|---|---|---|
| `S3_ENDPOINT` | `http://minio:9000` | uses the bundled storage |
| `S3_REGION` | `us-east-1` | fine for the bundled storage |
| `S3_BUCKET` | `dubbl` | created by `minio-init` |
| `POSTGRES_USER` / `POSTGRES_DB` | `dubbl` / `dubbl` |  |
| `RESEND_API_KEY`, `EMAIL_SENDER_DOMAIN` | unset | invitation and receipt emails are not sent; everything else works |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRO_PRICE_ID` | unset | checkout returns an error, the books work |
| `TRIGGER_PROJECT_REF`, `TRIGGER_SECRET_KEY` | unset | webhook retries are not scheduled; the app builds and serves normally |
| `NEXT_PUBLIC_APP_NAME`, `NEXT_PUBLIC_APP_TAGLINE`, `NEXT_PUBLIC_SUPPORT_EMAIL` | `SUSIBooks` / `Financial Clarity` / `support@merqato.digital` |  |

`EMAIL_SENDER_DOMAIN` must be a domain verified in Resend. It is **not** the
public domain — it stays `dubbl.dev` until that domain is re-verified, and
changing it early breaks delivery.

### Domain routing

Add one more variable so Coolify builds the proxy labels:

| Variable | Value |
|---|---|
| `SERVICE_FQDN_WEB_3000` | `susi.merqato.digital` |

Coolify turns that into the Traefik router for the `web` service on container
port 3000, and requests the certificate. Without it the stack deploys but no
domain answers.

The name is Coolify's convention: `SERVICE_FQDN_<SERVICE>_<PORT>`, service name
upper-cased. Use the port-suffixed form — the generic `SERVICE_FQDN_WEB` is not
regenerated when you change the domain later. This only works on Coolify
**v4.0.0-beta.411 or newer** for Compose-from-Git resources; on an older build
set the domain in the service's **Domains** field instead.

---

## 6. Deploy

Press **Deploy**. What happens, in order:

1. Docker builds `web` from `./Dockerfile` (multi-stage: install → `next build`
   → standalone runner). Expect several minutes on first build; later builds
   reuse the layer cache.
2. `postgres` starts and reports healthy; the `pgdata` volume is created.
3. `minio` starts, reports healthy on `/minio/health/live`; `miniodata` is
   created.
4. `minio-init` creates the bucket (idempotent — `--ignore-existing`) and sets
   it private, then exits. A `minio-init` container in state `Exited (0)` is
   correct.
5. `web` starts and is probed on `/api/health` (`start_period` 40s). It is only
   marked healthy once that endpoint returns 200.
6. Coolify's proxy routes `susi.merqato.digital` to `web:3000`.

The database exists but is **empty** at this point — see the next step.

---

## 7. Run the migrations

`web` cannot migrate itself: the runner image contains only the standalone
build, not `drizzle-kit`. That is why `migrate` is a separate service behind a
`tools` profile.

### On the VPS (recommended)

```bash
ssh root@<vps-ip>
cd /data/coolify/applications/<application-uuid>
docker compose --profile tools run --rm migrate
```

`<application-uuid>` is the folder Coolify created for this resource (visible in
the resource URL, or `ls /data/coolify/applications`). The generated `.env` in
that folder already holds the variables from step 5, so nothing else is needed.

The command applies every file in `drizzle/` that the `__drizzle_migrations`
table has not seen. Running it twice is safe.

### Without a shell on the VPS

Point a local checkout at the server through an SSH tunnel and run the same
script from your machine:

```bash
ssh -L 55432:127.0.0.1:5432 root@<vps-ip>   # needs the port reachable; see note
DATABASE_URL="postgresql://dubbl:PASSWORD@127.0.0.1:55432/dubbl" pnpm db:migrate
```

The stack deliberately does not publish Postgres to the host, so the tunnel only
works if you temporarily add `ports: ["127.0.0.1:5432:5432"]` to the `postgres`
service. Remove it afterwards. Prefer the first method.

### After migrating

Open `https://susi.merqato.digital`, sign up as the first user, and complete
onboarding (organisation, Philippine tax profile). A fresh database has no
users and no organisation.

---

## 8. Verification checklist

Run through this after the first deploy. Each line has a command or a page.

| Check | Expected |
|---|---|
| `curl -s https://susi.merqato.digital/api/health` | `{"status":"ok"}` |
| `docker compose ps` on the VPS | `web` and `postgres` and `minio` = `healthy`; `minio-init` = `Exited (0)` |
| `https://susi.merqato.digital` | SUSIBooks landing page, peso amounts, no Dubbl copy |
| `https://susi.merqato.digital/logo.png` | 149,623 bytes, the lockup |
| Social preview (paste the URL into any chat) | the SUSIBooks card, not an upstream screenshot |
| Sign-up + onboarding | creates org, lands on the dashboard |
| Settings → BIR: upload a 2303 | object lands in `miniodata`; the org flips to "documents submitted" |
| BIR reports page | renders Sales Book / Purchase Book / 2550Q |
| `docker exec <minio container> mc ls local/dubbl` | shows the uploaded object |

The 2303 upload is the only check that exercises the S3 path end to end. Do it
before announcing the URL.

---

## 9. Backups

Two volumes hold everything. Back both.

```bash
# database (custom format, restore with pg_restore)
docker exec <postgres container> pg_dump -U dubbl -Fc dubbl > susibooks-$(date +%F).dump

# uploads (the BIR 2303 documents and receipts)
docker run --rm -v <project>_miniodata:/data -v "$PWD":/backup \
  alpine tar czf /backup/susibooks-files-$(date +%F).tar.gz -C /data .
```

Keep 10 years of BIR archives; the app's own archive export writes to the same
storage under `bir-archive/<org-id>/<year>/`. Copy those off-site on the same
schedule.

Test a restore once, on a throwaway database, before you need it.

---

## 10. Updating and rolling back

- **Update:** push to `bir-compliance` (or press Redeploy). Coolify rebuilds and
  restarts `web`. Run `--profile tools run --rm migrate` afterwards if
  `drizzle/` gained a file.
- **Roll back:** Coolify keeps previous deployments — use the redeploy button on
  the last known-good one. Schema changes are forward-only; a code rollback
  across a migration may need a database restore, so take a dump before
  deploying anything with a new migration.

---

## 11. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Domain returns 502 | `SERVICE_FQDN_WEB_3000` missing, or `web` unhealthy | check `docker compose ps`; read `web` logs; probe `/api/health` inside the container |
| Certificate never issued | Cloudflare record is proxied (orange) | set it to DNS only, redeploy, re-enable the proxy after issuance |
| `web` restarts in a loop | `AUTH_SECRET` or `DATABASE_URL` missing/invalid | Coolify logs show the zod error from `lib/env.ts` |
| `P1001` / connection refused | `DATABASE_URL` points at `localhost` | it must use the `postgres` service name |
| Uploads fail with `NoSuchBucket` | `minio-init` did not run | `docker compose up minio-init`, then retry |
| Uploads fail with `InvalidAccessKeyId` | `S3_*` names wrong | `lib/s3.ts` reads `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY`, not `S3_ACCESS_KEY` / `S3_SECRET_KEY` |
| `minio` exits immediately | `S3_SECRET_ACCESS_KEY` shorter than 8 chars | use a longer value |
| Build fails: `Failed to fetch \`Geist\` from Google Fonts` | the build host cannot reach `fonts.googleapis.com` | `next/font/google` downloads the fonts at build time. Allow egress on the build host and redeploy; a transient DNS/network blip gives the same error. |
| Migrations fail on `--profile tools` | the `build` stage needs the full dependency install | run it on the VPS from the application directory, not from a laptop without the repo |
| Emails silent | `RESEND_API_KEY` unset, or sender domain unverified | set the key; the sender domain must match `EMAIL_SENDER_DOMAIN` |

---

## 12. Known constraints

- **Trigger.dev is optional.** The app builds and serves with no `TRIGGER_*`
  variables. Without them, webhook retries are not scheduled.
- **Simple Mode is advertised but not built.** The landing page shows the tile
  (Phase 5.2). Do not put real traffic on the site until it ships, or mark the
  copy as "coming soon".
- **Pricing is still in USD.** `lib/plans` holds `PLAN_PRICES` in dollars; the
  landing page renders those numbers with a peso sign. Fix before charging
  anyone.
- **`content/docs/**` still says "Dubbl".** It is reachable from the footer and
  the navbar.
- The image builds on Linux only in practice: `next build` on Windows writes a
  chunk whose name contains `:`, which the standalone copy step rejects. Vercel,
  Docker and Coolify are unaffected.
