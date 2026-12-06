# ANON ROLL — architecture and implementation notes

## System boundaries

```mermaid
flowchart LR
  T[Telegram client] -->|Mini App initData| W[React Mini App]
  T <-->|Bot API / Stars| B[Telegram Bot API]
  W -->|HTTPS JSON + initData header| A[Express API]
  B -->|signed webhook secret| A
  A --> P[(PostgreSQL)]
```

The browser is an untrusted presentation layer. It never generates rarity, owns the ANON balance, decides ownership, confirms purchases or awards rewards. The API derives the Telegram user from signed `initData` and performs state changes in PostgreSQL transactions.

## Application areas

- **Home / generator:** daily quota, server-generated result, pending result recovery, save/skip decision, public odds and task preview.
- **Collection:** filtering, ordering, favorites, acquisition metadata and item status.
- **Market:** fixed-price listings, 5% fee, atomic purchase and listing history.
- **Player trades:** player search, fixed requested-item set, item locks, gift consent, two-party confirmation and 48-hour expiry.
- **Leaderboard:** ANON balance, owned rare items, and spins in the last seven days.
- **Profile:** Telegram avatar, level/XP, inventory and trade counters, achievements, public collection and VIP stats; the featured number is saved only if the collectible is still owned and active.
- **Crafting:** three items of the same rarity are consumed in one Serializable transaction; a successful attempt creates the next tier, while a failed attempt burns two items and returns one. The GET catalogue endpoint reports available item counts.
- **Shop:** VIP time pass, existing cosmetics and new premium frames/themes/effects/badges/name styles. Telegram Stars are used only for digital products. VIP is a one-time 30-day purchase; it does not auto-renew. Equipped name styles and badges are serialized into every user listing where a nickname appears.
- **Admin:** aggregate analytics, create/edit/disable/delete task rules, achievements, cosmetics, market moderation, payment records, ANON ledger, platform fees and action log.

## Main data model

| Model | Purpose |
|---|---|
| `User` | Telegram identity, ANON balance, XP/level, VIP expiry, equipped cosmetics |
| `Roll` | Immutable server-generated +888 result, idempotency key and PENDING/SAVED/SKIPPED state |
| `Collectible` | Unique fictional item, owner, rarity, origin roll, acquisition source/time and status |
| `LedgerEntry` | Append-only ANON movement record with post-transaction balance and unique idempotency key |
| `Listing` | Historical market listing, seller/buyer, price, fee and status |
| `TradeOffer`, `TradeLine` | P2P offer, sides, reserved item references, confirmations and expiry |
| `TaskDefinition`, `UserTask` | Daily/weekly event tasks plus one-time social tasks; server verification and per-user once-only reward state |
| `Achievement`, `UserAchievement` | Achievement rules and once-only unlock records |
| `Cosmetic`, `UserCosmetic` | Shop catalogue and owned cosmetics, including name styles and badges |
| `PaymentOrder` | Telegram Stars invoice payload, amount, status and Telegram charge reference |
| `ActivityDay` | Unique user/day activity record |
| `ActionLog` | User and moderator event trail |
| `PlatformLedger` | Market fee accounting, unique per completed listing |

### Core relationships

```mermaid
erDiagram
  User ||--o{ Roll : generates
  Roll ||--o| Collectible : mints
  User ||--o{ Collectible : owns
  User ||--o{ LedgerEntry : moves
  User ||--o{ Listing : sells
  User ||--o{ Listing : buys
  Collectible ||--o{ Listing : listed_as
  User ||--o{ TradeOffer : sends
  User ||--o{ TradeOffer : receives
  TradeOffer ||--o{ TradeLine : contains
  Collectible ||--o{ TradeLine : reserved
  User ||--o{ UserTask : progresses
  TaskDefinition ||--o{ UserTask : defines
  User ||--o{ UserAchievement : unlocks
  Achievement ||--o{ UserAchievement : awards
  User ||--o{ UserCosmetic : owns
  Cosmetic ||--o{ UserCosmetic : grants
  User ||--o{ PaymentOrder : pays
```

## Important state transitions

### Roll

```mermaid
stateDiagram-v2
  [*] --> PENDING: server RNG + quota check
  PENDING --> SAVED: user chooses save / collectible created
  PENDING --> SKIPPED: user chooses skip
  SAVED --> [*]
  SKIPPED --> [*]
```

One pending roll is allowed per user. It is returned by bootstrap after a reload. The daily quota counts all generated rolls, including skipped results; bonus spins are consumed only after the 20 base daily attempts.

### Market purchase

A Serializable database transaction checks the listing and buyer balance, conditionally closes the listing, conditionally changes item ownership, debits the buyer, credits the seller net of the fee, records both ledger entries and writes the platform fee record. If any conditional update fails, the transaction rolls back.

### P2P exchange

Offered items are set to `TRADE_LOCKED` when an offer is created. The requested item IDs are recorded by the server and checked again when the recipient accepts. Items stay locked during confirmation. Ownership changes only after both participants have confirmed. Rejection, sender cancellation or expiry unlocks the reserved items.

### Telegram Stars

The API creates an XTR invoice from a server-side allowlist. The webhook validates its secret header, checks pre-checkout user/currency/amount/payload and grants the product only after `successful_payment`. The Telegram charge ID is unique; repeat webhook deliveries do not grant the same order twice.

## HTTP API map

All `/api/*` routes except `/health` require Telegram authentication unless explicitly marked otherwise below.

| Area | Routes |
|---|---|
| Health | `GET /health` (public) |
| Bootstrap/profile | `GET /api/bootstrap`, `GET /api/profile`, `GET /api/users/:id` |
| Discovery | `GET /api/users/search`, `GET /api/leaderboard` |
| Rolls | `POST /api/rolls`, `POST /api/rolls/:id/decision`, `GET /api/history` |
| Collection | `GET /api/collection`, `PATCH /api/items/:id/favorite` |
| Market | `GET /api/market`, `POST /api/market/listings`, `DELETE /api/market/listings/:id`, `POST /api/market/listings/:id/buy` |
| Tasks / achievements | `GET /api/tasks`, `POST /api/tasks/:id/claim` (event tasks), `POST /api/tasks/:id/verify` (channel membership or bot `/start`), `GET /api/achievements` |
| P2P | `GET/POST /api/trades`, `POST /api/trades/:id/accept`, `/reject`, `/confirm`, `/cancel` |
| Shop / payments | `GET /api/shop`, `POST /api/payments/invoice`, `GET /api/transactions` |
| Cosmetics | `POST /api/cosmetics/equip` |
| Telegram webhook | `POST /telegram/webhook` (Bot API secret header) |
| Admin | `/api/admin/analytics`, `/tasks`, `/achievements`, `/cosmetics`, `/listings`, `/payments`, `/ledger`, `/platform-ledger` |

## Operational requirements before launch

1. Set a real BotFather token, unique webhook secret, public HTTPS Mini App URL and numeric admin ID allowlist. Add the bot as an administrator to every channel used for subscription tasks; private channels additionally need their `-100…` chat ID in the task record.
2. Set `WEB_ORIGIN` to the exact public Mini App origin and `MINI_APP_URL` to the same HTTPS URL.
3. Back up PostgreSQL, then apply the additive schema changes with `npm run db:generate` and `npm run db:push`; seed the new catalog with `npm run db:seed`. This starter currently has no checked-in Prisma migration directory, so create and review a migration before using `prisma migrate deploy` in production.
4. Configure HTTPS termination, backups, logs/alerts, webhook monitoring and a support contact for Stars payments.
5. Replace the in-process IP rate limiter with a shared Redis-backed limiter before horizontal scaling.
6. Run unit/integration tests and verify invoice, webhook, market concurrency and trade concurrency in a private staging bot before inviting users.

## Explicit scope limits

- `+888` values are fictional collectible strings, not real phone numbers or Telegram identities.
- ANON is closed-loop game accounting: no cash-out, purchase with Stars, or exchange outside the app.
- The current starter provides an API/admin foundation; it is not a hosted service and does not include credentials, a deployed database or a public BotFather bot.
