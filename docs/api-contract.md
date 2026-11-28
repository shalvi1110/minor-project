# HeatWatch Ahmedabad API Contract

Base URL: `http://localhost:8000`
Interactive OpenAPI docs: `GET /docs`

## Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/health` | Public | Service health, `last_ingest`, `data_status` (`fresh` or `stale`), DB/PostGIS status, `ward_count` |
| `POST` | `/api/v1/auth/login` | Public | Returns JWT for seeded users (`viewer` / `viewer123`, `approver` / `approver123`) |
| `GET` | `/api/v1/risk/map?day=0` | Public | GeoJSON `FeatureCollection` for 48 wards (`day` = `0..4`) |
| `GET` | `/api/v1/summary` | Public | 5-day category counts (`Low`, `Moderate`, `High`, `Extreme`), top 10 wards today, `issued_at`, `data_status` |
| `GET` | `/api/v1/wards/{ward_id}` | Public | Ward detail (`01`..`48`): demographics, 5-day forecast, top 3 SHAP factors, recommendations |
| `GET` | `/api/v1/wards/lookup?lat=&lon=` | Public | PostGIS `ST_Contains` (or Shapely fallback) point-in-polygon ward lookup |
| `POST` | `/api/v1/whatif` | Public | Live what-if simulation for hypothetical weather in a chosen ward |
| `GET` | `/api/v1/replay?event=may-2010&date=2010-05-20` | Public | Historical heatwave replay in `risk/map` GeoJSON format |
| `GET` | `/api/v1/alerts` | Public | Alert history list |
| `POST` | `/api/v1/alerts/draft` | Viewer / Approver | Create a draft alert from `ward_ids`, `level`, `language` (`en`/`hi`/`gu`) |
| `POST` | `/api/v1/alerts/{id}/approve` | Approver only | Approve a `draft` alert |
| `POST` | `/api/v1/alerts/{id}/send` | Approver only | Send an `approved` alert via Twilio WhatsApp (honours `DRY_RUN=true`) |
| `GET` | `/api/v1/model` | Public | Model card: version, metrics vs baselines, features, sensitivity, caveats |

## Risk Categories
- `Low`: `< 25`
- `Moderate`: `25 <= score < 50`
- `High`: `50 <= score < 75`
- `Extreme`: `>= 75`
