import { useEffect, useState } from 'react';
import { getSummary, getWard } from '../../api/client';
import { loadForecastGrid, peekForecastGrid } from '../../lib/forecastCache';

/**
 * Everything the landing page shows comes from the live API. Each request
 * fails independently, so a missing piece simply hides its block.
 */
export default function useLandingData() {
  const [summary, setSummary] = useState(null);
  const [grid, setGrid] = useState(peekForecastGrid());
  const [topWard, setTopWard] = useState(null);

  useEffect(() => {
    let mounted = true;

    getSummary()
      .then((s) => {
        if (!mounted) return;
        setSummary(s);
        const top = s?.top_wards?.[0];
        if (top) {
          getWard(top.ward_id)
            .then((w) => mounted && setTopWard(w))
            .catch(() => {});
        }
      })
      .catch(() => {});

    loadForecastGrid()
      .then((g) => mounted && setGrid(g))
      .catch(() => {});

    return () => {
      mounted = false;
    };
  }, []);

  return { summary, grid, topWard };
}
