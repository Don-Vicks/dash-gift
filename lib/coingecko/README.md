# How CoinGecko API is used in Dash

Every price, rate and safety line in Dash comes from CoinGecko. The browser never talks to CoinGecko; the app's own `/api/cg/*` routes do, so the API key stays on the server.

| CoinGecko endpoint | Where it shows up | File |
|---|---|---|
| `/simple/price?ids=usd-coin&vs_currencies=ngn` | The reference rate ("Rate we use (CoinGecko)" on Send) on Send, Promise and Receipt; every naira price (priceUsd x this rate) | `rates.ts` |
| `/coins/tether/tickers?exchange_ids=luno` (NGN row) | "Street rate today (Luno)" beside the reference rate; cash-out estimate | `rates.ts` |
| `/coins/markets?vs_currency=usd&ids=...&sparkline=true&price_change_percentage=7d` | Choice cards for Dollars, Solana coin, gold, T-bills: price, 7-day change, sparkline. This price is also what the claim's naira floor is built from | `quotes.ts` |
| `/onchain/simple/networks/solana/token_price/{addrs}` | Choice-card price for Apple/Tesla/Nvidia/S&P shares and any pasted token | `quotes.ts` |
| `/onchain/networks/solana/tokens/{addr}/pools` | Pool address in the claim memo; top-pool age and liquidity for the badge | `tokens.ts`, `badge.ts` |
| `/onchain/networks/solana/tokens/{addr}/info` | Real-coin badge: `gt_verified`, `coingecko_coin_id`, `gt_score`, holders, mint/freeze authority | `badge.ts` |
| `/coins/{id}/market_chart?vs_currency=ngn&days=180` | 6-month naira history on choice cards (coins with a CoinGecko id) | `history.ts` |
| `/onchain/networks/solana/pools/{pool}/ohlcv/day` | 7-day sparkline and 6-month history for xStocks (pool candles x reference rate) | `quotes.ts`, `history.ts` |
| `/onchain/networks/solana/tokens/{addr}/info` (`image.small`, `image.large`, `image_url`) | Coin logos, fetched by the server and served from Dash's own origin, so gift pages keep a strict image policy. Only CoinGecko and GeckoTerminal image hosts, under 256 KB, cached a day | `app/api/cg/logo/route.ts`, `logo.ts` |
| `/onchain/networks/solana/pools/{pool}/ohlcv/hour` | `pnpm verify-claim`: the price in the claim memo must sit inside CoinGecko's hourly low/high around the memo time, ±2% | `lib/solana/history-check.ts` |
| `/coins/{id}/market_chart/range?vs_currency=usd` | The same verify-claim check for a coin with no pool in the memo | `lib/solana/history-check.ts` |

Routes: `GET /api/cg/rates`, `/api/cg/quotes?ids=`, `/api/cg/badge?mint=`, `/api/cg/history?id=&days=` (contracts in `lib/api-contract.ts`), and `/api/cg/logo?mint=`, which returns the image itself.

## Plans and keyless mode

- `COINGECKO_API_KEY` + `COINGECKO_PLAN=pro|demo` (default `demo`). Pro uses `pro-api.coingecko.com` with `x-cg-pro-api-key`; demo uses `api.coingecko.com` with `x-cg-demo-api-key`.
- **No key (judges, CI):** `/simple`, `/coins` calls are served from dated fixtures in `fixtures/*.json` (each has `fetchedAt`; responses say `source: "fixture"`). Onchain calls try GeckoTerminal's public API (CoinGecko's keyless onchain data, about 30 calls/min) and fall back to fixtures if it fails.
- `COINGECKO_OFFLINE=1` forces fixtures only. Any live failure (network, 429, 5xx) also falls back to a fixture when one exists.
- Cache TTLs: rates 60 s, prices 15 s, token info and pools 10 min, history 1 h. The cache holds at most 500 entries (least recently used go first), and requests already in flight are shared. A failed call (429, 5xx, timeout) is remembered for CoinGecko's `Retry-After` (up to 60 s) or 10 s, and a 429's `Retry-After` pauses every live call to that host, so a rate limit is not met with more calls.
- Refresh fixtures: `pnpm exec tsx -e "import('./lib/coingecko/fixtures/refresh.ts').then(m => m.refreshFixtures())"`.

## Analyst-only endpoints, and what Dash does instead

Dash uses no endpoint that is Analyst-plan only, so it works on the free Demo plan. The Analyst-only options we looked at, and the any-plan path we take:

| Analyst-only | Any-plan fallback used here |
|---|---|
| Token OHLCV (`/onchain/networks/solana/tokens/{addr}/ohlcv`) | Top pool's OHLCV (`/pools/{pool}/ohlcv/day`) |
| Top holders (`/tokens/{addr}/top_holders`) | `holders.distribution_percentage.top_10` from token `/info` |
| Trades by time range (`/trades`) | Not used (the planned "your fill vs market" check is cut) |
| Megafilter, insights, WebSocket stream | Not used; quotes are polled with a 15 s cache |

## Badge rules

Tier A (mint on the allowlist and CoinGecko confirms via `gt_verified` or a `coingecko_coin_id`): `safe`, or `explained` when mint/freeze authority is live ("The issuer can freeze this, like a bank can"). Tier B (everything else) is `refused` if any of: `MINT_AUTHORITY_LIVE`, `FREEZE_AUTHORITY_LIVE`, `LOW_TRUST_SCORE` (gt_score < 50), `TOP10_OVER_50`, `POOL_TOO_NEW` (< 72 h), `LOW_LIQUIDITY` (< $50k), `NOT_ON_COINGECKO` (no coin id and no price). Two extra guards beyond the spec: `FEW_HOLDERS` (< 100 holders) and `LOOKALIKE_OF_LISTED_COIN` (same symbol as an allowlisted coin but a different mint). The fake PAXG shows a $400M+ "pool" and a 58 trust score, so liquidity and score alone would not catch it; holders and concentration do. Missing data is treated as a failure (`*_UNKNOWN`, `HOLDERS_UNKNOWN`, `TOKEN_NOT_FOUND`). When CoinGecko does not answer (429, 5xx, timeout, network) and there is no saved fixture, the coin is still refused, but as `CG_UNAVAILABLE` ("We couldn't check this coin with CoinGecko just now. Try again in a minute."), not `TOKEN_NOT_FOUND`; only a 404 means CoinGecko has no record. If only the pools lookup goes unanswered, a Tier B coin skips the pool checks (`POOL_TOO_NEW`, `LOW_LIQUIDITY`) and is refused for whatever else failed, or as `CG_UNAVAILABLE` if nothing did; it never passes. `is_honeypot` is not used: it reads "unknown" on Solana.
