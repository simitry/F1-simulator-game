"""Reconstruit les vingt compléments du calendrier 2024 depuis les sources versionnées."""

import argparse
import json
from pathlib import Path

import numpy as np

from .build_monza import cross_line, locate, metric, rotate_ring
from .importer import CircuitImporter, densify, station_distances


DATA = Path(__file__).resolve().parents[1] / 'data' / 'circuits'
BACINGER_COMMIT = 'fda4a2f74728fa033c81ba8d3b628966a4a095d2'
OSM_SNAPSHOT = '2026-11-30'
OSM_ATTRIBUTION = '© OpenStreetMap contributors'
OSM_LICENCE = 'https://opendatacommons.org/licenses/odbl/1-0/'
BACINGER_ATTRIBUTION = 'Tomislav Bacinger · f1-circuits'


def clean(points: np.ndarray, *, closed: bool = False) -> np.ndarray:
    result = [points[0]]
    for point in points[1:-1] if closed else points[1:]:
        if np.linalg.norm(point - result[-1]) > 0.16:
            result.append(point)
    if closed:
        if np.linalg.norm(result[0] - result[-1]) <= 0.16:
            result.pop()
        result.append(result[0])
    return np.array(result)


def sample(axis, stations, station):
    return np.array([np.interp(station, stations, axis[:, dim]) for dim in (0, 1)])


def blend(a, b, first, last):
    """Raccorde un bout de voie à l’axe en respectant les deux tangentes."""
    distance = np.linalg.norm(b - a)
    first = first / np.linalg.norm(first) * distance
    last = last / np.linalg.norm(last) * distance
    t = np.linspace(0, 1, 16)[:, None]
    return (2*t**3 - 3*t**2 + 1)*a + (t**3 - 2*t**2 + t)*first + (-2*t**3 + 3*t**2)*b + (t**3 - t**2)*last


def join_pit(pit, axis, stations):
    length = stations[-1]
    at = lambda s: sample(axis, stations, s % length)
    entry, entry_gap = locate(axis, pit[0])
    exit, exit_gap = locate(axis, pit[-1])
    main_entry_offset = max(20, 2.8 * entry_gap)
    main_exit_offset = max(22, 2.8 * exit_gap)
    if entry_gap > 1.5:
        entry = (entry - main_entry_offset) % length
        connector = blend(at(entry), pit[0], at(entry + 5) - at(entry), pit[1] - pit[0])
        pit = np.vstack([connector[:-1], pit])
    if exit_gap > 1.5:
        exit = (exit + main_exit_offset) % length
        connector = blend(pit[-1], at(exit), pit[-1] - pit[-2], at(exit + 5) - at(exit))
        pit = np.vstack([pit, connector[1:]])
    pit[0], pit[-1] = at(entry), at(exit)
    return clean(pit), entry, exit, max(entry_gap, exit_gap)


def service_area(pit):
    stations = station_distances(pit)
    begin = 50
    span = 135
    end = stations[-1] - span - 55
    if end < begin:
        raise ValueError('La voie est trop courte pour les dix boxes.')
    candidates = np.arange(begin, end + 1, 3)
    def curve(start):
        points = sample(pit, stations, start + np.arange(-12, span + 30, 4)).T
        moves = np.diff(points, axis=0)
        turns = np.diff(np.unwrap(np.arctan2(moves[:, 1], moves[:, 0])))
        return np.sum(turns**2) + 0.007 * abs(start + span/2 - stations[-1]*0.44) / stations[-1]
    result = float(min(candidates, key=curve))
    return [round(result, 1), round(result + span, 1)]


def build(source):
    importer = CircuitImporter()
    origin = np.array(source['start'])
    raw = clean(importer.project_wgs84(source['axis'], origin), closed=True)
    raw_stations = station_distances(raw)
    start, _ = locate(raw, np.zeros(2))
    axis = clean(rotate_ring(raw, raw_stations, start), closed=True)
    stations = station_distances(axis)
    length = float(stations[-1])
    overpass = source['id'] == 'suzuka'
    clockwise = bool(sum(axis[:-1, 0]*axis[1:, 1] - axis[1:, 0]*axis[:-1, 1]) < 0)
    geometry = importer.build_geometry(axis, width_m=source['width_m'], clockwise=clockwise, overpass=overpass)
    mapped = clean(importer.project_wgs84(source['pit'], origin))
    pit, entry, exit, entry_gap = join_pit(mapped, axis, stations)
    pit = densify(pit, 4)
    pit_length = float(station_distances(pit)[-1])
    if not 0.5 * pit_length <= (exit-entry) % length <= 2.0 * pit_length:
        raise ValueError('Le passage par la voie des stands est orienté à contresens.')
    if abs(length - source['nominal_length_m']) > 45:
        raise ValueError('La longueur ne correspond pas à la configuration du Grand Prix 2024.')
    sector_markers = [{'number': number, **cross_line(geometry, length * number / 3)} for number in (1, 2)]
    sectors = [{'number': number, 'start_m': round(length * (number-1) / 3, 3), 'end_m': round(length * number / 3, 3)}
               for number in (1, 2, 3)]
    osm = source['centreline'] == 'osm'
    attribution = OSM_ATTRIBUTION if osm else f'{BACINGER_ATTRIBUTION} · {OSM_ATTRIBUTION}'
    return {
        'schema_version': 1, 'id': source['id'], 'name': source['name'], 'season': 2024,
        'layout': 'Grand Prix', 'length_m': round(length, 3), 'nominal_length_m': source['nominal_length_m'],
        'direction': 'clockwise' if clockwise else 'counterclockwise', 'night': source['night'],
        'coordinate_frame': {'projection': 'WGS84 local east/north', 'origin_lon_lat': origin.tolist()},
        'geometry': {**{key: metric(value) for key, value in geometry.items() if key != 'curvature_per_m'},
                     'curvature_per_m': np.round(geometry['curvature_per_m'], 7).tolist(), 'width_m': source['width_m'], 'overpass': overpass},
        'pit_lane': {'centerline': metric(pit), 'width_m': 8, 'length_m': round(pit_length, 3), 'boxes_m': service_area(pit),
                     'entry': {'s_m': round(entry, 3), 'point': metric(pit[0])},
                     'exit': {'s_m': round(exit, 3), 'point': metric(pit[-1])}},
        'control_line': cross_line(geometry, 0), 'start_line': None, 'sector_markers': sector_markers, 'sectors': sectors,
        'source': {'attribution': attribution, 'attribution_url': 'https://www.openstreetmap.org/copyright' if osm else
                   'https://github.com/bacinger/f1-circuits', 'licence': 'ODbL-1.0' if osm else 'MIT + ODbL-1.0',
                   'licence_url': OSM_LICENCE, 'snapshot_utc': OSM_SNAPSHOT,
                   'references': {'calendar': f'https://www.formula1.com/en/racing/2024/{source["official"]}',
                                  'osm_extract': source['osm_url'], 'axis_ways': source['axis_ways'], 'pit_ways': source['pit_ways'],
                                  'reference_layout': f'https://github.com/bacinger/f1-circuits/blob/{BACINGER_COMMIT}/circuits/{source["reference_layout"]}.geojson',
                                  'start_node': source['start_node']}},
        'provenance': {'centerline': 'mapped_osm' if osm else 'mapped_geojson', 'pit_lane': 'mapped_osm_with_estimated_connectors',
                       'control_and_start_lines': 'mapped_osm_marker' if source['start_node'] else 'estimated_from_trace_origin',
                       'sectors': 'estimated_equal_sections', 'widths_boundaries_and_boxes': 'estimated', 'elevation': 'flat'},
        'validation': {'segment_count': len(geometry['centerline']) - 1, 'closed': True, 'crossings': int(overpass),
                       'max_osm_pit_endpoint_gap_m': round(float(entry_gap), 2)},
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--circuit', help='Reconstruire un seul circuit du complément.')
    selected = parser.parse_args().circuit
    sources = json.loads((DATA / 'calendar-2024-source.json').read_text(encoding='utf-8'))
    for source in sources:
        if selected is not None and source['id'] != selected:
            continue
        try:
            track = build(source)
        except ValueError as error:
            raise ValueError(f'{source["id"]} · {error}') from error
        output = DATA / track['id'] / '2024' / 'circuit.json'
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(json.dumps(track, ensure_ascii=False, allow_nan=False, separators=(',', ':')) + '\n',
                          encoding='utf-8', newline='\n')
        print(f'{track["name"]} · {track["length_m"]} m · stands {track["pit_lane"]["length_m"]} m')


if __name__ == '__main__':
    main()
