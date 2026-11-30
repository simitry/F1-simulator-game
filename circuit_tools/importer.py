"""Import de lignes et reconstruction d’une géométrie de circuit en mètres."""

import csv
import json
import math
from pathlib import Path

import numpy as np


class CircuitImporter:
    @staticmethod
    def read_line(path: Path) -> tuple[np.ndarray, str]:
        if path.suffix.lower() == ".csv":
            with path.open(encoding="utf-8-sig", newline="") as handle:
                rows = csv.DictReader(handle)
                if {"lon", "lat"} <= set(rows.fieldnames or []):
                    columns, frame = ("lon", "lat"), "wgs84"
                elif {"x_m", "y_m"} <= set(rows.fieldnames or []):
                    columns, frame = ("x_m", "y_m"), "local_m"
                else:
                    raise ValueError("Le CSV doit contenir lon/lat ou x_m/y_m.")
                points = [[float(row[name]) for name in columns] for row in rows]
        else:
            payload = json.loads(path.read_text(encoding="utf-8-sig"))
            if payload.get("type") == "FeatureCollection":
                if len(payload["features"]) != 1:
                    raise ValueError("Un seul axe est attendu dans le GeoJSON.")
                payload = payload["features"][0]
            if payload.get("type") == "Feature":
                payload = payload["geometry"]
            if payload.get("type") == "LineString":
                points, frame = payload["coordinates"], "wgs84"
            elif "points" in payload and "coordinate_system" in payload:
                points, frame = payload["points"], payload["coordinate_system"]
            else:
                raise ValueError("Un LineString GeoJSON ou un JSON points/coordinate_system est attendu.")
        if frame not in {"local_m", "wgs84"}:
            raise ValueError(f"Repère inconnu : {frame}")
        return planar_points(points), frame

    @staticmethod
    def join_osm_ways(elements: list[dict], route: list[int], *, closed: bool) -> tuple[np.ndarray, list[int]]:
        ways = {item["id"]: item for item in elements if item["type"] == "way"}
        points, nodes = [], []
        if not route or len(set(map(abs, route))) != len(route):
            raise ValueError("La route OSM doit contenir des voies distinctes.")
        for directed_id in route:
            way = ways[abs(directed_id)]
            step = 1 if directed_id > 0 else -1
            geometry = [
                [item["lon"], item["lat"]]
                for item in way["geometry"][::step]
            ]
            refs = way["nodes"][::step]
            if len(refs) != len(geometry) or len(refs) < 2:
                raise ValueError(f"Géométrie OSM incomplète pour {directed_id}.")
            if nodes and (nodes[-1] != refs[0] or points[-1] != geometry[0]):
                raise ValueError(f"Jonction OSM discontinue avant {directed_id}.")
            start = int(bool(nodes))
            nodes.extend(refs[start:])
            points.extend(geometry[start:])
        if closed and (nodes[0] != nodes[-1] or points[0] != points[-1]):
            raise ValueError("La route OSM est ouverte.")
        return planar_points(points), nodes

    @staticmethod
    def project_wgs84(coordinates: np.ndarray, origin: np.ndarray) -> np.ndarray:
        """Projette l’ellipsoïde WGS84 sur le plan tangent est/nord."""
        coordinates = planar_points(coordinates)
        origin = np.asarray(origin, dtype=float)
        if origin.shape != (2,) or not np.isfinite(origin).all():
            raise ValueError("L’origine doit contenir une longitude et une latitude finies.")
        origin_lon, origin_lat = np.radians(origin)
        combined = np.vstack([origin, coordinates])
        if (np.abs(combined) > [180, 90]).any():
            raise ValueError("Longitude ou latitude hors du domaine WGS84.")
        lon, lat = np.radians(combined).T
        sin_lat, cos_lat = np.sin(lat), np.cos(lat)
        eccentricity_squared = 6.6943799901413165e-3
        radius = 6378137.0 / np.sqrt(1 - eccentricity_squared * sin_lat**2)
        earth = np.column_stack((
            radius * cos_lat * np.cos(lon),
            radius * cos_lat * np.sin(lon),
            radius * (1 - eccentricity_squared) * sin_lat,
        ))
        east = [-math.sin(origin_lon), math.cos(origin_lon), 0.0]
        north = [
            -math.sin(origin_lat) * math.cos(origin_lon),
            -math.sin(origin_lat) * math.sin(origin_lon),
            math.cos(origin_lat),
        ]
        return (earth[1:] - earth[0]) @ np.array([east, north]).T

    @staticmethod
    def build_geometry(
        ring: np.ndarray, *, width_m: float, max_segment_m: float = 5.0, clockwise: bool = True,
        overpass: bool = False,
    ) -> dict:
        ring = planar_points(ring)
        if len(ring) < 4 or not np.array_equal(ring[0], ring[-1]):
            raise ValueError("L’axe doit être un anneau fermé explicite de trois sommets ou plus.")
        if not math.isfinite(width_m) or width_m <= 0:
            raise ValueError("Largeur de piste invalide.")
        center = densify(ring, max_segment_m)
        stations = station_distances(center)
        area = cross2(center[:-1], center[1:]).sum() * 0.5
        if crossing_count(center) != int(overpass):
            raise ValueError("L’axe du circuit se croise.")
        if abs(area) < 1e-6 or (area < 0) != clockwise:
            raise ValueError("Orientation du circuit incohérente.")
        vectors = np.diff(ring, axis=0)
        lengths = np.linalg.norm(vectors, axis=1)
        tangents = vectors / lengths[:, None]
        incoming = np.roll(tangents, 1, axis=0)
        outgoing_left = np.column_stack((-tangents[:, 1], tangents[:, 0]))
        incoming_left = np.roll(outgoing_left, 1, axis=0)
        miter = incoming_left + outgoing_left
        divisor = (miter * outgoing_left).sum(axis=1)
        if np.any(divisor < 1e-3):
            raise ValueError("Demi-tour brusque incompatible avec la largeur requise.")
        offset = (width_m / 2) * miter / divisor[:, None]
        original_stations = station_distances(ring)
        left = interpolate_boundary(close(ring[:-1] + offset), original_stations, stations)
        right = interpolate_boundary(close(ring[:-1] - offset), original_stations, stations)
        if not overpass and (crossing_count(left) or crossing_count(right) or crossing_count(left, right)):
            raise ValueError("Les limites calculées se croisent.")
        vectors = np.diff(center, axis=0)
        lengths = np.linalg.norm(vectors, axis=1)
        tangents = vectors / lengths[:, None]
        incoming = np.roll(tangents, 1, axis=0)
        turns = np.arctan2(cross2(incoming, tangents), (incoming * tangents).sum(axis=1))
        curvature = turns / (0.5 * (lengths + np.roll(lengths, 1)))
        return {
            "centerline": center,
            "left_boundary": left,
            "right_boundary": right,
            "stations_m": stations,
            "curvature_per_m": np.append(curvature, curvature[0]),
        }


def planar_points(points) -> np.ndarray:
    array = np.asarray(points, dtype=float)
    if array.ndim != 2 or array.shape[1] < 2 or len(array) < 2 or not np.isfinite(array).all():
        raise ValueError("Une ligne doit contenir au moins deux points finis.")
    return array[:, :2]


def station_distances(line: np.ndarray) -> np.ndarray:
    return np.r_[0.0, np.linalg.norm(np.diff(line, axis=0), axis=1).cumsum()]


def densify(line: np.ndarray, max_segment_m: float) -> np.ndarray:
    if not math.isfinite(max_segment_m) or max_segment_m <= 0:
        raise ValueError("Pas maximal invalide.")
    parts = []
    for start, end in zip(line[:-1], line[1:], strict=True):
        length = np.linalg.norm(end - start)
        if length < 0.001:
            raise ValueError("Un segment du tracé est dégénéré.")
        steps = math.ceil(length / max_segment_m)
        fractions = np.arange(steps) / steps
        parts.append(start + fractions[:, None] * (end - start))
    return np.vstack([*parts, line[-1]])


def close(points: np.ndarray) -> np.ndarray:
    return np.vstack([points, points[0]])


def interpolate_boundary(boundary: np.ndarray, stations: np.ndarray, target: np.ndarray) -> np.ndarray:
    points = np.column_stack([np.interp(target, stations, axis) for axis in boundary.T])
    points[-1] = points[0]
    return points


def cross2(a, b):
    return a[..., 0] * b[..., 1] - a[..., 1] * b[..., 0]


def crossing_count(first: np.ndarray, second: np.ndarray | None = None) -> int:
    """Compte les paires intersectées, y compris les recouvrements colinéaires."""
    same = second is None
    second = first if same else second
    low = np.minimum(second[:-1], second[1:])
    high = np.maximum(second[:-1], second[1:])
    epsilon = 1e-8
    count = 0
    for index, (a, b) in enumerate(zip(first[:-1], first[1:], strict=True)):
        nearby = (
            (high >= np.minimum(a, b) - epsilon).all(axis=1)
            & (low <= np.maximum(a, b) + epsilon).all(axis=1)
        )
        if same:
            nearby[:index + 2] = False
            if index == 0 and np.array_equal(first[0], first[-1]):
                nearby[-1] = False
        c, d = second[:-1][nearby], second[1:][nearby]
        ab, cd = b - a, d - c
        c_side, d_side = cross2(ab, c - a), cross2(ab, d - a)
        a_side, b_side = cross2(cd, a - c), cross2(cd, b - c)
        count += np.count_nonzero(
            (np.minimum(c_side, d_side) <= epsilon) & (np.maximum(c_side, d_side) >= -epsilon)
            & (np.minimum(a_side, b_side) <= epsilon) & (np.maximum(a_side, b_side) >= -epsilon)
        )
    return int(count)


def locate(line: np.ndarray, point: np.ndarray) -> tuple[float, float]:
    """Retourne l’abscisse curviligne et la distance au segment le plus proche."""
    vectors = np.diff(line, axis=0)
    lengths = np.linalg.norm(vectors, axis=1)
    weights = np.clip(((point - line[:-1]) * vectors).sum(axis=1) / lengths**2, 0, 1)
    offsets = np.linalg.norm(line[:-1] + weights[:, None] * vectors - point, axis=1)
    index = int(np.argmin(offsets))
    return float(lengths[:index].sum() + weights[index] * lengths[index]), float(offsets[index])


def sample_line(line: np.ndarray, stations: np.ndarray, distance: float) -> np.ndarray:
    return np.array([np.interp(distance, stations, axis) for axis in line.T])
