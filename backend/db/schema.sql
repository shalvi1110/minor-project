-- Heat-Health Early Warning System for Ahmedabad (PostGIS schema)
-- Also compatible with standard PostgreSQL when PostGIS is unavailable (via geom_geojson / lat-lon fallback).

CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE IF NOT EXISTS wards (
    ward_id text PRIMARY KEY,
    ward_name text NOT NULL,
    zone text,
    area_km2 numeric,
    geom geometry(MultiPolygon, 4326) NOT NULL,
    centroid geometry(Point, 4326) NOT NULL
);
CREATE INDEX IF NOT EXISTS wards_geom_gix ON wards USING gist (geom);

CREATE TABLE IF NOT EXISTS ward_demographics (
    ward_id text PRIMARY KEY REFERENCES wards(ward_id),
    population int,
    density_km2 numeric,
    child_share numeric,
    sc_st_share numeric,
    illiteracy_share numeric,
    outdoor_proxy numeric,
    vulnerability_index numeric,
    vulnerability_rank int,
    source_note text
);

CREATE TABLE IF NOT EXISTS weather_daily (
    ward_id text REFERENCES wards(ward_id),
    date date,
    kind text CHECK (kind IN ('observed', 'forecast')),
    tmax numeric,
    tmin_night numeric,
    rh_mean numeric,
    wind_mean numeric,
    sw_max numeric,
    utci_max numeric,
    wbgt_max numeric,
    hi_max numeric,
    fetched_at timestamptz DEFAULT now(),
    PRIMARY KEY (ward_id, date, kind)
);

CREATE TABLE IF NOT EXISTS risk_forecast (
    ward_id text REFERENCES wards(ward_id),
    issue_date date,
    target_date date,
    lead_days int,
    risk_score numeric,
    category text,
    rr_est numeric,
    excess_deaths_est jsonb,
    top_factors jsonb,
    model_version text,
    PRIMARY KEY (ward_id, issue_date, target_date)
);

CREATE TABLE IF NOT EXISTS alerts (
    id serial PRIMARY KEY,
    ward_ids text[],
    category text,
    channel text,
    language text,
    message text,
    status text DEFAULT 'draft', -- draft, approved, sent, failed
    created_by text,
    approved_by text,
    created_at timestamptz DEFAULT now(),
    sent_at timestamptz,
    provider_ref text
);

CREATE TABLE IF NOT EXISTS model_registry (
    version text PRIMARY KEY,
    trained_at timestamptz,
    metrics jsonb,
    notes text
);

CREATE TABLE IF NOT EXISTS mortality_anchors (
    id serial PRIMARY KEY,
    label text,
    period text,
    excess_deaths numeric,
    excess_pct numeric,
    source text
);

CREATE OR REPLACE VIEW latest_risk AS
-- Always serves only the single most-recent forecast run (max issue_date).
-- lead_days is recomputed as target_date - issue_date so day=0 is always "today".
-- This prevents duplicate wards when multiple runs cover overlapping date windows.
WITH latest_issue AS (
    SELECT MAX(issue_date) AS issue_date FROM risk_forecast
)
SELECT
    r.ward_id,
    r.issue_date,
    r.target_date,
    (r.target_date - li.issue_date) AS lead_days,
    r.risk_score,
    r.category,
    r.rr_est,
    r.excess_deaths_est,
    r.top_factors,
    r.model_version
FROM risk_forecast r
JOIN latest_issue li ON r.issue_date = li.issue_date
ORDER BY r.ward_id, r.target_date;
