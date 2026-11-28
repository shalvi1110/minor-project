
import pandas as pd
import numpy as np
import xgboost as xgb

from pathlib import Path
from sklearn.metrics import (
    mean_absolute_error,
    mean_squared_error,
    r2_score
)


# --------------------------------------------------
# 1. PATHS
# --------------------------------------------------

BASE_DIR = Path(__file__).resolve().parent
PROCESSED_DIR = BASE_DIR / "processed"
MODEL_DIR = BASE_DIR / "models"

TRAIN_FILE = PROCESSED_DIR / "heatguard_train.parquet"
VAL_FILE = PROCESSED_DIR / "heatguard_validation.parquet"
TEST_FILE = PROCESSED_DIR / "heatguard_test.parquet"

MODEL_FILE = MODEL_DIR / "heatguard_xgboost.json"


# --------------------------------------------------
# 2. CONFIGURATION
# --------------------------------------------------

TARGET = "heat_health_risk_score"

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
# 3. LOAD DATASETS
# --------------------------------------------------

def load_datasets():

    print("\nLoading training datasets...")

    train_df = pd.read_parquet(TRAIN_FILE)
    val_df = pd.read_parquet(VAL_FILE)
    test_df = pd.read_parquet(TEST_FILE)

    print("Training shape:", train_df.shape)
    print("Validation shape:", val_df.shape)
    print("Testing shape:", test_df.shape)

    return train_df, val_df, test_df


# --------------------------------------------------
# 4. PREPARE INPUTS
# --------------------------------------------------

def prepare_inputs(train_df, val_df, test_df):

    print("\nPreparing model inputs...")

    for name, df in [
        ("Training", train_df),
        ("Validation", val_df),
        ("Testing", test_df)
    ]:

        missing = [
            col for col in FEATURES + [TARGET]
            if col not in df.columns
        ]

        if missing:
            raise ValueError(
                f"{name} dataset is missing columns: {missing}"
            )

        if df[FEATURES + [TARGET]].isna().any().any():
            raise ValueError(
                f"Missing values found in {name} dataset."
            )

    X_train = train_df[FEATURES]
    y_train = train_df[TARGET]

    X_val = val_df[FEATURES]
    y_val = val_df[TARGET]

    X_test = test_df[FEATURES]
    y_test = test_df[TARGET]

    return X_train, y_train, X_val, y_val, X_test, y_test


# --------------------------------------------------
# 5. TRAIN XGBOOST
# --------------------------------------------------

def train_model(
    X_train, y_train,
    X_val, y_val
):

    print("\nTraining XGBoost model...")

    dtrain = xgb.DMatrix(
        X_train,
        label=y_train,
        feature_names=FEATURES
    )

    dval = xgb.DMatrix(
        X_val,
        label=y_val,
        feature_names=FEATURES
    )

    params = {
        "objective": "reg:squarederror",
        "eval_metric": "rmse",
        "max_depth": 6,
        "learning_rate": 0.05,
        "subsample": 0.8,
        "colsample_bytree": 0.8,
        "min_child_weight": 5,
        "reg_alpha": 0.1,
        "reg_lambda": 1.0,
        "seed": 42,
        "tree_method": "hist"
    }

    model = xgb.train(
        params=params,
        dtrain=dtrain,
        num_boost_round=1500,
        evals=[
            (dtrain, "train"),
            (dval, "validation")
        ],
        early_stopping_rounds=50,
        verbose_eval=100
    )

    print("\nTraining completed!")

    print(
        "Best iteration:",
        model.best_iteration
    )

    print(
        "Best validation RMSE:",
        model.best_score
    )

    return model


# --------------------------------------------------
# 6. EVALUATE MODEL
# --------------------------------------------------

def evaluate_model(
    model,
    X,
    y,
    dataset_name
):

    print(f"\n{dataset_name} Evaluation")
    print("-" * 45)

    dmatrix = xgb.DMatrix(
        X,
        feature_names=FEATURES
    )

    predictions = model.predict(
        dmatrix,
        iteration_range=(0, model.best_iteration + 1)
    )

    mae = mean_absolute_error(
        y,
        predictions
    )

    rmse = np.sqrt(
        mean_squared_error(y, predictions)
    )

    r2 = r2_score(
        y,
        predictions
    )

    print(f"MAE  : {mae:.4f}")
    print(f"RMSE : {rmse:.4f}")
    print(f"R2   : {r2:.4f}")

    return predictions


# --------------------------------------------------
# 7. FEATURE IMPORTANCE
# --------------------------------------------------
def show_feature_importance(model):

    print("\nFeature Importance")
    print("-" * 45)

    importance = model.get_score(
        importance_type="gain"
    )

    importance_df = pd.DataFrame(
        importance.items(),
        columns=["feature", "importance"]
    )

    importance_df = importance_df.sort_values(
        by="importance",
        ascending=False
    )

    print(importance_df.to_string(index=False))

    # Create models directory if it doesn't exist
    MODEL_DIR.mkdir(
        parents=True,
        exist_ok=True
    )

    importance_df.to_csv(
        MODEL_DIR / "feature_importance.csv",
        index=False
    )

    print("\nFeature importance saved successfully!")

# --------------------------------------------------
# 8. SAVE MODEL
# --------------------------------------------------

def save_model(model):

    MODEL_DIR.mkdir(
        parents=True,
        exist_ok=True
    )

    model.save_model(MODEL_FILE)

    print("\nModel saved successfully!")
    print("Model path:", MODEL_FILE)


# --------------------------------------------------
# 9. MAIN
# --------------------------------------------------

def main():

    print("=" * 55)
    print("HEATGUARD - XGBOOST MODEL TRAINING")
    print("=" * 55)

    train_df, val_df, test_df = load_datasets()

    (
        X_train, y_train,
        X_val, y_val,
        X_test, y_test
    ) = prepare_inputs(
        train_df,
        val_df,
        test_df
    )

    model = train_model(
        X_train,
        y_train,
        X_val,
        y_val
    )

    # Evaluate on validation data
    evaluate_model(
        model,
        X_val,
        y_val,
        "VALIDATION"
    )

    # Final evaluation on unseen 2025 data
    evaluate_model(
        model,
        X_test,
        y_test,
        "TEST"
    )

    show_feature_importance(model)

    save_model(model)

    print("\n" + "=" * 55)
    print("HEATGUARD MODEL TRAINING COMPLETED!")
    print("=" * 55)


if __name__ == "__main__":
    main()
