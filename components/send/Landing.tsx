'use client';
// The landing page: what Dash is, how a gift works, why it's safe, how it becomes naira. The first button is the
// zero-funds demo; senders go on to "Send a real Dash" (the send flow, same page).
import type { ReactNode } from 'react';
import { CoinLogo } from '@/components/CoinLogo';
import { Button, CgCredit, CheckIcon, LinkButton, Wordmark, cx } from '@/components/ui';
import { MyDashes } from './MyDashes';

const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const SOL = 'So11111111111111111111111111111111111111112';
const AAPLX = 'XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp';
const GLDX = 'Xsv9hRk1z5ystj9MhnA7Lq4vjSsLwzL2nxrwmwtD3re';

function Section({ id, eyebrow, title, children, className }: { id?: string; eyebrow: string; title: string; children: ReactNode; className?: string }) {
  return (
    <section id={id} className={cx('mx-auto w-full max-w-[1080px] px-5 py-14 md:py-20', className)}>
      <p className="text-sm font-semibold uppercase tracking-[0.08em] text-[var(--gold-text)]">{eyebrow}</p>
      <h2 className="mt-2 max-w-[640px] font-display text-[30px] font-extrabold leading-[34px] tracking-[-0.02em] md:text-[40px] md:leading-[44px]">{title}</h2>
      <div className="mt-8">{children}</div>
    </section>
  );
}

function PhonePick({ mint, name, note, selected }: { mint: string; name: string; note: string; selected?: boolean }) {
  return (
    <div className={cx('flex items-center gap-3 rounded-[18px] bg-card p-3', selected ? 'border-[2.5px] border-primary p-[10.5px]' : 'border-[1.5px] border-border')}>
      <CoinLogo mint={mint} mark={name[0]} size={36} />
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-[650] leading-5">{name}</p>
        <p className="text-[13px] text-muted-foreground">{note}</p>
      </div>
      {selected ? <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground"><CheckIcon size={14} /></span> : null}
    </div>
  );
}

function Phone() {
  return (
    <div aria-hidden className="mx-auto w-full max-w-[330px] rounded-[40px] border-[10px] border-foreground/90 bg-background p-4 shadow-[0_30px_60px_-20px_rgb(0_0_0/0.35)]">
      <div className="mx-auto mb-4 h-1.5 w-16 rounded-full bg-foreground/15" />
      {/* Same sender, picks and order as /demo, so a cut from this phone to the demo matches. */}
      <p className="text-sm text-muted-foreground">Victor sent you a Dash</p>
      <p className="font-display text-[28px] font-extrabold leading-8 tracking-[-0.02em]">₦20,000</p>
      <p className="mt-1 text-[15px] font-[650]">How do you want it?</p>
      <div className="mt-3 flex flex-col gap-2">
        <PhonePick mint={USDC} name="Dollars (digital)" note="Follows the US dollar" />
        <PhonePick mint={SOL} name="Solana coin" note="Goes up and down a lot" />
        <PhonePick mint={AAPLX} name="Apple shares (digital)" note="Follows the real share price" selected />
        <PhonePick mint={GLDX} name="Gold (share-backed)" note="Follows the gold price" />
      </div>
      <div className="mt-3 rounded-[14px] bg-secondary p-3 text-[13px] leading-[18px] text-secondary-foreground">
        You&apos;ll get at least <b>₦19,700</b> of Apple shares, or nothing happens.
      </div>
      <div className="mt-3 flex h-11 items-center justify-center rounded-[12px] bg-primary text-sm font-[650] text-primary-foreground">Get my gift</div>
    </div>
  );
}

const STEPS = [
  { n: '1', t: 'Send it in naira', d: 'Type an amount and a message. One approval in your wallet makes a gift link. Share it on WhatsApp like any other message.' },
  { n: '2', t: 'They pick what they want', d: 'Dollars, Solana coin, Apple or Tesla shares, gold, or any other coin we have checked is real, not a copy. Every price is shown in naira, live from CoinGecko.' },
  { n: '3', t: 'They get at least that value', d: 'The swap only goes through if they receive at least the CoinGecko price, less a 1.5% buffer. If not, nothing moves and the gift stays in the link.' },
];

const PROMISES = [
  { t: 'The link is the gift', d: 'No app, no sign-up, no secret words to write down. The key lives in the part of the link after the #, which never reaches our server.' },
  { t: 'At least the value, or nothing moves', d: 'A check built into the payment compares what arrived with the promised amount. Short by a kobo and the whole transaction undoes itself.' },
  { t: 'Only safe coins', d: 'Pasted coins are checked with CoinGecko data: listing, holders, who can mint or freeze. Look-alikes and thin coins are refused with a reason.' },
  { t: 'Not opened? Take it back', d: 'Until it is opened, the sender can take a gift back in one tap. An optional PIN keeps a forwarded link from being opened by the wrong person.' },
];

const REPO = 'https://github.com/Don-Vicks/dash-gift';
const CHECKS = [
  { t: 'The code', href: REPO },
  { t: 'The promises and the checks behind them', href: `${REPO}#claims-to-commands` },
  { t: 'The latest test run', href: `${REPO}/blob/main/evidence/2026-12-08/proof.txt` },
  { t: 'Notes from people trying it (added as it happens)', href: `${REPO}/blob/main/PILOT.md` },
];

export function Landing({ onSend }: { onSend: () => void }) {
  return (
    <main className="min-h-dvh">
      <header className="mx-auto flex w-full max-w-[1080px] items-center justify-between px-5 pt-4">
        <Wordmark />
        <nav className="flex items-center gap-1 text-sm font-semibold">
          <a href="#how" className="hidden rounded-full px-3 py-2 text-muted-foreground hover:text-foreground sm:inline">How it works</a>
          <a href="/spray" className="hidden rounded-full px-3 py-2 text-muted-foreground hover:text-foreground sm:inline">Spray</a>
          <a href="/demo" className="rounded-full px-3 py-2 text-primary">Try the demo</a>
        </nav>
      </header>

      <section className="mx-auto grid w-full max-w-[1080px] items-center gap-12 px-5 pb-10 pt-10 md:grid-cols-[1.1fr_1fr] md:pt-16">
        <div className="enter">
          <p className="inline-flex items-center gap-2 rounded-full bg-accent px-3 py-1 text-sm font-semibold text-accent-foreground">For Christmas, birthdays and owambe</p>
          <h1 className="mt-5 font-display text-[44px] font-extrabold leading-[46px] tracking-[-0.03em] md:text-[60px] md:leading-[62px]">
            Send ₦20,000 of anything as a link<span className="text-gold">.</span>
          </h1>
          <p className="mt-5 max-w-[520px] text-lg leading-7 text-muted-foreground">
            They open it on WhatsApp and pick dollars, Solana coin, Apple shares or gold, priced live in naira by CoinGecko. They get at least that value, or nothing moves. When they want naira, it goes straight to their bank.
          </p>
          <div className="mt-8 flex max-w-[420px] flex-col gap-2">
            <LinkButton href="/demo">Try a demo gift</LinkButton>
            <p className="text-center text-[13px] text-muted-foreground">No wallet or money needed · 60 seconds</p>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="ghost" onClick={onSend}>Send a Dash</Button>
              <LinkButton variant="ghost" href="/spray">Spray at a party</LinkButton>
            </div>
          </div>
          <div className="mt-6 max-w-[420px]"><MyDashes /></div>
        </div>
        <div className="enter-2"><Phone /></div>
      </section>

      <Section id="how" eyebrow="How it works" title="A gift they choose, in the naira they think in">
        <ol className="grid gap-4 md:grid-cols-3">
          {STEPS.map((s) => (
            <li key={s.n} className="rounded-[20px] border border-border bg-card p-5">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gold font-display text-lg font-extrabold text-[var(--gold-foreground)]">{s.n}</span>
              <h3 className="mt-4 text-lg font-[650]">{s.t}</h3>
              <p className="mt-1.5 leading-6 text-muted-foreground">{s.d}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section eyebrow="The promise" title="Safe enough to send your mum">
        <div className="grid gap-4 sm:grid-cols-2">
          {PROMISES.map((p) => (
            <div key={p.t} className="flex gap-3.5 rounded-[20px] border border-border bg-card p-5">
              <span aria-hidden className="mt-0.5 flex h-7 w-7 flex-none items-center justify-center rounded-full bg-primary text-primary-foreground"><CheckIcon size={15} /></span>
              <div>
                <h3 className="font-[650]">{p.t}</h3>
                <p className="mt-1 leading-6 text-muted-foreground">{p.d}</p>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section eyebrow="Keep it or cash it" title="Watch it grow, or turn it into naira">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-[20px] border border-border bg-card p-6">
            <h3 className="text-lg font-[650]">Keep it in the link</h3>
            <p className="mt-1.5 leading-6 text-muted-foreground">They save the link to their own WhatsApp chat. Opening it later shows what the gift is worth today in naira, and how much it has moved since they got it. From that page they can also pass the whole gift to someone else as a new link, at any time.</p>
          </div>
          <div className="rounded-[20px] border border-border bg-card p-6">
            <h3 className="text-lg font-[650]">Naira to any Nigerian bank</h3>
            <p className="mt-1.5 leading-6 text-muted-foreground">Pick the bank, type the account number, check the name the bank shows. Dash changes the gift to dollars at CoinGecko&apos;s price or better, and Paj pays it into that account as naira. Exchange apps like Yellow Card work too.</p>
          </div>
        </div>
      </Section>

      <section className="mx-auto w-full max-w-[1080px] px-5 py-6">
        <div className="relative overflow-hidden rounded-[28px] bg-[var(--spray)] px-6 py-10 text-white md:px-12 md:py-14">
          <p className="text-sm font-semibold uppercase tracking-[0.08em] text-white/80">Spray mode</p>
          <h2 className="mt-2 max-w-[560px] font-display text-[30px] font-extrabold leading-[34px] tracking-[-0.02em] md:text-[40px] md:leading-[44px]">Spray at the party, from your phone</h2>
          <p className="mt-3 max-w-[520px] text-lg leading-7 text-white/85">One link, many shares, first come first served. Put it in the group chat or on the TV, and watch each guest&apos;s name pop up as they catch one.</p>
          <div className="mt-6 flex flex-wrap gap-2">
            <a href="/spray?demo=1" className="inline-flex min-h-12 items-center rounded-[14px] bg-white px-5 font-[650] text-[var(--spray)]">See the party screen</a>
            <a href="/spray" className="inline-flex min-h-12 items-center rounded-[14px] border-[1.5px] border-white/60 px-5 font-[650] text-white">Start a Spray</a>
          </div>
          <span aria-hidden className="pointer-events-none absolute -right-6 -top-6 select-none font-display text-[180px] font-extrabold leading-none text-white/10">₦</span>
        </div>
      </section>

      <section className="mx-auto w-full max-w-[1080px] px-5 py-14 text-center md:py-20">
        <h2 className="mx-auto max-w-[560px] font-display text-[30px] font-extrabold leading-[34px] tracking-[-0.02em] md:text-[40px] md:leading-[44px]">See it from the receiver&apos;s side</h2>
        <p className="mx-auto mt-3 max-w-[480px] text-lg leading-7 text-muted-foreground">The demo opens a ₦20,000 gift and runs the real claim as a simulation on Solana mainnet. No wallet, no money.</p>
        <div className="mx-auto mt-6 flex max-w-[360px] flex-col gap-2">
          <LinkButton href="/demo">Try a demo gift</LinkButton>
          <Button variant="link" onClick={onSend}>or send a real Dash</Button>
        </div>
      </section>

      <section aria-labelledby="check-it" className="mx-auto w-full max-w-[1080px] px-5 pb-10">
        <div className="rounded-[20px] border border-border bg-card p-5">
          <h2 id="check-it" className="font-[650]">Check it yourself</h2>
          <p className="mt-1 leading-6 text-muted-foreground">The code is open. The main promises on this page have checks anyone can run, with no wallet and no money.</p>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold">
            {CHECKS.map((c) => (
              <li key={c.href}><a href={c.href} className="text-primary underline underline-offset-4">{c.t}</a></li>
            ))}
          </ul>
        </div>
      </section>

      <footer className="border-t border-border">
        <div className="mx-auto flex w-full max-w-[1080px] flex-col gap-2 px-5 py-8 text-sm text-muted-foreground md:flex-row md:items-center md:justify-between">
          <Wordmark />
          <p><CgCredit /> · Swaps by Jupiter · Price check by Lighthouse · Naira payouts by Paj · On Solana</p>
        </div>
      </footer>
    </main>
  );
}
