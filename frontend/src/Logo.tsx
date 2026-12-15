import { useActiveSeasonalEffect } from "./seasonalEffects";

export function Logo() {
  const seasonalEffect = useActiveSeasonalEffect();

  return (
    <div className={seasonalEffect ? `logo logo--${seasonalEffect.id}` : "logo"}>
      <span className="logo-mark-wrap">
        <span className="logo-mark">
          <i />
          <i />
          <i />
          <b />
        </span>
        {seasonalEffect && (
          <svg
            className="seasonal-logo-overlay"
            viewBox="-16 -26 156 82"
            data-seasonal-effect={seasonalEffect.id}
            aria-hidden="true"
            focusable="false"
          >
            <seasonalEffect.Artwork />
          </svg>
        )}
      </span>
      <span>
        tally<span className="logo-period">.</span>
      </span>
    </div>
  );
}
