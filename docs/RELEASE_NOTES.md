# ANON ROLL — UI refinement

## What changed

- Reworked the home screen around the supplied reference: balance and spin counters, ANON ROLL wordmark, collectible-style `+888` card, central rarity wheel, daily-spin row, four-card collection preview, and fixed five-item navigation.
- Replaced text-symbol navigation in the React app with a consistent ready-made Lucide icon set: paper plane (`Send`), gem, gift, wallet, collection grid, shop, trophy, and profile.
- The Telegram-hosted app uses Telegram's native Mini App header instead of duplicating it inside the web view. The app calls `ready`, `expand`, and applies a dark native header/background where the API supports it.
- Collection previews use the user's actual saved inventory and request only four items.
- The spin flow rotates the wheel, reveals the eight-digit fictional in-game code one digit at a time, and calls Telegram HapticFeedback when available. Browser vibration is only a best-effort fallback.
- The referral route remains available from the home screen and in the profile, with the configured rewards of +100 ANON to the inviter and +25 ANON to the invited player.
- Added iPhone and tablet static UI preview images in this folder.

## Product boundary

The `+888` codes in ANON ROLL are fictional in-game collectibles. They are not Fragment phone-number collectibles and cannot be used to register Telegram accounts. The visual treatment takes inspiration from Telegram/Fragment conventions but does not claim that ANON ROLL is an official Telegram or Fragment product.

## Verification

- TSX/API source syntax transpilation: no syntax diagnostics.
- CSS parsing: no parse errors.
- Static preview rendered in Chromium at 393×852 (phone) and 834×1112 (tablet), with no browser page errors.
- A full dependency install and production build were not verified in this environment because npm dependencies were not installed successfully. Deploy only after installing dependencies, running database generation/migrations, and testing the Telegram bot and Mini App on real devices.
