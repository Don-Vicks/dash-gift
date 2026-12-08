// Where money may go. A claim or a kept-link send creates the receiver's token account for the coin (owner off the
// curve allowed, so smart wallets such as Squads vaults work). If the pasted address is itself a token account (an
// exchange's USDC account instead of its wallet address) or a program, that new account belongs to an address nobody
// can sign for, the Lighthouse check still passes, and the money is stuck for good. So refuse those before building.
// Checked by owner, not by isOnCurve: a token account made from a normal keypair is on the curve too.
import type { AccountInfo, Connection, PublicKey } from '@solana/web3.js';
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from '@solana/spl-token';
import { ClaimError } from './claim';

export const BAD_ADDRESS_TEXT =
  "That address can't take your gift. In your app, tap Receive, choose USDC on Solana, and copy the address again.";

/** Pure: true when sending to this account would strand the money (a token account or mint, or a program). */
export function isBadDestination(info: Pick<AccountInfo<unknown>, 'owner' | 'executable'> | null): boolean {
  if (!info) return false; // a new wallet that has never held anything
  if (info.executable) return true;
  return info.owner.equals(TOKEN_PROGRAM_ID) || info.owner.equals(TOKEN_2022_PROGRAM_ID);
}

/** Reads the destination once; throws BAD_ADDRESS if money sent there would be stuck. Returns the account for reuse. */
export async function assertWalletAddress(conn: Connection, to: PublicKey): Promise<AccountInfo<Buffer> | null> {
  const info = await conn.getAccountInfo(to);
  if (isBadDestination(info)) throw new ClaimError('BAD_ADDRESS', BAD_ADDRESS_TEXT);
  return info;
}
