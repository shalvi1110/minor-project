import React, { useEffect, useState, useRef } from 'react';
import { whatIf } from '../api/client';
import {
  AHMEDABAD_WARDS,
  CATEGORY_COLORS,
} from '../lib/risk';

export default function WhatIfPage() {
  const [wardId, setWardId] = useState('01');
  const [temperature, setTemperature] = useState(40);
  const [humidity, setHumidity] = useState(35);
  const [wind, setWind] = useState(2.5);
  const [solar, setSolar] = useState(750);

  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  // Comparison state
  const [comparing, setComparing] = useState(false);
  const [comparisonData, setComparisonData] = useState(null);
  const [compareLoading, setCompareLoading] = useState(false);

  const debounceTimerRef = useRef(null);

  // Debounced simulation
  useEffect(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(() => {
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
          setResult(res);
          setLoading(false);
        })
        .catch((err) => {
          setError(err.message || 'Simulation request failed.');
          setLoading(false);
        });
    }, 300);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [wardId, temperature, humidity, wind, solar]);

  // Handle Preset Comparison: 40 °C at 20% vs 70% humidity
  const handleComparePreset = async () => {
    setCompareLoading(true);
    setError(null);
    try {
      const [res20, res70] = await Promise.all([
        whatIf({
          ward_id: wardId,
          temperature: 40,
          humidity: 20,
          wind_speed: parseFloat(wind),
          solar_radiation: parseFloat(solar),
        }),
        whatIf({
          ward_id: wardId,
          temperature: 40,
          humidity: 70,
          wind_speed: parseFloat(wind),
          solar_radiation: parseFloat(solar),
        }),
      ]);

      setComparisonData({ res20, res70 });
      setComparing(true);
    } catch (err) {
      setError(err.message || 'Comparison request failed.');
    } finally {
      setCompareLoading(false);
    }
  };

  const selectedWardObj =
    AHMEDABAD_WARDS.find((w) => w.id === wardId) || AHMEDABAD_WARDS[0];

  const factors = (result?.top_factors || []).slice(0, 3);
  const maxImpact = Math.max(
    ...factors.map((f) => Math.abs(f.impact)),
    1,
  );

  return (
    <div className="space-y-10 max-w-4xl">
      {/* Page Header */}
      <div>
        <h1 className="font-heading text-2xl font-bold text-ink">What-if</h1>
        <p className="text-xs text-slate mt-0.5">
          Simulate hypothetical extreme weather conditions for any ward.
        </p>
      </div>

      {error && (
        <div className="p-3 border border-river text-xs text-risk-extreme bg-paper">
          {error}
        </div>
      )}

      {/* Ward Selector & Compare Preset Button */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-river">
        <div className="flex items-center gap-3">
          <label htmlFor="ward-select" className="text-xs text-slate">
            Select ward
          </label>
          <select
            id="ward-select"
            value={wardId}
            onChange={(e) => setWardId(e.target.value)}
            className="px-3 py-1.5 bg-paper border border-river rounded-control text-xs text-ink cursor-pointer"
          >
            {AHMEDABAD_WARDS.map((w) => (
              <option key={w.id} value={w.id}>
                {w.id} - {w.name} ({w.zone} zone)
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={handleComparePreset}
          disabled={compareLoading}
          className="py-1.5 px-3 bg-paper border border-river text-ink text-xs font-medium rounded-control hover:bg-river/30 disabled:opacity-50 transition-none"
        >
          {compareLoading
            ? 'Running comparison...'
            : 'Compare 40 °C at 20% vs 70% humidity'}
        </button>
      </div>

      {/* Main Grid: Controls on Left, Live Output on Right */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
        {/* Left Column: Sliders with Number Inputs */}
        <div className="space-y-6">
          <h2 className="font-heading text-sm font-semibold text-ink">
            Weather parameters
          </h2>

          {/* Temperature */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="temp-slider" className="text-slate">
                Max temperature (°C)
              </label>
              <input
                type="number"
                min={20}
                max={50}
                step={0.5}
                value={temperature}
                onChange={(e) =>
                  setTemperature(
                    Math.max(20, Math.min(50, parseFloat(e.target.value) || 20)),
                  )
                }
                className="w-16 px-2 py-1 bg-paper border border-river rounded-control text-xs text-right tabular-nums text-ink"
              />
            </div>
            <input
              id="temp-slider"
              type="range"
              min={20}
              max={50}
              step={0.5}
              value={temperature}
              onChange={(e) => setTemperature(parseFloat(e.target.value))}
              className="w-full accent-ink cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate tabular-nums">
              <span>20 °C</span>
              <span>35 °C</span>
              <span>50 °C</span>
            </div>
          </div>

          {/* Humidity */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="hum-slider" className="text-slate">
                Relative humidity (%)
              </label>
              <input
                type="number"
                min={5}
                max={100}
                step={1}
                value={humidity}
                onChange={(e) =>
                  setHumidity(
                    Math.max(5, Math.min(100, parseFloat(e.target.value) || 5)),
                  )
                }
                className="w-16 px-2 py-1 bg-paper border border-river rounded-control text-xs text-right tabular-nums text-ink"
              />
            </div>
            <input
              id="hum-slider"
              type="range"
              min={5}
              max={100}
              step={1}
              value={humidity}
              onChange={(e) => setHumidity(parseFloat(e.target.value))}
              className="w-full accent-ink cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate tabular-nums">
              <span>5%</span>
              <span>50%</span>
              <span>100%</span>
            </div>
          </div>

          {/* Wind Speed */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="wind-slider" className="text-slate">
                Wind speed (m/s)
              </label>
              <input
                type="number"
                min={0}
                max={10}
                step={0.1}
                value={wind}
                onChange={(e) =>
                  setWind(
                    Math.max(0, Math.min(10, parseFloat(e.target.value) || 0)),
                  )
                }
                className="w-16 px-2 py-1 bg-paper border border-river rounded-control text-xs text-right tabular-nums text-ink"
              />
            </div>
            <input
              id="wind-slider"
              type="range"
              min={0}
              max={10}
              step={0.1}
              value={wind}
              onChange={(e) => setWind(parseFloat(e.target.value))}
              className="w-full accent-ink cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate tabular-nums">
              <span>0 m/s</span>
              <span>5 m/s</span>
              <span>10 m/s</span>
            </div>
          </div>

          {/* Solar Radiation */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="solar-slider" className="text-slate">
                Solar radiation (W/m²)
              </label>
              <input
                type="number"
                min={0}
                max={1200}
                step={10}
                value={solar}
                onChange={(e) =>
                  setSolar(
                    Math.max(
                      0,
                      Math.min(1200, parseFloat(e.target.value) || 0),
                    ),
                  )
                }
                className="w-16 px-2 py-1 bg-paper border border-river rounded-control text-xs text-right tabular-nums text-ink"
              />
            </div>
            <input
              id="solar-slider"
              type="range"
              min={0}
              max={1200}
              step={10}
              value={solar}
              onChange={(e) => setSolar(parseFloat(e.target.value))}
              className="w-full accent-ink cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate tabular-nums">
              <span>0 W/m²</span>
              <span>600 W/m²</span>
              <span>1200 W/m²</span>
            </div>
          </div>
        </div>

        {/* Right Column: Live Output */}
        <div className="border border-river p-6 space-y-6">
          <div className="flex items-start justify-between">
            <div>
              <span className="text-xs text-slate block">Simulation result</span>
              <h2 className="font-heading text-lg font-bold text-ink">
                {selectedWardObj.name}
              </h2>
              <span className="text-xs text-slate">
                {selectedWardObj.zone} zone, ward{' '}
                <span className="tabular-nums">{selectedWardObj.id}</span>
              </span>
            </div>
            {loading && (
              <span className="text-xs text-slate">Simulating...</span>
            )}
          </div>

          {result && (
            <div className="space-y-6">
              {/* Large Score & Level */}
              <div className="flex items-baseline gap-3 pt-2">
                <span className="font-heading text-4xl font-bold tabular-nums text-ink">
                  {Math.round(result.risk_score)}
                </span>
                <div className="flex items-center gap-1.5">
                  <span
                    className="inline-block w-3 h-3 shrink-0"
                    style={{
                      backgroundColor:
                        CATEGORY_COLORS[result.category] || '#BFD8D2',
                    }}
                  />
                  <span className="text-sm font-medium text-ink">
                    {result.category}
                  </span>
                </div>
              </div>

              {/* Two-Column List of Thermal Indicators */}
              <div className="space-y-1.5 text-xs pt-4 border-t border-river">
                <div className="flex justify-between py-1 border-b border-river">
                  <span className="text-slate">Feels-like (UTCI)</span>
                  <span className="text-ink tabular-nums font-medium">
                    {result.utci_max.toFixed(1)} °C
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-river">
                  <span className="text-slate">WBGT</span>
                  <span className="text-ink tabular-nums font-medium">
                    {result.wbgt_max.toFixed(1)} °C
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-river">
                  <span className="text-slate">Heat Index</span>
                  <span className="text-ink tabular-nums font-medium">
                    {result.hi_max.toFixed(1)} °C
                  </span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate">Excess deaths estimate</span>
                  <span className="text-ink tabular-nums font-medium">
                    {result.excess_deaths_est?.low}–
                    {result.excess_deaths_est?.high}{' '}
                    <span className="text-slate font-normal text-[11px]">
                      (indicative only)
                    </span>
                  </span>
                </div>
              </div>

              {/* Top Factors */}
              <div className="pt-4 border-t border-river space-y-3">
                <h3 className="text-xs font-semibold text-ink">Top factors</h3>
                <div className="space-y-2.5">
                  {factors.map((factor, i) => {
                    const pct = Math.min(
                      100,
                      Math.max(8, (Math.abs(factor.impact) / maxImpact) * 100),
                    );
                    return (
                      <div key={i} className="text-xs">
                        <div className="flex justify-between text-slate mb-1">
                          <span className="text-ink">{factor.label}</span>
                          <span className="tabular-nums">
                            {factor.impact > 0 ? '+' : ''}
                            {factor.impact.toFixed(2)}
                          </span>
                        </div>
                        <div className="w-full bg-river/40 h-2">
                          <div
                            className="bg-ink h-2"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Side-by-Side Comparison Section */}
      {comparing && comparisonData && (
        <section className="pt-8 border-t border-river space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-heading text-base font-semibold text-ink">
              Humidity comparison at 40 °C ({selectedWardObj.name})
            </h2>
            <button
              type="button"
              onClick={() => setComparing(false)}
              className="text-xs text-slate hover:text-ink hover:underline"
            >
              Close comparison
            </button>
          </div>

          <div className="overflow-x-auto border-t border-river">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-river text-xs text-slate">
                  <th className="py-2.5 font-normal w-1/3">Indicator</th>
                  <th className="py-2.5 font-normal text-right w-1/3">
                    Scenario A (40 °C, 20% RH)
                  </th>
                  <th className="py-2.5 font-normal text-right w-1/3">
                    Scenario B (40 °C, 70% RH)
                  </th>
                </tr>
              </thead>
              <tbody className="text-sm">
                <tr className="border-b border-river">
                  <td className="py-2.5 text-slate text-xs">Risk score</td>
                  <td className="py-2.5 text-right font-medium tabular-nums">
                    {Math.round(comparisonData.res20.risk_score)}
                  </td>
                  <td className="py-2.5 text-right font-medium tabular-nums">
                    {Math.round(comparisonData.res70.risk_score)}
                  </td>
                </tr>
                <tr className="border-b border-river">
                  <td className="py-2.5 text-slate text-xs">Level</td>
                  <td className="py-2.5 text-right font-medium">
                    <span
                      className="inline-block w-2.5 h-2.5 mr-1.5 align-middle"
                      style={{
                        backgroundColor:
                          CATEGORY_COLORS[comparisonData.res20.category] ||
                          '#BFD8D2',
                      }}
                    />
                    {comparisonData.res20.category}
                  </td>
                  <td className="py-2.5 text-right font-medium">
                    <span
                      className="inline-block w-2.5 h-2.5 mr-1.5 align-middle"
                      style={{
                        backgroundColor:
                          CATEGORY_COLORS[comparisonData.res70.category] ||
                          '#BFD8D2',
                      }}
                    />
                    {comparisonData.res70.category}
                  </td>
                </tr>
                <tr className="border-b border-river">
                  <td className="py-2.5 text-slate text-xs">Feels-like (UTCI)</td>
                  <td className="py-2.5 text-right tabular-nums">
                    {comparisonData.res20.utci_max.toFixed(1)} °C
                  </td>
                  <td className="py-2.5 text-right tabular-nums">
                    {comparisonData.res70.utci_max.toFixed(1)} °C
                  </td>
                </tr>
                <tr className="border-b border-river">
                  <td className="py-2.5 text-slate text-xs">WBGT</td>
                  <td className="py-2.5 text-right tabular-nums">
                    {comparisonData.res20.wbgt_max.toFixed(1)} °C
                  </td>
                  <td className="py-2.5 text-right tabular-nums">
                    {comparisonData.res70.wbgt_max.toFixed(1)} °C
                  </td>
                </tr>
                <tr className="border-b border-river">
                  <td className="py-2.5 text-slate text-xs">Heat Index</td>
                  <td className="py-2.5 text-right tabular-nums">
                    {comparisonData.res20.hi_max.toFixed(1)} °C
                  </td>
                  <td className="py-2.5 text-right tabular-nums">
                    {comparisonData.res70.hi_max.toFixed(1)} °C
                  </td>
                </tr>
                <tr className="border-b border-river">
                  <td className="py-2.5 text-slate text-xs">
                    Excess deaths range
                  </td>
                  <td className="py-2.5 text-right tabular-nums">
                    {comparisonData.res20.excess_deaths_est?.low}–
                    {comparisonData.res20.excess_deaths_est?.high}{' '}
                    <span className="text-slate font-normal text-[11px]">
                      (indicative)
                    </span>
                  </td>
                  <td className="py-2.5 text-right tabular-nums">
                    {comparisonData.res70.excess_deaths_est?.low}–
                    {comparisonData.res70.excess_deaths_est?.high}{' '}
                    <span className="text-slate font-normal text-[11px]">
                      (indicative)
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

