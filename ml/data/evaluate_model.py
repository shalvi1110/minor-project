
import pandas as pd
import numpy as np
import xgboost as xgb
import matplotlib.pyplot as plt

from pathlib import Path

from sklearn.metrics import (
    mean_absolute_error,
    mean_squared_error,
    r2_score,
    precision_score,
    recall_score,
    f1_score
)


# --------------------------------------------------
# 1. PATHS
# --------------------------------------------------

BASE_DIR = Path(__file__).resolve().parent

PROCESSED_DIR = BASE_DIR / "processed"
MODEL_DIR = BASE_DIR / "models"
EVALUATION_DIR = BASE_DIR / "evaluation"

MODEL_FILE = MODEL_DIR / "heatguard_xgboost.json"

TRAIN_FILE = PROCESSED_DIR / "heatguard_train.parquet"
VAL_FILE = PROCESSED_DIR / "heatguard_validation.parquet"
TEST_FILE = PROCESSED_DIR / "heatguard_test.parquet"

TARGET = "heat_health_risk_score"


# --------------------------------------------------
# 2. FEATURES
# --------------------------------------------------

FEATURES = [
    "max_temperature",
    "min_temperature",
    "avg_humidity",
    "avg_wind_speed",
    "max_utci",
    "max_heat_index",
    "max_wbgt",
    "max_solar_radiation",
    "night_min_temperature",
    "utci_3d_mean",
    "hot_run",
    "doy_sin",
    "doy_cos",
    "temperature_rr",
    "night_heat_flag",
    "night_heat_excess",
    "extreme_heat_night",
    "consecutive_hot_nights",
    "population",
    "children_0_6",
    "child_share",
    "sc_share",
    "st_share",
    "sc_st_share",
    "literacy_rate",
    "households",
    "area_km2",
    "density_km2",
    "outdoor_worker_proxy",
    "pop_2021_est"
]


# --------------------------------------------------
# 3. LOAD MODEL AND DATA
# --------------------------------------------------

def load_model():

    print("\nLoading trained XGBoost model...")

    if not MODEL_FILE.exists():
        raise FileNotFoundError(
            f"Model not found: {MODEL_FILE}"
        )

    model = xgb.Booster()

    model.load_model(MODEL_FILE)

    print("Model loaded successfully!")

    return model


def load_datasets():

    print("\nLoading evaluation datasets...")

    files = {
        "Training": TRAIN_FILE,
        "Validation": VAL_FILE,
        "Testing": TEST_FILE
    }

    datasets = {}

    for name, file in files.items():

        if not file.exists():
            raise FileNotFoundError(
                f"{name} dataset not found: {file}"
            )

        df = pd.read_parquet(file)

        required = FEATURES + [
            TARGET,
            "ward_name",
            "date"
        ]

        missing = [
            col for col in required
            if col not in df.columns
        ]

        if missing:
            raise ValueError(
                f"{name} dataset missing columns: {missing}"
            )

        if df[required].isna().any().any():
            raise ValueError(
                f"Missing values in {name} dataset."
            )

        datasets[name] = df

        print(f"{name} shape: {df.shape}")

    return datasets


# --------------------------------------------------
# 4. GENERATE PREDICTIONS
# --------------------------------------------------

def generate_predictions(model, df):

    X = df[FEATURES].copy()

    # Match the feature order used during training
    dmatrix = xgb.DMatrix(
        X,
        feature_names=FEATURES
    )

    predictions = model.predict(dmatrix)

    return predictions


# --------------------------------------------------
# 5. CALCULATE REGRESSION METRICS
# --------------------------------------------------

def calculate_metrics(actual, predicted):

    mae = mean_absolute_error(
        actual,
        predicted
    )

    rmse = np.sqrt(
        mean_squared_error(
            actual,
            predicted
        )
    )

    r2 = r2_score(
        actual,
        predicted
    )

    return {
        "MAE": mae,
        "RMSE": rmse,
        "R2": r2
    }


def evaluate_all_datasets(model, datasets):

    print("\n" + "=" * 60)
    print("OVERALL MODEL PERFORMANCE")
    print("=" * 60)

    results = []

    for name, df in datasets.items():

        actual = df[TARGET]

        predicted = generate_predictions(
            model,
            df
        )

        metrics = calculate_metrics(
            actual,
            predicted
        )

        results.append({
            "Dataset": name,
            **metrics
        })

        print(f"\n{name.upper()} RESULTS")

        print(f"MAE  : {metrics['MAE']:.4f}")
        print(f"RMSE : {metrics['RMSE']:.4f}")
        print(f"R2   : {metrics['R2']:.4f}")

    results_df = pd.DataFrame(results)

    results_df.to_csv(
        EVALUATION_DIR / "overall_metrics.csv",
        index=False
    )

    return results_df


# --------------------------------------------------
# 6. PREPARE TEST PREDICTIONS
# --------------------------------------------------

def prepare_test_predictions(model, test_df):

    print("\nGenerating test predictions...")

    result = test_df[
        [
            "ward_name",
            "date",
            TARGET
        ]
    ].copy()

    result["predicted_risk_score"] = (
        generate_predictions(
            model,
            test_df
        )
    )

    result["residual"] = (
        result[TARGET]
        - result["predicted_risk_score"]
    )

    result["absolute_error"] = (
        result["residual"].abs()
    )

    result.to_parquet(
        EVALUATION_DIR / "test_predictions.parquet",
        index=False
    )

    return result


# --------------------------------------------------
# 7. ACTUAL VS PREDICTED PLOT
# --------------------------------------------------

def plot_actual_vs_predicted(result):

    print("\nGenerating actual vs predicted plot...")

    actual = result[TARGET]

    predicted = result["predicted_risk_score"]

    plt.figure(figsize=(9, 7))

    plt.scatter(
        actual,
        predicted,
        alpha=0.25
    )

    plt.plot(
        [0, 100],
        [0, 100],
        linestyle="--"
    )

    plt.xlabel("Actual Risk Score")

    plt.ylabel("Predicted Risk Score")

    plt.title(
        "HeatGuard: Actual vs Predicted Risk Scores"
    )

    plt.xlim(0, 100)
    plt.ylim(0, 100)

    plt.tight_layout()

    plt.savefig(
        EVALUATION_DIR / "actual_vs_predicted.png",
        dpi=300
    )

    plt.close()


# --------------------------------------------------
# 8. RESIDUAL ANALYSIS
# --------------------------------------------------

def plot_residuals(result):

    print("\nGenerating residual distribution...")

    plt.figure(figsize=(9, 6))

    plt.hist(
        result["residual"],
        bins=50,
        edgecolor="black"
    )

    plt.axvline(
        0,
        linestyle="--"
    )

    plt.xlabel("Residual (Actual - Predicted)")

    plt.ylabel("Frequency")

    plt.title(
        "HeatGuard: Prediction Residual Distribution"
    )

    plt.tight_layout()

    plt.savefig(
        EVALUATION_DIR / "residual_distribution.png",
        dpi=300
    )

    plt.close()


# --------------------------------------------------
# 9. SEASONAL PERFORMANCE
# --------------------------------------------------

def evaluate_seasonal_performance(result):

    print("\n" + "=" * 60)
    print("SEASONAL PERFORMANCE")
    print("=" * 60)

    result = result.copy()

    result["date"] = pd.to_datetime(
        result["date"]
    )

    month = result["date"].dt.month

    conditions = [
        month.isin([3, 4, 5]),
        month.isin([6, 7, 8, 9]),
        month.isin([10, 11]),
        month.isin([12, 1, 2])
    ]

    labels = [
        "Summer",
        "Monsoon",
        "Post-Monsoon",
        "Winter"
    ]

    result["season"] = np.select(
        conditions,
        labels,
        default="Unknown"
    )

    seasonal_results = []

    for season, group in result.groupby("season"):

        metrics = calculate_metrics(
            group[TARGET],
            group["predicted_risk_score"]
        )

        seasonal_results.append({
            "Season": season,
            "Records": len(group),
            **metrics
        })

    seasonal_df = pd.DataFrame(
        seasonal_results
    )

    print(
        seasonal_df.to_string(index=False)
    )

    seasonal_df.to_csv(
        EVALUATION_DIR / "seasonal_metrics.csv",
        index=False
    )

    return seasonal_df


# --------------------------------------------------
# 10. HIGH-RISK PERFORMANCE
# --------------------------------------------------

def evaluate_high_risk(result):

    print("\n" + "=" * 60)
    print("HIGH-RISK PREDICTION EVALUATION")
    print("=" * 60)

    thresholds = [60, 80, 90]

    results = []

    for threshold in thresholds:

        actual_high = (
            result[TARGET] >= threshold
        )

        predicted_high = (
            result["predicted_risk_score"]
            >= threshold
        )

        precision = precision_score(
            actual_high,
            predicted_high,
            zero_division=0
        )

        recall = recall_score(
            actual_high,
            predicted_high,
            zero_division=0
        )

        f1 = f1_score(
            actual_high,
            predicted_high,
            zero_division=0
        )

        actual_count = int(
            actual_high.sum()
        )

        detected_count = int(
            (actual_high & predicted_high).sum()
        )

        results.append({

            "Risk_Threshold": threshold,

            "Actual_High_Risk_Records":
                actual_count,

            "Correctly_Detected":
                detected_count,

            "Precision": precision,

            "Recall": recall,

            "F1_Score": f1

        })

        print(f"\nRisk threshold: {threshold}")

        print(
            "Actual high-risk records:",
            actual_count
        )

        print(
            "Correctly detected:",
            detected_count
        )

        print(
            f"Precision: {precision:.4f}"
        )

        print(
            f"Recall: {recall:.4f}"
        )

        print(
            f"F1 Score: {f1:.4f}"
        )

    high_risk_df = pd.DataFrame(
        results
    )

    high_risk_df.to_csv(
        EVALUATION_DIR / "high_risk_metrics.csv",
        index=False
    )

    return high_risk_df


# --------------------------------------------------
# 11. ERROR ANALYSIS BY RISK CATEGORY
# --------------------------------------------------

def evaluate_risk_categories(result):

    print("\n" + "=" * 60)
    print("ERROR BY RISK CATEGORY")
    print("=" * 60)

    result = result.copy()

    bins = [
        -0.01,
        20,
        40,
        60,
        80,
        100
    ]

    labels = [
        "Very Low",
        "Low",
        "Moderate",
        "High",
        "Very High"
    ]

    result["actual_category"] = pd.cut(
        result[TARGET],
        bins=bins,
        labels=labels
    )

    category_results = (
        result.groupby(
            "actual_category",
            observed=False
        )
        .agg(
            Records=("absolute_error", "count"),
            MAE=("absolute_error", "mean"),
            Mean_Actual=(TARGET, "mean"),
            Mean_Predicted=(
                "predicted_risk_score",
                "mean"
            )
        )
        .reset_index()
    )

    print(
        category_results.to_string(index=False)
    )

    category_results.to_csv(
        EVALUATION_DIR / "category_error_analysis.csv",
        index=False
    )

    return category_results


# --------------------------------------------------
# 12. FEATURE IMPORTANCE
# --------------------------------------------------

def plot_feature_importance(model):

    print("\nGenerating feature importance plot...")

    importance = model.get_score(
        importance_type="gain"
    )

    importance_df = pd.DataFrame(
        importance.items(),
        columns=["feature", "importance"]
    )

    importance_df = importance_df.sort_values(
        "importance",
        ascending=True
    )

    plt.figure(figsize=(10, 9))

    plt.barh(
        importance_df["feature"],
        importance_df["importance"]
    )

    plt.xlabel("Importance (Gain)")

    plt.title(
        "HeatGuard XGBoost Feature Importance"
    )

    plt.tight_layout()

    plt.savefig(
        EVALUATION_DIR / "feature_importance.png",
        dpi=300
    )

    plt.close()


# --------------------------------------------------
# 13. MAIN
# --------------------------------------------------

def main():

    print("=" * 60)
    print("HEATGUARD - MODEL EVALUATION")
    print("=" * 60)

    EVALUATION_DIR.mkdir(
        parents=True,
        exist_ok=True
    )

    model = load_model()

    datasets = load_datasets()

    # Overall metrics
    evaluate_all_datasets(
        model,
        datasets
    )

    # Test predictions
    test_result = prepare_test_predictions(
        model,
        datasets["Testing"]
    )

    # Plots
    plot_actual_vs_predicted(
        test_result
    )

    plot_residuals(
        test_result
    )

    plot_feature_importance(
        model
    )

    # Seasonal evaluation
    evaluate_seasonal_performance(
        test_result
    )

    # High-risk evaluation
    evaluate_high_risk(
        test_result
    )

    # Risk category error analysis
    evaluate_risk_categories(
        test_result
    )

    print("\n" + "=" * 60)
    print("MODEL EVALUATION COMPLETED!")
    print("=" * 60)

    print(
        "\nAll evaluation results saved inside:",
        EVALUATION_DIR
    )


if __name__ == "__main__":
    main()
