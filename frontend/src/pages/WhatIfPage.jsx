import React, { useEffect, useState } from 'react';
import { whatIf } from '../api/client';
import { AHMEDABAD_WARDS, heatColor, fmt } from '../lib/risk';
import PageHeader from '../components/PageHeader';
import RiskGauge from '../components/RiskGauge';
import RiskBadge from '../components/RiskBadge';
import AnimatedNumber from '../components/AnimatedNumber';
import Skeleton from '../components/Skeleton';

const PRESETS = [
  { label: 'Mild day', temperature: 32, humidity: 40, wind: 4, solar: 500 },
  { label: 'Hot and dry', temperature: 42, humidity: 20, wind: 3, solar: 900 },
  { label: 'Hot and humid', temperature: 38, humidity: 65, wind: 1.5, solar: 700 },
  { label: 'Heatwave day', temperature: 46, humidity: 22, wind: 2, solar: 1000 },
];

function Slider({ id, label, unit, min, max, step, value, onChange, accent }) {
  const [draft, setDraft] = useState(null);
  const pct = ((value - min) / (max - min)) * 100;

  const handleDraft = (raw) => {
    setDraft(raw);
    const n = parseFloat(raw);
    if (!Number.isNaN(n) && n >= min && n <= max) onChange(n);
  };

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <label htmlFor={id} className="text-sm text-ink">
          {label}
        </label>
        <div className="flex items-center gap-1.5">
          <input
            type="number"
            aria-label={`${label} value`}
            min={min}
            max={max}
            step={step}
            value={draft ?? value}
            onChange={(e) => handleDraft(e.target.value)}
            onBlur={() => setDraft(null)}
            className="field w-[84px] !py-1 text-right tabular-nums"
          />
          <span className="w-10 text-xs text-slate">{unit}</span>
        </div>
      </div>
      <input
        id={id}
        type="range"
        className="slider"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        style={{ '--pct': `${pct}%`, ...(accent ? { '--fill': accent } : {}) }}
      />
      <div className="mt-1.5 flex justify-between text-[11px] tabular-nums text-slate">
        <span>
          {min} {unit}
        </span>
        <span>
          {max} {unit}
        </span>
      </div>
    </div>
  );
}

function Metric({ label, value, note }) {
  return (
    <div className="rounded-control border border-river bg-raise/70 px-4 py-3">
      <div className="text-xs text-slate">{label}</div>
      <div className="mt-0.5 font-heading text-xl font-semibold tabular-nums text-ink">{value}</div>
      {note && <div className="text-[11px] text-slate">{note}</div>}
    </div>
  );
}

function FactorBars({ factors }) {
  const maxImpact = Math.max(...factors.map((f) => Math.abs(f.impact)), 1);
  return (
    <div className="space-y-3.5">
      {factors.map((factor, i) => {
        const pct = Math.min(100, Math.max(8, (Math.abs(factor.impact) / maxImpact) * 100));
        return (
          <div key={factor.label || i} className="text-xs">
            <div className="mb-1.5 flex justify-between gap-3">
              <span className="text-ink">{factor.label}</span>
              <span className="tabular-nums text-slate">
                {factor.impact > 0 ? '+' : ''}
                {factor.impact.toFixed(2)}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-river/60">
              <div
                className="grow-x h-full rounded-full bg-ink transition-[width] duration-500 ease-emphasized"
                style={{ '--i': i, width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function WhatIfPage() {
  const [wardId, setWardId] = useState('01');
  const [temperature, setTemperature] = useState(40);
  const [humidity, setHumidity] = useState(35);
  const [wind, setWind] = useState(2.5);
  const [solar, setSolar] = useState(750);

  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const [comparing, setComparing] = useState(false);
  const [comparisonData, setComparisonData] = useState(null);
  const [compareLoading, setCompareLoading] = useState(false);

  // Debounced simulation; stale responses are ignored
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      setLoading(true);
      setError(null);
      whatIf({
        ward_id: wardId,
        temperature: parseFloat(temperature),
        humidity: parseFloat(humidity),
        wind_speed: parseFloat(wind),
        solar_radiation: parseFloat(solar),
      })
        .then((res) => {
          if (cancelled) return;
          setResult(res);
          setLoading(false);
        })
        .catch((err) => {
          if (cancelled) return;
          setError(err.message || 'Simulation request failed.');
          setLoading(false);
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [wardId, temperature, humidity, wind, solar]);

  const handleComparePreset = async () => {
    setCompareLoading(true);
    setError(null);
    try {
      const base = {
        ward_id: wardId,
        temperature: 40,
        wind_speed: parseFloat(wind),
        solar_radiation: parseFloat(solar),
      };
      const [res20, res70] = await Promise.all([
        whatIf({ ...base, humidity: 20 }),
        whatIf({ ...base, humidity: 70 }),
      ]);
      setComparisonData({ res20, res70 });
      setComparing(true);
    } catch (err) {
      setError(err.message || 'Comparison request failed.');
    } finally {
      setCompareLoading(false);
    }
  };

  const applyPreset = (p) => {
    setTemperature(p.temperature);
    setHumidity(p.humidity);
    setWind(p.wind);
    setSolar(p.solar);
  };

  const selectedWard = AHMEDABAD_WARDS.find((w) => w.id === wardId) || AHMEDABAD_WARDS[0];
  const factors = (result?.top_factors || []).slice(0, 3);

  const compareRows = [
    { label: 'Feels like (UTCI)', get: (r) => `${fmt(r.utci_max)} °C` },
    { label: 'WBGT', get: (r) => `${fmt(r.wbgt_max)} °C` },
    { label: 'Heat index', get: (r) => `${fmt(r.hi_max)} °C` },
    {
      label: 'Excess deaths range',
      get: (r) => `${r.excess_deaths_est?.low ?? '–'}–${r.excess_deaths_est?.high ?? '–'} (indicative)`,
    },
  ];

  return (
    <div>
      <PageHeader
        title="What-if"
        subtitle="Change the weather and watch a ward's risk respond. Nothing here is saved or sent."
      >
        <div className="flex items-center gap-2.5">
          <label htmlFor="ward-select" className="text-xs text-slate">
            Ward
          </label>
          <select
            id="ward-select"
            value={wardId}
            onChange={(e) => setWardId(e.target.value)}
            className="field max-w-[260px]"
          >
            {AHMEDABAD_WARDS.map((w) => (
              <option key={w.id} value={w.id}>
                {w.id} {w.name} ({w.zone})
              </option>
            ))}
          </select>
        </div>
      </PageHeader>

      {error && (
        <div
          role="alert"
          className="slide-down mb-6 rounded-control border border-risk-extreme/50 bg-risk-extreme/10 p-3 text-xs text-ink"
        >
          {error}
        </div>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        {/* Controls */}
        <section className="panel p-6 md:p-7">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-heading text-lg font-semibold text-ink">Weather</h2>
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => applyPreset(p)}
                  className="btn btn-secondary !px-3 !py-1 !text-xs"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-8">
            <Slider
              id="temp-slider"
              label="Max temperature"
              unit="°C"
              min={20}
              max={50}
              step={0.5}
              value={temperature}
              onChange={setTemperature}
              accent={heatColor((temperature - 20) / 30)}
            />
            <Slider
              id="humidity-slider"
              label="Relative humidity"
              unit="%"
              min={5}
              max={100}
              step={1}
              value={humidity}
              onChange={setHumidity}
            />
            <Slider
              id="wind-slider"
              label="Wind speed"
              unit="m/s"
              min={0}
              max={10}
              step={0.1}
              value={wind}
              onChange={setWind}
            />
            <Slider
              id="solar-slider"
              label="Solar radiation"
              unit="W/m²"
              min={0}
              max={1200}
              step={10}
              value={solar}
              onChange={setSolar}
            />
          </div>

          <div className="mt-8 border-t border-river pt-5">
            <button
              type="button"
              onClick={handleComparePreset}
              disabled={compareLoading}
              className="btn btn-secondary w-full"
            >
              {compareLoading ? 'Running comparison...' : 'Compare 40 °C at 20% vs 70% humidity'}
            </button>
          </div>
        </section>

        {/* Result */}
        <section className="panel relative overflow-hidden p-6 md:p-7" aria-live="polite">
          {loading && <div className="progress-line" />}
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs text-slate">Simulated risk</div>
              <h2 className="font-heading text-2xl font-semibold text-ink">{selectedWard.name}</h2>
              <div className="mt-0.5 text-xs text-slate">
                {selectedWard.zone} zone, ward <span className="tabular-nums">{selectedWard.id}</span>
              </div>
            </div>
            {result && <RiskBadge category={result.category} />}
          </div>

          {!result ? (
            <div className="mt-6 space-y-4" aria-busy="true">
              <div className="flex justify-center">
                <Skeleton className="h-[220px] w-[220px] !rounded-full" />
              </div>
              <Skeleton className="h-20 w-full" />
            </div>
          ) : (
            <div className="mt-2">
              <div className="flex justify-center py-2">
                <RiskGauge score={result.risk_score} category={result.category} size={236} />
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <Metric label="Feels like (UTCI)" value={`${fmt(result.utci_max)} °C`} />
                <Metric label="WBGT" value={`${fmt(result.wbgt_max)} °C`} />
                <Metric label="Heat index" value={`${fmt(result.hi_max)} °C`} />
                <Metric
                  label="Excess deaths estimate"
                  value={`${result.excess_deaths_est?.low ?? '–'}–${result.excess_deaths_est?.high ?? '–'}`}
                  note="Indicative only"
                />
              </div>

              {factors.length > 0 && (
                <div className="mt-6 border-t border-river pt-5">
                  <h3 className="mb-3.5 font-heading text-sm font-semibold text-ink">Top factors</h3>
                  <FactorBars factors={factors} />
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Comparison */}
      {comparing && comparisonData && (
        <section className="rise panel mt-6 p-6 md:p-7">
          <div className="mb-6 flex items-center justify-between gap-3">
            <h2 className="font-heading text-lg font-semibold text-ink">
              Humidity comparison at 40 °C, {selectedWard.name}
            </h2>
            <button type="button" onClick={() => setComparing(false)} className="btn btn-quiet">
              Close comparison
            </button>
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            {[
              ['Scenario A', '40 °C, 20% humidity', comparisonData.res20],
              ['Scenario B', '40 °C, 70% humidity', comparisonData.res70],
            ].map(([name, desc, r]) => (
              <div key={name} className="flex flex-col items-center rounded-panel border border-river bg-raise/50 p-5">
                <div className="text-sm font-medium text-ink">{name}</div>
                <div className="mb-3 text-xs text-slate">{desc}</div>
                <RiskGauge score={r.risk_score} category={r.category} size={170} />
                <div className="mt-1 text-xs text-slate">
                  Score{' '}
                  <AnimatedNumber value={Math.round(r.risk_score)} animateOnMount className="text-ink" />
                </div>
              </div>
            ))}
          </div>

          <div className="mt-6 overflow-x-auto">
            <table className="w-full min-w-[480px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-river text-xs text-slate">
                  <th className="py-2.5 font-normal">Indicator</th>
                  <th className="py-2.5 text-right font-normal">Scenario A</th>
                  <th className="py-2.5 text-right font-normal">Scenario B</th>
                </tr>
              </thead>
              <tbody>
                {compareRows.map((row) => (
                  <tr key={row.label} className="border-b border-river/70 last:border-b-0">
                    <td className="py-3 text-xs text-slate">{row.label}</td>
                    <td className="py-3 text-right tabular-nums text-ink">{row.get(comparisonData.res20)}</td>
                    <td className="py-3 text-right tabular-nums text-ink">{row.get(comparisonData.res70)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
