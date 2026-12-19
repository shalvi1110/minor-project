import { getRiskMap } from '../api/client';
import { WARD_ZONES } from './risk';

const TTL_MS = 10 * 60 * 1000;
let cache = null;
let cachedAt = 0;
let inflight = null;

export function peekForecastGrid() {
  return cache && Date.now() - cachedAt < TTL_MS ? cache : null;
}

/**
 * Loads the 5 daily risk maps once and reshapes them into
 * { dates: string[5], rows: [{ ward_id, ward_name, zone, days: [...] }] }.
 * Shared by the dashboard mosaic and the forecast grid.
 */
export function loadForecastGrid({ force = false } = {}) {
  const fresh = peekForecastGrid();
  if (fresh && !force) return Promise.resolve(fresh);
  if (inflight && !force) return inflight;

  inflight = Promise.all([0, 1, 2, 3, 4].map((day) => getRiskMap(day)))
    .then((results) => {
      const dates = results.map((r) => r.date);
      const wardsMap = {};
      results.forEach((r, dayIdx) => {
        (r.features || []).forEach((f) => {
          const props = f.properties || {};
          const wid = props.ward_id;
          if (!wid) return;
          if (!wardsMap[wid]) {
            wardsMap[wid] = {
              ward_id: wid,
              ward_name: props.ward_name || `Ward ${wid}`,
              zone: WARD_ZONES[wid] || 'Unknown',
              days: [],
            };
          }
          wardsMap[wid].days[dayIdx] = {
            day: r.day,
            date: r.date,
            risk_score: props.risk_score || 0,
            category: props.category || 'Low',
            utci_max: props.utci_max || 0,
            tmax: props.tmax || 0,
          };
        });
      });
      const grid = {
        dates,
        rows: Object.values(wardsMap),
        // geometry of every ward (day 0 response), used by the landing background
        features0: results[0]?.features || [],
      };
      cache = grid;
      cachedAt = Date.now();
      inflight = null;
      return grid;
    })
    .catch((err) => {
      inflight = null;
      throw err;
    });

  return inflight;
}
