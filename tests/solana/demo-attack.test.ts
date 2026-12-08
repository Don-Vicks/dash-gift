import { describe, expect, it } from 'vitest';
import { demoAttackOpts, explorerInspectorUrl, lighthouseLine, SHORT_FILL_FLOOR_BUMP } from '@/lib/solana/demo-attack';

describe('demoAttackOpts', () => {
  it('no attack: no extra build options, demo or real', () => {
    expect(demoAttackOpts({})).toEqual({});
    expect(demoAttackOpts({ stand_in: true })).toEqual({});
    expect(demoAttackOpts({ stand_in: false, attack: null })).toEqual({});
  });

  it('short-fill on the demo path bumps the floor by a fixed 5%', () => {
    expect(demoAttackOpts({ stand_in: true, attack: 'short-fill' })).toEqual({ floorBump: 1.05 });
    expect(SHORT_FILL_FLOOR_BUMP).toBe(1.05);
  });

  it('refuses an attack on a real claim (stand_in missing, false or not exactly true)', () => {
    expect(() => demoAttackOpts({ attack: 'short-fill' })).toThrow(/stand_in/);
    expect(() => demoAttackOpts({ stand_in: false, attack: 'short-fill' })).toThrow(/stand_in/);
    expect(() => demoAttackOpts({ stand_in: 'true', attack: 'short-fill' })).toThrow(/stand_in/);
  });

  it('refuses unknown attacks and never takes a number from the client', () => {
    expect(() => demoAttackOpts({ stand_in: true, attack: 'rug-token' })).toThrow(/unknown attack/);
    expect(() => demoAttackOpts({ stand_in: true, attack: 2 })).toThrow(/unknown attack/);
  });
});

describe('lighthouseLine', () => {
  it('returns the last Lighthouse line, trimmed', () => {
    const logs = [
      'Program ComputeBudget111111111111111111111111111111 success',
      'Program L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95 invoke [1]',
      'Program log: Instruction: AssertTokenAccountDelta',
      'Program L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95 failed: custom program error: 0x1771 ',
    ];
    expect(lighthouseLine(logs)).toBe('Program L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95 failed: custom program error: 0x1771');
  });

  it('is undefined with no logs or no match', () => {
    expect(lighthouseLine(undefined)).toBeUndefined();
    expect(lighthouseLine(['Program log: hello'])).toBeUndefined();
  });
});

describe('explorerInspectorUrl', () => {
  it('points at the mainnet inspector with the message URL-encoded', () => {
    expect(explorerInspectorUrl('ab+/c=')).toBe('https://explorer.solana.com/tx/inspector?cluster=mainnet-beta&message=ab%2B%2Fc%3D');
  });
});
