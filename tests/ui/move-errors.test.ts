import { describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/client/api';
import { moveErrorWords, partialCashOutWords } from '@/lib/client/move-errors';

describe('moveErrorWords', () => {
  it('turns the server price and compute strings into plain words', () => {
    expect(moveErrorWords(new ApiError(409, 'The price moved, nothing was sent (Lighthouse 0x1771)')).text)
      .toBe('The price moved, so we stopped. Nothing moved. Try again.');
    expect(moveErrorWords(new Error('The swap route ran out of compute, nothing was sent')).text)
      .toBe('This coin was too busy to change just now. Nothing moved. Try again in a minute.');
  });

  it('never shows raw technical text', () => {
    for (const raw of ['The price moved, nothing was sent (Jupiter slippage 0x1771)', 'simulation failed: {"InstructionError":[2,"Foo"]}', 'HTTP 502', 'OTHER']) {
      const t = moveErrorWords(new Error(raw)).text;
      expect(t).not.toMatch(/0x|Lighthouse|Jupiter|simulation|HTTP|InstructionError/);
    }
  });

  it('a dropped connection only promises "nothing moved" before the transaction was sent', () => {
    expect(moveErrorWords(new TypeError('Failed to fetch')).text).toBe('Your internet dropped for a moment. Nothing moved. Try again.');
    expect(moveErrorWords(new TypeError('Load failed'), { sent: true }).text).not.toMatch(/Nothing moved/);
    expect(moveErrorWords(new Error('weird'), { sent: true }).text).not.toMatch(/Nothing moved/);
  });

  it('"the network said no" is not mistaken for her internet', () => {
    expect(moveErrorWords(new Error('The network said no')).kind).toBe('other');
  });

  it('empty and unpriced links get their own words', () => {
    expect(moveErrorWords(new ApiError(409, 'Nothing to cash out')).kind).toBe('empty');
    expect(moveErrorWords(new ApiError(409, 'Nothing left we can price: the rest stays in your link')).kind).toBe('empty');
    expect(moveErrorWords(new ApiError(400, "CoinGecko has no price for this coin right now, so we can't promise a cash-out amount")).kind).toBe('no-price');
  });
});

describe('partialCashOutWords', () => {
  it('reads as whole sentences', () => {
    expect(partialCashOutWords(1, 3, moveErrorWords(new Error('PRICE_MOVED'))))
      .toBe('1 of 3 parts went through. The rest stopped because the price moved. Tap Cash out again to finish.');
  });
});
