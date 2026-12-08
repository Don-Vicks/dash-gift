// Bank search for the cash-out picker. Paj lists 700+ banks and wallets, so popular ones come first and the short
// names people actually type (GTB, UBA, FCMB) find the right bank. Codes are Paj's (NIBSS) codes, checked 8 Dec 2026.
export interface Bank { code: string; name: string }

/** Most-used banks and wallets in Nigeria, in the order shown before anything is typed. */
export const POPULAR_CODES = [
  '100004', // Opay
  '090405', // Moniepoint
  '100033', // PalmPay
  '000013', // Guaranty Trust Bank
  '000014', // Access Bank
  '000015', // Zenith
  '000016', // First Bank
  '000004', // UBA
  '090267', // Kuda
  '000003', // FCMB
  '000007', // Fidelity
  '000012', // Stanbic IBTC
  '000001', // Sterling
  '000017', // Wema
  '000018', // Union Bank
  '000010', // Ecobank
  '000023', // Providus
  '000008', // Polaris
  '000002', // Keystone
];

const ALIASES: Record<string, string> = {
  gtb: '000013', gtbank: '000013', gtco: '000013', guaranty: '000013',
  uba: '000004', fcmb: '000003', fbn: '000016', firstbank: '000016',
  stanbic: '000012', ibtc: '000012', eco: '000010', zenith: '000015',
  opay: '100004', palmpay: '100033', moniepoint: '090405', kuda: '090267',
};

const rank = (code: string) => { const i = POPULAR_CODES.indexOf(code); return i < 0 ? 999 : i; };

export function searchBanks(banks: Bank[], query: string, limit = 6): Bank[] {
  const q = query.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!q) return POPULAR_CODES.map((c) => banks.find((b) => b.code === c)).filter((b): b is Bank => !!b).slice(0, limit);
  const squashed = q.replace(/[^a-z0-9]/g, '');
  const aliasCodes = new Set(Object.entries(ALIASES).filter(([a]) => squashed.length >= 2 && a.startsWith(squashed)).map(([, c]) => c));
  const hits = banks.filter((b) => aliasCodes.has(b.code) || b.name.toLowerCase().includes(q));
  const score = (b: Bank) => {
    const n = b.name.toLowerCase();
    return (aliasCodes.has(b.code) ? 0 : 10_000) + rank(b.code) * 10 + (n.startsWith(q) ? 0 : 5);
  };
  return hits.sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name)).slice(0, limit);
}
