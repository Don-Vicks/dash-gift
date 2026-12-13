# Dash for Seeker

The app you use to send money home. You send naira as a link on WhatsApp, and Mum chooses how to get it: naira to her bank, dollars, Apple shares or gold, priced live in naira by CoinGecko.

It keeps the people you send to (Mum, Dad, your sister) on the phone, so next month is one tap, and it can remind you on the same day each month.

The app is for the person **sending** money and the person **hosting** a party. The person who receives a Dash needs nothing installed: the gift opens as a web page from WhatsApp.

- **Install:** download [dash-seeker-v0.1.0.apk](https://github.com/Don-Vicks/dash-gift/releases/download/seeker-v0.1.0/dash-seeker-v0.1.0.apk) from the [seeker-v0.1.0 release](https://github.com/Don-Vicks/dash-gift/releases/tag/seeker-v0.1.0) (arm64, 53 MB).
- **Web app it talks to:** https://dashgift.vercel.app (the same live server, on Solana mainnet).
- **Started from the official template:** `npx solana-mobile@latest create` → `expo-web3js-minimal` (Expo, React Native, `@solana/web3.js`, Mobile Wallet Adapter).

## Screens

Taken on an Android emulator with Solana Mobile's Fake Wallet, 13 Dec 2026.

| Send money home | Your people, with a monthly reminder | CoinGecko rate and fees | Spray ready for the party |
|---|---|---|---|
| ![Home](docs/screens/01-home.jpg) | ![Your people](docs/screens/02-your-people.jpg) | ![CoinGecko rate and fees](docs/screens/03-coingecko-fees.jpg) | ![Spray ready](docs/screens/04-spray-ready.jpg) |

## What only the phone does

| Feature | How |
|---|---|
| Connect and sign | Mobile Wallet Adapter (`@wallet-ui/react-native-web3js`). Your wallet app signs: Seed Vault on Seeker, Phantom, Solflare, or Fake Wallet when testing. Dash never holds a private key. |
| Your people | Each send saves who it was for, how much and the message, on this phone only. **Send again** opens Send already filled in. **Remind me monthly** schedules a local notification for the same day each month at 9:00; tapping it opens Send for that person. Turning it on also shows a preview reminder 5 seconds later. |
| Sign in for free | **Sign in (free)** signs a plain message. It costs nothing and moves no money, so a judge can test signing with an empty wallet. |
| Send money home | Choose who it's for, type ₦ and a message. The fee table matches the web: CoinGecko's rate, the street rate today (Luno USDT/NGN), the sending fee in naira and what you pay. The gift key is made on the phone. The server builds a USDC + SOL transfer to that key (`POST /api/send/build`), and your wallet signs and sends it. The Android share sheet then opens WhatsApp with the gift link. |
| "Your Dash was opened" | The app checks each gift it sent (`GET /api/gift/<pubkey>`) every 15 s while it's open, and again each time you return to it. When the gift is claimed, the phone shows a notification. |
| Spray at a party | Pick a total, the number of notes and the split. The server builds the funding transactions (`POST /api/spray/build`), and your wallet signs them all in **one** prompt. "Put it on the TV" opens the party screen. The phone buzzes when a guest catches a note. |
| Catch with the camera | Scan the party screen's QR code. The Spray opens in the phone's browser, where the guest types their name and catches a note. |
| Demo mode | Send and Spray both have a demo switch: no wallet, no money moves. |

## How CoinGecko API is used

- **Every naira figure is a CoinGecko price.** The ₦ → USDC amount uses the CoinGecko reference rate (USDC in NGN), via `GET /api/cg/rates`.
- **The home screen** shows "What ₦20,000 gets today" in dollars, Solana coin, Apple shares (xStock) and gold, with the 7-day change, via `GET /api/cg/quotes`.
- **The receiver's whole choice screen** on the web is priced the same way.
- **Attribution:** "Data by CoinGecko API" is shown wherever prices appear.
- **No API key ships in this APK.** All CoinGecko calls go through the Dash server (`/api/cg/*`).

## How Solana Mobile is used

- **Mobile Wallet Adapter** for `connect`, `signMessage` and `signAndSendTransactions`. The app identity is `Dash`, `https://dashgift.vercel.app`.
- **Verified app identity:** the site publishes [Digital Asset Links](https://dashgift.vercel.app/.well-known/assetlinks.json) for `app.dashgift.seeker` and this APK's signing certificate. Wallets check it when Dash connects, and Solana Mobile's Fake Wallet shows "Verification successful" with the Dash icon. A build signed with a different key needs its fingerprint added there.
- **Seeker Genesis Token:** when a wallet connects, Dash checks on chain whether it holds a Seeker Genesis Token, the way Solana Mobile's docs describe: a Token-2022 mint that is a member of the SGT group `GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te` (`seekerGenesisMint` in `dash/wallet.ts`). A holder sees "Seeker Genesis Token ✓ in this wallet" on the wallet card. It is a badge only and gates nothing. Tested against mainnet with a real holder's address and an empty wallet; Fake Wallet holds none, so the emulator shows the "not in this wallet" line.
- **Real mainnet transactions:**
  - **Send:** one v0 transaction moving USDC and SOL into the gift key.
  - **Spray:** one or two v0 funding transactions, signed in one wallet prompt.
- **The receiver's claim is enforced on Solana:** a Lighthouse assertion reverts the swap if she would get less than the CoinGecko-priced promise. That runs in the web app; see the main [README](../README.md).

## Run it

```bash
cd mobile
npm install
npx expo prebuild -p android
cd android && ./gradlew assembleRelease   # → android/app/build/outputs/apk/release/app-release.apk
```

To test the wallet flow on an emulator, install Solana Mobile's Fake Wallet (from `solana-mobile/mobile-wallet-adapter`, `android/fakewallet`), then use **Connect wallet** and **Sign in (free)**.

No `.env` is needed: the app only calls the public Dash API. See [.env.example](.env.example).

## Built when

Started on 13 Dec 2026, from the official template, for the Long Tail hackathon. The web app and server it uses were built from 7 Dec; see the main README.
