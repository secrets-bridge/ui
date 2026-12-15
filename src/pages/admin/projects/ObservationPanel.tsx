/**
 * A project's Argo CD observation (Projects → a project → Observation
 * tab, ui#209): its bindings, and binding another target with the
 * project already chosen. The api's rules are the ones of /gateways: a
 * team-scoped gateway.bind holder binds discovered targets into
 * non-production environments only.
 *
 * An environment's bindings start no observation until its observation
 * source is the Gateway (Environments tab), so the panel says which
 * environments with bindings have it off.
 */

import { useState } from 'react';

import { ApiError } from '../../../api/client';
import { type CatalogItem, useGatewayCatalog, useObservationSource, useTeamBindings } from '../../../api/gateways';
import { useEnvironmentsForProject } from '../../../api/tenancy';
import type { Environment, Project } from '../../../api/types';
import { useAuth } from '../../../auth/AuthContext';
import { useDebounced } from '../../../lib/useDebounced';
import { Banner } from '../../../ui/Banner';
import { Button } from '../../../ui/Button';
import { Drawer } from '../../../ui/Drawer';
import { EmptyState } from '../../../ui/EmptyState';
import { Field, Input } from '../../../ui/Field';
import { BindingsTab } from '../../gateways/BindingsTab';
import { TargetIdentity } from '../../gateways/TargetIdentity';
import { BindingDrawer } from '../gateways/BindingDrawer';

// The api's own pattern, for feedback before it answers 400.
const Q_RE = /^[a-z0-9.-]{1,63}$/;

export function ObservationPanel({ project }: { project: Project }) {
  const { hasPermission, hasGlobalPermission } = useAuth();
  const canBind = hasPermission('gateway.bind');
  // Reading an environment's observation source needs global gateway.list.
  const canReadSource = hasGlobalPermission('gateway.list');
  const bindings = useTeamBindings({ project_id: project.id });
  const envs = useEnvironmentsForProject(project.id);
  const [picking, setPicking] = useState(false);
  const [target, setTarget] = useState<CatalogItem | null>(null);

  const boundEnvs = new Set((bindings.data?.pages ?? []).flatMap((p) => p.items ?? []).map((b) => b.environment_id));

  return (
    <section aria-labelledby="observation-heading">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 id="observation-heading" className="text-block-heading text-ink">
            Observation
          </h2>
          <p className="mt-0.5 text-caption text-muted">
            The Argo CD applications a Gateway checks after a secret in this project changes. The result shows on the request.
          </p>
        </div>
        {canBind && (
          <Button variant="primary" onClick={() => setPicking(true)}>
            Bind target
          </Button>
        )}
      </div>

      {canReadSource && (envs.data ?? []).filter((e) => boundEnvs.has(e.id)).map((e) => <ObservationOff key={e.id} env={e} />)}

      <BindingsTab projects={[project]} projectId={project.id} />

      {picking && (
        <TargetPicker
          project={project}
          onClose={() => setPicking(false)}
          onPick={(t) => {
            setPicking(false);
            setTarget(t);
          }}
        />
      )}
      {target && <BindingDrawer source={{ kind: 'catalog', item: target, projectId: project.id }} onClose={() => setTarget(null)} />}
    </section>
  );
}

function ObservationOff({ env }: { env: Environment }) {
  const source = useObservationSource(env.id);
  if (source.data !== 'none') return null;
  return (
    <Banner tone="note" title={`Observation is off in ${env.name}.`} className="mb-3">
      Its bindings do nothing until you set Observation to Gateway for {env.name} on the Environments tab.
    </Banner>
  );
}

function TargetPicker({ project, onPick, onClose }: { project: Project; onPick: (t: CatalogItem) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const qErr = q && !Q_RE.test(q) ? 'Lowercase letters, digits, dots and hyphens only.' : undefined;
  const typed = useDebounced(qErr ? '' : q);
  const catalog = useGatewayCatalog({ project_id: project.id, status: 'present', q: typed || undefined });
  const items = (catalog.data?.pages ?? []).flatMap((p) => p.items ?? []);

  return (
    <Drawer
      title="Choose a target"
      subtitle={`Argo CD applications ${project.name} can bind`}
      onClose={onClose}
      footer={
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field id="op-q" label="Name contains" error={qErr}>
          {(p) => <Input {...p} value={q} onChange={(e) => setQ(e.target.value.trim())} className="font-mono" autoComplete="off" spellCheck={false} data-autofocus />}
        </Field>
        {catalog.isError && (
          <Banner tone="error" title="Couldn't load the targets.">
            {catalog.error instanceof ApiError ? `${catalog.error.status}: ${catalog.error.message}` : 'Network error.'}
          </Banner>
        )}
        {catalog.isLoading && <p className="text-muted">Loading targets…</p>}
        {catalog.isSuccess && items.length === 0 && (
          <EmptyState title={typed ? 'No targets match.' : 'No targets to bind.'}>
            A target appears here once a Gateway reports it and its AppProject maps to this project's team or a team above it.
          </EmptyState>
        )}
        {items.length > 0 && (
          <ul className="m-0 flex list-none flex-col divide-y divide-rule p-0">
            {items.map((t) => (
              <li key={`${t.connector_uuid}/${t.target_id}`} className="flex items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <TargetIdentity targetId={t.target_id} name={t.name} appProject={t.app_project} namespace={t.namespace} isStatic={t.source === 'static'} />
                  <p className="mt-0.5 text-caption text-muted">
                    Connector {t.connector_id}
                    {t.binding_count > 0 ? ' · already bound' : ''}
                  </p>
                </div>
                <Button variant="secondary" size="sm" onClick={() => onPick(t)} aria-label={`Choose ${t.name || t.target_id}`}>
                  Choose
                </Button>
              </li>
            ))}
          </ul>
        )}
        {catalog.hasNextPage && (
          <div>
            <Button variant="secondary" onClick={() => void catalog.fetchNextPage()} disabled={catalog.isFetchingNextPage} aria-busy={catalog.isFetchingNextPage}>
              {catalog.isFetchingNextPage ? 'Loading…' : 'Load more'}
            </Button>
          </div>
        )}
      </div>
    </Drawer>
  );
}
