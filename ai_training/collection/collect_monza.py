"""Vérifie l’accès aux données FastF1 des qualifications de Monza 2024."""

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import fastf1
import pandas as pd
from fastf1.core import Lap, Session
from fastf1.exceptions import DataNotLoadedError


ROOT = Path(__file__).resolve().parents[2]
SEASON = 2024
ROUND = 16
DRIVERS = {
    "VER": "Max Verstappen",
    "HAM": "Lewis Hamilton",
    "LEC": "Charles Leclerc",
    "NOR": "Lando Norris",
}
CHANNELS = {
    "Date": "timestamp_utc",
    "Speed": "speed_kmh",
    "Throttle": "throttle_pct",
    "Brake": "brake_applied",
    "nGear": "gear",
    "RPM": "rpm",
    "Source": "source",
}


def observed_samples(telemetry: pd.DataFrame, lap_start: pd.Timedelta) -> pd.DataFrame:
    if pd.isna(lap_start):
        raise ValueError("Heure de départ du tour indisponible.")

    samples = telemetry.loc[telemetry["Source"].eq("car"), list(CHANNELS)].copy()
    if samples.empty or samples["Speed"].notna().sum() < 2:
        raise ValueError("Moins de deux mesures de vitesse exploitables.")

    elapsed = telemetry.loc[samples.index, "SessionTime"] - lap_start
    samples.insert(1, "elapsed_s", elapsed.dt.total_seconds())
    samples = samples.rename(columns=CHANNELS)
    samples["timestamp_utc"] = pd.to_datetime(samples["timestamp_utc"], utc=True)
    return samples.sort_values("elapsed_s")


def select_lap(session: Session, code: str) -> Lap:
    lap = session.laps.pick_drivers(code).pick_accurate().pick_fastest()
    if lap is None:
        raise ValueError("Aucun meilleur tour personnel marqué fiable par FastF1.")
    return lap


def save_plot(traces: dict[str, pd.DataFrame], output: Path, source: str) -> None:
    from matplotlib import use

    use("Agg")
    from matplotlib import pyplot

    figure, axes = pyplot.subplots(3, 1, sharex=True, figsize=(11, 8), layout="constrained")
    for code, samples in traces.items():
        time = samples["elapsed_s"]
        throttle = samples["throttle_pct"].where(samples["throttle_pct"].between(0, 100))
        axes[0].plot(time, samples["speed_kmh"], ".", markersize=3, label=DRIVERS[code])
        axes[1].plot(time, throttle, ".", markersize=3)
        axes[2].plot(time, samples["brake_applied"].astype("Float64"), ".", markersize=3)

    axes[0].set_ylabel("Vitesse (km/h)")
    axes[0].legend()
    axes[1].set_ylabel("Accélérateur (%)")
    axes[2].set_ylabel("Freinage")
    axes[2].set_yticks([0, 1], ["Inactif", "Actif"])
    axes[2].set_xlabel("Temps depuis le début du tour (s)")
    for axis in axes:
        axis.grid(alpha=0.25)
    figure.suptitle(f"Monza 2024 · Qualifications · Télémétrie observée ({source})")
    figure.savefig(output, dpi=150)
    pyplot.close(figure)


def collect(cache: Path, output_root: Path) -> int:
    cache.mkdir(parents=True, exist_ok=True)
    fastf1.Cache.configure(cache_dir=str(cache))
    session = fastf1.get_session(SEASON, ROUND, "Q")
    session.load(laps=True, telemetry=True, weather=False, messages=False)
    participant_codes = set(session.results["Abbreviation"].dropna())

    started_at = datetime.now(timezone.utc)
    output = output_root / started_at.strftime("%Y%m%dT%H%M%S%fZ")
    output.mkdir(parents=True)
    summary = {
        "telemetry_source": "FastF1 / Formula 1 Live Timing",
        "results_source": "FastF1 / Formula 1 Live Timing or Jolpica F1",
        "fastf1_version": fastf1.__version__,
        "season": SEASON,
        "event": session.event["EventName"],
        "round": ROUND,
        "session": session.name,
        "created_at": started_at.isoformat(),
        "selection": "Fastest personal best marked accurate by FastF1",
        "sample_method": "Lap.get_car_data without interpolated edges; Source=car",
        "drivers": {},
    }
    traces = {}
    for code, name in DRIVERS.items():
        result = {"name": name, "in_results": code in participant_codes}
        summary["drivers"][code] = result
        try:
            if not result["in_results"]:
                raise ValueError("Pilote absent des résultats chargés par FastF1.")
            lap = select_lap(session, code)
            result.update(
                lap_number=int(lap["LapNumber"]),
                lap_time_s=lap["LapTime"].total_seconds(),
            )
            samples = observed_samples(
                lap.get_car_data(interpolate_edges=False), lap["LapStartTime"]
            )
        except (DataNotLoadedError, KeyError, ValueError) as error:
            result.update(samples=0, error=str(error))
            print(f"{code} — {error}", file=sys.stderr)
            continue
        samples.to_csv(output / f"{code}.csv", index=False)
        traces[code] = samples
        result["samples"] = len(samples)
        print(f"{code} — tour {result['lap_number']}, {len(samples)} échantillons")

    if traces:
        save_plot(traces, output / "telemetry.png", "FastF1")
    (output / "summary.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"Résultats locaux dans {output}")
    return 0 if len(traces) == len(DRIVERS) else 1


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=ROOT / "data" / "raw" / "fastf1")
    parser.add_argument("--output", type=Path, default=ROOT / "reports" / "local" / "monza")
    args = parser.parse_args()
    return collect(args.cache, args.output)


if __name__ == "__main__":
    raise SystemExit(main())
