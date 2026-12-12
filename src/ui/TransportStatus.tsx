/**
 * The TLS an agent or a Gateway replica reported for its connection to
 * the control plane (skills#125, api#359): a status glyph plus the exact
 * word, and the TLS version and key-exchange group under it.
 *
 *   post-quantum hybrid group   ok      "Post-quantum"
 *   classical group             warn    "Classical"
 *   group not recognised        neutral "Unknown"
 *   never reported              muted   "Not reported"
 *
 * Self-reported by the client and display only.
 */

import type { TransportReport } from '../api/types';
import { ToneStatus } from './Status';

const POST_QUANTUM_GROUPS = new Set(['X25519MLKEM768', 'SecP256r1MLKEM768', 'SecP384r1MLKEM1024']);

export function transportWord(t?: TransportReport | null): string {
  if (!t) return 'Not reported';
  if (t.post_quantum || POST_QUANTUM_GROUPS.has(t.key_exchange)) return 'Post-quantum';
  if (t.key_exchange === 'unknown') return 'Unknown';
  return 'Classical';
}

export function TransportStatus({ transport, detail = true }: { transport?: TransportReport | null; detail?: boolean }) {
  if (!transport) return <span className="text-muted">Not reported</span>;
  const word = transportWord(transport);
  const tone = word === 'Post-quantum' ? 'ok' : word === 'Classical' ? 'warn' : 'neutral';
  const version = transport.tls_version === 'unknown' ? 'TLS unknown' : `TLS ${transport.tls_version}`;
  return (
    <span title={`${version} · ${transport.key_exchange}`}>
      <ToneStatus tone={tone}>{word}</ToneStatus>
      {detail && (
        <span className="block font-mono text-mono-small text-muted">
          {version} · {transport.key_exchange}
        </span>
      )}
    </span>
  );
}
