// Plain words for what stops a saved-link move (send on, cash out) or a take-back. Raw server and network text
// ("Lighthouse 0x1771", "Failed to fetch") never reaches her. Browser-safe, no imports.
//
// `sent`: the signed transaction had already gone to our server when it failed. Then we can't promise
// "Nothing moved" for a dropped connection or an unknown error, so we ask her to wait a minute instead.

export type MoveErrorKind = 'price' | 'compute' | 'empty' | 'no-price' | 'network' | 'other';

export interface MoveErrorWords {
  kind: MoveErrorKind;
  /** Short lower-case cause, for "The rest stopped because …". */
  reason: string;
  /** Full sentence(s) to show on their own. */
  text: string;
}

export function moveErrorWords(e: unknown, opts: { sent?: boolean } = {}): MoveErrorWords {
  const msg = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  if (/PRICE_MOVED|price moved|0x1771|\b6001\b|slippage/i.test(msg)) {
    return { kind: 'price', reason: 'the price moved', text: 'The price moved, so we stopped. Nothing moved. Try again.' };
  }
  if (/COMPUTE|compute/i.test(msg)) {
    return { kind: 'compute', reason: 'this coin was too busy to change just now', text: 'This coin was too busy to change just now. Nothing moved. Try again in a minute.' };
  }
  if (/no price/i.test(msg)) {
    return { kind: 'no-price', reason: 'CoinGecko has no price for this coin right now', text: "CoinGecko has no price for this coin right now, so we can't promise an amount. Nothing moved. Try again later." };
  }
  if (/EMPTY_GIFT|empty|nothing to (cash out|reclaim)|nothing left|no funds left/i.test(msg)) {
    return { kind: 'empty', reason: 'there was nothing left to move', text: "There's nothing left here to move." };
  }
  if (/failed to fetch|load failed|networkerror|network request failed|internet/i.test(msg)) {
    return {
      kind: 'network', reason: 'your internet dropped for a moment',
      text: opts.sent ? 'Your internet dropped for a moment. Wait a minute, then try again.' : 'Your internet dropped for a moment. Nothing moved. Try again.',
    };
  }
  return {
    kind: 'other', reason: 'something got in the way',
    text: opts.sent ? 'Something got in the way. Wait a minute, then try again.' : 'Something got in the way. Nothing moved. Try again.',
  };
}

/** Cash out stopped after some parts landed: say how many, why the rest stopped, and what to do. */
export function partialCashOutWords(done: number, total: number, why: MoveErrorWords): string {
  return `${done} of ${total} parts went through. The rest stopped because ${why.reason}. Tap Cash out again to finish.`;
}
