import React, { useEffect, useState } from 'react';
import { whatIf } from '../../api/client';
import { heatColor, fmt } from '../../lib/risk';
import RiskGauge from '../RiskGauge';
import RiskBadge from '../RiskBadge';
import Skeleton from '../Skeleton';

const MIN = 30;
const MAX = 48;

export default function TrySection({ top }) {
  const wardId = top?.ward_id || '01';
  const wardName = top?.ward_name || 'this ward';
  const [temp, setTemp] = useState(40);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      setLoading(true);
      whatIf({
        ward_id: wardId,
        temperature: temp,
        humidity: 30,
        wind_speed: 2.5,
        solar_radiation: 800,
      })
        .then((r) => {
          if (cancelled) return;
          setResult(r);
          setError(null);
          setLoading(false);
        })
        .catch((err) => {
          if (cancelled) return;
          setError(err.message || 'The simulation is not available right now.');
          setLoading(false);
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [wardId, temp]);

  const pct = ((temp - MIN) / (MAX - MIN)) * 100;

  return (
    <section aria-labelledby="try-heading" className="relative py-28 md:py-40">
      <div className="mx-auto grid max-w-[1280px] items-center gap-10 px-5 md:px-10 lg:grid-cols-2">
        <div>
          <h2
            id="try-heading"
            className="font-heading text-[clamp(2rem,4.6vw,3.4rem)] font-semibold leading-[1.02] tracking-tight text-ink"
          >
            Try a hotter afternoon.
          </h2>
          <p className="mt-5 max-w-md text-base leading-relaxed text-slate">
            Move the temperature and watch the score for {wardName} respond. Humidity, wind and
            sunshine stay fixed, and nothing is saved.
          </p>

          <div className="landing-card mt-8 max-w-md p-6">
            <div className="mb-4 flex items-baseline justify-between">
              <label htmlFor="try-temp" className="text-sm text-ink">
                Maximum temperature
              </label>
              <span className="font-heading text-3xl font-semibold tabular-nums text-ink">
                {temp}
                <span className="ml-0.5 text-sm font-normal text-slate">°C</span>
              </span>
            </div>
            <input
              id="try-temp"
              type="range"
              className="slider"
              min={MIN}
              max={MAX}
              step={0.5}
              value={temp}
              onChange={(e) => setTemp(parseFloat(e.target.value))}
              style={{ '--pct': `${pct}%`, '--fill': heatColor((temp - MIN) / (MAX - MIN)) }}
            />
            <div className="mt-2 flex justify-between text-[11px] tabular-nums text-slate">
              <span>{MIN} °C</span>
              <span>{MAX} °C</span>
            </div>
          </div>

          {error && (
            <p role="alert" className="slide-down mt-4 max-w-md text-xs text-slate">
              {error}
            </p>
          )}
        </div>

        <div className="flex justify-center">
          <div className="landing-card relative flex w-full max-w-sm flex-col items-center overflow-hidden p-8">
            {loading && <div className="progress-line" />}
            {result ? (
              <>
                <RiskGauge score={result.risk_score} category={result.category} size={230} />
                <div className="mt-3">
                  <RiskBadge category={result.category} />
                </div>
                <div className="mt-5 grid w-full grid-cols-2 gap-3 border-t border-river pt-4 text-center">
                  <div>
                    <div className="text-xs text-slate">Feels like</div>
                    <div className="font-heading text-lg font-semibold tabular-nums text-ink">
                      {fmt(result.utci_max)} °C
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate">WBGT</div>
                    <div className="font-heading text-lg font-semibold tabular-nums text-ink">
                      {fmt(result.wbgt_max)} °C
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <Skeleton className="h-[230px] w-[230px] !rounded-full" />
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
