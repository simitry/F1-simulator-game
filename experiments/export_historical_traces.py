"""Exporte des mesures de qualification alignées sur les quatre tracés 2024."""

import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd

from ai_training.neural.observations import DRIVERS, LAP_KEYS, prepare_dataset


ROOT = Path(__file__).resolve().parents[1]
BINS = 144


def export(dataset: Path, output: Path) -> None:
    circuit_root = ROOT / "data/circuits"
    observations, provenance = prepare_dataset(dataset, circuit_root)
    split_columns = ["sector_1_s", "sector_2_s", "sector_3_s"]
    laps = pd.read_parquet(dataset / "laps.parquet", columns=[*LAP_KEYS, "lap_time_s", *split_columns])
    observations = observations.merge(laps, on=LAP_KEYS, validate="many_to_one")
    circuits = {}
    for circuit, session in observations.groupby("circuit", sort=True):
        geometry = json.loads((circuit_root / circuit / "2024/circuit.json").read_text(encoding="utf-8"))
        interval = geometry["length_m"] / BINS
        profiles = {}
        for driver in DRIVERS:
            ranked = []
            for (session_key, lap), rows in session.loc[session["driver_code"] == driver].groupby(["session_key", "lap_number"]):
                slot = np.floor(rows["station_m"] / interval).astype(int).clip(0, BINS - 1)
                unique = rows.assign(slot=slot, offset=(rows["station_m"] - (slot + 0.5) * interval).abs())
                unique = unique.sort_values("offset", kind="stable").drop_duplicates("slot").sort_values("slot")
                time = float(rows["lap_time_s"].iloc[0])
                ranked.append((len(unique), time, int(session_key), int(lap), unique))
            covered = [item for item in ranked if item[0] >= 0.8 * BINS]
            if not covered:
                raise ValueError(f"Couverture insuffisante pour {driver} à {circuit}.")
            count, time, session_key, lap, items = min(covered, key=lambda item: (item[1], -item[0], item[2], item[3]))
            samples = [None] * BINS
            for row in items.itertuples():
                samples[row.slot] = [round(float(row.station_m), 3), round(float(row.speed_mps), 4),
                                     round(float(row.throttle), 4), int(row.brake), str(row.position_kind)]
            sectors = [round(float(items[column].iloc[0]), 3) if pd.notna(items[column].iloc[0]) else None for column in split_columns]
            timed = items.loc[items["elapsed_est_s"].between(0, time)].sort_values("elapsed_est_s").drop_duplicates("elapsed_est_s")
            ghost = [[round(float(row.elapsed_est_s), 3), round(float(row.station_m), 2), round(float(row.east_m), 2),
                      round(float(row.north_m), 2), round(float(row.speed_mps), 2)] for row in timed.itertuples()]
            profiles[driver] = {"session": session_key, "lap": lap, "lap_s": time, "coverage": count,
                                "sectors_s": sectors, "samples": samples, "ghost": ghost}
        circuits[circuit] = profiles
    report = {"schema": 1, "dataset": provenance["dataset"], "season": 2024, "bins": BINS,
              "source": "OpenF1", "columns": ["station_estimated_m", "speed_mps", "throttle_fraction", "brake_applied", "position_kind"],
              "circuits": circuits}
    with output.open("w", encoding="utf-8", newline="\n") as out:
        json.dump(report, out, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
        out.write("\n")
    print(f"{sum(map(len, circuits.values()))} tours exportés sur {len(circuits)} circuits.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dataset", type=Path)
    parser.add_argument("--output", type=Path, default=ROOT / "frontend/src/physics/historical-traces.json")
    args = parser.parse_args()
    export(args.dataset, args.output)
