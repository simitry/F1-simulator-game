"""Trace un tour de qualification de Monza 2024 par pilote depuis OpenF1."""

import json
from datetime import datetime, timedelta, timezone
from time import sleep
from urllib.parse import quote, urlencode
from urllib.request import urlopen

import pandas as pd

from ai_training.collection.collect_monza import DRIVERS, ROOT, save_plot


SESSION_KEY = 9586
DRIVER_NUMBERS = {"VER": 1, "HAM": 44, "LEC": 16, "NOR": 4}
API_URL = "https://api.openf1.org/v1"


def get_records(url: str) -> list[dict]:
    with urlopen(url, timeout=25) as response:
        return json.load(response)


def main() -> None:
    laps_url = f"{API_URL}/laps?session_key={SESSION_KEY}"
    laps = get_records(laps_url)
    traces = {}
    summary = {"source": "OpenF1", "session_key": SESSION_KEY, "laps_url": laps_url, "drivers": {}}

    for code, number in DRIVER_NUMBERS.items():
        candidates = [
            lap for lap in laps
            if lap["driver_number"] == number
            and lap["is_pit_out_lap"] is False
            and lap["date_start"]
            and lap["lap_duration"]
        ]
        if not candidates:
            raise ValueError(f"{code} — aucun tour chronométré avec heure de départ.")
        lap = min(candidates, key=lambda row: row["lap_duration"])
        start = datetime.fromisoformat(lap["date_start"])
        end = start + timedelta(seconds=lap["lap_duration"])
        filters = urlencode({"session_key": SESSION_KEY, "driver_number": number})
        car_url = (
            f"{API_URL}/car_data?{filters}"
            f"&date>={quote(start.isoformat(), safe='')}&date<{quote(end.isoformat(), safe='')}"
        )
        sleep(0.4)
        samples = pd.DataFrame(get_records(car_url))
        if samples.empty:
            raise ValueError(f"{code} — aucune mesure voiture dans la fenêtre du tour.")
        timestamp = pd.to_datetime(samples["date"], format="ISO8601", utc=True)
        elapsed = (timestamp - start).dt.total_seconds()
        samples = samples.assign(
            elapsed_s=elapsed, brake_applied=samples["brake"].map({0: False, 100: True})
        ).rename(columns={"speed": "speed_kmh", "throttle": "throttle_pct"})
        samples = samples.loc[elapsed.ge(0) & elapsed.lt(lap["lap_duration"])]
        if samples["speed_kmh"].notna().sum() < 2:
            raise ValueError(f"{code} — moins de deux mesures de vitesse exploitables.")
        traces[code] = samples.sort_values("elapsed_s")
        summary["drivers"][code] = {
            "name": DRIVERS[code],
            "lap_number": lap["lap_number"],
            "lap_time_s": lap["lap_duration"],
            "estimated_lap_start_utc": lap["date_start"],
            "samples": len(samples),
            "source_url": car_url,
        }
        print(f"{code} — tour {lap['lap_number']}, {lap['lap_duration']:.3f} s, {len(samples)} points")

    created_at = datetime.now(timezone.utc)
    summary["created_at"] = created_at.isoformat()
    output = ROOT / "reports" / "local" / "monza-openf1" / created_at.strftime("%Y%m%dT%H%M%S%fZ")
    output.mkdir(parents=True)
    save_plot(traces, output / "telemetry.png", "OpenF1")
    (output / "summary.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"Résultats locaux dans {output}")


if __name__ == "__main__":
    main()
