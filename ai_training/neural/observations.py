"""Observations géométriques communes à l'imitation et au simulateur."""

import json
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.spatial import cKDTree


SPLITS = {"train": ("monza", "silverstone"), "validation": ("spa",), "test": ("jeddah",)}
OFFSETS_M = (-120, -90, -60, -35, -15, 0, 15, 35, 55, 80, 110, 145, 190, 245, 310)
SMOOTHING_M = (-10, -5, 0, 5, 10)
FEATURES = tuple(f"curvature_{offset:+d}m" for offset in OFFSETS_M)
DRIVERS = ("VER", "HAM", "LEC", "NOR")
LAP_KEYS = ["session_key", "circuit", "driver_code", "lap_number"]
MAX_POSITION_ERROR_M = 12


def geometry_features(stations: np.ndarray, track: dict) -> np.ndarray:
    geometry = track["geometry"]
    offsets = np.asarray(OFFSETS_M)[:, None] + np.asarray(SMOOTHING_M)[None, :]
    samples = (stations[:, None, None] + offsets) % track["length_m"]
    curvature = np.interp(samples, geometry["stations_m"], geometry["curvature_per_m"])
    return np.abs(curvature).mean(axis=2).astype(np.float32)


def register_frame(axis: np.ndarray, samples: np.ndarray) -> tuple[float, np.ndarray, np.ndarray]:
    """Calibrer le repère OpenF1 par rotation et translation rigides."""
    tree = cKDTree(axis)
    samples = samples[::max(1, len(samples) // 1000)]
    axis_midpoint = (axis.max(axis=0) + axis.min(axis=0)) / 2
    best = None
    for angle in np.linspace(0, 2 * np.pi, 12, endpoint=False):
        cosine, sine = np.cos(angle), np.sin(angle)
        rotation = np.array([[cosine, sine], [-sine, cosine]])
        rotated = samples @ rotation
        shift = axis_midpoint - (rotated.max(axis=0) + rotated.min(axis=0)) / 2
        for _ in range(35):
            distance, nearest = tree.query(samples @ rotation + shift)
            keep = distance <= np.quantile(distance, 0.85)
            left, right = samples[keep], axis[nearest[keep]]
            centroid, target = left.mean(axis=0), right.mean(axis=0)
            u, _, vt = np.linalg.svd((left - centroid).T @ (right - target))
            rotation = u @ np.diag([1, np.linalg.det(u @ vt)]) @ vt
            shift = target - centroid @ rotation
        score = float(np.median(tree.query(samples @ rotation + shift)[0]))
        if best is None or score < best[0]:
            best = score, rotation, shift
    if best is None or best[0] > 8:
        raise ValueError("La calibration OpenF1 ne correspond pas à la géométrie.")
    return best


def prepare_dataset(folder: Path, circuit_root: Path) -> tuple[pd.DataFrame, dict]:
    manifest = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))
    laps = pd.read_parquet(folder / "laps.parquet", columns=[*LAP_KEYS, "lap_time_s"])
    fast = laps["lap_time_s"] <= 1.045 * laps.groupby(["session_key", "driver_code"])["lap_time_s"].transform("min")
    telemetry = pd.read_parquet(folder / "telemetry.parquet", columns=[
        *LAP_KEYS, "x_est_m", "y_est_m", "speed_mps", "throttle_pct", "brake_applied", "position_kind", "elapsed_est_s",
    ])
    telemetry = telemetry.merge(laps.loc[fast, LAP_KEYS], on=LAP_KEYS, validate="many_to_one")
    telemetry = telemetry.dropna(subset=["x_est_m", "y_est_m", "speed_mps", "throttle_pct", "brake_applied"])
    telemetry = telemetry.loc[telemetry["speed_mps"].between(10, 105)].copy()
    telemetry["throttle"] = telemetry["throttle_pct"] / 100
    telemetry["brake"] = telemetry["brake_applied"].astype(np.float32)

    frames = []
    calibration = {}
    assignments = {circuit: split for split, circuits in SPLITS.items() for circuit in circuits}
    for circuit, records in telemetry.groupby("circuit", sort=True):
        track = json.loads((circuit_root / circuit / str(manifest["season"]) / "circuit.json").read_text(encoding="utf-8"))
        stations = np.arange(0, track["length_m"], 1.0)
        geometry = track["geometry"]
        axis = np.column_stack([
            np.interp(stations, geometry["stations_m"], coordinate)
            for coordinate in np.asarray(geometry["centerline"]).T
        ])
        points = records[["x_est_m", "y_est_m"]].to_numpy()
        score, rotation, shift = register_frame(axis, points)
        aligned = points @ rotation + shift
        distance, projected = cKDTree(axis).query(aligned)
        keep = distance <= MAX_POSITION_ERROR_M
        usable = records.loc[keep].reset_index(drop=True)
        features = geometry_features(stations[projected[keep]], track)
        usable = usable.assign(split=assignments[circuit], station_m=stations[projected[keep]], east_m=aligned[keep, 0], north_m=aligned[keep, 1])
        frames.append(pd.concat([usable, pd.DataFrame(features, columns=FEATURES)], axis=1))
        calibration[circuit] = {
            "median_error_m": round(score, 3), "retained": int(keep.sum()), "rejected": int((~keep).sum()),
            "session_keys": sorted(int(key) for key in usable["session_key"].unique()),
            "position_samples": {str(kind): int(count) for kind, count in usable["position_kind"].value_counts().items()},
        }
    return pd.concat(frames, ignore_index=True), {"dataset": manifest["dataset_id"], "alignment": calibration}
