import { describe, expect, it } from 'vitest';
import { Keypair } from '@solana/web3.js';
import {
  IntegerOperator, assertAccountDeltaIx, assertTokenAmountIx, decodeLighthouseIx, memoryCloseIx, memoryPda, memoryWriteIx,
} from '@/lib/solana/lighthouse';

// Reference encoders copied from data/notes/dash-preflight/preflight.mjs (mainnet-verified 7 Dec 2026).
const leb = (n: number | bigint) => { const o: number[] = []; let v = BigInt(n); do { let b = Number(v & 0x7fn); v >>= 7n; if (v) b |= 0x80; o.push(b); } while (v); return o; };
const u16 = (n: number) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return [...b]; };
const u64 = (n: bigint) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(n); return [...b]; };
const i128 = (n: bigint) => { const b = Buffer.alloc(16); b.writeBigUInt64LE(n & 0xffffffffffffffffn, 0); b.writeBigInt64LE(n >> 64n, 8); return [...b]; };
const GTE = 4;

const payer = Keypair.generate().publicKey;
const ata = Keypair.generate().publicKey;
const [mem, bump] = memoryPda(payer);
const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');

describe('Lighthouse encoders (byte-exact vs preflight)', () => {
  it('memoryWrite AccountData(64, 8)', () => {
    const ix = memoryWriteIx({ payer, memory: mem, bump, source: ata, writeType: { kind: 'AccountData', offset: 64, length: 8 } });
    expect(hex(ix.data)).toBe(hex(Buffer.from([0, 0, bump, ...leb(0), 0, ...u16(64), ...u16(8)])));
    expect(ix.keys.map((k) => [k.isSigner, k.isWritable])).toEqual([[false, false], [false, false], [true, true], [false, true], [false, false]]);
  });

  it('assertAccountDelta Data U64 ≥ floor', () => {
    for (const floor of [5_330_208n, 1n, 2n ** 63n]) {
      const ix = assertAccountDeltaIx({ memory: mem, target: ata, assertion: { kind: 'DataU64', aOffset: 0, bOffset: 64, value: floor, op: IntegerOperator.GreaterThanOrEqual } });
      expect(hex(ix.data)).toBe(hex(Buffer.from([4, 0, 1, ...leb(0), ...leb(64), 6, ...i128(floor), GTE])));
    }
  });

  it('memoryClose', () => {
    expect(hex(memoryCloseIx({ payer, memory: mem, bump }).data)).toBe(hex(Buffer.from([1, 0, bump])));
  });

  it('assertTokenAccount Amount ≥ (absolute fallback)', () => {
    const ix = assertTokenAmountIx({ tokenAccount: ata, value: 5_330_208n, op: IntegerOperator.GreaterThanOrEqual });
    expect(hex(ix.data)).toBe(hex(Buffer.from([9, 0, 2, ...u64(5_330_208n), GTE])));
  });

  it('SOL pick: memoryWrite AccountInfoField(Lamports) and AccountInfo Lamports delta', () => {
    const w = memoryWriteIx({ payer, memory: mem, bump, source: ata, writeType: { kind: 'Lamports' } });
    expect([...w.data]).toEqual([0, 0, bump, 0, 1, 1]);
    const d = assertAccountDeltaIx({ memory: mem, target: ata, assertion: { kind: 'Lamports', aOffset: 0, value: 239_000_000n, op: IntegerOperator.GreaterThanOrEqual } });
    expect(hex(d.data)).toBe(hex(Buffer.from([4, 0, 0, 0, 0, ...i128(239_000_000n), GTE])));
  });

  it('decodes what it encodes', () => {
    const a = assertAccountDeltaIx({ memory: mem, target: ata, assertion: { kind: 'DataU64', aOffset: 0, bOffset: 64, value: 777n, op: IntegerOperator.GreaterThanOrEqual } });
    expect(decodeLighthouseIx(a.data)).toEqual({ ix: 'assertAccountDelta', logLevel: 0, assertion: { kind: 'DataU64', aOffset: 0, bOffset: 64, value: 777n, op: 4 } });
    const l = assertAccountDeltaIx({ memory: mem, target: ata, assertion: { kind: 'Lamports', aOffset: 0, value: 9n, op: IntegerOperator.GreaterThanOrEqual } });
    expect(decodeLighthouseIx(l.data)).toMatchObject({ ix: 'assertAccountDelta', assertion: { kind: 'Lamports', value: 9n } });
    expect(decodeLighthouseIx(assertTokenAmountIx({ tokenAccount: ata, value: 42n, op: IntegerOperator.GreaterThanOrEqual }).data)).toEqual({ ix: 'assertTokenAmount', logLevel: 0, value: 42n, op: 4 });
    expect(decodeLighthouseIx(memoryCloseIx({ payer, memory: mem, bump }).data)).toEqual({ ix: 'memoryClose', memoryId: 0, bump });
    expect(decodeLighthouseIx(memoryWriteIx({ payer, memory: mem, bump, source: ata, writeType: { kind: 'AccountData', offset: 64, length: 8 } }).data))
      .toEqual({ ix: 'memoryWrite', memoryId: 0, bump, writeOffset: 0n, writeType: { kind: 'AccountData', offset: 64, length: 8 } });
  });
});
