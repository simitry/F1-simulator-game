"""Génère le tracé 2D de Monza 2024 depuis l’extrait OSM versionné."""

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

from circuit_tools.importer import CircuitImporter, densify, locate, sample_line, station_distances


CIRCUITS_DIR = Path(__file__).resolve().parents[1] / "data" / "circuits"
CIRCUIT_IDS = ("monza", "spa", "silverstone", "jeddah")
DATA_DIR = CIRCUITS_DIR / "monza" / "2024"
LICENSE_URL = "https://opendatacommons.org/licenses/odbl/1-0/"
OSM_CREDITS = "© OpenStreetMap contributors"


def metric(values: np.ndarray) -> list:
    return np.round(values, 3).tolist()


def rotate_ring(line: np.ndarray, stations: np.ndarray, origin: float) -> np.ndarray:
    if origin == 0:
        return line.copy()
    index = int(np.searchsorted(stations, origin, side="left"))
    if stations[index] == origin:
        return np.vstack([line[index:-1], line[:index + 1]])
    anchor = sample_line(line, stations, origin)
    return np.vstack([anchor, line[index:-1], line[:index], anchor])


def cross_line(geometry: dict, station: float) -> dict:
    stations = geometry["stations_m"]
    return {
        "s_m": round(station, 3),
        "left": metric(sample_line(geometry["left_boundary"], stations, station)),
        "right": metric(sample_line(geometry["right_boundary"], stations, station)),
    }


def source_segments(ways: dict, route: list[int], vertices: dict, origin: float, length: float) -> list[dict]:
    segments = []
    for directed_id in route:
        way = ways[abs(directed_id)]
        references = way["nodes"][::1 if directed_id > 0 else -1]
        begin = vertices[references[0]]
        end = vertices[references[-1]]
        span = end - begin if end > begin else length - begin + end
        start = (begin - origin) % length
        stop = start + span
        spans = [(start, min(stop, length))]
        if stop > length + 1e-6:
            spans.append((0.0, stop - length))
        for lower, upper in spans:
            segments.append({
                "osm_way_id": abs(directed_id),
                "name": way["tags"].get("name"),
                "start_m": round(lower, 3),
                "end_m": round(upper, 3),
                "surface": way["tags"].get("surface"),
            })
    return sorted(segments, key=lambda segment: segment["start_m"])


def grid_positions(geometry: dict, start_offset: float) -> list[dict]:
    grid = []
    for position in range(1, 21):
        station = start_offset - 8 * position
        cross = cross_line(geometry, station)
        left, right = np.array(cross["left"]), np.array(cross["right"])
        center = (left + right) / 2
        lateral = (left - right) / np.linalg.norm(left - right)
        point = center + lateral * (2.5 if position % 2 else -2.5)
        grid.append({"position": position, "s_m": round(station, 3), "point": metric(point)})
    return grid


def build(source_path: Path, layout_path: Path) -> dict:
    raw = source_path.read_bytes()
    snapshot, layout = json.loads(raw), json.loads(layout_path.read_bytes())
    elements = snapshot["elements"]
    ways = {way["id"]: way for way in elements}
    relation = snapshot["relation"]
    if relation:
        source_members = {
            member["ref"] for member in relation["members"]
            if member["type"] == "way" and not member["role"]
        }
        if source_members != set(map(abs, layout["track_ways"])):
            raise ValueError("La sélection du tracé doit reprendre les voies principales de la relation.")
    cutoff = snapshot["snapshot_utc"]
    if (relation and relation["timestamp"] > cutoff) or any(
        way["timestamp"] > cutoff or any(point["timestamp"] > cutoff for point in way["geometry"])
        for way in elements
    ):
        raise ValueError("Une version OSM est postérieure à la date retenue.")
    importer = CircuitImporter()
    ll, nodes = importer.join_osm_ways(elements, layout["track_ways"], closed=True)
    origin_ll = ll[nodes.index(layout["start_node"])]
    axis = importer.project_wgs84(ll, origin_ll)
    original_stations = station_distances(axis)
    length = float(original_stations[-1])
    vertex_stations = dict(zip(nodes[:-1], original_stations[:-1], strict=True))
    offset = layout["start_offset_m"]
    control_origin = float(
        layout.get("control_source_station_m", (vertex_stations[layout["start_node"]] - (offset or 0)) % length)
    )
    direction = layout.get("direction", "clockwise")
    ring = rotate_ring(axis, original_stations, control_origin)
    width = layout["track_width_m"]
    max_step = layout["max_segment_m"]
    geometry = importer.build_geometry(ring, width_m=width, max_segment_m=max_step, clockwise=direction == "clockwise")
    residual = length - layout["nominal_length_m"]
    if abs(residual) > layout["length_tolerance_m"]:
        raise ValueError(f"Écart de longueur hors tolérance : {residual:.3f} m.")

    pit_ll, pit_nodes = importer.join_osm_ways(elements, layout["pit_ways"], closed=False)
    pit = densify(importer.project_wgs84(pit_ll, origin_ll), max_step)
    if pit_nodes[0] not in nodes or pit_nodes[-1] not in nodes:
        raise ValueError("La voie des stands doit rejoindre l’axe par ses deux nœuds OSM.")
    entry_s, entry_gap = locate(geometry["centerline"], pit[0])
    exit_s, exit_gap = locate(geometry["centerline"], pit[-1])
    if abs(exit_s - entry_s) < 0.01 or max(entry_gap, exit_gap) > 0.01:
        raise ValueError("Raccords des stands incohérents.")

    sector_markers = []
    for item in layout["sector_references"]:
        if "source_station_m" in item:
            station = (item["source_station_m"] - control_origin) % length
        else:
            station = vertex_stations[item["node"]] - control_origin - item["before_m"]
        sector_markers.append({**item, **cross_line(geometry, station)})
    endpoints = [0.0, *(marker["s_m"] for marker in sector_markers), length]
    if endpoints != sorted(set(endpoints)):
        raise ValueError("Ordre incohérent des secteurs.")
    sectors = [
        {"number": number, "start_m": round(start, 3), "end_m": round(end, 3)}
        for number, (start, end) in enumerate(zip(endpoints[:-1], endpoints[1:], strict=True), 1)
    ]
    segments = source_segments(ways, layout["track_ways"], vertex_stations, control_origin, length)
    return {
        **{key: layout[key] for key in ("schema_version", "id", "name", "season", "layout")},
        "length_m": round(length, 3),
        "nominal_length_m": layout["nominal_length_m"],
        "direction": direction,
        "coordinate_frame": {"projection": "WGS84 local east/north", "origin_lon_lat": origin_ll.tolist()},
        "source": {
            "name": "OpenStreetMap",
            "attribution": OSM_CREDITS,
            "attribution_url": "https://www.openstreetmap.org/copyright",
            "licence": "ODbL-1.0",
            "licence_url": LICENSE_URL,
            "snapshot_utc": cutoff,
            "relation_id": relation["id"] if relation else None,
            "relation_version": relation["version"] if relation else None,
            "sha256": hashlib.sha256(raw).hexdigest(),
            "references": layout["sources"],
        },
        "geometry": {
            **{key: metric(value) for key, value in geometry.items() if key != "curvature_per_m"},
            "curvature_per_m": np.round(geometry["curvature_per_m"], 7).tolist(),
            "width_m": width,
            "altitude_m": None,
        },
        "segments": segments,
        "control_line": cross_line(geometry, 0.0),
        "start_line": cross_line(geometry, offset) if offset is not None else None,
        "sectors": sectors,
        "sector_markers": sector_markers,
        "starting_grid": grid_positions(geometry, offset) if offset is not None and offset > 160 else [],
        "pit_lane": {
            "centerline": metric(pit),
            "length_m": round(float(station_distances(pit)[-1]), 3),
            "entry": {"s_m": round(entry_s, 3), "point": metric(pit[0])},
            "exit": {"s_m": round(exit_s, 3), "point": metric(pit[-1])},
            "width_m": layout.get("pit_width_m"),
            "surface": layout.get("pit_surface"),
        },
        "features": {"braking_zones": None, "kerbs": None, "barriers": None, "runoff": None},
        "provenance": {
            "centerline": "mapped_osm",
            "pit_lane": "mapped_osm",
            "track_width_and_boundaries": "estimated_constant_width",
            "control_and_start_lines": layout.get(
                "timing_method", "estimated_using_osm_start_marker_and_documented_offset"
            ),
            "sectors": layout.get("timing_method", "estimated_using_fia_offsets_and_mapped_turn_anchors"),
            "starting_grid": ("synthetic_8m_stagger_with_left_pole_and_2.5m_lateral_offset"
                              if offset is not None and offset > 160 else None),
            "curvature_per_m": "derived_signed_polyline_curvature",
        },
        "validation": {
            "length_error_m": round(residual, 3),
            "closed": True,
            "crossings": 0,
            "source_ways": len(layout["track_ways"]),
            "segment_count": len(geometry["centerline"]) - 1,
            "max_segment_m": round(float(np.diff(geometry["stations_m"]).max()), 3),
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--circuit", choices=CIRCUIT_IDS, default="monza")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    data_dir = CIRCUITS_DIR / args.circuit / "2024"
    result = build(data_dir / "osm_snapshot.json", data_dir / "layout.json")
    output = args.output or data_dir / "circuit.json"
    output.write_text(
        json.dumps(result, ensure_ascii=False, allow_nan=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
        newline="\n",
    )
    validation = result["validation"]
    print(f"{result['name']} 2024 — {result['length_m']} m, {validation['segment_count']} segments, aucun croisement.")


if __name__ == "__main__":
    main()
