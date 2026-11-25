"""Construit le dataset Parquet des quatre séances de qualifications 2024."""

import argparse
import hashlib
import json
from pathlib import Path

import pandas as pd

from ai_training.collection.archive_client import ArchiveClient, encode_json
from ai_training.collection.qualifying_sources import (
    DEFAULT_CACHE,
    DRIVERS,
    EVENTS,
    ROOT,
    SEASON,
    SESSION_FEEDS,
    load_event,
    load_sessions,
)
from ai_training.preprocessing.qualifying_alignment import MAX_GAP_S, POSITION_SCALE_M, utc_timestamp
from ai_training.preprocessing.qualifying_laps import MIN_LAP_SPAN, SECTOR_TOLERANCE_S, driver_dataset
from ai_training.preprocessing.qualifying_report import draw_trajectories, render_quality_report


SCHEMA_VERSION = 1
DEFAULT_OUTPUT = ROOT / "data" / "processed" / "qualifying-2024"
DEFAULT_REPORTS = ROOT / "reports" / "local" / "qualifying-2024"
WEATHER_COLUMNS = [
    "date", "air_temperature", "track_temperature", "humidity", "pressure",
    "rainfall", "wind_direction", "wind_speed",
]
STINT_COLUMNS = ["driver_number", "stint_number", "lap_start", "lap_end", "compound", "tyre_age_at_start"]


def write_json(path: Path, value) -> None:
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")


def build(client: ArchiveClient, output_root: Path, reports_root: Path) -> dict:
    sessions = load_sessions(client)
    reports, session_rows, laps, telemetry, positions, weather, stints = [], [], [], [], [], [], []
    for event in EVENTS:
        session = sessions[event.circuit]
        feeds = load_event(client, event, session)
        context = {
            "season": SEASON,
            "circuit": event.circuit,
            "event": feeds["event_name"],
            "round": event.round,
            "session_key": session["session_key"],
        }
        session_rows.append({
            **context,
            "meeting_key": session["meeting_key"],
            "session_type": "qualifying",
            "scheduled_start_utc": pd.Timestamp(session["date_start"]),
        })
        weather_frame = pd.DataFrame.from_records(feeds["weather"], columns=WEATHER_COLUMNS)
        weather_frame["timestamp_utc"] = utc_timestamp(weather_frame.pop("date"))
        weather_frame = weather_frame.dropna(subset="timestamp_utc").sort_values("timestamp_utc")
        weather.append(weather_frame.assign(**context))
        stint_rows = [row for row in feeds["stints"] if row["driver_number"] in DRIVERS.values()]
        stint_frame = pd.DataFrame.from_records(stint_rows, columns=STINT_COLUMNS)
        stints.append(stint_frame.assign(**context))

        quality = {}
        for code in DRIVERS:
            data = driver_dataset(event, session, feeds, code)
            laps.extend(data.laps)
            telemetry.extend(data.telemetry)
            positions.extend(data.positions)
            quality[code] = data.quality
        reports.append({
            **context,
            "name": event.name,
            "date": event.date,
            "trajectory_plot": f"{event.circuit}.png",
            "drivers": quality,
            "feeds": {feed: len(feeds[feed]) for feed in SESSION_FEEDS},
        })
        print(f"{event.name} — {sum(driver['laps'] for driver in quality.values())} tours retenus.")

    identity = {
        "schema_version": SCHEMA_VERSION,
        "inputs": {url: [entry["http_status"], entry["sha256"]] for url, entry in client.manifest.items()},
    }
    digest = hashlib.sha256(encode_json(identity)).hexdigest()[:12]
    dataset_id = f"v{SCHEMA_VERSION}-{digest}"
    output = output_root / dataset_id
    report = reports_root / dataset_id
    tables = {
        "sessions": pd.DataFrame(session_rows),
        "laps": pd.DataFrame(laps),
        "telemetry": pd.concat(telemetry, ignore_index=True),
        "positions": pd.concat(positions, ignore_index=True),
        "weather": pd.concat(weather, ignore_index=True),
        "stints": pd.concat(stints, ignore_index=True),
    }
    output.mkdir(parents=True, exist_ok=True)
    report.mkdir(parents=True, exist_ok=True)
    for table, frame in tables.items():
        frame.to_parquet(output / f"{table}.parquet", engine="pyarrow", compression="zstd", index=False)
    for session in reports:
        positions_in_session = tables["positions"].loc[tables["positions"]["session_key"].eq(session["session_key"])]
        draw_trajectories(positions_in_session, session, report / session["trajectory_plot"])
    summary = {
        "dataset_id": dataset_id,
        "schema_version": SCHEMA_VERSION,
        "season": SEASON,
        "input_latest_retrieved_at": max(entry["retrieved_at"] for entry in client.manifest.values()),
        "sources": {"telemetry": "OpenF1", "classification": "Jolpica F1"},
        "rules": {
            "max_interpolated_position_gap_s": MAX_GAP_S,
            "estimated_position_scale_m_per_unit": POSITION_SCALE_M,
            "minimum_car_span_fraction": MIN_LAP_SPAN,
            "max_sector_sum_error_s": SECTOR_TOLERANCE_S,
        },
        "rows": {table: len(frame) for table, frame in tables.items()},
        "sessions": reports,
    }
    (report / "QUALITY.md").write_text(render_quality_report(summary), encoding="utf-8")
    write_json(report / "coverage.json", summary)
    write_json(output / "manifest.json", {
        **summary,
        "inputs": list(client.manifest.values()),
        "parquet_files": {
            f"{table}.parquet": hashlib.sha256((output / f"{table}.parquet").read_bytes()).hexdigest()
            for table in tables
        },
    })
    print(f"Dataset {output}\nRapport {report}")
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=DEFAULT_CACHE)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--reports", type=Path, default=DEFAULT_REPORTS)
    parser.add_argument("--offline", action="store_true", help="Utilise uniquement les réponses du cache.")
    args = parser.parse_args()
    build(ArchiveClient(args.cache, offline=args.offline), args.output, args.reports)


if __name__ == "__main__":
    main()
