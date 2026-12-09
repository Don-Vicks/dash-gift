import { describe, expect, it } from 'vitest';
import { crown, ding, fanfare, setSound, soundOn } from '@/lib/client/party-sound';

describe('party sound', () => {
  it('starts off', () => {
    expect(soundOn()).toBe(false);
  });

  it('cues do nothing and never throw without Web Audio (node, no window)', () => {
    expect(() => setSound(true)).not.toThrow();
    expect(soundOn()).toBe(true);
    expect(() => { ding(); crown(); fanfare(); }).not.toThrow();
    setSound(false);
    expect(soundOn()).toBe(false);
  });
});
