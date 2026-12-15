import type { ReactNode } from "react";

export function PageHeader({ title, eyebrow, description, actions, className, as: Heading = "h1" }: {
  as?: "h1" | "h2";
  title: string;
  eyebrow?: string;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`page-heading${className ? ` ${className}` : ""}`}>
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <Heading>{title}<span className="accent">.</span></Heading>
        {description && <p>{description}</p>}
      </div>
      {actions}
    </div>
  );
}
