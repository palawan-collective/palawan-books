# Deploying SUSIBooks on Coolify

Target: **`https://susi.merqato.digital`** — a single Docker Compose stack on the
UpCloud VPS, deployed by [Coolify](https://coolify.io) and fronted by Cloudflare.

> **Domain.** `susi.merqato.digital` — `merqato` with a **q**. The zone is
> `merqato.digital`; it already serves `command.merqato.digital`.

---

## 1. What gets deployed

`docker-compose.prod.yml` defines five services. Three run permanently, two are
one-shot helpers.

| Service | Image / build | Purpose | Data |
|---|---|---|---|
| `web` | ghcr.io image, built by GitHub Actions from `./Dockerfile` (`runner` stage) | Next.js standalone server on port 3000 | none |
| `postgres` | `postgres:16-alpine` | database | volume `pgdata` → `/var/lib/postgresql/data` |
| `minio` | `pgsty/silo:RELEASE.2026-10-18T00-00-00Z` | S3 API for uploads (BIR 2303, receipts) | volume `miniodata` → `/data` |
| `minio-init` | same as `minio` | creates the bucket once, then exits | none |
| `migrate` | ghcr.io image, `build` stage of `./Dockerfile` | runs the SQL migrations on demand | none |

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
- **A published image in ghcr.io.** Do not build on the VPS: the host is 2 vCPU
  / 8 GB and a cold `next build` there has taken the whole machine down twice.
  Push to `bir-compliance` and wait for the **Publish Image** workflow
  (`.github/workflows/deploy.yml`) to finish; it publishes

  | Tag | Contents | Used by |
  |---|---|---|
  | `<commit-sha>` and `latest` | `runner` stage, the standalone Next.js server | `web` |
  | `migrate-<commit-sha>` and `migrate-latest` | `build` stage, full source + node_modules | `migrate` |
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
   - Docker Compose file: **`/docker-compose.registry.yml`**

   That file runs the images published by GitHub Actions and compiles nothing.
   `docker-compose.prod.yml` still exists for local builds; using it on Coolify
   means every deploy compiles on the VPS.
3. Give the **host** a credential that can pull the image. Coolify runs compose
   as root, so this is a Docker login on the VPS, not a Coolify setting:

   ```bash
   ssh root@<vps-ip>
   docker login ghcr.io -u <github-username>   # paste a PAT with read:packages
   ```

   It lands in `/root/.docker/config.json`, which Coolify's `docker compose
   pull` reads. **Settings → Private Registries** in Coolify is optional here;
   adding the same PAT there is harmless but nothing depends on it.

   The GHCR package is private because the repository is private, so an
   anonymous pull is refused (`denied` / `unauthorized`).

   **Token:** a *classic* PAT with only `read:packages`. Fine-grained tokens do
   not offer a Packages permission for a user account, so they cannot be used
   here. Give it a **1-year expiry** — a 30-day token silently breaks deploys
   when it lapses. Keep a copy off the server so you can hand it to Coolify or a
   new host later.
4. Do **not** deploy yet — set the environment first.

> Coolify's own "auto deploy on push" must stay **off** for this app. A push
> fires before the image exists, so a webhook deploy would restart the stack on
> the previous commit; the workflow is what deploys, after the images are
> pushed.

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
| `AUTH_TRUST_HOST` | `true` | **Required.** Auth.js v5 rejects requests from an untrusted host in production: every `/api/auth/*` call returns a 500 "Server error" page and nobody can sign in. `docker-compose.*.yml` already defaults it to `true`; set it explicitly so it survives copy-paste of an older compose file. |

Pin the image to a commit rather than letting `latest` drift:

| Variable | Value |
|---|---|
| `WEB_IMAGE` | `ghcr.io/sanvicpalawan/palawan-books:<commit-sha>` |
| `MIGRATE_IMAGE` | `ghcr.io/sanvicpalawan/palawan-books:migrate-<commit-sha>` |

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

The domain goes on the **`web` service**, not in an environment variable. Two
ways to set it — either works:

**UI.** Resource → **Domains** → add `https://susi.merqato.digital` on `web`
(port 3000).

**API.** `PATCH /api/v1/applications/<uuid>` with

```json
{ "docker_compose_domains": [{ "name": "web", "domain": "https://susi.merqato.digital" }] }
```

`docker_compose_domains` must be sent as a JSON **array**; a JSON-encoded string
is rejected with `422 The docker compose domains field must be an array`.

That is what generates the Traefik router:

```
traefik.http.routers.https-0-<app-uuid>-web-2567.rule      = Host(`susi.merqato.digital`)
traefik.http.routers.https-0-<app-uuid>-web-2567.tls.certresolver = letsencrypt
traefik.http.services.https-0-<app-uuid>-web-2567.loadbalancer.server.port = 3000
```

**`SERVICE_FQDN_WEB_3000` does not work on Coolify 4.5.0** for compose-from-git
resources: the variable is consumed (it disappears from the generated `.env`),
but no labels are produced, `COOLIFY_FQDN` stays empty and the domain answers
nothing. Verified on 2026-10-26 against `susi.merqato.digital`; setting the
domain through `docker_compose_domains` produced the router above.

---

## 6. Deploy

Press **Deploy**. What happens, in order:

1. `docker compose pull` fetches `web` and `migrate` from ghcr.io. There is no
   build on the host — the image was already compiled by GitHub Actions, so this
   is seconds, not minutes. If it fails with `unauthorized`, the registry
   credential from step 4 is missing or the PAT lacks `read:packages`.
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
docker compose -f docker-compose.registry.yml \
  --env-file .env --profile tools run --rm migrate
```

`<application-uuid>` is the folder Coolify created for this resource (visible in
the resource URL, or `ls /data/coolify/applications`). The generated `.env` in
that folder already holds the variables from step 5, so nothing else is needed.
If the registry package is private and the host is not logged in, run
`docker login ghcr.io -u <github-user>` first.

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

The pipeline is hands-off: **push to `bir-compliance` and stop there.**

1. **Publish Image** (`.github/workflows/deploy.yml`) builds `<sha>` and
   `migrate-<sha>`, pushes them to ghcr.io.
2. The last step PATCHes `WEB_IMAGE` / `MIGRATE_IMAGE` on the Coolify app to
   this commit's tags, calls `POST /api/v1/deploy`, then polls the deployment
   until it reports `finished` — so a failed deploy turns the Actions run red.
3. Coolify pulls and restarts `web`. Roughly 30 s, no compilation.

Nothing on the VPS compiles, and nothing needs to be clicked.

**Required repository secrets** (Settings → Secrets and variables → Actions):

| Secret | Value |
|---|---|
| `COOLIFY_BASE_URL` (variable or secret) | `https://coolify.merqato.digital` — `studio.merqato.digital` no longer resolves; the workflow also falls back to the legacy secret if it resolves |
| `COOLIFY_API_TOKEN` | a Coolify API token with write access |
| `COOLIFY_APP_UUID` | `4bxvgyvaam7ztcrvabgja7ic` |
| `CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET` (required while Cloudflare Access is on for `coolify.merqato.digital`) | Zero Trust → Access → Service Tokens → create a token scoped to `coolify.merqato.digital` |
| `SUSI_HEALTH_URL` (optional) | `https://susi.merqato.digital/api/health` — smoke-checked after a successful deploy |

**Migrations are still manual.** The `migrate` image is published but never
started automatically — run the profile from §7 when `drizzle/` gains a file,
before or after the deploy.

- **Roll back:** set `WEB_IMAGE` / `MIGRATE_IMAGE` in Coolify to the previous
  commit's tags and press **Redeploy** (or re-run the workflow on that commit).
  Schema changes are forward-only; a code rollback across a migration may need a
  database restore, so take a dump before deploying anything with a new
  migration.

### Rotating the GHCR token

Do this before the expiry date, or every deploy fails at the pull step.

1. GitHub → Settings → Developer settings → **Tokens (classic)** → generate a
   token with **only `read:packages`**, 1-year expiry. Name it something dated,
   e.g. `susibooks-ghcr-2027`.
2. On the VPS, log in again — this overwrites the stored credential:

   ```bash
   docker login ghcr.io -u <github-username>   # paste the new PAT
   docker pull ghcr.io/sanvicpalawan/palawan-books:latest   # prove it works
   ```
3. Update your off-server copy of the token.
4. Delete the old token in GitHub once a deploy has pulled successfully.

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
| `Server error` page and `UntrustedHost` in the logs | `AUTH_TRUST_HOST` not set | set `AUTH_TRUST_HOST=true` in the environment and recreate `web` |
| `unauthorized` / `denied` on pull | the host has no GHCR credential, or the PAT expired | `docker login ghcr.io` on the VPS with a PAT that has `read:packages` (see §10, rotating the token) |
| `manifest unknown` on pull | the image tag does not exist (workflow not finished, or wrong sha) | check the **Publish Image** run, then fix `WEB_IMAGE` / `MIGRATE_IMAGE` |
| Publish Image fails with a `302` redirect to `cloudflareaccess.com` | Cloudflare Access (Zero Trust) is guarding `coolify.merqato.digital` and blocking API calls from GitHub Actions | add `CF_ACCESS_CLIENT_ID` / `CF_ACCESS_CLIENT_SECRET` service-token secrets (see §10), or allow `/api/v1/*` for GitHub Actions in the Cloudflare Access policy |
| Publish Image fails at "Point Coolify at this commit" with `exit code 6` / `Could not resolve host` | `COOLIFY_BASE_URL` points at a host whose DNS no longer resolves from GitHub's runners, or the Coolify host is offline | the step now names the host and checks DNS with `getent`; set `COOLIFY_BASE_URL` to `https://coolify.merqato.digital` (or fix the host's DNS), then re-run the workflow |
| Publish Image fails at "Point Coolify at this commit" (other error) | `COOLIFY_*` secrets missing/expired, or Coolify rejected the deploy | read the step log; the deployment id and status are printed each poll |
| Workflow green but old version still live | Coolify auto-deploy is on and raced the pipeline, or the deploy step was skipped | confirm auto-deploy is **off** for the app, then check `docker ps` shows the new `<sha>` tag |
| Emails silent | `RESEND_API_KEY` unset, or sender domain unverified | set the key; the sender domain must match `EMAIL_SENDER_DOMAIN` |

---

## 12. Known constraints

- **Trigger.dev is optional.** The app builds and serves with no `TRIGGER_*`
  variables. Without them, webhook retries are not scheduled.
- **Simple Mode ships (Phase 5.2).** The dashboard renders `SimpleDashboard` when
  `organization.uiMode` is `Simple`, which is the default for every
  organisation, so new signups land on it without touching settings.
- **Pricing is still in USD.** `lib/plans` holds `PLAN_PRICES` in dollars; the
  landing page renders those numbers with a peso sign. Fix before charging
  anyone.
- **`content/docs/**` still says "Dubbl".** It is reachable from the footer and
  the navbar.
- The image builds on Linux only in practice: `next build` on Windows writes a
  chunk whose name contains `:`, which the standalone copy step rejects. Vercel,
  Docker and Coolify are unaffected.
