import gzip
import json

import pandas as pd
import pytest

from ai_training.collection.archive_client import ArchiveClient
from ai_training.preprocessing.qualifying_alignment import (
    align_position, estimate_distance, normalize_car, normalize_position,
)
from ai_training.preprocessing.qualifying_laps import select_laps


START = pd.Timestamp("2024-08-31T14:00:00Z")


def at(seconds):
    return (START + pd.to_timedelta(seconds, unit="s")).isoformat()


def test_alignment_interpolates_only_bracketed_short_gaps():
    cars, _ = normalize_car([{"date": at(time), "speed": 36} for time in (0, 0.1, 0.3, 1.0, 2.1)])
    positions, _ = normalize_position([
        {"date": at(time), "x": x, "y": 50, "z": 20}
        for time, x in ((0.1, 10), (0.5, 30), (2.0, 50))
    ])

    aligned = align_position(cars, positions)

    assert aligned["position_kind"].tolist() == ["missing", "observed", "interpolated", "missing", "missing"]
    assert aligned["x_est_m"].iloc[1:3].tolist() == pytest.approx([1, 2])
    assert aligned["position_bracket_s"].iloc[2] == pytest.approx(0.4)
    assert aligned["x_est_m"].iloc[[0, 3, 4]].isna().all()


def test_distance_stops_after_unobserved_interval_and_rejects_invalid_input():
    cars, stats = normalize_car([
        {"date": at(0), "speed": 36, "throttle": 104, "brake": 100},
        {"date": at(0.5), "speed": 36, "throttle": 50, "brake": 22},
        {"date": at(1.5), "speed": 36},
        {"date": "invalid", "speed": 36},
    ])
    distance = estimate_distance(cars)

    assert stats["invalid_timestamp_rows"] == 1
    assert pd.isna(cars["throttle_pct"].iloc[0])
    assert cars["brake_applied"].iloc[0]
    assert pd.isna(cars["brake_applied"].iloc[1])
    assert distance.iloc[:2].tolist() == [0, 5]
    assert pd.isna(distance.iloc[2])


def test_lap_windows_clip_overlap_and_reject_incoherent_sectors():
    row = {
        "is_pit_out_lap": False, "lap_duration": 90,
        "duration_sector_1": 30, "duration_sector_2": 30, "duration_sector_3": 30,
    }
    laps, stats = select_laps([
        {**row, "lap_number": 1, "date_start": at(0)},
        {**row, "lap_number": 2, "date_start": at(89.8)},
        {**row, "lap_number": 3, "date_start": at(180), "duration_sector_3": 35},
    ])

    assert laps["lap_number"].tolist() == [1, 2]
    assert laps.iloc[0]["window_end_est_utc"] == pd.Timestamp(at(89.8))
    assert stats["clipped_lap_windows"] == 1
    assert stats["timed_incoherent_sectors"] == 1


def test_archive_reuses_verified_cache_and_detects_corruption(tmp_path, monkeypatch):
    url = "https://api.openf1.org/v1/laps?session_key=1"
    client = ArchiveClient(tmp_path)
    monkeypatch.setattr(client, "request", lambda *_args, **_kwargs: (200, [{"lap_number": 1}]))
    assert client.get(url) == [{"lap_number": 1}]
    archive = next(tmp_path.glob("*.json.gz"))
    assert ArchiveClient(tmp_path, offline=True).get(url) == [{"lap_number": 1}]

    with gzip.open(archive, "rt", encoding="utf-8") as handle:
        envelope = json.load(handle)
    envelope["data"][0]["lap_number"] = 2
    with gzip.open(archive, "wt", encoding="utf-8") as handle:
        json.dump(envelope, handle)
    with pytest.raises(ValueError, match="Cache incohérent"):
        ArchiveClient(tmp_path, offline=True).get(url)
