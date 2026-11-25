import hashlib
import json

import numpy as np
import pytest

from circuit_tools.build_monza import CIRCUITS_DIR, DATA_DIR, build
from circuit_tools.importer import CircuitImporter, crossing_count, station_distances


def test_imports_geojson_and_csv_with_explicit_coordinate_order(tmp_path):
    geojson = tmp_path / "route.geojson"
    geojson.write_text(
        json.dumps({
            "type": "Feature",
            "geometry": {"type": "LineString", "coordinates": [[9.0, 45.0], [9.001, 45.0]]},
        }),
        encoding="utf-8",
    )
    csv = tmp_path / "line.csv"
    csv.write_text("x_m,y_m\n12,5\n18,-1\n", encoding="utf-8")
    points, frame = CircuitImporter.read_line(geojson)
    projected = CircuitImporter.project_wgs84(points, points[0])
    local, local_frame = CircuitImporter.read_line(csv)

    assert frame == "wgs84"
    assert projected[1, 0] == pytest.approx(78.85, abs=0.1)
    assert projected[1, 1] == pytest.approx(0, abs=0.01)
    assert local_frame == "local_m"
    np.testing.assert_array_equal(local, [[12, 5], [18, -1]])


def test_geometry_preserves_clockwise_square_and_metric_offsets():
    ring = np.array([[0, 0], [0, 100], [100, 100], [100, 0], [0, 0]])
    geometry = CircuitImporter.build_geometry(ring, width_m=10)

    assert geometry["stations_m"][-1] == pytest.approx(400)
    assert np.diff(geometry["stations_m"]).max() <= 5 + 1e-9
    assert geometry["left_boundary"][5, 0] == -5
    assert geometry["right_boundary"][5, 0] == 5
    assert crossing_count(geometry["left_boundary"], geometry["right_boundary"]) == 0
    with pytest.raises(ValueError, match="Orientation"):
        CircuitImporter.build_geometry(ring[::-1], width_m=10)


def test_rejects_open_and_self_crossing_tracks():
    with pytest.raises(ValueError, match="anneau fermé"):
        CircuitImporter.build_geometry(np.array([[0, 0], [20, 5], [10, 30]]), width_m=10)
    with pytest.raises(ValueError, match="croise"):
        CircuitImporter.build_geometry(
            np.array([[0, 0], [100, 100], [0, 100], [100, 0], [0, 0]]),
            width_m=10,
        )


def test_osm_join_uses_nodes_and_rejects_a_discontinuity():
    def way(number, ids, geometry):
        return {
            "type": "way", "id": number, "nodes": ids,
            "geometry": [{"lon": x, "lat": y} for x, y in geometry],
        }
    ways = [way(1, [9, 10], [(0, 0), (1, 0)]), way(2, [11, 10], [(2, 0), (1, 0)])]

    result, nodes = CircuitImporter.join_osm_ways(ways, [1, -2], closed=False)
    assert nodes == [9, 10, 11]
    np.testing.assert_array_equal(result, [[0, 0], [1, 0], [2, 0]])
    with pytest.raises(ValueError, match="discontinue"):
        CircuitImporter.join_osm_ways(ways, [1, 2], closed=False)


def test_published_monza_asset_reproduces_and_preserves_geometry_invariants():
    source = DATA_DIR / "osm_snapshot.json"
    asset = json.loads((DATA_DIR / "circuit.json").read_bytes())
    assert asset == build(source, DATA_DIR / "layout.json")
    assert asset["source"]["sha256"] == hashlib.sha256(source.read_bytes()).hexdigest()
    geometry = asset["geometry"]
    center = np.array(geometry["centerline"])
    left = np.array(geometry["left_boundary"])
    right = np.array(geometry["right_boundary"])
    for ring in (center, left, right):
        np.testing.assert_array_equal(ring[0], ring[-1])
        assert crossing_count(ring) == 0
    assert crossing_count(left, right) == 0
    assert station_distances(center)[-1] == pytest.approx(asset["length_m"], abs=0.02)
    assert abs(asset["validation"]["length_error_m"]) < 1
    assert len(center) - 1 == asset["validation"]["segment_count"]
    assert np.diff(geometry["stations_m"]).min() > 0
    assert np.diff(geometry["stations_m"]).max() <= 5.001
    assert [segment["end_m"] for segment in asset["segments"][:-1]] == [
        segment["start_m"] for segment in asset["segments"][1:]
    ]
    pit = asset["pit_lane"]
    assert pit["centerline"][0] == pit["entry"]["point"]
    assert pit["centerline"][-1] == pit["exit"]["point"]
    assert 0 < pit["exit"]["s_m"] < pit["entry"]["s_m"] < asset["length_m"]
    assert asset["control_line"]["s_m"] == 0
    assert asset["start_line"]["s_m"] == 309
    assert [sector["number"] for sector in asset["sectors"]] == [1, 2, 3]


@pytest.mark.parametrize("circuit,nominal", [("spa", 7004), ("silverstone", 5891), ("jeddah", 6174)])
def test_extended_grand_prix_layouts(circuit, nominal):
    folder = CIRCUITS_DIR / circuit / "2024"
    asset = json.loads((folder / "circuit.json").read_bytes())
    assert asset == build(folder / "osm_snapshot.json", folder / "layout.json")
    assert asset["nominal_length_m"] == nominal
    assert abs(asset["length_m"] - nominal) < 5
    assert asset["source"]["licence"] == "ODbL-1.0"
    assert asset["season"] == 2024
    assert [item["number"] for item in asset["sectors"]] == [1, 2, 3]
    geometry = asset["geometry"]
    for name in ("centerline", "left_boundary", "right_boundary"):
        assert geometry[name][0] == geometry[name][-1]
    assert asset["pit_lane"]["length_m"] > 0
    assert asset["start_line"] is None
