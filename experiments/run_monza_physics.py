"""Exécute la monoplace C++ sur un scénario longitudinal au départ de Monza."""

import argparse
import io
import json
import math
import subprocess
from pathlib import Path

import numpy as np
import pandas as pd

from circuit_tools.importer import locate, sample_line


ROOT = Path(__file__).resolve().parents[1]
CIRCUIT = ROOT / "data" / "circuits" / "monza" / "2024" / "circuit.json"
DEFAULT_OUTPUT = ROOT / "reports" / "local" / "physics-phase3"


def draw_telemetry(trace: pd.DataFrame, brake_start: float, output: Path) -> None:
    from matplotlib import use

    use("Agg")
    from matplotlib import pyplot

    fig, (speed, forces) = pyplot.subplots(2, 1, figsize=(9, 6), sharex=True, layout="constrained")
    fig.suptitle("Monza 2024 · Simulation native C++ en ligne droite")
    time = trace["time_s"]
    speed.plot(time, trace["forward_mps"] * 3.6, color="#295e99")
    speed.set_ylabel("Vitesse (km/h)")
    forces.plot(time, trace["drive_n"] / 1000, label="Traction", color="#166557")
    forces.plot(time, -trace["brake_n"] / 1000, label="Freinage", color="#ab302b")
    forces.plot(time, (trace["drag_x_n"] + trace["rolling_x_n"]) / 1000,
                label="Traînée et roulement", color="#6a5b7a")
    forces.set_ylabel("Force longitudinale (kN)")
    forces.set_xlabel("Temps simulé (s)")
    forces.legend()
    for axis in (speed, forces):
        axis.axvline(brake_start, color="#60666c", linestyle="--", linewidth=1)
        axis.grid(alpha=0.25)
    fig.savefig(output, dpi=150)
    pyplot.close(fig)


def run(executable: Path, output: Path) -> dict:
    circuit = json.loads(CIRCUIT.read_bytes())
    geometry = circuit["geometry"]
    centerline = np.array(geometry["centerline"])
    stations = np.array(geometry["stations_m"])
    start_s = circuit["start_line"]["s_m"]
    start = sample_line(centerline, stations, start_s)
    ahead = sample_line(centerline, stations, start_s + 100)
    delta_x, delta_y = ahead - start
    heading = math.atan2(delta_y, delta_x)
    result = subprocess.run(
        [str(executable.resolve()), str(start[0]), str(start[1]), str(heading)],
        check=True, capture_output=True, text=True, encoding="utf-8",
    )
    trace = pd.read_csv(io.StringIO(result.stdout))
    if not np.isfinite(trace.to_numpy()).all() or trace["tick"].tolist() != list(range(601)):
        raise ValueError("La trace native est incomplète ou contient une valeur invalide.")
    if not np.allclose(trace["time_s"], trace["tick"] / 60, atol=1e-12, rtol=0):
        raise ValueError("Les instants du scénario ne suivent pas le pas fixe de 60 Hz.")

    before_braking = trace.loc[trace["throttle"].eq(1)].iloc[-1]
    stopped = trace.loc[trace["brake"].eq(1) & trace["forward_mps"].le(1e-9)].iloc[0]
    distances_to_axis = [
        locate(centerline, point)[1]
        for point in trace[["x_m", "y_m"]].to_numpy()
    ]
    max_offset = max(distances_to_axis)
    summary = {
        "source": "simulated_native_cpp",
        "circuit": circuit["id"],
        "season": circuit["season"],
        "circuit_source_sha256": circuit["source"]["sha256"],
        "samples": len(trace),
        "initial_heading_rad": heading,
        "initial_station_m": start_s,
        "seconds_to_full_brake": float(before_braking["time_s"]),
        "speed_before_brake_kmh": float(before_braking["forward_mps"] * 3.6),
        "braking_time_s": float(stopped["time_s"] - before_braking["time_s"]),
        "braking_distance_m": math.hypot(
            stopped["x_m"] - before_braking["x_m"], stopped["y_m"] - before_braking["y_m"]
        ),
        "max_centerline_offset_m": max_offset,
        "center_inside_estimated_width": max_offset <= geometry["width_m"] / 2,
    }
    output.mkdir(parents=True, exist_ok=True)
    (output / "monza-straight.csv").write_text(result.stdout, encoding="utf-8")
    draw_telemetry(trace, summary["seconds_to_full_brake"], output / "monza-straight.png")
    (output / "summary.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--executable", type=Path, required=True, help="Chemin vers f1_scenario.")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()
    summary = run(args.executable, args.output)
    print(f"Vitesse avant freinage : {summary['speed_before_brake_kmh']:.2f} km/h")
    print(f"Arrêt : {summary['braking_time_s']:.2f} s, {summary['braking_distance_m']:.2f} m")
    print(f"Écart maximal de l’axe : {summary['max_centerline_offset_m']:.2f} m")
    print(f"Résultats simulés : {args.output}")


if __name__ == "__main__":
    main()
