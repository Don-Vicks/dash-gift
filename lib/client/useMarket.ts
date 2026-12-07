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
  const [error, setError] = useState<string | null>(null);
  const key = ids.join(',');

  const refresh = useCallback(async () => {
    const [r, q] = await Promise.allSettled([getRates(), getQuotes(key.split(','))]);
    if (r.status === 'fulfilled') setRates(r.value);
    if (q.status === 'fulfilled') {
      setQuotes((prev) => {
        const next = { ...prev };
        for (const x of q.value.quotes) next[x.pickId] = x;
        return next;
      });
    }
    setError(r.status === 'rejected' ? String(r.reason?.message ?? r.reason) : q.status === 'rejected' ? String(q.reason?.message ?? q.reason) : null);
  }, [key]);

  useEffect(() => {
    void refresh();
    if (!pollMs) return;
    const t = setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, pollMs);
    return () => clearInterval(t);
  }, [refresh, pollMs]);

  const addQuote = useCallback((q: PickQuote) => setQuotes((p) => ({ ...p, [q.pickId]: q })), []);
  return { rates, quotes, error, refresh, addQuote };
}
