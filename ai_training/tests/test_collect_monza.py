import pandas as pd
import pytest

from ai_training.collection.collect_monza import observed_samples


@pytest.fixture
def telemetry():
    return pd.DataFrame(
        {
            "Date": pd.to_datetime(
                ["2024-08-31 14:00:01", "2024-08-31 14:00:02", "2024-08-31 14:00:03"]
            ),
            "SessionTime": pd.to_timedelta([11, 12, 13], unit="s"),
            "Speed": [180, 190, 200],
            "Throttle": [70, 80, 90],
            "Brake": [False, False, True],
            "nGear": [4, 4, 5],
            "RPM": [9000, 9500, 10000],
            "Source": ["car", "interpolated", "car"],
        }
    )


def test_preserves_observed_channels_and_uses_lap_start(telemetry):
    samples = observed_samples(telemetry, pd.Timedelta(seconds=10))

    assert samples["elapsed_s"].tolist() == [1, 3]
    assert samples["speed_kmh"].tolist() == [180, 200]
    assert samples["brake_applied"].tolist() == [False, True]
    assert str(samples["timestamp_utc"].dt.tz) == "UTC"


def test_rejects_insufficient_speed_measurements(telemetry):
    with pytest.raises(ValueError, match="deux mesures"):
        observed_samples(telemetry.iloc[:2], pd.Timedelta(seconds=10))


def test_rejects_missing_lap_start(telemetry):
    with pytest.raises(ValueError, match="Heure de départ"):
        observed_samples(telemetry, pd.NaT)
