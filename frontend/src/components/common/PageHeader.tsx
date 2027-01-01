import type { ReactNode } from 'react';

type PageHeaderProps = {
  title: string;
  eyebrow?: string;
  description?: string;
  actions?: ReactNode;
};

export function PageHeader({ title, eyebrow, description, actions }: PageHeaderProps) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 font-ui">
      <div className="min-w-0 [overflow-wrap:anywhere]">
        {eyebrow && <p className="mb-2 text-ui-meta font-semibold uppercase tracking-wide text-ui-brand-strong">{eyebrow}</p>}
        <h1 className="text-ui-title-sm font-bold tracking-tight text-ui-ink sm:text-ui-title">{title}</h1>
        {description && <p className="mt-2 text-ui-body text-ui-muted">{description}</p>}
      </div>
      {actions && <div className="flex min-w-0 flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
