import React from 'react';
import RiskGauge from '../RiskGauge';
import RiskBadge from '../RiskBadge';
import Skeleton from '../Skeleton';

/**
 * stage 0: heading only, 1: ward and gauge, 2/3/4: first, second, third factor.
 * Without pinning (reduced motion) everything is shown at once.
 */
export default function WardFocusSection({ sectionRef, pinned, stage, top, detail }) {
  const effective = pinned ? stage : 4;
  const factors = (detail?.top_factors || []).slice(0, 3);
  const maxImpact = Math.max(...factors.map((f) => Math.abs(f.impact)), 1);
  const shownFactors = Math.max(0, effective - 1);

  return (
    <section
      ref={sectionRef}
      aria-labelledby="focus-heading"
      className="relative"
      style={pinned ? { height: '380vh' } : undefined}
    >
      <div
        className={
          pinned ? 'sticky top-0 flex h-screen items-center' : 'flex items-center py-24'
        }
      >
        <div className="mx-auto w-full max-w-[1280px] px-5 md:px-10">
          <div className="landing-card max-w-xl p-6 md:p-8">
            <h2
              id="focus-heading"
              className="font-heading text-[clamp(1.7rem,3.6vw,2.6rem)] font-semibold leading-[1.05] tracking-tight text-ink"
            >
              Heat risk is not the same in every ward.
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-slate">
              A ward&rsquo;s score combines the forecast with who lives there: how many children,
              how many people work outdoors, how densely people live.
            </p>

            {effective >= 1 && (
              <div className="rise mt-7 border-t border-river pt-6">
                {top ? (
                  <div className="flex items-center gap-5">
                    <RiskGauge score={top.risk_score} category={top.category} size={150} />
                    <div className="min-w-0">
                      <div className="text-xs text-slate">Highest score today</div>
                      <div className="mt-0.5 font-heading text-2xl font-semibold leading-tight text-ink">
                        {top.ward_name}
                      </div>
                      <div className="mb-2 mt-0.5 text-xs text-slate">{top.zone} zone</div>
                      <RiskBadge category={top.category} />
                    </div>
                  </div>
                ) : (
                  <Skeleton className="h-36 w-full" />
                )}
              </div>
            )}

            {shownFactors > 0 && (
              <div className="mt-6">
                <h3 className="mb-3.5 font-heading text-sm font-semibold text-ink">
                  What pushes this score up
                </h3>
                <div className="space-y-3.5">
                  {factors.slice(0, shownFactors).map((f, i) => {
                    const pct = Math.min(100, Math.max(8, (Math.abs(f.impact) / maxImpact) * 100));
                    return (
                      <div key={f.label || i} className="rise text-xs" style={{ '--i': 0 }}>
                        <div className="mb-1.5 flex justify-between gap-3">
                          <span className="text-ink">{f.label}</span>
                          <span className="tabular-nums text-slate">
                            {f.impact > 0 ? '+' : ''}
                            {f.impact.toFixed(2)}
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-river/60">
                          <div
                            className="grow-x h-full rounded-full bg-ink"
                            style={{ '--i': 0, width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
                {factors.length === 0 && (
                  <p className="text-xs text-slate">The reasons for this score could not be loaded.</p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
