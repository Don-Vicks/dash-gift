// Pure helpers for `pnpm proof` and `pnpm attack --brief`: no network, no imports, unit-tested in tests/scripts.

/** Widest line in the proof summary table and in `attack --brief`: readable at video font size. */
export const MAX_COLS = 60;

/** Cut a line to MAX_COLS characters, ending in "…" when cut. */
export function clip(s: string, max = MAX_COLS): string {
  return [...s].length <= max ? s : [...s].slice(0, max - 1).join('') + '…';
}

/** "✔ short-fill      Lighthouse 0x1771 revert, nothing moved" (60 columns or fewer). */
export function briefLine(name: string, mark: '✔' | '✘' | '–', text: string): string {
  return clip(`${mark} ${name.padEnd(14)}  ${text}`);
}

/** `--brief` text for a failed attack: its short reason if it gave one, else its full line without the name. */
export function briefFailText(name: string, line: string, why?: string): string {
  return `failed: ${why ?? (line.startsWith(`${name}: `) ? line.slice(name.length + 2) : line)}`;
}

/**
 * Where a proof run is saved: evidence/<UTC date>/proof.txt, or proof-<HHMMSS>Z.txt beside it when that date already
 * has one, so a rerun never overwrites committed evidence.
 */
export function proofFilePath(started: Date, exists: (file: string) => boolean): string {
  const iso = started.toISOString();
  const dir = `evidence/${iso.slice(0, 10)}`;
  const plain = `${dir}/proof.txt`;
  return exists(plain) ? `${dir}/proof-${iso.slice(11, 19).replace(/:/g, '')}Z.txt` : plain;
}

/**
 * Which RPC a run used, safe to commit: the hostname only, never the path or query (paid RPC URLs carry keys there).
 * No SOLANA_RPC_URL: the public RPCs with failover.
 */
export function rpcLabel(envUrl: string | undefined, publicRpcs: string[]): string {
  const host = (u: string) => { try { return new URL(u).hostname; } catch { return 'unparsable URL'; } };
  if (!envUrl) return `public RPC failover (${publicRpcs.map(host).join(', ')})`;
  return `${host(envUrl)} (SOLANA_RPC_URL, host only), then public failover`;
}

/**
 * Before proof.txt is written: anything that looks like a key, or the value of any env var named like a secret,
 * or a full SOLANA_RPC_URL with a path or query. Returns the reason (names only, never values), or null if clean.
 */
export function findSecretLeak(text: string, env: Record<string, string | undefined>): string | null {
  const lower = text.toLowerCase();
  for (const marker of ['api-key=', 'api_key=', '?key=', '&key=']) if (lower.includes(marker)) return `contains "${marker}"`;
  for (const [name, value] of Object.entries(env)) {
    if (!value || value.length < 8) continue;
    const secretName = /KEY|SECRET|TOKEN|PASSWORD|PRIVATE/i.test(name);
    let rpcWithPath = false;
    if (name === 'SOLANA_RPC_URL') {
      try { const u = new URL(value); rpcWithPath = u.pathname.length > 1 || u.search.length > 0; } catch { rpcWithPath = true; }
    }
    if ((secretName || rpcWithPath) && text.includes(value)) return `contains the value of ${name}`;
  }
  return null;
}

export type Status = 'PASS' | 'FAIL' | 'SKIP' | 'FAIL*';
export interface Row { label: string; status: Status; line: number }

/** PASS/FAIL/SKIP table, 60 columns or fewer; `line` is the line in proof.txt that holds the evidence. */
export function summaryTable(rows: Row[]): string[] {
  const out = [clip(`${'Check'.padEnd(34)}${'Result'.padEnd(8)}proof.txt`), '-'.repeat(51)];
  for (const r of rows) out.push(clip(`${clip(r.label, 33).padEnd(34)}${r.status.padEnd(8)}L${r.line}`));
  return out;
}

/** One line of `pnpm attack all` output → the attack name and its result, or null if the line isn't a result. */
export function parseAttackLine(line: string): { name: string; status: Status } | null {
  const m = /^([a-z0-9-]+): (.*)$/.exec(line.trim());
  // Other lines with a "name:" prefix (e.g. the harmless "bigint: Failed to load bindings" warning) carry no mark.
  if (!m || !/[✔✘]|^(skipped|error)\b/.test(m[2])) return null;
  const status: Status = m[2].includes('✘') ? 'FAIL' : /^skipped\b/.test(m[2]) ? 'SKIP' : m[2].includes('✔') ? 'PASS' : 'FAIL';
  return { name: m[1], status };
}

/** Remove terminal colour codes so proof.txt reads as plain text. */
export const stripAnsi = (s: string) => s.replace(/\u001b\[[0-9;]*[A-Za-z]/g, '');
