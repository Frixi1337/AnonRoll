# ANON ROLL — UI system

## Visual direction

The layout follows the supplied ANON ROLL reference: compact top balance/energy controls, left-aligned wordmark and collectible card, central rarity wheel, daily-spin row, a four-card collection preview, and fixed five-item bottom navigation. In Telegram, the platform's own Mini App header is used instead of drawing a duplicate in-app header. Surfaces are near-black; violet is the brand accent, while rarity colors are reserved for the collectible tier itself.

## Telegram / Fragment visual references

- Telegram Mini Apps: use the host's native close/back behavior and Telegram WebApp haptic feedback where available.
- Fragment collectible-number UI: use a restrained marketplace-card language, legible number typography, serial badge, ownership/rarity metadata, and compact information hierarchy.
- The paper-plane/send glyph is used as the primary spin mark; gift, wallet/gem, collection grid, market, trophy, and profile glyphs use one consistent Lucide outline set (`lucide-react`).

## Component tokens

- Background: `#07070b`
- Main surface: `#111018`
- Brand violet: `#9d43ff`
- Muted text: `#858294`
- Common: cool grey; Uncommon: green; Rare: blue; Epic: violet; Legendary: gold; Mythic: magenta-violet.
- Cards use 12–18 px radii; primary action has a single purple treatment; secondary controls use thin neutral borders.

## Motion and haptics

The spin interaction rotates the wheel, then reveals the eight-digit in-game code in sequence. The spin flow triggers Telegram `HapticFeedback` impact pulses during the reveal and a success notification at completion. `navigator.vibrate` is only a best-effort fallback; support varies by browser/device and some tablets do not have a haptic motor. Audio ticks are optional and can be disabled in the app.

## Product boundary

The `+888` values created by ANON ROLL are fictional, non-routable in-game collectibles. They are not real Fragment phone-number collectibles and cannot be used to register or log into Telegram. Official reference: <https://core.telegram.org/api/fragment>.
