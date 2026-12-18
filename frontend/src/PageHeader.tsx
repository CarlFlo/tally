import type { ReactNode } from "react";

export function PageHeader({ title, leading, description, actions }: {
  title: string;
  leading?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="page-heading">
      {leading}
      <div>
        <h1>{title}<span className="accent">.</span></h1>
        {description && <p>{description}</p>}
      </div>
      {actions}
    </div>
  );
}
