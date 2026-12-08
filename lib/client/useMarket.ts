'use client';
// Rates + quotes for the presets, from /api/cg/*. Polls quietly; a failed refresh keeps the last good data.
import { useCallback, useEffect, useState } from 'react';
import type { NairaRates, PickQuote } from '@/lib/types';
import { getQuotes, getRates } from './api';
import { ALL_PICKS } from './picks';

export interface Market {
  rates: NairaRates | null;
  quotes: Record<string, PickQuote>;
  error: string | null;
  refresh: () => Promise<void>;
  addQuote: (q: PickQuote) => void;
}

export function useMarket(ids: string[] = ALL_PICKS.map((p) => p.id), pollMs = 30_000): Market {
  const [rates, setRates] = useState<NairaRates | null>(null);
  const [quotes, setQuotes] = useState<Record<string, PickQuote>>({});
  const [ratesError, setRatesError] = useState<string | null>(null);
  const [quotesError, setQuotesError] = useState<string | null>(null);
  const key = ids.join(',');

  // Rates and quotes load on their own: the naira figure needs only the rates, so it shows
  // without waiting for the slower quotes call. Each keeps its last good data when a refresh fails.
  const refresh = useCallback(async () => {
    const msg = (e: unknown) => String((e as Error)?.message ?? e);
    await Promise.all([
      getRates().then((r) => { setRates(r); setRatesError(null); }, (e) => setRatesError(msg(e))),
      getQuotes(key.split(',')).then((q) => {
        setQuotes((prev) => {
          const next = { ...prev };
          for (const x of q.quotes) next[x.pickId] = x;
          return next;
        });
        setQuotesError(null);
      }, (e) => setQuotesError(msg(e))),
    ]);
  }, [key]);

  useEffect(() => {
    void refresh();
    if (!pollMs) return;
    const t = setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, pollMs);
    return () => clearInterval(t);
  }, [refresh, pollMs]);

  const addQuote = useCallback((q: PickQuote) => setQuotes((p) => ({ ...p, [q.pickId]: q })), []);
  return { rates, quotes, error: ratesError ?? quotesError, refresh, addQuote };
}
