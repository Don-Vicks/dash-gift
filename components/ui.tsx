// Small shared UI pieces. Phone first: 360 px wide works, 48 px targets, max content width 440 px.
import type { ButtonHTMLAttributes, ReactNode, AnchorHTMLAttributes } from 'react';
import { cgStamp, formatNaira, nairaAria, type CgPart } from '@/lib/client/format';

const cx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(' ');
export { cx };

export function Screen({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <main className={cx('mx-auto flex min-h-dvh w-full max-w-[440px] flex-col px-5 pb-8 pt-4', className)}>{children}</main>
  );
}

/** Pushes its children to the bottom (thumb zone). `sticky` keeps them on screen while a long page scrolls under them. */
export function BottomActions({ children, sticky }: { children: ReactNode; sticky?: boolean }) {
  return (
    <div className={cx('mt-auto flex flex-col gap-2', sticky
      ? 'sticky bottom-0 z-10 -mx-5 border-t border-border bg-background/95 px-5 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 backdrop-blur'
      : 'pt-7')}>
      {children}
    </div>
  );
}

type Variant = 'primary' | 'ghost' | 'soft' | 'link' | 'destructive';
const variants: Record<Variant, string> = {
  primary: 'bg-primary text-primary-foreground shadow-[var(--primary-shadow)] hover:brightness-110 active:brightness-95',
  ghost: 'bg-transparent text-primary border-[1.5px] border-input hover:bg-muted',
  soft: 'bg-secondary text-secondary-foreground hover:brightness-[0.98]',
  link: 'bg-transparent text-primary underline underline-offset-[3px] min-h-12',
  destructive: 'bg-destructive text-white dark:text-[#1B0605]',
};
const base = 'inline-flex w-full min-h-[52px] items-center justify-center gap-2.5 rounded-[14px] px-[18px] text-base font-[650] transition-[filter,background-color,opacity] duration-150 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none';

export function Button({ variant = 'primary', className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button type="button" className={cx(base, variants[variant], className)} {...p} />;
}
export function LinkButton({ variant = 'primary', className, ...p }: AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: Variant }) {
  return <a className={cx(base, variants[variant], className)} {...p} />;
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('rounded-[20px] border border-border bg-card p-4 text-card-foreground', className)}>{children}</div>;
}

/** Calm notice: ink on soft marigold. Used for errors too (errors are not red). */
export function Note({ children, icon = 'i', className }: { children: ReactNode; icon?: ReactNode; className?: string }) {
  return (
    <div className={cx('flex gap-2.5 rounded-[14px] bg-accent px-3.5 py-3 text-sm leading-5 text-accent-foreground', className)} role="note">
      <span aria-hidden className="mt-px flex h-5 w-5 flex-none items-center justify-center rounded-full border border-current text-xs font-bold">{icon}</span>
      <div>{children}</div>
    </div>
  );
}

export function Row({ label, value, strong }: { label: ReactNode; value: ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-border py-2.5 text-[15px] last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className={cx('tabular text-right', strong ? 'font-[650]' : 'font-medium')}>{value}</span>
    </div>
  );
}

export function Naira({ n, className }: { n: number | null | undefined; className?: string }) {
  return <span className={cx('tabular', className)} aria-label={nairaAria(n)}>{formatNaira(n)}</span>;
}

export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden className={cx('skeleton inline-block h-4 align-middle', className)} />;
}

export function Wordmark({ className, children }: { className?: string; children?: ReactNode }) {
  return (
    <div className={cx('flex min-h-12 items-center gap-2', className)}>
      <span className="font-display text-[22px] font-extrabold tracking-[-0.02em]">dash<span className="text-gold">.</span></span>
      {children}
    </div>
  );
}

export function Caption({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cx('text-[13px] leading-[18px] text-muted-foreground', className)}>{children}</p>;
}

export const CG_API_URL = 'https://www.coingecko.com/en/api';

/** The CoinGecko attribution, linked, with when the data shown was fetched (or recorded, when it isn't live). Inline. */
export function CgCredit({ parts = [], className }: { parts?: CgPart[]; className?: string }) {
  return (
    <span className={className}>
      Data by <a href={CG_API_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-[3px]">CoinGecko API</a>{cgStamp(parts)}
    </span>
  );
}

export function Field({ label, children, hint, htmlFor }: { label: string; children: ReactNode; hint?: ReactNode; htmlFor: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium text-muted-foreground">{label}</label>
      {children}
      {hint ? <div className="text-[13px] leading-[18px] text-muted-foreground">{hint}</div> : null}
    </div>
  );
}

export const inputCls = 'min-h-[52px] w-full rounded-[14px] border-[1.5px] border-input bg-card px-4 text-base text-card-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none';

export function ChatIcon() {
  return (
    <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.7 8.7 0 0 1-3.8-.9L3 20.5l1.5-4.7A8.4 8.4 0 0 1 12 3a8.5 8.5 0 0 1 9 8.5Z" />
    </svg>
  );
}
export function CheckIcon({ size = 18 }: { size?: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
  );
}
export function BackButton({ onClick, label = 'Back' }: { onClick: () => void; label?: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className="-ml-3 inline-flex h-12 w-12 items-center justify-center rounded-[14px] hover:bg-muted">
      <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6" /></svg>
    </button>
  );
}
