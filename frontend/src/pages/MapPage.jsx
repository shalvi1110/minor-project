
import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { MapContainer, TileLayer, GeoJSON } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { getRiskMap, getSummary } from '../api/client';
import {
  CATEGORY_COLORS,
  formatDate,
} from '../lib/risk';
import WardSheet from '../components/WardSheet';

const AHMEDABAD_CENTER = [23.0225, 72.5714];
const AHMEDABAD_ZOOM = 11;

export default function MapPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const wardParam = searchParams.get('ward');

  const [currentDay, setCurrentDay] = useState(0);

  const [geoData, setGeoData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [liveDates, setLiveDates] = useState([]);

  const [selectedWardId, setSelectedWardId] = useState(wardParam || null);

  // Sync selected ward from query parameter
  useEffect(() => {
    if (wardParam) {
      setSelectedWardId(wardParam);
    }
  }, [wardParam]);

  // Load forecast dates
  useEffect(() => {
    getSummary()
      .then((s) => {
        if (s?.day_counts) {
          setLiveDates(s.day_counts.map((d) => d.date));
        }
      })
      .catch(() => {});
  }, []);

  // Fetch live forecast map
  useEffect(() => {
    let isMounted = true;

    setLoading(true);
    setError(null);

    getRiskMap(currentDay)
      .then((data) => {
        if (!isMounted) return;
        setGeoData(data);
        setLoading(false);
      })
      .catch((err) => {
        if (!isMounted) return;
        setError(err.message || 'Could not load map data.');
        setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [currentDay]);

  const handleSelectWard = (wardId) => {
    setSelectedWardId(wardId);

    if (wardId) {
      setSearchParams({ ward: wardId });
    } else {
      setSearchParams({});
    }
  };

  const getFeatureStyle = (feature) => {
    const wid = feature.properties?.ward_id;
    const isSelected = selectedWardId && wid === selectedWardId;
    const cat = feature.properties?.category || 'Low';

    return {
      fillColor: CATEGORY_COLORS[cat] || '#BFD8D2',
      weight: isSelected ? 3 : 1,
      color: isSelected ? '#22303A' : '#C9D6DB',
      fillOpacity: 0.75,
    };
  };

  const onEachFeature = (feature, layer) => {
    const props = feature.properties || {};

    layer.on({
      click: () => {
        handleSelectWard(props.ward_id);
      },
    });

    const score = Math.round(props.risk_score || 0);

    layer.bindTooltip(
      `<div style="font-family: 'Public Sans', sans-serif; font-size: 11px;">
        <strong>${props.ward_name}</strong> (Ward <span class="tabular-nums">${props.ward_id}</span>)<br/>
        Score: <span class="tabular-nums">${score}</span>, ${props.category}
      </div>`,
      { sticky: true }
    );
  };

  return (
    <div className="relative h-[calc(100vh-80px)] w-full flex flex-col bg-paper -m-6">

      {/* Map Header */}
      <div className="px-6 py-2 border-b border-river flex items-center justify-between text-xs z-20 bg-paper">
        <span className="font-bold text-ink">
          Live forecast
        </span>

        {loading && (
          <span className="text-slate">Updating map...</span>
        )}

        {error && (
          <span className="text-risk-extreme">{error}</span>
        )}
      </div>

      {/* Full-Height Leaflet Map */}
      <div className="flex-1 w-full relative z-0">
        <MapContainer
          center={AHMEDABAD_CENTER}
          zoom={AHMEDABAD_ZOOM}
          scrollWheelZoom={true}
          className="h-full w-full"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
            url="https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png"
          />

          {geoData && (
            <GeoJSON
              key={`${currentDay}-${selectedWardId}`}
              data={geoData}
              style={getFeatureStyle}
              onEachFeature={onEachFeature}
            />
          )}
        </MapContainer>

        {/* Risk Scale Legend */}
        <div className="absolute top-4 left-4 z-[400] bg-paper border border-river p-2 text-xs select-none">
          <span className="text-[11px] text-slate block mb-1.5 font-medium">
            Risk level
          </span>

          <div className="flex flex-col gap-1">
            {[
              { label: 'Low', color: CATEGORY_COLORS.Low },
              { label: 'Moderate', color: CATEGORY_COLORS.Moderate },
              { label: 'High', color: CATEGORY_COLORS.High },
              { label: 'Extreme', color: CATEGORY_COLORS.Extreme },
            ].map((lvl) => (
              <div
                key={lvl.label}
                className="flex items-center gap-1.5 text-xs text-ink"
              >
                <span
                  className="inline-block w-2.5 h-2.5 shrink-0"
                  style={{ backgroundColor: lvl.color }}
                />
                <span>{lvl.label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Live Forecast Date Selector */}
        <div className="absolute bottom-4 left-4 z-[400] bg-paper border border-river p-1.5 flex flex-wrap items-center gap-1 text-xs select-none max-w-xl">
          <span className="text-slate text-[11px] px-2 font-medium">
            Day
          </span>

          {[0, 1, 2, 3, 4].map((d) => {
            const isCurrent = currentDay === d;
            const dateStr = liveDates[d];
            const label = dateStr ? formatDate(dateStr) : `Day ${d + 1}`;

            return (
              <button
                key={d}
                type="button"
                onClick={() => setCurrentDay(d)}
                className={`px-2.5 py-1 text-xs transition-none rounded-control ${
                  isCurrent
                    ? 'bg-ink text-paper font-medium'
                    : 'text-slate hover:text-ink'
                }`}
              >
                <span className="tabular-nums">{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Ward Details */}
      <WardSheet
        wardId={selectedWardId}
        selectedDay={currentDay}
        onDayChange={(d) => setCurrentDay(d)}
        onClose={() => handleSelectWard(null)}
      />
    </div>
  );
}
