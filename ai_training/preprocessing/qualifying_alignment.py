"""Normalisation et alignement temporel des canaux voiture et position."""

import numpy as np
import pandas as pd


MAX_GAP_S = 0.75
POSITION_SCALE_M = 0.1
POSITION_RAW = ["x_raw", "y_raw", "z_raw"]
POSITION_EST_M = ["x_est_m", "y_est_m", "z_est_m"]
CAR_COLUMNS = {
    "speed": "speed_kmh",
    "throttle": "throttle_pct",
    "brake": "brake_raw",
    "rpm": "rpm",
    "n_gear": "gear",
    "drs": "drs_raw",
}


def utc_timestamp(values: pd.Series) -> pd.Series:
    return pd.to_datetime(values, format="ISO8601", utc=True, errors="coerce")


def observed_stream(records: list[dict], columns: dict[str, str]) -> tuple[pd.DataFrame, dict]:
    frame = pd.DataFrame.from_records(records, columns=["date", *columns])
    frame = frame.rename(columns=columns)
    frame["timestamp_utc"] = utc_timestamp(frame.pop("date"))
    frame = frame.dropna(subset=["timestamp_utc"])
    invalid_timestamp_rows = len(records) - len(frame)
    duplicate_timestamp_rows = int(frame["timestamp_utc"].duplicated().sum())
    frame = (
        frame.drop_duplicates(subset="timestamp_utc", keep="last")
        .sort_values("timestamp_utc")
        .reset_index(drop=True)
    )
    for column in columns.values():
        values = pd.to_numeric(frame[column], errors="coerce")
        frame[column] = values.where(np.isfinite(values))
    return frame, {
        "raw_rows": len(records),
        "invalid_timestamp_rows": invalid_timestamp_rows,
        "duplicate_timestamp_rows": duplicate_timestamp_rows,
    }


def normalize_car(records: list[dict]) -> tuple[pd.DataFrame, dict]:
    car, stats = observed_stream(records, CAR_COLUMNS)
    car["speed_kmh"] = car["speed_kmh"].where(car["speed_kmh"].ge(0))
    car["speed_mps"] = car["speed_kmh"] / 3.6
    car["throttle_pct"] = car["throttle_pct"].where(car["throttle_pct"].between(0, 100))
    car["brake_applied"] = car["brake_raw"].map({0: False, 100: True}).astype("boolean")
    car["rpm"] = car["rpm"].where(car["rpm"].ge(0))
    car["gear"] = car["gear"].where(car["gear"].between(0, 8))
    return car, stats


def normalize_position(records: list[dict]) -> tuple[pd.DataFrame, dict]:
    positions, stats = observed_stream(records, dict(zip(("x", "y", "z"), POSITION_RAW)))
    stats["invalid_coordinate_rows"] = int(positions[POSITION_RAW].isna().any(axis=1).sum())
    positions = positions.dropna(subset=POSITION_RAW)
    positions[POSITION_EST_M] = positions[POSITION_RAW].to_numpy() * POSITION_SCALE_M
    return positions, stats


def lap_window(frame: pd.DataFrame, start: pd.Timestamp, end: pd.Timestamp) -> pd.DataFrame:
    first, last = frame["timestamp_utc"].searchsorted([start, end], side="left")
    return frame.iloc[first:last].reset_index(drop=True)


def align_position(car: pd.DataFrame, positions: pd.DataFrame) -> pd.DataFrame:
    """Associe les positions exactes ou encadrées par deux observations du tour."""
    timestamps = car["timestamp_utc"].to_numpy(dtype="datetime64[ns]").astype(np.int64)
    position_time = positions["timestamp_utc"].to_numpy(dtype="datetime64[ns]").astype(np.int64)
    coordinates = positions[POSITION_EST_M].to_numpy(dtype=float)
    result = np.full((len(car), len(POSITION_EST_M)), np.nan)
    provenance = np.full(len(car), "missing", dtype=object)
    gap = np.full(len(car), np.nan)
    if len(positions):
        right = np.searchsorted(position_time, timestamps)
        last = np.minimum(right, len(positions) - 1)
        exact = position_time[last] == timestamps
        result[exact] = coordinates[last[exact]]
        provenance[exact] = "observed"
        gap[exact] = 0

        candidates = np.flatnonzero(~exact & (right > 0) & (right < len(positions)))
        after = right[candidates]
        widths = (position_time[after] - position_time[after - 1]) / 1e9
        bounded = widths <= MAX_GAP_S
        targets = candidates[bounded]
        after = after[bounded]
        before = after - 1
        width = widths[bounded]
        weight = (timestamps[targets] - position_time[before]) / 1e9 / width
        result[targets] = coordinates[before] + weight[:, None] * (
            coordinates[after] - coordinates[before]
        )
        provenance[targets] = "interpolated"
        gap[targets] = width

    output = car.copy()
    output[POSITION_EST_M] = result
    output["position_kind"] = pd.Series(provenance, index=car.index, dtype="string")
    output["position_bracket_s"] = gap
    return output


def estimate_distance(car: pd.DataFrame) -> pd.Series:
    speed = car["speed_mps"]
    delta = car["timestamp_utc"].diff().dt.total_seconds()
    steps = (speed + speed.shift()) * delta * 0.5
    steps = steps.where(delta.gt(0) & delta.le(MAX_GAP_S))
    if len(steps) and pd.notna(speed.iloc[0]):
        steps.iloc[0] = 0.0
    return steps.cumsum(skipna=False)
