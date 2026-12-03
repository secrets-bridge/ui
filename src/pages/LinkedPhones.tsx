/**
 * Linked phones (api#353): link the mobile app by scanning a code, and
 * remove a phone. Shown on the Second factor page.
 *
 * The flow in the drawer:
 *   1. a QR code (and the same code as text) for the app to scan;
 *   2. once a phone scans it, its name and a 4-digit match code: the
 *      person links it only if the phone shows the same digits;
 *   3. the phone collects its session and appears in the list.
 */

import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { useQueryClient } from '@tanstack/react-query';

import { ApiError } from '../api/client';
import {
  devicesKey,
  pairingLink,
  type LinkedDevice,
  useCancelPairing,
  useConfirmPairing,
  useLinkedDevices,
  usePairing,
  useRemoveDevice,
  useStartPairing,
} from '../api/devices';
import { Banner } from '../ui/Banner';
import { Button } from '../ui/Button';
import { ConfirmModal } from '../ui/ConfirmModal';
import { DataTable, type Column } from '../ui/DataTable';
import { Drawer } from '../ui/Drawer';
import { formatExact } from '../lib/time';

export function LinkedPhones() {
  const list = useLinkedDevices();
  const devices = list.data ?? [];
  const [linking, setLinking] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<LinkedDevice | null>(null);
  const remove = useRemoveDevice();

  const columns: Column<LinkedDevice>[] = [
    { key: 'name', header: 'Phone', render: (d) => <span className="text-ink">{d.name}</span> },
    { key: 'platform', header: 'Platform', render: (d) => (d.platform === 'ios' ? 'iOS' : 'Android') },
    { key: 'linked', header: 'Linked', render: (d) => <span className="whitespace-nowrap text-muted">{formatExact(d.linked_at)}</span> },
    { key: 'ends', header: 'Signed in until', render: (d) => <span className="whitespace-nowrap text-muted">{formatExact(d.expires_at)}</span> },
    {
      key: 'act',
      header: 'Action',
      hiddenHeader: true,
      align: 'right',
      render: (d) => (
        <Button variant="danger" size="sm" onClick={() => setRemoveTarget(d)}>
          Remove…<span className="sr-only"> {d.name}</span>
        </Button>
      ),
    },
  ];

  return (
    <section className="mt-10" aria-labelledby="linked-phones">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="linked-phones" className="text-block-heading text-ink">
            Linked phones
          </h2>
          <p className="text-muted">Sign in to the Secrets Bridge app by scanning a code. No password on the phone.</p>
        </div>
        <Button variant="secondary" onClick={() => setLinking(true)}>
          Link a phone…
        </Button>
      </div>

      {list.isError && (
        <Banner tone="error" title="Couldn't load your phones.">
          {errText(list.error)}
        </Banner>
      )}
      {list.data && devices.length === 0 && <p className="text-muted">No phones linked.</p>}
      {devices.length > 0 && (
        <DataTable label="Linked phones" columns={columns} rows={devices} rowKey={(d) => d.id} minWidth={560} />
      )}

      {linking && <LinkPhoneDrawer onClose={() => setLinking(false)} />}

      {removeTarget && (
        <ConfirmModal
          title={`Remove “${removeTarget.name}”?`}
          body="The app on that phone is signed out at once. Your other sessions stay signed in."
          confirmText="Remove"
          danger
          loading={remove.isPending}
          error={remove.error}
          onCancel={() => {
            setRemoveTarget(null);
            remove.reset();
          }}
          onConfirm={async () => {
            await remove.mutateAsync(removeTarget.id);
            setRemoveTarget(null);
          }}
        />
      )}
    </section>
  );
}

function LinkPhoneDrawer({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const start = useStartPairing();
  const confirm = useConfirmPairing();
  const cancel = useCancelPairing();
  const started = start.data;
  const pairing = usePairing(started?.pairing_id);
  const p = pairing.data;
  const done = p?.status === 'delivered';
  const startedOnce = useRef(false);

  const begin = () => {
    confirm.reset();
    start.reset();
    start.mutate();
  };

  useEffect(() => {
    if (startedOnce.current) return;
    startedOnce.current = true;
    start.mutate();
    // Start once when the drawer opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (done) void qc.invalidateQueries({ queryKey: devicesKey.list });
  }, [done, qc]);

  const close = () => {
    if (started && !done && !p?.expired) cancel.mutate(started.pairing_id);
    start.reset();
    onClose();
  };

  const expired = p?.expired === true;

  let footer = (
    <Button variant="secondary" onClick={close}>
      Cancel
    </Button>
  );
  if (done) {
    footer = (
      <Button variant="primary" onClick={close}>
        Done
      </Button>
    );
  } else if (expired) {
    footer = (
      <>
        <Button variant="secondary" onClick={close}>
          Cancel
        </Button>
        <Button variant="primary" onClick={begin}>
          Start again
        </Button>
      </>
    );
  } else if (p?.status === 'claimed') {
    footer = (
      <>
        <Button variant="secondary" onClick={close} disabled={confirm.isPending}>
          It doesn't match
        </Button>
        <Button
          variant="primary"
          onClick={() => started && confirm.mutate(started.pairing_id)}
          disabled={confirm.isPending}
          aria-busy={confirm.isPending}
        >
          {confirm.isPending ? 'Linking…' : 'Link this phone'}
        </Button>
      </>
    );
  }

  return (
    <Drawer title="Link a phone" subtitle="Open the Secrets Bridge app and choose Scan to sign in." onClose={close} footer={footer}>
      {start.isPending && <p className="text-muted">Preparing a code…</p>}
      {start.isError && (
        <Banner tone="error" title={publicUrlMissing(start.error) ? "This install's public address isn't set." : "Couldn't start linking."}>
          {publicUrlMissing(start.error)
            ? 'An admin sets it under Platform settings. The phone needs it to reach the server.'
            : errText(start.error)}
        </Banner>
      )}

      {started && !expired && (!p || p.status === 'pending') && (
        <div className="flex flex-col gap-5">
          <div className="flex flex-col items-center gap-4 rounded-xl border border-border px-5 py-5">
            <div className="rounded-md bg-white p-3">
              <QRCodeSVG value={pairingLink(started)} size={208} level="M" marginSize={0} />
            </div>
            <p className="text-caption text-muted">The code works once, for 2 minutes.</p>
          </div>
          <details className="text-caption text-muted">
            <summary className="cursor-pointer hover:text-ink">Can't scan? Type this in the app instead</summary>
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
              <dt>Server</dt>
              <dd className="break-all font-mono text-mono text-ink">{started.server_url}</dd>
              <dt>Code</dt>
              <dd className="select-all font-mono text-mono tracking-[0.2em] text-ink">{started.code}</dd>
            </dl>
          </details>
        </div>
      )}

      {p?.status === 'claimed' && !expired && (
        <div className="flex flex-col gap-4">
          <p className="text-ink">
            <span className="font-semibold">{p.device_name}</span> ({p.platform === 'ios' ? 'iOS' : 'Android'}) scanned the
            code.
          </p>
          <div className="rounded-xl border border-border px-5 py-5 text-center">
            <p className="mb-2 text-caption text-muted">Does your phone show this number?</p>
            <p className="font-mono text-[2.5rem] leading-none tracking-[0.3em] text-ink" aria-live="polite">
              {p.match_code}
            </p>
          </div>
          <p className="text-caption text-muted">
            Link it only if the numbers match. If they don't, someone else scanned your code: choose It doesn't match.
          </p>
          {confirm.isError && (
            <Banner tone="error" title="Couldn't link the phone.">
              {errText(confirm.error)}
            </Banner>
          )}
        </div>
      )}

      {p?.status === 'confirmed' && !expired && <p className="text-muted">Linked. Waiting for the phone to finish signing in…</p>}

      {done && (
        <Banner title={`${p?.device_name ?? 'The phone'} is linked.`}>
          It stays signed in for 30 days, or until you remove it below.
        </Banner>
      )}

      {expired && (
        <Banner tone="error" title="The code expired.">
          Start again to get a new one.
        </Banner>
      )}
    </Drawer>
  );
}

function publicUrlMissing(e: unknown): boolean {
  return e instanceof ApiError && e.status === 409;
}

function errText(e: unknown): string {
  if (e instanceof ApiError) return `${e.status}: ${e.message}`;
  if (e instanceof Error) return e.message;
  return String(e);
}
