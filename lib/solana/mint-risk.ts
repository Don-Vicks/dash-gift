// Token-2022 powers a coin's maker can keep after it lands in the receiver's hands. Read from the mint account itself
// (one getAccountInfo), so the badge doesn't rely on anyone's summary. Classic SPL mints have none of these.
//   PERMANENT_DELEGATE  someone can move or burn it out of any wallet
//   TRANSFER_HOOK       the maker's own program runs on every transfer and can block it (only when a program is set)
//   PAUSABLE            the maker can stop all transfers
//   TRANSFER_FEE        a cut is taken on every transfer (only when the fee is above 0)
//   NON_TRANSFERABLE    it can never be sent on or sold
//   DEFAULT_FROZEN      new holders start frozen until the maker thaws them
import { PublicKey, type AccountInfo, type Connection } from '@solana/web3.js';
import {
  AccountState, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID, getDefaultAccountState, getNonTransferable, getPausableConfig,
  getPermanentDelegate, getTransferFeeConfig, getTransferHook, unpackMint,
} from '@solana/spl-token';

export type MintRiskCode = 'PERMANENT_DELEGATE' | 'TRANSFER_HOOK' | 'PAUSABLE' | 'TRANSFER_FEE' | 'NON_TRANSFERABLE' | 'DEFAULT_FROZEN';
export interface MintRisk { decimals: number; tokenProgram: 'spl' | 'token-2022'; codes: MintRiskCode[] }

const isSet = (k: PublicKey | null | undefined) => Boolean(k && !k.equals(PublicKey.default));

export function mintRiskFromAccount(mint: PublicKey, info: AccountInfo<Buffer>): MintRisk {
  const t22 = info.owner.equals(TOKEN_2022_PROGRAM_ID);
  if (!t22 && !info.owner.equals(TOKEN_PROGRAM_ID)) throw new Error(`${mint.toBase58()} is not a token mint`);
  const m = unpackMint(mint, info, t22 ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID);
  if (!t22) return { decimals: m.decimals, tokenProgram: 'spl', codes: [] };

  const codes: MintRiskCode[] = [];
  if (isSet(getPermanentDelegate(m)?.delegate)) codes.push('PERMANENT_DELEGATE');
  if (isSet(getTransferHook(m)?.programId)) codes.push('TRANSFER_HOOK');
  if (getPausableConfig(m)) codes.push('PAUSABLE');
  const fee = getTransferFeeConfig(m);
  if (fee && (fee.olderTransferFee.transferFeeBasisPoints > 0 || fee.newerTransferFee.transferFeeBasisPoints > 0)) codes.push('TRANSFER_FEE');
  if (getNonTransferable(m)) codes.push('NON_TRANSFERABLE');
  if (getDefaultAccountState(m)?.state === AccountState.Frozen) codes.push('DEFAULT_FROZEN');
  return { decimals: m.decimals, tokenProgram: 'token-2022', codes };
}

export async function readMintRisk(conn: Connection, mint: string): Promise<MintRisk> {
  const pk = new PublicKey(mint);
  const info = await conn.getAccountInfo(pk);
  if (!info) throw new Error(`mint ${mint} not found`);
  return mintRiskFromAccount(pk, info);
}
