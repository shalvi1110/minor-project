---
document_name: HeatWatch Ahmedabad Project Architecture ML Model and Risk Methodology
source_url: https://github.com/shalvi1110/minor-project
category: project_documentation
publication_date: 2026
---

# HeatWatch Ahmedabad — System Overview & Methodology

HeatWatch Ahmedabad is a ward-level Heat-Health Early Warning System covering all 48 Ahmedabad Municipal Corporation (AMC) wards (numbered 01 to 48). It forecasts daily 0–100 Heat-Health Risk Scores five days ahead, explains the drivers behind each ward's score, and supports a human-in-the-loop multilingual alert workflow (English, Hindi, Gujarati).

## Thermal Stress Indices
- **UTCI (Universal Thermal Climate Index)**: Feels-like temperature combining air temperature, humidity, wind speed, and mean radiant temperature (solar radiation). Normalized from 26 °C (0) to 46 °C (100), carrying 35% of the heat hazard score.
- **WBGT (Wet-Bulb Globe Temperature)**: Measures combined heat and humidity stress (especially important for outdoor workers). Normalized from 18 °C (0) to 32 °C (100), carrying 25% of the hazard score. Uses the Bureau of Meteorology shade approximation.
- **Heat Index (HI)**: Feels-like temperature combining air temperature and relative humidity. Normalized from 27 °C (0) to 54 °C (100), carrying 15% of the hazard score.
- **Nighttime Minimum Temperature**: Measures lack of overnight cooling recovery. Normalized from 20 °C (0) to 30 °C (100), carrying 15% of the hazard score.
- **Consecutive Hot Nights (≥ 28 °C)**: Normalized from 0 to 5 consecutive nights, carrying 10% of the hazard score.

## Risk Score Formula & Thresholds
The 0–100 Heat-Health Risk Score combines **75% Heat Hazard** and **25% Ward Vulnerability** (population density 30%, child share 20%, outdoor worker proxy 20%, SC/ST share 15%, inverse literacy 15% in the vulnerability index).
- **Low**: 0 to < 25 (routine monitoring)
- **Moderate**: 25 to < 50 (hydration and shade messaging)
- **High**: 50 to < 75 (auto-draft alert triggered; cooling centres 11 am–5 pm)
- **Extreme**: 75 to 100 (auto-draft alert triggered; extended cooling centres, mobile water, ambulance pre-positioning)

There is no single fixed air-temperature cutoff (like Tmax > 40 °C); a more vulnerable ward can reach High risk at a lower temperature than a less vulnerable ward.

## Machine Learning Model (risk_xgb_v1)
- Monotone-constrained **XGBoost Regressor** trained on 2010–2022 data, validated on 2023–2024, and tested on 2025.
- Uses 30 weather, thermal, temporal, and Census demographic features with 16 monotonicity constraints so higher heat or vulnerability never reduces predicted risk.
- Test metrics: **MAE = 0.645**, **RMSE = 0.8786**, **R² = 0.9971**, **High+ Recall = 97.79%** (outperforming the simple `Tmax > 40 °C` rule baseline which has MAE = 33.34 and Recall = 10.72%).
- Explains individual ward predictions using **SHAP** top-3 contributing factors.
- Calibrated against published city-level mortality anchors (Azhar et al. 2014 for the May 2010 Ahmedabad heatwave; de Bont et al. 2024 for 10 Indian cities). Labels are knowledge-guided, not observed ward-level death counts.

## Database & Alert Safety
- **PostgreSQL** with 7 tables (`wards`, `ward_demographics`, `weather_daily`, `risk_forecast`, `alerts`, `model_registry`, `mortality_anchors`) and a `latest_risk` view that always serves the single latest forecast run (`MAX(issue_date)`).
- Automatic fallback to local Parquet/GeoJSON cache when offline.
- **Human-in-the-loop alerts**: The scheduler runs every 3 hours (`:05 IST`) and only creates `draft` alerts for High/Extreme wards. Sending requires an `approver` JWT login and explicit approval; `DRY_RUN=true` is supported for safe testing.
