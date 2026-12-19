import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import Logo from '../Logo';

const FOOTER_LINKS = [
  ['/dashboard', 'Dashboard'],
  ['/map', 'Risk map'],
  ['/forecast', 'Forecast'],
  ['/alerts', 'Alerts'],
  ['/whatif', 'What-if'],
  ['/login', 'Sign in'],
];

export default function FinalCta() {
  return (
    <>
      <section aria-labelledby="cta-heading" className="relative py-28 md:py-44">
        <div className="mx-auto max-w-[1280px] px-5 text-center md:px-10">
          <h2
            id="cta-heading"
            className="mx-auto max-w-3xl font-heading text-[clamp(2.4rem,6.4vw,5rem)] font-semibold leading-[0.98] tracking-[-0.03em] text-ink"
          >
            Find your ward. <span className="heat-text">Plan the week.</span>
          </h2>
          <p className="mx-auto mt-6 max-w-md text-base leading-relaxed text-slate">
            Reading is open to everyone. Approvers sign in to review and send advisories.
          </p>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <Link to="/dashboard" className="btn btn-primary !px-7 !py-3.5 !text-sm">
              Open the dashboard
              <ArrowRight size={16} strokeWidth={2} />
            </Link>
            <Link to="/map" className="btn btn-secondary !px-7 !py-3.5 !text-sm">
              See the map
            </Link>
          </div>
        </div>
      </section>

      <footer className="relative border-t border-river bg-paper/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-8 px-5 py-10 md:flex-row md:items-center md:justify-between md:px-10">
          <div className="flex items-center gap-3">
            <Logo size={30} />
            <div>
              <div className="font-heading text-base font-semibold text-ink">HeatWatch Ahmedabad</div>
              <div className="text-xs text-slate">
                Risk scores are indicative and support, not replace, public-health judgement.
              </div>
            </div>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {FOOTER_LINKS.map(([to, label]) => (
              <Link key={to} to={to} className="text-slate transition-colors hover:text-ink">
                {label}
              </Link>
            ))}
          </nav>
        </div>
      </footer>
    </>
  );
}
