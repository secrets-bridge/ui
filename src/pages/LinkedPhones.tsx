/**
 * Linked phones (api#353): link the mobile app by scanning a code, and
 * remove a phone. A section of the profile's Security tab.
 *
 * The flow in the drawer:
 *   1. a QR code (and the same code as text) for the app to scan;
 *   2. once a phone scans it, its name and a 4-digit match code: the
 *      person links it only if the phone shows the same digits;
 *   3. the phone collects its session and appears in the list.
 */

import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { useQueryClient } from '@tanstack/react-query';

import { ApiError } from '../api/client';
import {
  devicesKey,
  pairingLink,
  type LinkedDevice,
  type PairingStart,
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
import { EmptyState } from '../ui/EmptyState';
import { SectionHeader } from '../ui/SectionHeader';
import { formatExact } from '../lib/time';

export function LinkedPhones() {
  const list = useLinkedDevices();
  const devices = list.data ?? [];
  const [removeTarget, setRemoveTarget] = useState<LinkedDevice | null>(null);
  const remove = useRemoveDevice();
  // Started from the page, not inside the drawer: when the account has
  // no factor or a stale one, the step-up prompt opens over the page.
  const start = useStartPairing();
  const begin = () => {
    start.reset();
    start.mutate();
  };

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
    <section aria-labelledby="linked-phones" className="mt-10">
      <SectionHeader
        id="linked-phones"
        title="Linked phones"
        description="Approve and reject from the Secrets Bridge app. It never shows, stores or copies a secret value."
        actions={
          <Button variant="secondary" onClick={begin} disabled={start.isPending} aria-busy={start.isPending}>
            {start.isPending ? 'Preparing…' : 'Link a phone…'}
          </Button>
        }
      />
        {start.isError && (
          <Banner
            tone="error"
            className="mb-4"
            title={publicUrlMissing(start.error) ? "This install's public address isn't set." : "Couldn't start linking."}
          >
            {publicUrlMissing(start.error)
              ? 'An admin sets it under Platform settings. The phone needs it to reach the server.'
              : errText(start.error)}
          </Banner>
        )}
        {list.isError && (
          <Banner tone="error" title="Couldn't load your phones.">
            {errText(list.error)}
          </Banner>
        )}
        {list.data && devices.length === 0 && (
          <EmptyState title="No phones linked">
            Click Link a phone, then scan the code with the app. Signing out on the phone, or removing it here, ends its
            session.
          </EmptyState>
        )}
        {devices.length > 0 && (
          <DataTable label="Linked phones" columns={columns} rows={devices} rowKey={(d) => d.id} minWidth={560} />
        )}

        {start.data && (
          <LinkPhoneDrawer
            started={start.data}
            onRestart={begin}
            onClose={() => start.reset()}
          />
        )}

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

function LinkPhoneDrawer({
  started,
  onRestart,
  onClose,
}: {
  started: PairingStart;
  onRestart: () => void;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const confirm = useConfirmPairing();
  const cancel = useCancelPairing();
  const pairing = usePairing(started.pairing_id);
  const p = pairing.data;
  const done = p?.status === 'delivered';

  useEffect(() => {
    if (done) void qc.invalidateQueries({ queryKey: devicesKey.list });
  }, [done, qc]);

  const close = () => {
    if (!done && !p?.expired) cancel.mutate(started.pairing_id);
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
        <Button variant="primary" onClick={onRestart}>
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
          onClick={() => confirm.mutate(started.pairing_id)}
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
      {!expired && (!p || p.status === 'pending') && (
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
