import { describe, expect, it } from 'vitest';
import { searchBanks } from '@/lib/client/banks';

const banks = [
  { code: '110005', name: '3Line Card Management Limited' }, { code: '000013', name: 'Guaranty Trust Bank' },
  { code: '100004', name: 'Opay' }, { code: '090999', name: 'Opayo Microfinance Bank' }, { code: '000004', name: 'United Bank for Africa' },
  { code: '090512', name: 'Bubayero Microfinance Bank' }, { code: '000014', name: 'Access Bank' }, { code: '100013', name: 'ACCESSMONEY' },
  { code: '000003', name: 'FIRST CITY MONUMENT BANK' }, { code: '000016', name: 'First Bank PLC' },
];
const names = (q: string) => searchBanks(banks, q).map((b) => b.name);

describe('bank search', () => {
  it('shows popular banks before anything is typed', () => {
    expect(names('').slice(0, 3)).toEqual(['Opay', 'Guaranty Trust Bank', 'Access Bank']);
  });
  it('finds banks by the short names people type', () => {
    expect(names('gtb')[0]).toBe('Guaranty Trust Bank');
    expect(names('UBA')[0]).toBe('United Bank for Africa');
    expect(names('fcmb')[0]).toBe('FIRST CITY MONUMENT BANK');
  });
  it('puts the popular bank ahead of look-alikes', () => {
    expect(names('op')[0]).toBe('Opay');
    expect(names('access')[0]).toBe('Access Bank');
    expect(names('first')[0]).toBe('First Bank PLC');
  });
});
