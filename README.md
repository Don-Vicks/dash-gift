# Dash: send ₦20,000 of anything as a link

The receiver picks dollars, SOL, Apple stock or a safe token, priced live in naira by CoinGecko. A Lighthouse assertion inside the claim transaction makes the chain refuse any fill below that value, less a 1.5% price buffer shown up front. They get at least that amount of what they pick, or nothing moves.

"Dash" is Nigerian slang for a gift or tip. Hackathon prototype for the CoinGecko x Superteam "Long Tail" hackathon, **Seeker Mobile Apps track**.

**The Seeker app (native Android):** [mobile/](mobile/README.md). Install the APK from the [latest release](https://github.com/Don-Vicks/dash-gift/releases), connect with Mobile Wallet Adapter (Seed Vault on Seeker, Phantom, Solflare, or Fake Wallet), tap **Sign in (free)**, then try **Send money home** or **Spray at a party** with the demo switch on. After a send, the person shows under **Your people** with **Send again** and an optional monthly reminder. The phone is for the sender and the party host. The person who gets the money needs nothing installed: the gift opens in their browser from WhatsApp, so it reaches people who will never own a crypto phone.

Why it belongs on a phone:
- the Android share sheet hands the gift to WhatsApp in one tap;
- it keeps the people you send money home to, with one-tap **Send again** and a monthly reminder on the day;
- the phone tells you when your Dash is opened, or when a guest catches a Spray note;
- the host runs a party Spray from the phone and casts it to the TV;
- guests catch notes with the camera;
- your wallet signs inside the phone (Seed Vault on Seeker), so Dash never holds a key.

**Try it in 60 seconds, no wallet or money:** https://dashgift.vercel.app/demo
Pick Apple, then watch the real mainnet simulation pass. Until the first funded showcase gift exists, the demo simulates against a public stand-in wallet, and says so.

**Run it locally, no keys:**

```bash
pnpm i && pnpm demo-claim --pick aaplx && pnpm attack all
```

Or run every check at once and save the output: `pnpm proof` (see [Claims to commands](#claims-to-commands)).

[![CI](https://github.com/Don-Vicks/dash-gift/actions/workflows/ci.yml/badge.svg)](https://github.com/Don-Vicks/dash-gift/actions/workflows/ci.yml)

**Proof:** [Claims to commands](#claims-to-commands) · [Latest `pnpm proof` run](evidence/2026-12-08/proof-231820Z.txt) · [Status table](#status) · [PILOT.md](PILOT.md) (real-user sessions, filled in as they happen) · [How CoinGecko API is used](#how-coingecko-api-is-used) · [How Solana is used](#how-solana-is-used)

Live app: https://dashgift.vercel.app

## For judges

Each row points at a file or a command in this repo. Commands need Node 22 or later and pnpm 10, no keys and no funds.

| To check | Look at | Or run |
|---|---|---|
| The Seeker app | [mobile/README.md](mobile/README.md) ("How Solana Mobile is used", "How CoinGecko API is used") | Install the APK, **Connect wallet**, **Sign in (free)** |
| It works end to end | [Claims to commands](#claims-to-commands), [latest proof run](evidence/2026-12-08/proof-231820Z.txt) | `pnpm proof` |
| The safety claims | [Claims to commands](#claims-to-commands), `scripts/attack.ts` | `pnpm attack all --brief` |
| CoinGecko use | [How CoinGecko API is used](#how-coingecko-api-is-used), [lib/coingecko/README.md](lib/coingecko/README.md) | `pnpm demo-claim --pick aaplx` (prints each price source) |
| Solana use | [How Solana is used](#how-solana-is-used), `lib/solana/claim.ts`, `lib/solana/lighthouse.ts` | `pnpm verify-claim <signature>` (needs a real claim, see [Status](#status)) |
| Unit tests | `tests/` | `pnpm test` |
| Usefulness | [PILOT.md](PILOT.md) (real-user sessions, filled in only as they happen) | |
| The story | [Demo video](#demo-video) | |
| When and how it was built | [When and how it was built](#when-and-how-it-was-built) | `git log --reverse` |

| Seeker app: home | Seeker app: CoinGecko rate and fee | Seeker app: Spray ready | Mum's side (web): she chooses |
|---|---|---|---|
| ![Home](mobile/docs/screens/01-home.jpg) | ![CoinGecko rate and fee](mobile/docs/screens/03-coingecko-fees.jpg) | ![Spray ready](mobile/docs/screens/04-spray-ready.jpg) | ![Choose](docs/screens/02-choose.jpg) |

More screens: [the Seeker app](mobile/README.md), and the web receiver's [Unwrap](docs/screens/01-unwrap.jpg), [Promise](docs/screens/03-promise.jpg) and [Simulated on mainnet](docs/screens/04-simulated.jpg).

Data by [CoinGecko API](https://www.coingecko.com/en/api). The Unwrap, Choose, Promise, Send and kept-link screens carry this credit, linked, with the time of the data in WAT. The Spray setup screen carries it linked, with the time; the other Spray screens carry it linked, without a time, and the link preview cards carry it as plain text. When a price or the naira rate comes from the saved fixtures instead of a live call, the credit says "recorded" and gives the date.

## Who it is for

Senders are people who already hold dollars on Solana: diaspora senders, crypto-paid freelancers. Receivers are people who don't.

The receiver is the hero. They need no app, no wallet and no crypto words. They get a WhatsApp link, see the amount in naira, tap what they want, and see a receipt in naira. A bank transfer can't let Mum choose Apple shares.

## How it works

1. **Send.** The sender enters an amount in naira and a message. The browser makes a 32-byte seed. The sender's wallet signs one transaction that funds a gift key with USDC and about 0.006 SOL for fees.
2. **Share.** The link is `/g/<giftPublicKey>#<seed>`. The share text goes to WhatsApp with a preview card that shows the amount and message.
3. **Unwrap.** The receiver opens the link. The page derives the key from the seed, reads the gift on chain and shows "₦20,000 from Victor".
4. **Choose.** Cards for Dollars, Solana coin, Apple, Tesla, Nvidia, S&P 500, gold and T-bills, each priced in naira with a 7-day chart. A pasted token must pass the real-coin check first; a coin that passes shows "★ Checked: a real coin, not a copy".
5. **Promise.** The app simulates the claim and shows "You'll get at least X, or nothing happens". If the price moved, it says so and asks for a refresh.
6. **Claim.** One transaction, signed in the browser by the gift key: swap through Jupiter, Lighthouse check, sweep, memo.
7. **Keep it.** Default is "keep it in this link": a new link that the receiver saves to their own WhatsApp first. Or send to Phantom, or cash out: to a Nigerian bank account in naira through Paj (pick the bank, type the account number, confirm the name the bank returns), or to an exchange's USDC (Solana) deposit address. The receipt shows naira promised and naira received.
8. **Spray.** One link, many shares. A red envelope for a group chat or a party screen. The sender's wallet signs one or two transactions to fund the shares (shares are split so each transaction fits Solana's 1,232-byte limit; 10 shares need 2); each guest claims the next free one; a TV view (the same Spray link with `&tv=1`) shows who caught what. Once it is funded, a 'Your Spray is ready' screen sends the guest link to the group chat on WhatsApp, copies it, or sends the party screen link to the host for the TV (`/spray?demo=1&ready=1` shows it with demo links). The link's preview card (`/api/og/spray`) reads the amount and the shares left from the chain at CoinGecko's naira rate, never from the link.

## Claims to commands

Every row is a command that needs no keys and no funds. They read mainnet and simulate; nothing is submitted. Results below were run on 7–8 Dec 2026 (the Result column gives the date) against the public RPC, without a CoinGecko key. Without a key, USD prices for every pick (Apple and other xStocks, SOL, PAXG, USDY) come live from CoinGecko's keyless onchain endpoint when it isn't rate-limiting (it allows roughly 30 calls a minute from one address); otherwise they come from the dated fixtures. The naira rate always comes from the dated fixtures. `pnpm demo-claim` prints which source each one used, for example `USD price: live CoinGecko at <time>; naira rate: fixture from 7 Dec 2026`. A free CoinGecko Demo key (`COINGECKO_API_KEY` with `COINGECKO_PLAN=demo`) makes everything live.

Full output, with a line number for each result: [evidence/2026-12-08/proof-231820Z.txt](evidence/2026-12-08/proof-231820Z.txt) (`pnpm proof`, commit 14a9815, 8 Dec 2026 at 23:18 UTC). All 17 checks passed: typecheck, 31 test files (234 tests), the 11 attacks, the Dollars, SOL and Apple shares claims and a 3-share Spray. In that run SOL and Apple shares were priced live; the Dollars quote fell back to its dated fixture because the keyless endpoint did not answer (most likely its rate limit, right after the attack suite). The file lists the price source of each pick. The earlier run of the same day, [evidence/2026-12-08/proof.txt](evidence/2026-12-08/proof.txt) (commit b3c083e), stays as it happened: `token2022-trap` failed there: inside the full suite the keyless CoinGecko lookup for PYUSD came back empty (TOKEN_NOT_FOUND), so the badge refused it for that reason, not for the maker's take-back power. Run alone it passed. The check now asks again, up to three times over 75 s, before judging.

| Claim | Command | Expected | Result (7 Dec 2026 unless the row says otherwise) |
|---|---|---|---|
| A judge can see a real claim with no funds | `pnpm demo-claim --pick aaplx` | Mainnet simulation succeeds; received ≥ floor | Pass: 14.2 USDC to AAPLx, 911 / 1232 bytes, simulated receive 0.04067 AAPLx ≥ floor 0.03988 |
| A short fill can't land | `pnpm attack short-fill`, or in the browser: `/demo` → *Ask for 5% more than CoinGecko* (shows the raw 0x1771 line and an Explorer link to the exact transaction) | Floor +5%: simulation reverts with the Lighthouse error | Pass: reverted by Lighthouse 0x1771, nothing moved |
| Fake tokens are refused, real ones explained | `pnpm attack rug-token` | Fake PAXG refused with reason codes; USDC and AAPLx pass as Tier A | Pass: fake PAXG refused (TOP10_OVER_50, FEW_HOLDERS, LOOKALIKE_OF_LISTED_COIN and more); USDC and AAPLx explained |
| A pasted coin whose maker can take it back is refused | `pnpm attack token2022-trap` | The badge reads the mint's Token-2022 settings on chain. A pasted coin with a permanent delegate, a transfer hook, pause, a transfer fee, non-transferable or frozen-by-default is refused; allowlisted AAPLx stays allowed and says so in plain words | Pass, 8 Dec 2026: PYUSD (not allowlisted) refused PERMANENT_DELEGATE; AAPLx explained: "The issuer can pause it or take it back, like a broker can." |
| A gift can't be claimed twice | `pnpm attack double-claim` | A claim leaves the gift empty (simulated post-state: 0 lamports, 0 USDC; needs `NEXT_PUBLIC_SHOWCASE_GIFT`, skipped on the stand-in wallet). A claim from an emptied key is refused with EMPTY_GIFT. Simulation can't stack one claim on another, so the second claim is modelled as a claim from an empty key | Pass, 8 Dec 2026: EMPTY_GIFT from the builder and from the mainnet simulation; with a funded wallet as the showcase gift, claim #1 leaves 0 lamports and 0 USDC |
| A tampered link gets nothing | `pnpm attack bad-link` | Wrong key finds no funds | Pass: random seed holds 0 USDC and 0 lamports; tampered fragment derives a different key |
| Two guests can't take the same Spray share | `pnpm attack spray-race`, plus `pnpm test` (`tests/solana/spray.test.ts`) | A share someone else caught (modelled as an empty share key) is refused with EMPTY_GIFT; the guest page then moves to the next funded share (unit test) | Pass, 8 Dec 2026: EMPTY_GIFT from the builder and from the mainnet simulation; next-share unit tests pass |
| A stranger can't fake or hide a Spray's shares | `pnpm attack spray-forged-funding`, plus `pnpm test` (`tests/solana/spray.test.ts`) | The reader trusts the first funding transaction: funding from another wallet, or with a different share count, is ignored; up to 150 newer junk transactions don't hide the real funding (it reads the newest 200 envelope transactions, so funding behind more than 200 is not found). Party screen and guest page also drop any share the link can't open | Pass, 9 Dec 2026: unit tests and an offline stub connection (no RPC, not a live chain run) |
| A kept link can't send what it doesn't hold | `pnpm attack holding-empty` | Refused | Pass: EMPTY_GIFT |
| A wrong PIN opens nothing | `pnpm attack wrong-pin` | Wrong PIN derives an empty key; the claim builder refuses with EMPTY_GIFT | Pass, 8 Dec 2026 |
| A real claim or cash-out never uses a saved or old price | `pnpm attack stale-price` | CoinGecko unreachable: real claims refuse with PRICE_STALE (price must be live and under 90 s old); the demo still uses the saved prices | Pass, 8 Dec 2026: AAPLx and SOL refused PRICE_STALE |
| A pasted token account can't swallow the money | `pnpm attack token-account-address` | Claim (USDC and SOL) and cash-out to a USDC token account or a program are refused with BAD_ADDRESS before anything is built; an ordinary funded wallet is still accepted (a brand-new one: unit tests) | Pass, 8 Dec 2026: all four refused BAD_ADDRESS, ordinary wallet accepted |
| A link to any wallet can't preview as a big gift | `pnpm attack fake-preview` | `/g/<any wallet>` shows an amount only if the key holds about the SOL a Dash carries and no more than the largest Dash (₦2,000,000, plus 5% for the rate); otherwise the plain "You've been sent a Dash" card | Pass, 8 Dec 2026: `/g/1111…1111` holds about ₦13.5M of USDC and 1 lamport, card shows no amount; a real-looking ₦30,000 gift still shows ₦30,000 |
| A real claim obeyed its promise | `pnpm verify-claim <signature>` | Decodes the Lighthouse instruction bytes, recomputes the floor from the memo price and the multiplier, checks CoinGecko history within a band, checks the balance change ≥ floor | Needs a real claim signature; not run yet (see Status) |

`pnpm attack all` runs every attack in the suite. Add `--brief` for one short line per attack, for example `✔ short-fill      Lighthouse 0x1771 revert, nothing moved`.

`pnpm proof` runs `pnpm typecheck`, `pnpm test`, `pnpm attack all`, `pnpm demo-claim` for Dollars, SOL and Apple shares (`--all` adds the other picks) and a 3-share Spray, one after another. It writes the full output to `evidence/<UTC date>/proof.txt` (or `proof-<UTC time>Z.txt` beside it when that date already has one, so a rerun never overwrites committed evidence), headed with the UTC time, the git commit, the RPC host (host only, never a key) and the price source of each pick. It ends with a PASS/FAIL table that gives the line in the file behind each row. A failed step is written down as failed, not rerun. An Apple, Tesla, Nvidia, S&P 500 or gold-shares claim that fails while the US market is closed is marked `FAIL*` (thin pools, see Known limits). `pnpm test` runs the unit tests (floor maths with the scaled-UI multiplier, the badge, Lighthouse encoders, tx size, link and WhatsApp encoding, spray).

If the public RPC rate-limits you, wait a minute and run again, or set `SOLANA_RPC_URL`.

The `demo-claim`, `attack`, `verify-claim` and `proof` scripts print `bigint: Failed to load bindings, pure JS will be used`. It is harmless: `bigint-buffer` (pulled in by `@solana/spl-token`) falls back to plain JavaScript.

## Status

Hackathon prototype. No legal or licensing work has been done.

| Item | State |
|---|---|
| Web app (Send, Claim, Spray, kept links, reclaim, thank-you) | Deployed at https://dashgift.vercel.app |
| Seeker app (native Android, `mobile/`) | Built from the official Solana Mobile template (13 Dec 2026). Tested on an Android emulator with Solana Mobile's Fake Wallet: connect and Sign in work over Mobile Wallet Adapter. Send and Spray build real mainnet transactions on the live server, and the wallet is asked to sign them (Spray: both funding transactions in one prompt). The demo flows reach the share sheet, the party screen, the camera and the demo alerts |
| Seeker app, a funded send | Not done. Fake Wallet holds no funds. An empty wallet gets "Your wallet needs $X more USDC…" before any prompt, and nothing moves |
| Seeker app on a real Seeker | Not done. No Seeker device was available; every check ran on an Android emulator |
| Solana dApp Store | Not submitted. The release APK is signed with a debug key; a dApp Store build needs a release key, then its fingerprint goes into `app/api/assetlinks/route.ts`. Judges install from the GitHub release |
| Claim transaction on mainnet, in simulation | Works: real Jupiter routes, real prices, real Lighthouse program (table above) |
| Claim transaction on mainnet, live with real money | Not done yet. First real-money claim is pending |
| `pnpm verify-claim` | Code and unit tests exist. Needs a real claim signature, so not yet run on a live claim |
| Real gifts claimed by real people | Pending. See [PILOT.md](PILOT.md); filled in only when it happens |
| CoinGecko live data | Works on the Demo plan. The Analyst key is optional. Without a key, USD prices are live through the keyless onchain endpoint and the naira rate comes from dated fixtures; real claims and cash-outs need both live (`pnpm attack stale-price`) |
| PIN-locked links (`attack wrong-pin`) | Works: wrong PIN shows "That PIN doesn't open this gift" |
| Try-it Blink (`/api/actions/claim/[pk]`, `/actions.json`) | A Blink, not a claim: the viewer spends about ₦2,000 of their own USDC into the pick they choose, with the same Lighthouse floor. Gift secrets live in link fragments, which a Blink cannot carry. Works in mainnet simulation (Apple shares 1,042 B, SOL 785 B, Dollars 329 B; 7 Dec 2026). Registration in the Dialect registry pending. See [lib/blink/README.md](lib/blink/README.md) |
| SOL pick (checked with the receiver's lamport balance) | Works in mainnet simulation, keyless with a live price (8 Dec 2026: 14.2 USDC, receive 0.2371 SOL ≥ floor 0.2312). Verify with `pnpm demo-claim --pick sol` |
| Attack suite in CI | Every push runs `pnpm attack all`, `pnpm demo-claim` for Dollars, SOL and Apple shares, and a 3-share Spray, all as mainnet simulations. The attack suite gets one retry after a 60 s pause, and each demo claim one after 30 s, because keyless CoinGecko and public RPCs rate-limit. An attack that fails on both tries turns the `mainnet-simulation` job red; the logs are saved with each run as `mainnet-simulation-logs`. See the [latest runs](https://github.com/Don-Vicks/dash-gift/actions/workflows/ci.yml?query=branch%3Amain) |
| Not planned: Ask / chip-in, embed widget, WebSocket quotes | Cut on purpose |

Known limits:

- xStock pools can be thin outside US market hours. A fill can fall under the floor; the claim then reverts, nothing is lost, and the app asks the receiver to refresh.
- Each gift carries about 0.006 SOL for fees. That is a visible share of a small gift, and the app shows it up front.
- Jupiter's keyless lite-api is not actively maintained. A V2 path with a key is the fallback.

## How CoinGecko API is used

Every price, rate and safety line comes from CoinGecko. The browser never calls CoinGecko: the app's `/api/cg/*` routes do, so the key stays on the server. Full table and badge rules: [lib/coingecko/README.md](lib/coingecko/README.md).

| Endpoint | Screen | File |
|---|---|---|
| `/simple/price?ids=usd-coin&vs_currencies=ngn` | The reference rate ("Rate we use (CoinGecko)" on Send) on Send, Promise, Receipt; every naira price | `lib/coingecko/rates.ts` |
| `/coins/tether/tickers?exchange_ids=luno` | "Street rate today (Luno)" beside the reference rate; cash-out estimate | `lib/coingecko/rates.ts` |
| `/coins/markets?...&sparkline=true` | Choice cards: price, 7-day change, chart. Also the price the claim floor is built from | `lib/coingecko/quotes.ts` |
| `/onchain/simple/networks/solana/token_price/{addrs}` | Prices for xStocks and pasted tokens | `lib/coingecko/quotes.ts` |
| `/onchain/networks/solana/tokens/{addr}/pools` | Pool in the claim memo; pool age and liquidity for the badge | `lib/coingecko/tokens.ts`, `badge.ts` |
| `/onchain/networks/solana/tokens/{addr}/info` | Real-coin badge: verified flag, coin id, trust score, holders, authorities | `lib/coingecko/badge.ts` |
| `/coins/{id}/market_chart?vs_currency=ngn&days=180` | 6-month naira history on choice cards | `lib/coingecko/history.ts` |
| `/onchain/networks/solana/pools/{pool}/ohlcv/day` | Sparkline and history for xStocks | `quotes.ts`, `history.ts` |
| `/onchain/networks/solana/tokens/{addr}/info` (`image`) | Coin logos on the choice cards, served from Dash's own `/api/cg/logo` so gift pages keep a strict image policy | `app/api/cg/logo/route.ts`, `components/CoinLogo.tsx` |
| `/onchain/networks/solana/pools/{pool}/ohlcv/hour` | `pnpm verify-claim`: the memo price must sit inside CoinGecko's hourly low/high for the claim time, ±2% | `lib/solana/history-check.ts` |
| `/coins/{id}/market_chart/range?vs_currency=usd` | The same check for a coin with no pool in the memo | `lib/solana/history-check.ts` |

- **The promise comes from CoinGecko.** `floor = USDC amount / CoinGecko price x (1 - 1.5%)`, in raw units, rounded up with a one-in-a-million cushion. So the naira the receiver sees (that floor rounded down to ₦100, ₦19,700 on a ₦20,000 gift) is never more than what the chain enforces. The price and time go in the on-chain memo, so anyone can recompute the floor later.
- **Plans.** `COINGECKO_PLAN=demo` works. `pro` uses the Analyst key. No endpoint here needs Analyst.
- **Keyless.** With no key, `/simple` and `/coins` calls (the naira rate, 7-day history) are served from dated fixtures. Every pick's USD price, coins included, is fetched live from GeckoTerminal's public onchain `token_price` endpoint, falling back to the fixtures if that fails. Each quote carries `priceSource` and `rateSource` separately; `source` is `"coingecko"` only when both are live. `COINGECKO_OFFLINE=1` forces fixtures. A free Demo key (`COINGECKO_API_KEY`, `COINGECKO_PLAN=demo`) makes everything live. Fixtures serve the demo, simulations and display only: a real claim or cash-out refuses a fixture price, or a live one over 90 s old, with `PRICE_STALE` (Dollars excepted). So a keyless run can simulate, but cannot make a real claim of a priced coin.
- **Real-coin badge ("Checked: a real coin, not a copy").** It says the coin is genuine, not that its price is safe: a checked coin can still fall. Issuer-backed assets (USDC, xStocks) always have live mint and freeze authority, so a blanket refusal would refuse Dollars. Tier A allowlisted mints confirmed by CoinGecko are explained, not refused. Everything else (Tier B) is refused for any of: live authority, trust score under 50, top 10 holders over 50%, pool under 72 hours, liquidity under $50k, no CoinGecko coin id, fewer than 100 holders, or a lookalike of a listed coin.

## How Solana is used

| Piece | What it does | File |
|---|---|---|
| Link wallets | The gift key is made from a 32-byte seed in the browser. The link is the account. No database | `lib/solana/gift.ts` |
| Jupiter | Swaps USDC into the pick, with the receiver's token account as destination | `lib/solana/jupiter.ts` |
| Lighthouse | Program `L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95`, upgrade authority None. The claim writes the receiver balance to memory, swaps, asserts the balance rose by at least the floor, then closes memory. Below the floor, the whole transaction reverts (error 0x1771). Instructions are hand-built | `lib/solana/lighthouse.ts`, `claim.ts` |
| Token-2022 xStocks | AAPLx, TSLAx, NVDAx, SPYx are Token-2022 mints. The claim creates the receiver account under the right program | `lib/solana/claim.ts`, `picks.ts` |
| Scaled-UI multiplier | xStocks show balance = raw x multiplier. The floor is asserted in raw units, divided by the active multiplier | `lib/solana/floor.ts` |
| Memo | `dash:v1:<gift>:<floorRaw>:<cgPriceUsd>:<cgTs>:<pool>` on every claim, so `verify-claim` can recompute the promise | `lib/solana/claim.ts`, `verify.ts` |
| Spray | One or two wallet-signed transactions fund N share keys derived from the seed and an index. Shares are split greedily to fit 1,232 bytes: 2 transactions for N = 10 (`planFundingTxs`) | `lib/solana/spray*.ts` |
| Paj (naira cash-out) | Paj's bank account address: register a bank code and account number, get a Solana address that pays that account in naira, any amount, any number of times. Cash-out sends USDC there in one or more transactions (one per coin, each with its own Lighthouse floor). The Paj key stays on the server; without `PAJ_API_KEY` the bank option is hidden | `lib/paj/client.ts`, `app/api/paj/*`, `components/claim/BankPayout.tsx` |

Transaction sizes (limit 1,232 bytes) and compute depend on the Jupiter route, which changes from run to run, so each number below names its path and its run:

- **Receiver claim, Lighthouse delta check, from the [8 Dec 2026 proof run](evidence/2026-12-08/proof.txt):** Dollars 746 B and 75k compute units, SOL 935 B and 128k, AAPLx 881 B and 160k. The 7 Dec AAPLx run in [Claims to commands](#claims-to-commands) took another route: 911 B.
- **Spray, same proof run:** funding 3 shares 759 B and 60k; one share's claim into AAPLx 943 B.
- **Earlier pre-flight on mainnet, delta check:** AAPLx 834 B, TSLAx 927 B, SPYx 930 B, BONK 1,133 B at 28 max accounts; compute 86k to 198k units, about 250k for PAXG. Heavier PAXG routes (two hops) have since needed more than 300k, which is why swap claims are sized by simulation (below).
- **Try-it Blink buy** (a different transaction, see [Status](#status)): Apple shares 1,042 B.

Compute limit: USDC claims ask for 300k (`CU_LIMIT` in `lib/solana/constants.ts`). A swap claim is first simulated at 1.4M, then asks for what it used plus 20%, never under 300k. If a route is too big or runs out of compute, the builder retries with fewer accounts, then uses the absolute assertion.

## How Solana Mobile is used

The Seeker app in [mobile/](mobile/README.md) is a native Expo / React Native app, started from the official template (`npx solana-mobile@latest create`, `expo-web3js-minimal`).

- **Mobile Wallet Adapter** (`@wallet-ui/react-native-web3js`): `connect`, `signMessage` for the free **Sign in**, and `signAndSendTransactions` for Send and Spray (`mobile/dash/wallet-card.tsx`, `mobile/app/send.tsx`, `mobile/app/spray.tsx`). Seed Vault signs on a Seeker; Fake Wallet works on any emulator.
- **Verified app identity:** [Digital Asset Links](https://dashgift.vercel.app/.well-known/assetlinks.json) for `app.dashgift.seeker` (`app/api/assetlinks/route.ts`), so wallets show "Verification successful".
- **Phone-only parts:** local notifications when a gift is opened or a Spray note is caught, a monthly "send Mum her money" reminder, the camera to catch Spray notes, and the Android share sheet to WhatsApp.
- **Seeker Genesis Token:** the wallet card checks on chain (Token-2022 group membership) whether the connected wallet holds one, and shows a badge (`mobile/dash/wallet.ts`). It gates nothing.
- **No API key in the APK:** the app calls the Dash server, which proxies CoinGecko (`mobile/dash/api.ts`, `app/api/cg/*`).

## Security model

- **The link is cash.** Anyone with the full link can claim. Say so when you send it. The sender can reclaim an unclaimed gift from "My Dashes".
- **The seed lives in the URL fragment.** The fragment is never sent to a server or to WhatsApp's preview fetcher. The path carries only the public key. The page removes the fragment from the address bar after reading it.
- **CSP** on `/g`, `/k` and `/s`: scripts only from this site (Next.js needs `'unsafe-inline'`), connections only to this site and the RPC, `no-referrer`, `noindex`, no framing. See `next.config.ts`.
- **Share text encodes `#` as `%23`.** Without that, WhatsApp cuts the seed off. This is tested (`tests/ui/whatsapp.test.ts`).
- **Optional PIN.** The gift key is derived from the seed plus a 4-digit PIN with scrypt, so a leaked link alone opens nothing. The PIN goes by voice or SMS. Limit: a 4-digit PIN can be brute-forced offline (10,000 tries, minutes on a laptop), so it slows a thief, it does not stop a determined one.
- **The chain enforces the floor that is in the signed transaction.** Dash's server builds the claim with the open-source code in `lib/solana/claim.ts` (`/api/claim/plan`), which always adds the Lighthouse check; the receiver's browser then signs it with the gift key. With that check in, a fill below the floor reverts (0x1771) and nothing moves. The browser does not yet inspect the transaction before signing, so a changed server or front end could leave the check out. `pnpm verify-claim <signature>` shows whether a real claim carried it and met its floor.
- **Spray is one share per phone, softly.** The guest page remembers in the phone's browser storage (`localStorage`) which share it caught. Clearing that storage or using another browser gets round it; it stops casual double-catching, not a determined guest.
- **Keep-in-link saves first.** The new link is shown and saved before the claim runs, so a closed tab can't lose the money.

## Demo video

[Watch the 2:18 film on X](https://x.com/VictorShallang/status/2132608873982992506): Dash running on Android, the wallet connect and sign-in through Mobile Wallet Adapter, CoinGecko pricing, Mum's side and the party spray. Filmed on the live app in its free try-it mode, so no money moved. [/demo](https://dashgift.vercel.app/demo) shows the same receiver screens in a browser.

## When and how it was built

- Built for this hackathon. The first commit is `5108510` on 7 Dec 2026 (`git log --reverse` shows it); there is no earlier code.
- The Seeker app in `mobile/` was started on 13 Dec 2026 from the official template (`npx solana-mobile@latest create`, `expo-web3js-minimal`, Apache-2.0). It is a client of the same Dash server.
- Written with Claude Code as a coding agent. Victor owns the project, chose what to build and reviews each change.
- Victor's other hackathon entry, Keeper, is a separate project in its own repo. It shares no code with Dash.

## Architecture

```
app/                     Next.js 15 App Router
  g/[pk]/                 gift link (claim)          k/[pk]/  kept link
  s/[pk]/                 spray party view           demo/    zero-funds demo
  api/cg/*                CoinGecko proxy routes     api/og/* preview and receipt cards
  api/claim, send, spray, holding, reclaim, gift   build and submit transactions
  api/spray-demo/[room]   zero-funds Spray demo room (demo names in memory, for filming)
  api/actions/claim/[pk], actions.json            Try-it Blink (Solana Actions)
  api/paj/banks, api/paj/account                  bank cash-out (Paj): bank list, account check
components/               send/ claim/ spray/ UI
lib/coingecko/            rates, quotes, badge, history, fixtures
lib/solana/               gift, claim, lighthouse, jupiter, floor, verify, spray, holding
lib/blink/                Blink GET/POST handlers and CORS headers
lib/paj/                  Paj client (naira payouts), server-only
scripts/                  demo-claim, attack, verify-claim
tests/                    vitest: coingecko, solana, og, ui, blink, paj
```

Stack: Next.js 15, React 19, TypeScript, Tailwind 4, `@solana/web3.js` 1, Wallet Adapter. No database.

## Local setup

```bash
pnpm i
cp .env.example .env.local   # optional: every value can stay empty
pnpm dev                      # http://localhost:3000
pnpm typecheck && pnpm test && pnpm build
```

`.env.example` variables: `COINGECKO_API_KEY` and `COINGECKO_PLAN` (empty key uses fixtures), `JUPITER_API_KEY` (empty uses the keyless lite-api), `SOLANA_RPC_URL` and `NEXT_PUBLIC_SOLANA_RPC_URL` (empty uses public RPCs), `NEXT_PUBLIC_SITE_URL`, `PAJ_API_KEY` (empty hides bank cash-out) and `PAJ_MOCK=1` (local dev only: fake banks and accounts, so the bank screens can be tried with no key).

**Filming the Spray demo with real phones.** The demo party screen (`/spray?demo=1`) only hears demo guests in other tabs of the same browser. To let real phones that scan the TV show up on it, add a demo room: run `pnpm build && pnpm start -H 0.0.0.0 -p 3125` and open `http://<laptop's LAN IP>:3125/spray?demo=1&room=TOLU40` on the laptop (phones can't open `localhost`, and `pnpm dev` on a LAN address can block its own dev files). The QR then carries the room. The last 4 demo shares wait for phones, and each phone's name shows on the TV within a second after its note flips (the room holds each catch back until the phone's note has landed). The room (`/api/spray-demo/<room>`) keeps only demo names, in the server's memory, for 30 minutes; no money moves. Add `&cue=1` for cue mode: no timers and an empty board. Space lands the next pretend guest, F fills the board (the 'All caught!' finale), R or 0 empties the board and the room, and ? or H shows the keys. A room lives in one server's memory, so on Vercel a catch may not reach the TV: use a new room id for each take and try it with 3 phones first.

CI (`.github/workflows/ci.yml`) runs typecheck, tests and build, a gitleaks secret scan (the new commits on each push or pull request, the whole history on a manual run), and a mainnet simulation job: the full attack suite, three demo claims and a Spray, with the logs uploaded as a run artifact. The attack suite and each demo claim get one retry after a rate-limit pause (60 s and 30 s), and both tries stay in the logs. An attack that fails twice turns that job red. It does not block a merge, because public RPCs rate-limit; set an optional `SOLANA_RPC_URL` repo secret to use your own RPC.

## Notes

- Libraries are listed in `package.json`.

## License

MIT. See [LICENSE](LICENSE).
