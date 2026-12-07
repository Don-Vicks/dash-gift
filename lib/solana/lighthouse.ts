// Hand-built Lighthouse instructions (program L2TExM…, upgrade authority None). Ported from the mainnet-verified
// preflight.mjs; variant indices from Jac0xb/lighthouse clients/kit-js/src/generated.
import { PublicKey, SystemProgram, TransactionInstruction } from '@solana/web3.js';
import { LIGHTHOUSE_PROGRAM } from './constants';

export const LH_PROGRAM_ID = new PublicKey(LIGHTHOUSE_PROGRAM);

export const LH_IX = { memoryWrite: 0, memoryClose: 1, assertAccountDelta: 4, assertTokenAccount: 9 } as const;
export enum IntegerOperator { Equal = 0, NotEqual = 1, GreaterThan = 2, LessThan = 3, GreaterThanOrEqual = 4, LessThanOrEqual = 5 }
/** WriteType variants. */
const WRITE = { AccountData: 0, AccountInfoField: 1 } as const;
/** AccountInfoField enum. */
const INFO_FIELD = { Lamports: 1 } as const;
/** AccountDeltaAssertion variants. */
const DELTA = { AccountInfo: 0, Data: 1 } as const;
/** AccountInfoDeltaAssertion variant: Lamports = 0. DataValueDeltaAssertion variant: U64 = 6. */
const INFO_DELTA_LAMPORTS = 0;
const DATA_DELTA_U64 = 6;
/** TokenAccountAssertion variant: Amount = 2. */
const TOKEN_AMOUNT = 2;
const LOG_SILENT = 0;

// ---- byte helpers ----
export function compactU64(n: number | bigint): number[] {
  const out: number[] = [];
  let v = BigInt(n);
  do {
    let b = Number(v & 0x7fn);
    v >>= 7n;
    if (v) b |= 0x80;
    out.push(b);
  } while (v);
  return out;
}
function readCompactU64(d: Uint8Array, o: number): [bigint, number] {
  let v = 0n, shift = 0n, i = o;
  for (;;) {
    const b = d[i++];
    v |= BigInt(b & 0x7f) << shift;
    if (!(b & 0x80)) break;
    shift += 7n;
  }
  return [v, i];
}
const u16 = (n: number) => [n & 0xff, (n >> 8) & 0xff];
function u64le(n: bigint): number[] {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, BigInt.asUintN(64, n), true);
  return [...b];
}
function i128le(n: bigint): number[] {
  const b = new Uint8Array(16);
  const dv = new DataView(b.buffer);
  dv.setBigUint64(0, BigInt.asUintN(64, n), true);
  dv.setBigInt64(8, n >> 64n, true);
  return [...b];
}
const readU64 = (d: Uint8Array, o: number) => new DataView(d.buffer, d.byteOffset).getBigUint64(o, true);
const readI128 = (d: Uint8Array, o: number) => {
  const dv = new DataView(d.buffer, d.byteOffset);
  return (dv.getBigInt64(o + 8, true) << 64n) | dv.getBigUint64(o, true);
};

// ---- builders ----
export function memoryPda(payer: PublicKey, memoryId = 0): [PublicKey, number] {
  return PublicKey.findProgramAddressSync([Buffer.from('memory'), payer.toBuffer(), Buffer.from([memoryId])], LH_PROGRAM_ID);
}

export type WriteType =
  | { kind: 'AccountData'; offset: number; length: number }
  | { kind: 'Lamports' };

export function memoryWriteIx(a: {
  payer: PublicKey; memory: PublicKey; bump: number; source: PublicKey; writeType: WriteType; memoryId?: number; writeOffset?: number;
}): TransactionInstruction {
  const wt = a.writeType.kind === 'AccountData'
    ? [WRITE.AccountData, ...u16(a.writeType.offset), ...u16(a.writeType.length)]
    : [WRITE.AccountInfoField, INFO_FIELD.Lamports];
  return new TransactionInstruction({
    programId: LH_PROGRAM_ID,
    keys: [
      { pubkey: LH_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: a.payer, isSigner: true, isWritable: true },
      { pubkey: a.memory, isSigner: false, isWritable: true },
      { pubkey: a.source, isSigner: false, isWritable: false },
    ],
    data: Buffer.from([LH_IX.memoryWrite, a.memoryId ?? 0, a.bump, ...compactU64(a.writeOffset ?? 0), ...wt]),
  });
}

export function memoryCloseIx(a: { payer: PublicKey; memory: PublicKey; bump: number; memoryId?: number }): TransactionInstruction {
  return new TransactionInstruction({
    programId: LH_PROGRAM_ID,
    keys: [
      { pubkey: LH_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: a.payer, isSigner: true, isWritable: true },
      { pubkey: a.memory, isSigner: false, isWritable: true },
    ],
    data: Buffer.from([LH_IX.memoryClose, a.memoryId ?? 0, a.bump]),
  });
}

export type DeltaAssertion =
  /** (u64 at target data[bOffset]) − (u64 at memory[aOffset]) op value */
  | { kind: 'DataU64'; aOffset: number; bOffset: number; value: bigint; op: IntegerOperator }
  /** target.lamports − (u64 at memory[aOffset]) op value */
  | { kind: 'Lamports'; aOffset: number; value: bigint; op: IntegerOperator };

export function assertAccountDeltaIx(a: { memory: PublicKey; target: PublicKey; assertion: DeltaAssertion }): TransactionInstruction {
  const s = a.assertion;
  const body = s.kind === 'DataU64'
    ? [DELTA.Data, ...compactU64(s.aOffset), ...compactU64(s.bOffset), DATA_DELTA_U64, ...i128le(s.value), s.op]
    : [DELTA.AccountInfo, ...compactU64(s.aOffset), INFO_DELTA_LAMPORTS, ...i128le(s.value), s.op];
  return new TransactionInstruction({
    programId: LH_PROGRAM_ID,
    keys: [
      { pubkey: a.memory, isSigner: false, isWritable: false },
      { pubkey: a.target, isSigner: false, isWritable: false },
    ],
    data: Buffer.from([LH_IX.assertAccountDelta, LOG_SILENT, ...body]),
  });
}

/** Absolute fallback: token account amount op value. */
export function assertTokenAmountIx(a: { tokenAccount: PublicKey; value: bigint; op: IntegerOperator }): TransactionInstruction {
  return new TransactionInstruction({
    programId: LH_PROGRAM_ID,
    keys: [{ pubkey: a.tokenAccount, isSigner: false, isWritable: false }],
    data: Buffer.from([LH_IX.assertTokenAccount, LOG_SILENT, TOKEN_AMOUNT, ...u64le(a.value), a.op]),
  });
}

// ---- decoder (used by verify-claim) ----
export type DecodedLighthouseIx =
  | { ix: 'memoryWrite'; memoryId: number; bump: number; writeOffset: bigint; writeType: WriteType }
  | { ix: 'memoryClose'; memoryId: number; bump: number }
  | { ix: 'assertAccountDelta'; logLevel: number; assertion: DeltaAssertion }
  | { ix: 'assertTokenAmount'; logLevel: number; value: bigint; op: IntegerOperator }
  | { ix: 'unknown'; discriminator: number };

export function decodeLighthouseIx(data: Uint8Array): DecodedLighthouseIx {
  const d = data;
  switch (d[0]) {
    case LH_IX.memoryWrite: {
      const [writeOffset, o] = readCompactU64(d, 3);
      const writeType: WriteType = d[o] === WRITE.AccountData
        ? { kind: 'AccountData', offset: d[o + 1] | (d[o + 2] << 8), length: d[o + 3] | (d[o + 4] << 8) }
        : { kind: 'Lamports' };
      if (d[o] !== WRITE.AccountData && !(d[o] === WRITE.AccountInfoField && d[o + 1] === INFO_FIELD.Lamports)) {
        return { ix: 'unknown', discriminator: d[0] };
      }
      return { ix: 'memoryWrite', memoryId: d[1], bump: d[2], writeOffset, writeType };
    }
    case LH_IX.memoryClose:
      return { ix: 'memoryClose', memoryId: d[1], bump: d[2] };
    case LH_IX.assertAccountDelta: {
      const logLevel = d[1];
      if (d[2] === DELTA.Data) {
        const [aOffset, o1] = readCompactU64(d, 3);
        const [bOffset, o2] = readCompactU64(d, o1);
        if (d[o2] !== DATA_DELTA_U64) return { ix: 'unknown', discriminator: d[0] };
        return { ix: 'assertAccountDelta', logLevel, assertion: { kind: 'DataU64', aOffset: Number(aOffset), bOffset: Number(bOffset), value: readI128(d, o2 + 1), op: d[o2 + 17] } };
      }
      if (d[2] === DELTA.AccountInfo) {
        const [aOffset, o1] = readCompactU64(d, 3);
        if (d[o1] !== INFO_DELTA_LAMPORTS) return { ix: 'unknown', discriminator: d[0] };
        return { ix: 'assertAccountDelta', logLevel, assertion: { kind: 'Lamports', aOffset: Number(aOffset), value: readI128(d, o1 + 1), op: d[o1 + 17] } };
      }
      return { ix: 'unknown', discriminator: d[0] };
    }
    case LH_IX.assertTokenAccount:
      if (d[2] !== TOKEN_AMOUNT) return { ix: 'unknown', discriminator: d[0] };
      return { ix: 'assertTokenAmount', logLevel: d[1], value: readU64(d, 3), op: d[11] };
    default:
      return { ix: 'unknown', discriminator: d[0] };
  }
}
