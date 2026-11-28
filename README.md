# HeatWatch Ahmedabad — Backend, Database & ML Pipeline

Heat-Health Early Warning System for Ahmedabad's 48 AMC wards, built on top of the existing `ml/` pipeline.

## Architecture

- **ML Pipeline (`ml/`)**:
  - `ml/vulnerability.py`: Computes ward-level Vulnerability Index and runs ±50% weight perturbation sensitivity checks (Spearman rank correlation >= 0.9686).
  - `ml/train_v1.py`: Trains monotone-constrained XGBoost (`ml/artifacts/risk_xgb_v1.json`) on `heatguard_train/validation/test.parquet`, compares against Linear Regression, Random Forest, and Rule (`Tmax > 40 °C`) baselines, and exports `ml/artifacts/meta.json`.
  - `ml/predict.py`: Serving contract exposing `predict_wards(feature_df)`, `build_whatif_features(...)`, and `get_replay_features(...)` with SHAP `TreeExplainer` top-3 risk factors and excess-death range estimates.
- **Database (`backend/db/`)**:
  - `backend/db/schema.sql`: PostgreSQL + PostGIS schema (`wards`, `ward_demographics`, `weather_daily`, `risk_forecast`, `alerts`, `model_registry`, `mortality_anchors`, `latest_risk` view).
  - `backend/db/schema_nopostgis.sql`: Standard PostgreSQL fallback schema when PostGIS is not installed.
  - `backend/db/seed.py`: Initializes the schema and seeds all 48 wards, demographics, mortality anchors, model registry, May 2010 replay history, and initial 5-day forecast.
- **FastAPI Backend (`backend/app/`)**:
  - `backend/app/main.py`: FastAPI service with CORS (`http://localhost:5173`), request timing middleware, APScheduler (every 3 hours at `:05` IST + startup run), and all 13 endpoints from `docs/api-contract.md`.
  - `backend/app/services/advice.py`: Ward recommendations and English/Hindi/Gujarati alert templates.
  - `backend/app/services/auth.py`: JWT auth (`viewer` / `viewer123`, `approver` / `approver123`).
  - `backend/app/services/twilio_service.py`: Twilio WhatsApp sandbox sender with `DRY_RUN=true` default.

## How to Run & Verify

### 1. Configure Environment (Optional for local PostgreSQL)
Copy `.env.example` to `.env` and set your PostgreSQL credentials if using a local PostgreSQL database:
```powershell
copy .env.example .env
# Edit DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/heatwatch
```
*(If PostgreSQL is not configured, the backend automatically falls back to the local GeoJSON/Parquet cache so all endpoints still work offline.)*

### 2. Seed the Database
```powershell
python -m backend.db.seed
```

### 3. Start the FastAPI Server
```powershell
uvicorn backend.app.main:app --reload --port 8000
```

### 4. See It Working
- **Interactive API Docs (Swagger UI)**: Open `http://localhost:8000/docs` in your browser to test all 13 endpoints interactively.
- **Health Check**: `http://localhost:8000/health`
- **5-Day Risk Map GeoJSON**: `http://localhost:8000/api/v1/risk/map?day=0` (through `day=4`)
- **City Summary & Top 10 Wards**: `http://localhost:8000/api/v1/summary`
- **Ward Detail + SHAP Factors**: `http://localhost:8000/api/v1/wards/01`
- **Point-in-Polygon Lookup**: `http://localhost:8000/api/v1/wards/lookup?lat=23.03&lon=72.58`
- **May 2010 Heatwave Replay**: `http://localhost:8000/api/v1/replay?event=may-2010&date=2010-05-20`
- **What-If Simulator**: `POST http://localhost:8000/api/v1/whatif` with `{"ward_id": "01", "temperature": 40, "humidity": 70}`
- **Model Card**: `http://localhost:8000/api/v1/model`

### 5. Run the Test Suite
```powershell
python -m pytest backend/tests/test_heatwatch.py -v
```
