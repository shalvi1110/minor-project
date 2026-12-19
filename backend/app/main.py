"""FastAPI application for Ahmedabad Heat-Health Early Warning System (Section 7)."""

import logging
import os
import time
from contextlib import asynccontextmanager

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
from fastapi import Depends, FastAPI, HTTPException, Query, Request, status
from fastapi.middleware.cors import CORSMiddleware

from backend.app.schemas import (
    AlertDraftRequest,
    AlertOut,
    AlertSendRequest,
    HealthResponse,
    LoginRequest,
    ModelCardResponse,
    RiskMapResponse,
    SummaryResponse,
    TokenResponse,
    WardDetailResponse,
    WardLookupResponse,
    WhatIfRequest,
    WhatIfResponse,
)
from backend.app.services.advice import get_recommendations
from backend.app.services.auth import (
    authenticate_user,
    create_access_token,
    get_current_user,
    require_approver,
)
from backend.app.services.pipeline import run_forecast_pipeline
from backend.app.services.store import store
from backend.app.services.twilio_service import send_whatsapp_alert
from backend.chatbot.router import router as chatbot_router
from ml.predict import build_whatif_features, get_meta, predict_wards

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("heatwatch.api")

scheduler = BackgroundScheduler(timezone="Asia/Kolkata")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Startup: run forecast pipeline once so demo never opens on empty data
    use_net = os.getenv("HEATWATCH_OFFLINE", "0") != "1"
    run_forecast_pipeline(use_network=use_net)
    if not scheduler.running:
        scheduler.add_job(
            run_forecast_pipeline,
            CronTrigger(hour="*/3", minute=5, timezone="Asia/Kolkata"),
            id="forecast_ingest",
            replace_existing=True,
        )
        scheduler.start()
    yield
    if scheduler.running:
        scheduler.shutdown(wait=False)


app = FastAPI(
    title="HeatWatch Ahmedabad API",
    description="Heat-Health Early Warning System for Ahmedabad (48 AMC wards)",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(chatbot_router)


@app.middleware("http")
async def timing_middleware(request: Request, call_next):
    start = time.perf_counter()
    response = await call_next(request)
    elapsed_ms = (time.perf_counter() - start) * 1000.0
    logger.info("%s %s -> %s (%.1f ms)", request.method, request.url.path, response.status_code, elapsed_ms)
    response.headers["X-Process-Time-Ms"] = f"{elapsed_ms:.1f}"
    return response


@app.get("/health", response_model=HealthResponse)
def health():
    db_ok, pgis_ok = store.db_status()
    return HealthResponse(
        status="ok",
        last_ingest=store.last_ingest,
        data_status="fresh" if store.data_status == "fresh" else "stale",
        db_connected=db_ok,
        postgis_enabled=pgis_ok,
        ward_count=store.get_ward_count(),
    )


@app.post("/api/v1/auth/login", response_model=TokenResponse)
def login(body: LoginRequest):
    user = authenticate_user(body.username, body.password)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password",
        )
    token = create_access_token(user["username"], user["role"])
    return TokenResponse(
        access_token=token,
        username=user["username"],
        role=user["role"],
    )


@app.get("/api/v1/risk/map", response_model=RiskMapResponse)
def risk_map(day: int = Query(default=0, ge=0, le=4)):
    return store.get_risk_map(day=day)


@app.get("/api/v1/summary", response_model=SummaryResponse)
def summary():
    return store.get_summary()


@app.get("/api/v1/wards/lookup", response_model=WardLookupResponse)
def ward_lookup(lat: float = Query(...), lon: float = Query(...)):
    res = store.lookup_ward(lat=lat, lon=lon)
    if not res:
        raise HTTPException(status_code=404, detail="Point is outside Ahmedabad 48 ward boundaries")
    return res


@app.get("/api/v1/wards/{ward_id}", response_model=WardDetailResponse)
def ward_detail(ward_id: str):
    res = store.get_ward_detail(ward_id)
    if not res:
        raise HTTPException(status_code=404, detail=f"Ward {ward_id} not found")
    return res


@app.post("/api/v1/whatif", response_model=WhatIfResponse)
def whatif(body: WhatIfRequest):
    try:
        feat_df = build_whatif_features(
            ward_id=body.ward_id,
            max_temperature=body.temperature,
            avg_humidity=body.humidity,
            avg_wind_speed=body.wind_speed,
            max_solar_radiation=body.solar_radiation,
            night_min_temperature=body.night_min_temperature,
            hot_run=body.hot_run,
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    preds = predict_wards(feat_df).iloc[0]
    row = feat_df.iloc[0]
    wid = str(body.ward_id).zfill(2)
    detail = store.get_ward_detail(wid)
    wname = detail["ward_name"] if detail else wid

    return WhatIfResponse(
        ward_id=wid,
        ward_name=wname,
        risk_score=float(preds["risk_score"]),
        category=preds["category"],
        rr_est=float(preds["rr_est"]),
        excess_deaths_est=preds["excess_deaths_est"],
        utci_max=round(float(row["max_utci"]), 2),
        wbgt_max=round(float(row["max_wbgt"]), 2),
        hi_max=round(float(row["max_heat_index"]), 2),
        top_factors=preds["top_factors"],
        recommendations=get_recommendations(preds["category"]),
    )


@app.get("/api/v1/replay", response_model=RiskMapResponse)
def replay(
    event: str = Query(default="may-2010"),
    date: str = Query(default="2010-05-20"),
):
    try:
        return store.get_replay_map(date_str=date)
    except (ValueError, FileNotFoundError) as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/api/v1/alerts", response_model=list[AlertOut])
def list_alerts():
    return store.list_alerts()


@app.post("/api/v1/alerts/draft", response_model=AlertOut)
def draft_alert(body: AlertDraftRequest, user: dict = Depends(get_current_user)):
    return store.create_alert_draft(
        ward_ids=body.ward_ids,
        level=body.level,
        language=body.language,
        channel=body.channel,
        created_by=user["username"],
        target_date=body.target_date,
    )


@app.post("/api/v1/alerts/{alert_id}/approve", response_model=AlertOut)
def approve_alert(alert_id: int, user: dict = Depends(require_approver)):
    existing = store.get_alert(alert_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Alert not found")
    if existing["status"] != "draft":
        raise HTTPException(
            status_code=400,
            detail=f"Cannot approve alert in '{existing['status']}' state (must be 'draft')",
        )
    updated = store.approve_alert(alert_id, approved_by=user["username"])
    if not updated:
        raise HTTPException(status_code=400, detail="Alert approval failed")
    return updated


@app.post("/api/v1/alerts/{alert_id}/send", response_model=AlertOut)
def send_alert(
    alert_id: int,
    body: AlertSendRequest | None = None,
    _user: dict = Depends(require_approver),
):
    existing = store.get_alert(alert_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Alert not found")
    if existing["status"] != "approved":
        raise HTTPException(
            status_code=400,
            detail=f"Cannot send alert in '{existing['status']}' state (must be 'approved' first)",
        )
    to_number = body.to_number if body else None
    result = send_whatsapp_alert(alert_id=alert_id, message=existing["message"], to_number=to_number)
    if result.get("status") == "failed":
        raise HTTPException(
            status_code=502,
            detail=result.get("error") or f"WhatsApp delivery failed ({result.get('mode', 'unknown')})",
        )
    updated = store.mark_alert_sent(alert_id, provider_ref=result["provider_ref"])
    if not updated:
        raise HTTPException(status_code=500, detail="Failed to update alert status to sent")
    return updated


@app.get("/api/v1/model", response_model=ModelCardResponse)
def model_card():
    meta = get_meta()
    return ModelCardResponse(
        version=meta["model_version"],
        trained_at=meta["trained_at"],
        features=meta["features"],
        metrics=meta["metrics"],
        vulnerability_sensitivity_spearman=meta["vulnerability_sensitivity_spearman"],
        anchor_checks=meta["anchor_checks"],
        caveats=meta["caveats"],
    )
