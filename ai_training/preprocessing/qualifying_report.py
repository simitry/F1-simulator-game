"""Figures et synthèse de qualité pour les qualifications 2024."""

from pathlib import Path

import numpy as np
import pandas as pd

from ai_training.preprocessing.qualifying_alignment import MAX_GAP_S


DRIVER_COLORS = {"VER": "#3459b8", "HAM": "#08786c", "LEC": "#c73c36", "NOR": "#a3520c"}


def draw_trajectories(positions: pd.DataFrame, session: dict, destination: Path) -> None:
    from matplotlib import use

    use("Agg")
    from matplotlib import pyplot

    figure, axes = pyplot.subplots(
        2, 2, figsize=(11, 7), sharex=True, sharey=True, layout="constrained"
    )
    for axis, (code, driver) in zip(axes.flat, session["drivers"].items(), strict=True):
        lap = driver["display_lap"]
        samples = positions.loc[
            positions["driver_code"].eq(code) & positions["lap_number"].eq(lap["lap_number"])
        ]
        color = DRIVER_COLORS[code]
        gap = samples["timestamp_utc"].diff().dt.total_seconds()
        segments = gap.gt(MAX_GAP_S).cumsum()
        for _, segment in samples.groupby(segments):
            axis.plot(segment["x_est_m"], segment["y_est_m"], color=color, linewidth=0.9, alpha=0.55)
        axis.scatter(samples["x_est_m"], samples["y_est_m"], s=4, color=color, linewidths=0)
        axis.scatter(
            [samples["x_est_m"].iloc[0]], [samples["y_est_m"].iloc[0]],
            s=32, marker="o", facecolors="white", edgecolors=color, linewidths=1.4, zorder=4,
        )
        distance = np.hypot(samples["x_est_m"].diff(), samples["y_est_m"].diff())
        lap["trajectory_length_est_m"] = round(float(distance.where(gap.le(MAX_GAP_S)).sum()), 1)
        time = f"{lap['lap_time_s']:.3f}".replace(".", ",")
        axis.set_title(f"{driver['name']} · {time} s", fontsize=11, loc="left")
        axis.set_aspect("equal", adjustable="box")
        axis.grid(color="#dde2ea", linewidth=0.55)
        axis.tick_params(labelsize=8)
    figure.supxlabel("X local estimé (m)", fontsize=10)
    figure.supylabel("Y local estimé (m)", fontsize=10)
    figure.suptitle(f"{session['name']} 2024 · Positions observées en qualifications")
    figure.savefig(destination, dpi=150)
    pyplot.close(figure)


def render_quality_report(summary: dict) -> str:
    counts = summary["rows"]
    drivers = [driver for session in summary["sessions"] for driver in session["drivers"].values()]
    aligned = {
        kind: sum(driver["position_kinds"].get(kind, 0) for driver in drivers)
        for kind in ("observed", "interpolated", "missing")
    }
    lines = [
        "# Qualité des archives de qualifications 2024",
        "",
        f"Version `{summary['dataset_id']}`. OpenF1 fournit les mesures et Jolpica F1 les résultats de référence.",
        "",
        f"**{counts['laps']} tours** et **{counts['telemetry']} mesures voiture** retenus. "
        f"Le flux position séparé contient **{counts['positions']} positions observées**.",
        "",
        f"À l’instant des mesures voiture, {aligned['observed']} positions sont observées, "
        f"{aligned['interpolated']} interpolées et {aligned['missing']} manquantes.",
        "",
        "| Circuit | Pilote | Tours | Voiture | Position brute | Position alignée | Temps Jolpica recoupés |",
        "| --- | --- | ---: | ---: | ---: | ---: | ---: |",
    ]
    for session in summary["sessions"]:
        for driver in session["drivers"].values():
            kinds = driver["position_kinds"]
            aligned = kinds.get("observed", 0) + kinds.get("interpolated", 0)
            lines.append(
                f"| {session['name']} | {driver['name']} | {driver['laps']} | {driver['car_samples']} | "
                f"{driver['position_samples']} | {aligned / driver['car_samples']:.1%} | {driver['official_matches']} |"
            )
    lines.extend([
        "",
        "## Couverture des flux par séance",
        "",
        "| Circuit | Tours bruts | Relais | Météo | Contrôle de course | Stands | Classement OpenF1 |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
    ])
    for session in summary["sessions"]:
        feeds = session["feeds"]
        lines.append(
            f"| {session['name']} | {feeds['laps']} | {feeds['stints']} | {feeds['weather']} | "
            f"{feeds['race_control']} | {feeds['pit']} | {feeds['position']} |"
        )
    lines.extend([
        "",
        "## Méthode et limites",
        "",
        "- Tours retenus avec départ horodaté, durée positive, trois secteurs concordants et mesures voiture couvrant au moins 90 % de la fenêtre. Les tours de sortie des stands sont exclus.",
        "- Le départ estimé du prochain tour éligible borne la fenêtre précédente lorsqu’elles se chevauchent. La durée retranchée est conservée dans le Parquet.",
        "- Les temps concordants au millième avec une référence Q1, Q2 ou Q3 sont marqués dans le Parquet. Les autres tours restent de validité sportive indéterminée.",
        "- Les mesures voiture restent à leur fréquence d’origine. Les positions sont associées au même instant ou interpolées entre deux points distants de 0,75 s au plus, à l’intérieur du tour.",
        "- La date de départ des tours et le repère des positions OpenF1 sont approximatifs. Le facteur 0,1 m par unité, emprunté au canal de position FastF1, reste une estimation pour OpenF1. Les valeurs brutes sont conservées.",
        "- Les graphiques tracent les positions reçues. Le cercle marque le premier point disponible de chaque tour. Les segments sont interrompus aux lacunes longues.",
        "- Le flux d’écarts au leader est réservé aux courses. Les comparaisons de tours mélangent les effets du pilote, de la voiture et des conditions.",
        "",
        "Détail des lacunes, sources et tours affichés dans [coverage.json](coverage.json).",
        "",
    ])
    return "\n".join(lines)
