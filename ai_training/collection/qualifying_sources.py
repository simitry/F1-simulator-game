"""Délimite les archives des qualifications de la phase 1."""

import argparse
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlencode

from ai_training.collection.archive_client import ArchiveClient


ROOT = Path(__file__).resolve().parents[2]
SEASON = 2024
OPENF1 = "https://api.openf1.org/v1"
JOLPICA = "https://api.jolpi.ca/ergast/f1"
DRIVERS = {"VER": 1, "HAM": 44, "LEC": 16, "NOR": 4}
SESSION_FEEDS = ("drivers", "laps", "stints", "weather", "race_control", "pit", "position")
DEFAULT_CACHE = ROOT / "data" / "raw" / "qualifying-2024"


@dataclass(frozen=True)
class Event:
    circuit: str
    name: str
    round: int
    date: str


EVENTS = (
    Event("monza", "Monza", 16, "2024-08-31"),
    Event("spa", "Spa-Francorchamps", 14, "2024-07-27"),
    Event("silverstone", "Silverstone", 12, "2024-07-06"),
    Event("jeddah", "Jeddah", 2, "2024-03-08"),
)


def openf1_url(endpoint: str, **filters) -> str:
    return f"{OPENF1}/{endpoint}?{urlencode(filters)}"


def load_sessions(client: ArchiveClient) -> dict[str, dict]:
    sessions = client.get(openf1_url("sessions", year=SEASON, session_name="Qualifying"))
    result = {}
    for event in EVENTS:
        matches = [
            session for session in sessions
            if session["date_start"][:10] == event.date
            and session["circuit_short_name"] == event.name
            and not session.get("is_cancelled", False)
        ]
        if len(matches) != 1:
            raise ValueError(f"{event.name} — {len(matches)} séances de qualification pour {event.date}.")
        result[event.circuit] = matches[0]
    return result


def load_event(client: ArchiveClient, event: Event, session: dict) -> dict:
    session_key = session["session_key"]
    feeds = {
        feed: client.get(
            openf1_url(feed, session_key=session_key),
            allow_empty_404=feed not in {"drivers", "laps"},
        )
        for feed in SESSION_FEEDS
    }
    url = f"{JOLPICA}/{SEASON}/{event.round}/qualifying/?limit=100"
    races = client.get(url)["MRData"]["RaceTable"]["Races"]
    if len(races) != 1 or int(races[0]["round"]) != event.round or int(races[0]["season"]) != SEASON:
        raise ValueError(f"{event.name} — résultats Jolpica incohérents.")
    feeds["classification"] = races[0]["QualifyingResults"]
    feeds["event_name"] = races[0]["raceName"]
    feeds["streams"] = {
        code: {
            feed: client.get(openf1_url(feed, session_key=session_key, driver_number=number))
            for feed in ("car_data", "location")
        }
        for code, number in DRIVERS.items()
    }
    return feeds


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=DEFAULT_CACHE)
    args = parser.parse_args()
    client = ArchiveClient(args.cache)
    sessions = load_sessions(client)
    for event in EVENTS:
        feeds = load_event(client, event, sessions[event.circuit])
        print(f"{event.name} — {len(feeds['laps'])} lignes de chronométrage OpenF1.", flush=True)


if __name__ == "__main__":
    main()
