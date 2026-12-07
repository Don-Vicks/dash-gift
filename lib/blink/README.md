# Claim Blink (Solana Actions)

`GET/POST/OPTIONS /api/actions/claim/<pk>` and `/actions.json`. Spec version 2.4, mainnet.

A normal Dash gift keeps its secret in the URL fragment (`#...`), which a Blink cannot carry. So the Blink works
only for the public showcase gift (`NEXT_PUBLIC_SHOWCASE_GIFT`, else the simulation stand-in wallet).
`POST {account}` returns a transaction the viewer's wallet signs and pays for: about ₦2,000 of the viewer's own USDC
into Dollars / Apple shares / Solana coin through Jupiter, with the same Lighthouse floor assertion as a real claim
and a `dash:blink:v1:<pick>:<floorRaw>` memo. The viewer needs a little USDC and SOL.

Code: `actions.ts` (types, GET body), `build.ts` (transaction, reuses `lib/solana/claim.ts`, `jupiter.ts`, `lighthouse.ts`),
`handlers.ts`, `cors.ts`. Tests: `pnpm test tests/blink` (Jupiter and RPC mocked, no network).

## Try it

Open https://dial.to/?action=solana-action:https://dashgift.vercel.app/api/actions/claim/<pk>
(`<pk>` = the showcase gift public key). Connect a wallet that holds USDC and pick a button.
Add `&cluster=mainnet` if the page asks. For a local server, dial.to can reach `http://localhost:3125` in the browser:
`https://dial.to/?action=solana-action:http://localhost:3125/api/actions/claim/<pk>`.

## X unfurling

Blinks render on X only for domains registered in the Dialect Actions registry (a form the project owner submits).
Until then the link shows as a plain link on X, and dial.to is the place to demo. Nothing here registers anything.
