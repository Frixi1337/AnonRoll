# ANON ROLL — Telegram Mini App

Мобильная Telegram Mini App для коллекционирования **вымышленных игровых кодов `+888`**. Коды — только внутриигровые предметы: приложение не выдаёт, не регистрирует и не использует реальные телефонные номера или Telegram-аккаунты.

## Архитектура

Подробная схема компонентов, модели данных, сценарии транзакций и карта API: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Стек

- **Web:** React 18, TypeScript, Vite, Lucide, CSS mobile-first.
- **API:** Node.js 22, Express, TypeScript, Zod, Helmet, CORS.
- **Database:** PostgreSQL 16, Prisma ORM.
- **Telegram:** Mini Apps `initData` HMAC validation, Bot API webhook, Telegram Stars invoices.
- **Deployment:** Docker Compose + Nginx reverse proxy.

## Что реализовано

- Генератор `+888 · XXXX XXXX`, CSPRNG на сервере, последовательная анимация цифр и опциональный WebAudio; шансы: Common 60%, Uncommon 22%, Rare 10%, Epic 5%, Legendary 2.5%, Mythic 0.5%.
- 20 базовых прокруток в UTC-сутки или 100 для ANON VIP, бонусные прокрутки за задания, таймер сброса, восстановление незавершённого результата после перезагрузки, история сохранённых и пропущенных выпадений.
- Коллекция: редкость, дата и источник текущего получения, избранное, сортировка, фильтры, статус блокировки/рынка.
- ANON ledger; ежедневные/еженедельные игровые задания, проверяемые сервером подписки на каналы и фактического `/start` в боте; защита от повторной выдачи наград; достижения, XP и уровни.
- P2P-рынок: свободная цена, комиссия 5%, атомарная покупка, idempotency key, передача предмета, история объявлений и системный ledger комиссии.
- P2P-предложения: запрошенные предметы фиксируются на сервере, вещи блокируются, обе стороны должны подтвердить перевод; поддерживаются подарки с согласием получателя.
- Лидерборд по ANON, редким предметам и числу прокруток за 7 дней.
- Профиль игрока и публичная коллекция.
- VIP на 30 дней за 150 Звёзд Telegram (разовая покупка без автопродления) с 100 бесплатными прокрутками в сутки вместо 20; косметика и дополнительные рамки, темы, эффекты, значки, анимированные карточки профиля и стили ника за 150–999 Звёзд; платёж подтверждается только webhook-событием `successful_payment`.
- Админ-панель/API: аналитика, полное создание/редактирование/отключение/удаление заданий, достижения, косметика, платежи, ledger и модерация рынка.

## Быстрый запуск для разработки

Требуется Node.js 22+ и Docker Compose.

```bash
cp .env.example .env
docker compose up -d db
npm install
npm run db:generate
npm run db:push
npm run db:seed
npm run dev
```

Откройте `http://localhost:5173`. API работает на `http://localhost:4000`.

Для локального просмотра без Telegram включён синтетический пользователь только при `NODE_ENV=development` и `DEV_AUTH_ENABLED=true`. Перед production обязательно отключить его. Seed создаёт только определения заданий, достижений и косметики — тестовых игроков и фиктивных транзакций нет.

## Настройка Telegram

1. Создайте бота через [@BotFather](https://t.me/BotFather) и укажите `BOT_TOKEN` / `BOT_USERNAME` (имя без `@`; оно обязательно для заданий на запуск именно вашего бота).
2. Разместите Web Mini App на HTTPS и пропишите публичный адрес в `MINI_APP_URL`.
3. Установите случайный `TELEGRAM_WEBHOOK_SECRET` и задайте `ADMIN_TELEGRAM_IDS` (числовые Telegram ID администраторов).
4. Установите webhook:

```bash
curl -X POST "https://api.telegram.org/bot${BOT_TOKEN}/setWebhook" \
  -d "url=${WEBHOOK_PUBLIC_URL}" \
  -d "secret_token=${TELEGRAM_WEBHOOK_SECRET}"
```

5. В BotFather настройте Main Mini App / меню запуска на тот же HTTPS URL.
6. Для поддержки платежей добавьте `SUPPORT_USERNAME`; бот отвечает на `/paysupport`.
7. Чтобы проверять задания на подписку, добавьте бота администратором в каждый целевой канал. Для закрытых каналов укажите в задании точный Telegram ID вида `-100…`; публичный канал можно задать ссылкой `https://t.me/имя_канала`.
8. Для заданий на запуск бота укажите в админ-панели ссылку вида `https://t.me/<BOT_USERNAME>` — сервер сверяет её с настройкой `BOT_USERNAME`. Webhook должен быть установлен на `/telegram/webhook`. Засчитывается только команда `/start`, полученная ботом и записанная в `User.botStartedAt`; открытие Mini App само по себе не засчитывается. Игроку нужно открыть ссылку бота и нажать «Запустить»/отправить `/start`, затем вернуться в Mini App и нажать «Проверить».

API принимает Telegram `initData` в `X-Telegram-Init-Data`, проверяет HMAC, `auth_date` и соответствие Telegram user ID. Нельзя использовать `initDataUnsafe` как источник доверия.

## Production через Docker Compose

1. Скопируйте `.env.example` в `.env` и задайте уникальные `POSTGRES_PASSWORD`, `BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `MINI_APP_URL`, `WEB_ORIGIN`, `ADMIN_TELEGRAM_IDS`. Значение `NODE_ENV` будет принудительно `production`, а dev-auth отключён.
2. Терминируйте TLS на внешнем reverse proxy/load balancer и направьте HTTPS трафик на порт `8080` контейнера `web`.
3. Выполните:

```bash
docker compose -f docker-compose.prod.yml up -d db
docker compose -f docker-compose.prod.yml build
docker compose -f docker-compose.prod.yml run --rm api npm --workspace apps/api run db:push
docker compose -f docker-compose.prod.yml run --rm api npm --workspace apps/api run db:seed
docker compose -f docker-compose.prod.yml up -d
```

4. Web доступен на `http://HOST:8080` (в production публикуйте его только через HTTPS reverse proxy). Nginx проксирует `/api/*` и `/telegram/webhook` к API.

`db:push` — удобный способ инициализировать схему в первом развёртывании. Для регулярных production-релизов сформируйте и проверяйте Prisma migrations в отдельном staging-контуре, затем применяйте `prisma migrate deploy`.

## Ключевые API-маршруты

| Зона | Маршруты |
|---|---|
| Игрок | `GET /api/bootstrap`, `GET /api/profile`, `POST /api/profile/featured`, `GET /api/users/:id`, `GET /api/users/search` |
| Крафт и пополнение | `GET /api/craft`, `POST /api/craft`, `GET /api/anon-packs` |
| Генератор | `POST /api/rolls`, `POST /api/rolls/:id/decision`, `GET /api/history` |
| Коллекция | `GET /api/collection`, `PATCH /api/items/:id/favorite` |
| Экономика/рынок | `GET /api/market`, `POST /api/market/listings`, `DELETE /api/market/listings/:id`, `POST /api/market/listings/:id/buy`, `GET /api/transactions` |
| Задания/награды | `GET /api/tasks`, `POST /api/tasks/:id/claim` (игровые задания), `POST /api/tasks/:id/verify` (подписка и `/start`), `GET /api/achievements` |
| P2P | `GET /api/trades`, `POST /api/trades`, `POST /api/trades/:id/accept`, `POST /api/trades/:id/reject`, `POST /api/trades/:id/confirm`, `POST /api/trades/:id/cancel` |
| Звёзды Telegram | `GET /api/shop`, `POST /api/payments/invoice`, `POST /api/payments/:id/cancel`, `POST /telegram/webhook` |
| Косметика | `POST /api/cosmetics/equip` |
| Leaderboard | `GET /api/leaderboard?by=anon\|rare\|activity` |
| Admin | `/api/admin/analytics`, `/api/admin/tasks`, `/api/admin/achievements`, `/api/admin/cosmetics`, `/api/admin/listings`, `/api/admin/payments`, `/api/admin/ledger`, `/api/admin/platform-ledger` |

## Важные инварианты и безопасность

- Клиент не отправляет готовый исход случайности и не определяет баланс/цену/комиссию/владельца/статус оплаты.
- Баланс и ledger обновляются в одной транзакции. Покупки и P2P-передачи используют транзакции PostgreSQL с уровнем `Serializable` и проверками текущего владельца/статуса предметов.
- Каждое выпадение имеет уникальный ключ идемпотентности на пользователя. Награда игрового задания и социального задания выдаётся только условным обновлением строки `UserTask` внутри транзакции; ANON и бонусные прокрутки начисляются вместе с фиксацией получения.
- Подписка проверяется API через `getChatMember`: перед проверкой пользователя сервер отдельно подтверждает, что сам бот имеет статус администратора или создателя канала. Старт бота фиксируется только обработчиком подписанного Telegram webhook для приватного сообщения `/start`.
- Один незавершённый результат на пользователя; он восстанавливается после повторного открытия приложения.
- Нельзя купить один листинг дважды; списание ANON, смена статуса листинга, передача предмета, проводки продавца/покупателя и комиссия фиксируются атомарно.
- Система подарков не переводит предмет без согласия получателя и подтверждения обеими сторонами.
- Stars используются только для цифровых товаров. На сервере сохраняется `telegram_payment_charge_id`; предметы/подписка выдаются только после валидного `successful_payment`. Повторный webhook не выдаёт покупку повторно.
- Лимитер запросов в этом starter использует память процесса. Для горизонтального масштабирования замените его Redis-backed rate limiter и настройте общее хранилище лимитов.
- Требуются резервное копирование PostgreSQL, HTTPS, мониторинг webhook, алерты по ошибкам транзакций и проверка платежей в staging перед открытием пользователям.

## Проверки

```bash
npm test
npm run build
```

Unit-тесты покрывают сумму вероятностей, формат игрового кода и проверку подписи/срока Telegram `initData`. Для запуска нужны установленные npm-зависимости и сгенерированный Prisma Client.

### Обновление существующей базы

В репозитории нет каталога `prisma/migrations`: текущая схема применяется командой `npm run db:push`. Перед обновлением сделайте резервную копию PostgreSQL, затем выполните `npm run db:generate`, `npm run db:push` и `npm run db:seed`. Изменения добавляют enum-значения и необязательные поля `User`/`TaskDefinition`, существующие записи не удаляются. Для управляемого production-процесса создайте и проверьте Prisma migration в отдельной staging-базе, прежде чем заменять `db:push` на `prisma migrate deploy`.


## Реферальная система

Укажите `BOT_USERNAME` (без `@`) в переменных окружения API. Персональная ссылка создаётся в профиле как `https://t.me/<BOT_USERNAME>?start=ref_<telegram_id>`. Приглашённый запускает бота, и подписанный Telegram webhook засчитывает переход: пригласивший получает 100 ANON, приглашённый — 25 ANON. Прямые Mini App ссылки с `startapp=ref_<telegram_id>` также поддерживаются через подписанный Telegram `start_param`. Оба сценария используют уникальную запись реферала и не начисляют бонус повторно.

## Визуальная система

Быстрый просмотр главного экрана: откройте `docs/ui-preview.html` в браузере (статический визуальный макет с оболочкой Telegram Mini App; интерактивная логика находится в React-приложении). В Telegram используется системная шапка Mini App, поэтому собственная шапка проекта скрывается, чтобы не дублировать её.

Новый интерфейс ориентирован на лаконичную мобильную композицию Telegram Mini Apps и визуальный язык Fragment: тёмная поверхность, компактные панели, крупная типографика, понятные карточки активов и сдержанная подсветка редкости. В проекте используются готовые векторные пиктограммы из `lucide-react` в едином stroke-стиле: `Send` (телеграм-подобный бумажный самолёт), `Gem`, `Gift`, `Wallet`, `LayoutGrid`, `Store`, `Trophy` и `UserRound`. Они используются как интерфейсные метафоры, а не как утверждение об официальном статусе приложения Telegram.

Важное разграничение продукта: `+888` в ANON ROLL — вымышленные внутриигровые коды. Официальная документация Telegram описывает Fragment phone collectibles как коллекционные номера, которые могут использоваться для регистрации Telegram-аккаунтов. ANON ROLL не выдаёт, не регистрирует, не продаёт и не подключает реальные номера Fragment. Подробнее: [Telegram Fragment collectibles](https://core.telegram.org/api/fragment) и [Telegram FAQ](https://telegram.org/faq).
