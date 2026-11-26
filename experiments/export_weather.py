"""Exporte les relevés météo OpenF1 normalisés pour le rejeu local."""
import argparse
import json
from pathlib import Path

import pandas as pd


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", type=Path, required=True)
    parser.add_argument("--output", type=Path, default=Path("frontend/src/physics/weather-history.json"))
    args = parser.parse_args()
    sessions = pd.read_parquet(args.dataset / "sessions.parquet").set_index("session_key")
    weather = pd.read_parquet(args.dataset / "weather.parquet")
    history = {}
    for key, group in weather.groupby("session_key"):
        session = sessions.loc[key]
        data = group.loc[group.timestamp_utc >= session.scheduled_start_utc].sort_values("timestamp_utc")
        data = data.drop_duplicates(subset="timestamp_utc")
        data = data.dropna(subset=["air_temperature", "track_temperature", "humidity", "wind_speed", "rainfall"])
        first = data.timestamp_utc.iloc[0]
        records = [
            [round((row.timestamp_utc - first).total_seconds(), 3), row.air_temperature, row.track_temperature,
             round(row.humidity / 100, 4), row.wind_speed, 0.55 if row.rainfall else 0]
            for row in data.itertuples(index=False)
        ]
        history[session.circuit] = {"session": int(key), "start_utc": first.isoformat(), "records": records}
    payload = {"source": "OpenF1", "dataset": args.dataset.name, "rainfall_intensity_estimated": True, "circuits": history}
    args.output.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
