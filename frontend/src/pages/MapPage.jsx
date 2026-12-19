import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import L from 'leaflet';
import { MapContainer, TileLayer, GeoJSON, ZoomControl, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { getRiskMap, getSummary } from '../api/client';
import {
  CATEGORY_COLORS,
  CATEGORY_ORDER,
  CATEGORY_RANGES,
  formatDate,
  formatShortDay,
} from '../lib/risk';
import { useTheme } from '../context/ThemeContext';
import WardSheet from '../components/WardSheet';
import SlidingTabs from '../components/SlidingTabs';
import AnimatedNumber from '../components/AnimatedNumber';

const AHMEDABAD_CENTER = [23.0225, 72.5714];
const AHMEDABAD_ZOOM = 11;

const TILES = {
  dark: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
  light: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
};

const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function wardStyle(props, selected, colors) {
  const cat = props?.category || 'Low';
  const extreme = cat === 'Extreme';
  return {
    fillColor: CATEGORY_COLORS[cat] || CATEGORY_COLORS.Low,
    fillOpacity: selected ? 0.92 : 0.7,
    color: selected ? colors.ink : extreme ? '#FF9AAA' : colors.paper,
    weight: selected ? 3 : extreme ? 1.8 : 1.2,
    opacity: 1,
  };
}

function tooltipHtml(props) {
  const score = Math.round(props.risk_score || 0);
  return `<div>
    <div style="font-weight:600;font-size:13px;font-family:'Bricolage Grotesque',sans-serif">${esc(props.ward_name)}</div>
    <div style="opacity:.65">Ward ${esc(props.ward_id)}</div>
    <div style="margin-top:3px">Score <b>${score}</b>, ${esc(props.category)}</div>
  </div>`;
}

/** Fly to a ward the first time it is selected, keeping it clear of the sheet. */
function FlyToWard({ wardId, features }) {
  const map = useMap();
  const doneFor = useRef(null);

  useEffect(() => {
    if (!wardId) {
      doneFor.current = null;
      return;
    }
    if (!features || doneFor.current === wardId) return;
    const feature = features.find((f) => f.properties?.ward_id === wardId);
    if (!feature) return;
    doneFor.current = wardId;
    try {
      const bounds = L.geoJSON(feature).getBounds();
      if (!bounds.isValid()) return;
      const wide = window.innerWidth >= 640;
      map.flyToBounds(bounds, {
        paddingTopLeft: [40, 110],
        paddingBottomRight: [wide ? 470 : 40, 130],
        maxZoom: 13,
        duration: 0.9,
      });
    } catch {
      // geometry problems should never break the page
    }
  }, [wardId, features, map]);

  return null;
}

export default function MapPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const wardParam = searchParams.get('ward');
  const { theme, colors } = useTheme();

  const [currentDay, setCurrentDay] = useState(0);

  const [geoData, setGeoData] = useState(null);
  const [baseGeo, setBaseGeo] = useState(null); // mounts the layer once
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [liveDates, setLiveDates] = useState([]);
  const [selectedWardId, setSelectedWardId] = useState(wardParam || null);

  const layerRef = useRef(null);
  const selectRef = useRef(null);

  useEffect(() => {
    if (wardParam) setSelectedWardId(wardParam);
  }, [wardParam]);

  useEffect(() => {
    getSummary()
      .then((s) => {
        if (s?.day_counts) setLiveDates(s.day_counts.map((d) => d.date));
      })
      .catch(() => {});
  }, []);

  // Fetch map data. The previous map stays on screen while this loads.
  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setError(null);
    getRiskMap(currentDay)
      .then((data) => {
        if (!mounted) return;
        setGeoData(data);
        setBaseGeo((prev) => prev || data);
        setLoading(false);
      })
      .catch((err) => {
        if (!mounted) return;
        setError(err.message || 'Could not load map data.');
        setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [currentDay]);

  const handleSelectWard = (wardId) => {
    setSelectedWardId(wardId);
    if (wardId) setSearchParams({ ward: wardId });
    else setSearchParams({});
  };
  selectRef.current = handleSelectWard;

  // Update ward styles in place instead of rebuilding the layer, so colours
  // can cross-fade through the CSS transition on .leaflet-interactive.
  useEffect(() => {
    const group = layerRef.current;
    if (!group || !geoData) return;
    const byId = {};
    (geoData.features || []).forEach((f) => {
      byId[f.properties?.ward_id] = f;
    });
    group.eachLayer((layer) => {
      const id = layer.feature?.properties?.ward_id;
      const next = byId[id];
      if (!next) return;
      layer.feature.properties = next.properties;
      layer.setStyle(wardStyle(next.properties, id === selectedWardId, colors));
      layer.setTooltipContent(tooltipHtml(next.properties));
      const el = layer.getElement && layer.getElement();
      if (el) el.classList.toggle('ward-extreme', next.properties.category === 'Extreme');
      if (id === selectedWardId) layer.bringToFront();
    });
  }, [geoData, selectedWardId, colors, baseGeo]);

  const onEachFeature = (feature, layer) => {
    layer.on({
      click: () => selectRef.current?.(layer.feature.properties.ward_id),
    });
    layer.bindTooltip(tooltipHtml(feature.properties || {}), {
      sticky: true,
      className: 'heat-tooltip',
      direction: 'top',
      opacity: 1,
    });
  };

  const counts = useMemo(() => {
    const c = { Low: 0, Moderate: 0, High: 0, Extreme: 0 };
    (geoData?.features || []).forEach((f) => {
      const cat = f.properties?.category;
      if (cat in c) c[cat] += 1;
    });
    return c;
  }, [geoData]);
  const highExtreme = counts.High + counts.Extreme;

  const liveTabs = [0, 1, 2, 3, 4].map((i) => ({
    value: i,
    label: i === 0 ? 'Today' : liveDates[i] ? formatShortDay(liveDates[i]) : `Day ${i}`,
  }));

  const dateLabel = liveDates[currentDay] ? formatDate(liveDates[currentDay]) : '';

  return (
    <div className="relative h-full w-full bg-paper">
      {loading && <div className="progress-line" />}

      <MapContainer
        center={AHMEDABAD_CENTER}
        zoom={AHMEDABAD_ZOOM}
        zoomControl={false}
        scrollWheelZoom
        className="relative z-0 h-full w-full"
      >
        <TileLayer
          key={theme}
          url={TILES[theme]}
          attribution={
            theme === 'dark'
              ? '&copy; Esri, HERE, Garmin, OpenStreetMap contributors'
              : '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          }
          maxZoom={19}
        />
        {baseGeo && (
          <GeoJSON
            key="wards"
            ref={layerRef}
            data={baseGeo}
            style={(feature) =>
              wardStyle(feature.properties, feature.properties?.ward_id === selectedWardId, colors)
            }
            onEachFeature={onEachFeature}
          />
        )}
        <ZoomControl position="bottomright" />
        <FlyToWard wardId={selectedWardId} features={geoData?.features} />
      </MapContainer>

      {/* Top left: legend */}
      <div className="pointer-events-none absolute left-4 top-4 z-10 flex max-w-[calc(100%-2rem)] flex-col gap-3 md:left-6 md:top-6">
        <div className="pointer-events-auto glass w-[250px] p-3.5">
          <div className="mb-2 text-xs text-slate">Risk score</div>
          <div className="flex h-2.5 overflow-hidden rounded-full">
            {CATEGORY_RANGES.map((r) => (
              <span
                key={r.label}
                className="h-full flex-1"
                style={{ backgroundColor: CATEGORY_COLORS[r.label] }}
              />
            ))}
          </div>
          <div className="mt-1.5 grid grid-cols-4 text-[11px] text-ink">
            {CATEGORY_RANGES.map((r) => (
              <span key={r.label}>{r.label}</span>
            ))}
          </div>
          <div className="mt-0.5 grid grid-cols-4 text-[10px] tabular-nums text-slate">
            {CATEGORY_RANGES.map((r) => (
              <span key={r.label}>
                {r.from}–{r.to}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Top right: count for the day on screen */}
      <div className="pointer-events-none absolute right-4 top-4 z-10 hidden md:right-6 md:top-6 md:block">
        <div className="glass min-w-[190px] px-5 py-4">
          <div className="text-xs text-slate">{dateLabel || 'Selected day'}</div>
          <div className="mt-1 flex items-baseline gap-2">
            <AnimatedNumber
              value={highExtreme}
              className="font-heading text-5xl font-bold leading-none text-ink"
            />
            <span className="text-xs text-slate">wards at High or Extreme</span>
          </div>
          <div className="mt-3 flex gap-1">
            {CATEGORY_ORDER.map((c) => (
              <span
                key={c}
                title={`${c}: ${counts[c]}`}
                className="h-1.5 rounded-full transition-[flex-grow] duration-700 ease-emphasized"
                style={{ flexGrow: counts[c] || 0.0001, backgroundColor: CATEGORY_COLORS[c] }}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Bottom: day scrubber */}
      <div className="pointer-events-none absolute bottom-4 left-4 z-10 max-w-[calc(100%-2rem)] md:bottom-6 md:left-6">
        <div className="pointer-events-auto glass flex max-w-full items-center gap-2 overflow-x-auto p-2">
          <SlidingTabs
            tabs={liveTabs}
            value={currentDay}
            onChange={setCurrentDay}
            ariaLabel="Forecast day"
            className="!border-0 !bg-transparent"
          />
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="slide-down glass absolute inset-x-4 top-4 z-10 mx-auto w-fit max-w-md !border-risk-extreme/60 px-4 py-3 text-xs text-ink"
        >
          {error}
        </div>
      )}

      <WardSheet
        wardId={selectedWardId}
        selectedDay={currentDay}
        onDayChange={(d) => setCurrentDay(d)}
        onClose={() => handleSelectWard(null)}
      />
    </div>
  );
}
