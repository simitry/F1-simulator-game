"""Sélection, qualification et jointure des tours chronométrés."""

from dataclasses import dataclass

import numpy as np
import pandas as pd

from ai_training.collection.qualifying_sources import DRIVERS, SEASON, Event
from ai_training.preprocessing.qualifying_alignment import (
    CAR_COLUMNS,
    MAX_GAP_S,
    align_position,
    estimate_distance,
    lap_window,
    normalize_car,
    normalize_position,
    utc_timestamp,
)


LAP_NUMBERS = {
    "lap_duration": "lap_time_s",
    "duration_sector_1": "sector_1_s",
    "duration_sector_2": "sector_2_s",
    "duration_sector_3": "sector_3_s",
}
SECTORS = ["sector_1_s", "sector_2_s", "sector_3_s"]
MIN_LAP_SPAN = 0.9
SECTOR_TOLERANCE_S = 0.01


@dataclass
class DriverData:
    laps: list[dict]
    telemetry: list[pd.DataFrame]
    positions: list[pd.DataFrame]
    quality: dict


def select_laps(rows: list[dict]) -> tuple[pd.DataFrame, dict]:
    columns = ["lap_number", "is_pit_out_lap", "date_start", *LAP_NUMBERS]
    laps = pd.DataFrame.from_records(rows, columns=columns).rename(columns=LAP_NUMBERS)
    laps["lap_start_est_utc"] = utc_timestamp(laps.pop("date_start"))
    for column in ["lap_number", *LAP_NUMBERS.values()]:
        values = pd.to_numeric(laps[column], errors="coerce")
        laps[column] = values.where(np.isfinite(values) & values.gt(0))

    timed = laps["is_pit_out_lap"].eq(False) & laps["lap_time_s"].notna()
    has_start = laps["lap_start_est_utc"].notna()
    sector_sum = laps[SECTORS].sum(axis=1, min_count=len(SECTORS))
    coherent = (sector_sum - laps["lap_time_s"]).abs().le(SECTOR_TOLERANCE_S)
    numbered = laps["lap_number"].mod(1).eq(0)
    candidate = laps.loc[timed & has_start & coherent & numbered]
    candidate = candidate.drop(columns="is_pit_out_lap").drop_duplicates()
    if candidate["lap_number"].duplicated().any():
        raise ValueError("Plusieurs tours éligibles partagent le même numéro.")
    candidate = candidate.sort_values("lap_start_est_utc")
    ends = candidate["lap_start_est_utc"] + pd.to_timedelta(candidate["lap_time_s"], unit="s")
    next_start = candidate["lap_start_est_utc"].shift(-1)
    candidate["window_end_est_utc"] = ends.mask(next_start.lt(ends), next_start)
    candidate["overlap_clipped_s"] = (ends - candidate["window_end_est_utc"]).dt.total_seconds()
    return candidate, {
        "raw_laps": len(rows),
        "timed_non_pit_laps": int(timed.sum()),
        "timed_missing_start": int((timed & ~has_start).sum()),
        "timed_incoherent_sectors": int((timed & has_start & ~coherent).sum()),
        "eligible_laps": len(candidate),
        "clipped_lap_windows": int(candidate["overlap_clipped_s"].gt(0).sum()),
    }


def official_times(row: dict) -> dict[str, int]:
    times = {}
    for segment in ("Q1", "Q2", "Q3"):
        if value := row.get(segment):
            minutes, seconds = value.split(":", 1)
            times[segment] = round((60 * int(minutes) + float(seconds)) * 1000)
    return times


def lap_tyres(stints: list[dict], lap_number: int) -> dict:
    matches = [
        stint for stint in stints
        if stint.get("lap_start") is not None and stint.get("lap_end") is not None
        and stint["lap_start"] <= lap_number <= stint["lap_end"]
    ]
    if len(matches) != 1:
        return {"stint_number": None, "tyre_compound": None, "tyre_age_est_laps": None}
    stint = matches[0]
    age = stint.get("tyre_age_at_start")
    return {
        "stint_number": stint.get("stint_number"),
        "tyre_compound": stint.get("compound"),
        "tyre_age_est_laps": age + lap_number - stint["lap_start"] if age is not None else None,
    }


def driver_dataset(event: Event, session: dict, feeds: dict, code: str) -> DriverData:
    number = DRIVERS[code]
    driver = next(row for row in feeds["drivers"] if row["driver_number"] == number)
    official = next(row for row in feeds["classification"] if int(row["number"]) == number)
    if driver["name_acronym"] != code or official["Driver"]["code"] != code:
        raise ValueError(f"{event.name} — identification incohérente pour le dossard {number}.")
    qualifying_times = official_times(official)
    metadata = {
        "season": SEASON,
        "circuit": event.circuit,
        "event": feeds["event_name"],
        "round": event.round,
        "session_key": session["session_key"],
        "session_type": "qualifying",
        "driver_code": code,
        "driver_number": number,
    }
    streams = feeds["streams"][code]
    for stream in streams.values():
        if any(row["driver_number"] != number or row["session_key"] != session["session_key"] for row in stream):
            raise ValueError(f"{event.name} · {code} — mesures hors de la séance ou du pilote demandé.")
    laps, lap_stats = select_laps([row for row in feeds["laps"] if row["driver_number"] == number])
    stints = [row for row in feeds["stints"] if row["driver_number"] == number]
    cars, car_stats = normalize_car(streams["car_data"])
    positions, position_stats = normalize_position(streams["location"])

    lap_rows, car_frames, position_frames = [], [], []
    for lap in laps.to_dict("records"):
        lap_number = int(lap["lap_number"])
        start = lap["lap_start_est_utc"]
        duration = lap["lap_time_s"]
        end = lap["window_end_est_utc"]
        car = lap_window(cars, start, end)
        gps = lap_window(positions, start, end)
        elapsed = (car["timestamp_utc"] - start).dt.total_seconds()
        valid_elapsed = elapsed[car["speed_kmh"].notna()]
        span = valid_elapsed.iloc[-1] - valid_elapsed.iloc[0] if len(valid_elapsed) else 0.0
        if span < duration * MIN_LAP_SPAN:
            continue

        segments = [
            segment for segment, milliseconds in qualifying_times.items()
            if milliseconds == round(duration * 1000)
        ]
        keys = {**metadata, "lap_number": lap_number}
        aligned = align_position(car, gps).assign(**keys, elapsed_est_s=elapsed)
        aligned["distance_est_m"] = estimate_distance(car)
        car_frames.append(aligned)
        position_frames.append(gps.assign(**keys))
        lap_rows.append({
            **lap,
            **keys,
            **lap_tyres(stints, lap_number),
            "official_time_match": ",".join(segments) or None,
            "car_samples": len(car),
            "position_samples": len(gps),
            "car_span_pct": float(100 * span / duration),
            "car_gaps_over_limit": int(elapsed.diff().gt(MAX_GAP_S).sum()),
        })

    if not lap_rows:
        raise ValueError(f"{event.name} · {code} — aucun tour avec télémétrie exploitable.")
    telemetry = pd.concat(car_frames, ignore_index=True)
    matched = [lap for lap in lap_rows if lap["official_time_match"]]
    official_best = min(qualifying_times.values(), default=None)
    display = min(
        (lap for lap in matched if lap["position_samples"] >= 2),
        key=lambda lap: (lap["lap_time_s"], lap["lap_number"]),
        default=None,
    )
    if display is None:
        raise ValueError(f"{event.name} · {code} — aucune position pour un tour recoupé avec Jolpica.")
    quality = {
        "name": driver["full_name"],
        **lap_stats,
        "laps": len(lap_rows),
        "car_stream": car_stats,
        "position_stream": position_stats,
        "car_samples": len(telemetry),
        "position_samples": sum(len(frame) for frame in position_frames),
        "position_kinds": telemetry["position_kind"].value_counts().to_dict(),
        "missing_channels": {
            column: int(telemetry[column].isna().sum())
            for column in [*CAR_COLUMNS.values(), "brake_applied", "distance_est_m"]
        },
        "official_matches": len(matched),
        "official_best_s": official_best / 1000 if official_best is not None else None,
        "laps_with_tyre_age": sum(lap["tyre_age_est_laps"] is not None for lap in lap_rows),
        "car_gaps_over_limit": sum(lap["car_gaps_over_limit"] for lap in lap_rows),
        "display_lap": {
            "lap_number": display["lap_number"],
            "lap_time_s": display["lap_time_s"],
            "position_samples": display["position_samples"],
        },
    }
    return DriverData(lap_rows, car_frames, position_frames, quality)
