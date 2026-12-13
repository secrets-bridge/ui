/**
 * A section inside a page: an h2, a one-line description and the
 * section's actions on the right. The page keeps its one h1.
 */

import type { ReactNode } from 'react';

export function SectionHeader({
  id,
  title,
  description,
  actions,
}: {
  id: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 id={id} className="text-block-heading text-ink">
          {title}
        </h2>
        {description && <p className="mt-1 max-w-3xl text-caption text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
