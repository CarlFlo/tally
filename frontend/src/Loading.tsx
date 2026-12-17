import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import "./loading.css";

// Keep the same surface through the swap. Only a painted pending state
// transitions, so cached results and background refreshes stay at full opacity.
export function Handoff({ pending, label, className = "", children }: {
  pending: boolean;
  className?: string;
  label?: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className={"handoff " + className} aria-busy={pending}>
      {pending && <span className="loading-status" role="status">{label ?? t("common.loading")}</span>}
      {children}
    </div>
  );
}

export function PosterGridSkeleton({ library = false }: { library?: boolean }) {
  return (
    <div aria-hidden="true">
      {library && <div className="library-section-title"><span className="skeleton-line" /></div>}
      <div className={library ? "show-grid" : "discovery-grid"}>
        {Array.from({ length: library ? 10 : 8 }, (_, index) => (
          <div className="skeleton-card" key={index}>
            <div className={library ? "show-poster-wrap" : "discovery-poster-wrap"}>
              <div className="poster" />
            </div>
            <span className="skeleton-line" />
            <span className="skeleton-line" />
            {library && <div className="progress-track" />}
          </div>
        ))}
      </div>
    </div>
  );
}

export function ShowSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="show-detail-hero">
        <div className="poster" />
        <div className="skeleton-details">
          <span className="skeleton-line" />
          <span className="skeleton-line" />
          <span className="skeleton-line" />
          <span className="skeleton-line" />
        </div>
      </div>
      <div className="detail-progress panel"><span className="skeleton-line" /></div>
    </div>
  );
}

export function ReleaseSkeletons() {
  return (
    <div className="skeleton-releases" aria-hidden="true">
      {[0, 1, 2, 3].map(index => (
        <div key={index}>
          <div className="poster" />
          <span className="skeleton-line" />
          <span className="skeleton-line" />
        </div>
      ))}
    </div>
  );
}
