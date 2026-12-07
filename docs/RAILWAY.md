# Railway deployment for ANON ROLL

This repository is a monorepo with two separate runtime services. The API and Web services must both deploy from the same GitHub repository and branch.

## 1. Create/connect the API service

In Railway, connect `Frixi1337/AnonRoll` to a service named `api`.

- Branch: `main`
- Root directory: repository root (`/`)
- Builder: Dockerfile
- Dockerfile path: `Dockerfile.api`
- Exposed/listening port: `4000`
- Healthcheck path: `/health`

The API container builds the Prisma client and compiles both the Express app and the Prisma bootstrap scripts. At startup it applies the schema with `prisma db push`, then runs `node dist/prisma/seed.js` and `node dist/prisma/grant-admin.js` before starting Express. The compiled scripts are used intentionally: the runtime image contains `dist` and `prisma`, not the original TypeScript `src` tree. Keep the PostgreSQL service in the same Railway project and environment.

Set these API service variables:

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `API_PORT` | `4000` |
| `DATABASE_URL` | Reference the PostgreSQL service's `DATABASE_URL`, e.g. `${{Postgres.DATABASE_URL}}` |
| `BOT_TOKEN` | Token from BotFather |
| `BOT_USERNAME` | Bot username without `@` |
| `TELEGRAM_WEBHOOK_SECRET` | Unique random value with at least 32 characters |
| `ADMIN_TELEGRAM_IDS` | Comma-separated numeric Telegram IDs of admins |
| `MINI_APP_URL` | `https://` URL of the public Web domain |
| `WEB_ORIGIN` | Exact same origin as `MINI_APP_URL` |
| `WEBHOOK_PUBLIC_URL` | `https://` Web domain followed by `/telegram/webhook` |

For example, when the Web service is named `web`, the last three values may use Railway reference variables such as `https://${{web.RAILWAY_PUBLIC_DOMAIN}}` and `https://${{web.RAILWAY_PUBLIC_DOMAIN}}/telegram/webhook`. Service names in reference variables are case-sensitive; use the exact service name shown in the Railway project.

## 2. Create/connect the Web service

Connect the same `Frixi1337/AnonRoll` repository to a second service named `web`.

- Branch: `main`
- Root directory: repository root (`/`)
- Builder: Dockerfile
- Dockerfile path: `Dockerfile.web`
- Public domain: enable HTTPS

Set the following Web service variables:

| Variable | Value |
|---|---|
| `API_UPSTREAM` | `http://${{api.RAILWAY_PRIVATE_DOMAIN}}:4000` |
| `VITE_API_URL` | Leave empty (same-origin requests are proxied by Nginx) |

The browser calls `/api/*` on the Web domain. Nginx forwards those requests to the API service through Railway's private network. Do not put a private Railway hostname into `VITE_API_URL`: browsers cannot resolve Railway private service domains.

## 3. Check deploy configuration

For both services, confirm:
- The source repository is `Frixi1337/AnonRoll`.
- The source branch is `main`.
- The service uses its matching Dockerfile above, not the other service's Dockerfile.
- Automatic deploys are enabled, and any watch paths include the files used by that service.
- API and Web deploy from the same commit.

If a service has a custom Start Command that overrides the Dockerfile CMD, remove it unless it is intentionally equivalent to the command in the selected Dockerfile.

## 4. Verify the API that the Mini App is actually using

Open the public Web domain followed by `/health`. Nginx proxies this path to the API. A correct deployment responds with JSON similar to:

```json
{
  "ok": true,
  "service": "anon-roll-api",
  "build": "<Railway Git commit SHA>",
  "features": {
    "craft": { "read": true, "write": true },
    "profileFeatured": true,
    "anonPacks": true
  }
}
```

The same JSON is also available at `/api/health`. The `build` value must match the commit deployed by the API service. The API also sends `X-AnonRoll-Service` and `X-AnonRoll-Build` response headers.

The crafting endpoints are:
- `GET /api/craft` — recipe catalogue and the current player's counts.
- `POST /api/craft` — execute a craft transaction.

If the public Web domain still returns an Express HTML page such as `Cannot GET /api/craft`, that request is not reaching the current API build. Check the API service deployment commit and the Web service's `API_UPSTREAM` value. The current source registers both crafting endpoints; restarting only the Web service cannot repair an outdated API container.

## 5. Production checks

After a deployment, test in a private/staging Telegram bot before opening the Mini App to users:
- `/health` returns the API build SHA and the craft feature flags.
- Telegram authentication succeeds with a real signed `initData`.
- The craft catalogue loads; invalid and valid craft requests return JSON errors/results.
- Profile number selection survives a reload.
- Telegram Stars pre-checkout and successful-payment webhook are tested with a real Telegram test purchase.
- The referral reward is credited once only.
- PostgreSQL backups and webhook delivery monitoring are enabled.

Unit tests and CI builds do not replace these staging checks. Never put `BOT_TOKEN`, database credentials or the webhook secret in GitHub files or send them in chat.
