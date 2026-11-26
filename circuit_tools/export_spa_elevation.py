import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image

SOURCE = "https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N50_00_E005_00_DEM/Copernicus_DSM_COG_10_N50_00_E005_00_DEM.tif"
ATTRIBUTION = "Produced using Copernicus WorldDEM-30 © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018 provided under COPERNICUS by the European Union and ESA; all rights reserved."
ROOT = Path(__file__).resolve().parents[1]


def bilinear(tile: Image.Image, east_north: np.ndarray, origin: list[float]) -> np.ndarray:
    scale_x, scale_y, _ = tile.tag_v2[33550]
    _, _, _, west, north, _ = tile.tag_v2[33922]
    latitude = np.radians(origin[1])
    eccentricity_sq = 6.69437999014e-3
    factor = 1 - eccentricity_sq * np.sin(latitude) ** 2
    parallel = 6378137 * np.cos(latitude) / np.sqrt(factor)
    meridian = 6378137 * (1 - eccentricity_sq) / factor ** 1.5
    longitude = origin[0] + np.degrees(east_north[..., 0] / parallel)
    latitude = origin[1] + np.degrees(east_north[..., 1] / meridian)
    u, v = (longitude - west) / scale_x, (north - latitude) / scale_y
    x, y = np.floor(u).astype(int), np.floor(v).astype(int)
    if x.min() < 0 or y.min() < 0 or x.max() + 1 >= tile.width or y.max() + 1 >= tile.height:
        raise ValueError("Les stations doivent tenir dans la tuile de Spa.")
    pixels = np.asarray(tile)
    return ((1 - v + y) * ((1 - u + x) * pixels[y, x] + (u - x) * pixels[y, x + 1])
            + (v - y) * ((1 - u + x) * pixels[y + 1, x] + (u - x) * pixels[y + 1, x + 1]))


def smooth(stations: np.ndarray, values: np.ndarray, loop: bool) -> np.ndarray:
    offsets = np.arange(-24, 25, 4)
    weights = np.exp(-0.5 * (offsets / 12) ** 2)
    result = sum(
        weight * np.interp(stations + offset, stations, values, period=stations[-1] if loop else None)
        for offset, weight in zip(offsets, weights, strict=True)
    ) / weights.sum()
    if loop:
        result[-1] = result[0]
    return result


def export(tile_path: Path, output: Path) -> None:
    track = json.loads((ROOT / "data/circuits/spa/2024/circuit.json").read_text(encoding="utf-8"))
    road = np.array(track["geometry"]["centerline"])
    road_stations = np.array(track["geometry"]["stations_m"])
    pit = np.array(track["pit_lane"]["centerline"])
    pit_stations = np.r_[0., np.cumsum(np.linalg.norm(np.diff(pit, axis=0), axis=1))]
    origin = track["coordinate_frame"]["origin_lon_lat"]
    with Image.open(tile_path) as tile:
        center = smooth(road_stations, bilinear(tile, road, origin), loop=True)
        pit_height = smooth(pit_stations, bilinear(tile, pit, origin), loop=False)
        for index, distances in [(0, pit_stations), (-1, pit_stations[-1] - pit_stations)]:
            nearest = np.linalg.norm(road - pit[index], axis=1).argmin()
            pit_height += (center[nearest] - pit_height[index]) * np.maximum(0, 1 - distances / 50)
        step = 28
        low = np.floor((road.min(axis=0) - 720) / step).astype(int) * step
        high = np.ceil((road.max(axis=0) + 720) / step).astype(int) * step
        grid_x, grid_y = np.meshgrid(*(np.arange(a, b + step, step) for a, b in zip(low, high, strict=True)))
        sampled = bilinear(tile, np.stack([grid_x, grid_y], axis=-1), origin)
    datum = int(center.min())
    with tile_path.open("rb") as raw_tile:
        digest = hashlib.file_digest(raw_tile, "sha256").hexdigest()
    result = {
        "source": SOURCE, "attribution": ATTRIBUTION, "tile_sha256": digest,
        "datum_m": datum, "road_m": np.round(center - datum, 2).tolist(), "pit_m": np.round(pit_height - datum, 2).tolist(),
        "terrain": {"east_m": int(low[0]), "north_m": int(low[1]), "step_m": step, "cols": sampled.shape[1],
                    "heights_dm": np.rint((sampled - datum) * 10).astype(int).ravel().tolist()},
    }
    output.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print("Altitude de l’axe (m)", round(center.min(), 2), round(center.max(), 2),
          "pentes extrêmes", np.round([np.min(np.diff(center) / np.diff(road_stations)), np.max(np.diff(center) / np.diff(road_stations))], 3))
    print("MNT", sampled.shape, "cases")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Échantillonner le profil de Spa depuis la tuile Copernicus hors ligne.")
    parser.add_argument("tile", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    export(args.tile, args.output)
