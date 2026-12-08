# Brand: Dash

Send ₦20,000 of anything as a WhatsApp link. The receiver picks dollars, Solana coin, Apple shares or a safe token, priced live in naira by CoinGecko, and gets the full value or nothing moves.

_Written 7 Dec 2026 from `brand-directions.html` (direction A, Naira Note). This is the build's source of truth: copy this file to the app's root as `brand.md` on Wed 9 so `frontend-design-guidelines` picks it up. Mockups: `screens.html`._

## Palette: Naira Note

**Vibe:** warm paper, banknote green, marigold seal, envelope red.
**Category:** consumer / payments. **Mood:** warm + trustworthy (festive in the details).

### Roles (one accent per job)

| Colour | Light | Dark | Job |
|---|---|---|---|
| Green (`--primary`) | `#0F6B45` | `#3FBF7F` | Money and "go": primary buttons, links, the price-up arrow |
| Marigold (`--gold`) | `#E8A317` | `#F2B83B` | Gift and celebration: the seal, ribbons, the "Checked: a real coin, not a copy" badge, confetti. Never text on paper (use `--gold-text`) |
| Spray red (`--spray`) | `#B8322A` | `#C8372D` | Spray mode only: party envelope, TV screen, falling notes |
| Ink / cream | `#1B2A22` | `#F3EEE2` | Text |
| Paper / night | `#FBF6EC` | `#0E1612` | Page |

Errors are not red. A failed claim means "nothing moved, your money is safe", so error states use ink text on `--accent` (soft marigold) with a plain next step. `--destructive` exists only for the sender's "Take back this gift" confirm.

### Seeds

| Role | OKLCH | Hex |
|---|---|---|
| bg-base | `oklch(0.974 0.014 84.6)` | `#FBF6EC` |
| bg-elevated | `oklch(0.994 0.007 88.6)` | `#FFFDF8` |
| primary | `oklch(0.468 0.102 159.3)` | `#0F6B45` |
| primary-soft | `oklch(0.941 0.017 153.6)` | `#E3EFE6` |
| fg-base | `oklch(0.269 0.025 160.8)` | `#1B2A22` |

### shadcn tokens (Tailwind v4 `globals.css`)

```css
:root {
  --radius: 1rem;
  --background: oklch(0.974 0.014 84.6);          /* #FBF6EC paper */
  --foreground: oklch(0.269 0.025 160.8);         /* #1B2A22 ink */
  --card: oklch(0.994 0.007 88.6);                /* #FFFDF8 */
  --card-foreground: oklch(0.269 0.025 160.8);
  --popover: oklch(0.994 0.007 88.6);
  --popover-foreground: oklch(0.269 0.025 160.8);
  --primary: oklch(0.468 0.102 159.3);            /* #0F6B45 */
  --primary-foreground: oklch(0.994 0.007 88.6);  /* #FFFDF8 */
  --secondary: oklch(0.941 0.017 153.6);          /* #E3EFE6 */
  --secondary-foreground: oklch(0.380 0.080 159.9); /* #0B4F33 */
  --muted: oklch(0.944 0.018 86.1);               /* #F2ECDF */
  --muted-foreground: oklch(0.498 0.018 160.1);   /* #5A665F */
  --accent: oklch(0.944 0.054 87.2);              /* #FCEBC4 soft marigold */
  --accent-foreground: oklch(0.386 0.081 76.6);   /* #5C3D00 */
  --destructive: oklch(0.500 0.182 29.5);         /* #B42318 */
  --border: oklch(0.905 0.027 87.9);              /* #E7DFCC */
  --input: oklch(0.856 0.033 87.3);               /* #D9CFB8 */
  --ring: oklch(0.468 0.102 159.3);
  /* Dash extras */
  --gold: oklch(0.763 0.155 77.3);                /* #E8A317 */
  --gold-foreground: oklch(0.269 0.025 160.8);
  --gold-text: oklch(0.508 0.108 73.3);           /* #8A5A00, gold you can read on paper */
  --spray: oklch(0.522 0.172 28.1);               /* #B8322A */
  --spray-foreground: oklch(0.994 0.007 88.6);
  --up: oklch(0.468 0.102 159.3);                 /* #0F6B45 */
  --down: oklch(0.495 0.140 31.7);                /* #A23B2A */
}

.dark {
  --background: oklch(0.190 0.015 163.0);         /* #0E1612 night */
  --foreground: oklch(0.950 0.017 88.0);          /* #F3EEE2 cream */
  --card: oklch(0.235 0.019 160.6);               /* #16211B */
  --card-foreground: oklch(0.950 0.017 88.0);
  --popover: oklch(0.235 0.019 160.6);
  --popover-foreground: oklch(0.950 0.017 88.0);
  --primary: oklch(0.719 0.146 157.3);            /* #3FBF7F */
  --primary-foreground: oklch(0.172 0.024 159.9); /* #06130C */
  --secondary: oklch(0.284 0.027 159.4);          /* #1E2E25 */
  --secondary-foreground: oklch(0.909 0.037 158.9); /* #CDE9D8 */
  --muted: oklch(0.255 0.020 162.9);              /* #1A2620 */
  --muted-foreground: oklch(0.738 0.015 155.5);   /* #A3ADA6 */
  --accent: oklch(0.308 0.046 86.3);              /* #3A2E12 */
  --accent-foreground: oklch(0.893 0.104 89.4);   /* #F7D98A */
  --destructive: oklch(0.701 0.156 26.0);         /* #F0736A */
  --border: oklch(0.312 0.026 158.2);             /* #26352C */
  --input: oklch(0.361 0.028 158.8);              /* #314238 */
  --ring: oklch(0.719 0.146 157.3);
  --gold: oklch(0.815 0.149 82.3);                /* #F2B83B */
  --gold-foreground: oklch(0.190 0.015 163.0);
  --gold-text: oklch(0.815 0.149 82.3);
  --spray: oklch(0.555 0.184 28.5);               /* #C8372D */
  --spray-foreground: oklch(0.980 0.015 70.9);    /* #FFF7EE */
  --up: oklch(0.719 0.146 157.3);
  --down: oklch(0.701 0.156 26.0);
}
```

Register the extras in `@theme inline` (`--color-gold`, `--color-gold-foreground`, `--color-gold-text`, `--color-spray`, `--color-spray-foreground`, `--color-up`, `--color-down`) so `bg-gold`, `text-spray` etc. work.

Light is the default (sunlight, low-brightness Android). Dark follows `prefers-color-scheme`. The Spray TV screen is always dark.

### Spray skin: Owambe Night (Victor's pick, 7 Dec)
Victor chose **A for the app and B (Owambe Night) for Spray**. Inside Spray (the setup screen, the party TV screen `/s/[pk]`, the falling notes and the Spray envelope) a scoped skin replaces the Spray-red accent. Everything outside Spray stays Naira Note.

| Role | Hex | Use |
|---|---|---|
| night (background) | `#150F1F` | TV screen and Spray background (always dark) |
| card | `#2A1F3B` | Panels, "who caught what" list |
| hibiscus | `#FF6B9A` (on dark) / `#B4235A` (on light) | Spray buttons, envelope, notes |
| gold | `#F5C24B` | Amounts caught, confetti, QR frame |
| plum | `#5B2A86` | Secondary panels, gradients with night |
| fg | `#F4EEF7` | Text on night |

- Apply it as `[data-skin="spray"]` overriding `--background`, `--card`, `--primary` (hibiscus), `--accent` (gold) and `--foreground`. Spray pages set it on `<body>`.
- **Headings in Spray** use Fraunces 600–700 (B's display face). Body text and numbers stay Inter with tabular figures.
- **Contrast (from B's checks):** fg on night 16.5:1, ink on pink 7.2:1, gold on night 11.3:1.
- **Money still reads as green:** the claim result inside Spray ("You caught ₦2,000") keeps the A green confirmation, so the money moment stays the same as the rest of the app.
- The `--spray` red token above is now only a fallback.

### Contrast check (WCAG 2.1, computed from hex)

| Pair | Light | Dark |
|---|---|---|
| foreground / background | 13.9:1 | 15.9:1 |
| foreground / card | 14.8:1 | 14.3:1 |
| muted-foreground / background | 5.6:1 | 8.0:1 |
| muted-foreground / muted | 5.1:1 | 6.8:1 |
| primary-foreground / primary | 6.4:1 | 8.1:1 |
| primary (as text) / card | 6.4:1 | 7.1:1 |
| secondary-foreground / secondary | 8.1:1 | 11.0:1 |
| accent-foreground / accent | 8.4:1 | 9.7:1 |
| gold-foreground / gold | 6.9:1 | 10.2:1 |
| gold-text / card | 5.8:1 | n/a (uses gold) |
| spray-foreground / spray | 5.9:1 | 4.9:1 |
| down / card | 6.5:1 | 5.8:1 |
| destructive (white text on it, light) | 6.5:1 | 6.8:1 (dark text) |

All pass AA for body text (4.5:1). Don't put marigold text on paper (about 2:1); use `--gold-text`.

## Typography

- **Display:** Bricolage Grotesque, weights 700–800, `opsz` axis on. Headings, the big ₦ amount on Unwrap and Receipt, the wordmark. Tracking −0.02em at 28 px and up.
- **Body and every number:** Inter, 400 / 500 / 650. All figures use `font-variant-numeric: tabular-nums` (`tabular-nums` in Tailwind).
- **No mono font on receiver screens.** The number-formatting skill asks for `font-mono tabular-nums`; for a non-crypto receiver mono reads as "code", so Dash uses Inter's tabular figures instead (same no-jitter result). Mono (system `ui-monospace`) is allowed only for addresses and tx signatures on the sender's "details" view and in the README.
- **The ₦ sign:** load both fonts with `subsets: ["latin", "latin-ext"]`. Inter draws ₦ (U+20A6). If Bricolage Grotesque has no ₦ glyph, the browser falls back to Inter for that one character because the stack is `var(--font-display), var(--font-sans)`. **Check this on Wed 9** on a real Android; if the fallback looks off, set the ₦ in a `<span class="font-sans">`.

```ts
// app/fonts.ts
import { Bricolage_Grotesque, Inter } from "next/font/google";
export const display = Bricolage_Grotesque({ subsets: ["latin", "latin-ext"], weight: ["700", "800"], variable: "--font-display" });
export const sans = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-sans" });
```

### Type scale (phone first)

| Role | Size / line | Weight | Font |
|---|---|---|---|
| Hero amount (Unwrap, Receipt) | 56 / 60 | 800 | Display |
| Screen title | 28 / 32 | 700 | Display |
| Card title | 18 / 24 | 650 | Inter |
| Body | 16 / 24 | 400 | Inter |
| Small / meta | 14 / 20 | 500 | Inter |
| Caption (attribution, timestamps) | 13 / 18 | 400 | Inter |

Minimum text size is 13 px. Body is 16 px (not 14) because the receiver reads on a mid-range phone, often at arm's length.

## Shape, space, elevation

- **Radius:** buttons 14 px, cards 20 px, sheets 28 px top corners, chips and badges fully round. The envelope is 24 px. Different radii per role on purpose.
- **Spacing:** 4 px base; screen padding 20 px; gap between cards 12 px; between sections 28 px.
- **Tap targets:** 48 px minimum height on every button, choice card and list row; 8 px between adjacent targets.
- **Shadows:** almost none. Cards sit on paper with a 1 px `--border`. The envelope and the primary button get one soft shadow (`0 8px 24px rgb(15 107 69 / 0.18)`).
- **Width:** everything works at 360 px wide (smallest common Android). Max content width 440 px, centred on larger screens. The TV screen is the only wide layout.

## Motion

Default easing `cubic-bezier(0.2, 0.8, 0.2, 1)` (fast out, soft land). Enter 300 ms, exit 200 ms. Never `transition: all`. Every motion below has a `prefers-reduced-motion: reduce` version.

- **Unwrap (envelope tear):** the envelope rests for 400 ms with a slow 2° wobble; on tap, the marigold seal pops (scale 1 → 1.15 → 0, 180 ms), the flap opens on its top hinge (rotateX 0 → 180°, 420 ms), and the card slides up out of the envelope (translateY 40% → 0, 480 ms, 120 ms delay) showing "₦20,000 from Victor". The amount counts up from ₦0 to ₦20,000 over 700 ms with tabular figures. Haptic tick (`navigator.vibrate(12)`) on the pop where supported. Reduced motion: a 200 ms cross-fade straight to the open card; no count-up.
- **Choice select:** the card border goes green and a check fades in (150 ms). No bounce.
- **Promise / signing:** a calm progress line with three plain steps ("Checking the price", "Getting your Apple shares", "Done"). No spinner without words.
- **Receipt:** a small marigold confetti burst (24 pieces, 900 ms, once). Reduced motion: none.
- **Falling notes (Spray TV):** stylised ₦1,000 notes (spray-red and paper, not a copy of a real banknote) fall at 3 speeds (6 s, 8 s, 11 s), with a gentle sway (±12 px) and slow spin (±25°). Max 18 on screen. A new catcher slides in at the top of the list (300 ms) and their note flashes marigold. Reduced motion: notes are static, scattered in the background; the list still updates.
- **Live prices:** a changed ₦ price fades its last digits (120 ms). No colour flash on the receiver's screens.

## Voice

Warm, short, plain. Talk like a trusted cousin who works in a bank: kind, clear, never salesy. The receiver is the hero; say "you" and "your gift", and use the sender's first name.

- Sentences under 15 words. One idea per line.
- Name the money in naira first, always. Other units only in brackets on the receipt.
- Say what happens, not how. "Nothing moves" beats "the transaction reverts".
- Festive in moments (Unwrap, Receipt, Spray), calm everywhere money is decided.
- No exclamation marks on money screens. One is allowed on Unwrap and Spray.
- No pidgin in UI copy by default (it can read as a put-on); "Dash" and "Spray" carry the local flavour.

### Plain-words table (receiver screens never show the left column)

| Don't say | Say |
|---|---|
| wallet | "where to keep it" |
| claim | "open" / "get my gift" |
| token / asset | the name ("Apple shares", "Solana coin", "Dollars") |
| USDC | Dollars (digital) |
| SOL | Solana coin |
| AAPLx / xStock | Apple shares (digital) |
| swap / slippage | "we change it into Apple for you" |
| floor / minimum out | "at least ₦19,700" |
| transaction reverted / failed | "Nothing moved. Your gift is safe." |
| sign / approve transaction | "Confirm" |
| gas / network fee | "sending fee" (sender only; receiver pays nothing) |
| seed / private key | "the link" ("treat it like cash in an envelope") |
| mint / freeze authority | "The issuer can freeze this, like a bank can" |
| liquidity | "not enough people buy and sell it" |
| holders concentration | "a few people own almost all of it" |
| on-chain / Solana mainnet | only on the receipt's "Proof" line and the demo badge |
| airdrop / crypto | avoid on receiver screens |
| rug / scam token | "a copy of a real coin" / "we can't vouch for this" |

### Copy bank (use as written)

- Unwrap: "₦20,000 from Victor" / message / "Open my gift"
- Choice: "How do you want it?" / "Pick one. You can change your mind until you confirm."
- Badge: "★ Checked: a real coin, not a copy" plus 2–3 short lines ("Tracked by CoinGecko", "Plenty of people buy and sell it", "The issuer can freeze this, like a bank can")
- Refused: "We won't send this one" / reasons / "Pick something else"
- Promise: "You'll get at least ₦19,700 of Apple, or nothing happens."
- Where: "Keep it in this link" (default) / "I already have Phantom" / "Cash out to my bank"
- Receipt: "You got ₦20,140 of Apple shares"
- Thank you: "Say thank you" / "Send a Dash back"
- Price moved: "The price moved. Tap to see the new one."
- Opened: "This gift has already been opened."

## Numbers and naira

Display only; maths stays in raw units.

- **Naira:** `₦` prefix, no space, comma thousands, **no kobo** on whole amounts: `₦20,000`, `₦19,700`. Use `Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 })` and check it prints `₦` (some engines print `NGN`; if so, format the number and prepend `₦`).
- **Promise floor:** always round **down** to the nearest ₦100 for display ("at least ₦19,700"), so the shown floor is never above the asserted one. The receipt shows the exact received value rounded to the nearest ₦10 (`₦20,140`).
- **Prices on choice cards:** per-unit price in naira with abbreviation only above ₦1M (`₦4.2M`; Bitcoin-style prices). Below that, full with commas: `₦496,000` per Apple share, `₦186,950` per Solana coin, `₦1,356` per dollar.
- **Quantities:** choice cards stay in naira only. The quantity in plain words ("0.0406 Apple shares") appears only on the Promise and Receipt screens, in brackets after the naira value. Token quantities use dynamic decimals per the number-formatting skill (≥ 3 significant digits, max 6 decimals), never scientific notation, never `-0`.
- **Percent:** signed with an arrow and colour, one decimal: `▲ 2.4%` (`--up`), `▼ 1.1%` (`--down`), `0.0%` neutral. Never colour alone; the arrow carries the meaning. Period always stated: "7 days".
- **Two rates:** "Rate we use (CoinGecko) ₦1,355.63 per $1" (two decimals for rates only) and "Street rate today (Luno) ₦1,464.04". The caption under them says which one the gift uses. Cash-out estimates use "≈".
- **Dollars:** the sender can see `$14.75`; the receiver sees dollars only on the Dollars card, in brackets: "₦20,000 (about $14.75)".
- **Null / loading:** `--` in muted text plus a skeleton bar; never `NaN`, `₦0` or a blank.
- **Time:** "at CoinGecko's price at 14:02" (24 h, WAT, no seconds). Dates: "12 Dec".
- **Attribution:** "Data by CoinGecko API" under every ₦ price block, with "CoinGecko API" linked to https://www.coingecko.com/en/api (caption size, muted). Add the time in WAT; saved (fixture) data says "recorded" with its date.

## Accessibility

- Contrast as tabled above; all AA, body text above 13:1.
- 48 px minimum targets; the primary action sits in the bottom 40% of the screen (thumb zone), full width.
- Works at 360 px wide and at 200% text size (no fixed-height text boxes; cards grow).
- Choice cards are radio buttons (`role="radiogroup"`), not divs. Selected state shown by border + check icon + "Selected" text for screen readers.
- Sparklines are decorative (`aria-hidden`); the 7-day change is in text next to them.
- Every animation has a reduced-motion version (above). Falling notes never cover the QR code.
- `lang="en-NG"`. The ₦ amount has an `aria-label` like "20,000 naira".
- Errors say what happened and what to do, in one screen, with one button.

## Do / don't

- **Do** lead with the naira amount and the sender's name on every receiver screen.
- **Do** keep green for money actions, marigold for gift moments, red for Spray.
- **Do** show CoinGecko attribution wherever a ₦ price appears.
- **Don't** use Ankara patterns, flag stripes, or real banknote artwork; the stylised ₦1,000 note must not copy CBN designs.
- **Don't** imitate WhatsApp branding; the share button is green-on-paper with a generic chat-bubble icon and the words "Share on WhatsApp".
- **Don't** show crypto words on receiver screens (see the plain-words table).
- **Don't** use gradients on text or violet/blue hero gradients.
