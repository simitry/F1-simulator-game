"""Cache local vérifiable pour les réponses des archives F1."""

import gzip
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from time import monotonic, sleep
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from uuid import uuid4


def encode_json(value) -> bytes:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")


class ArchiveClient:
    def __init__(self, cache: Path, *, offline: bool = False):
        self.cache = cache
        self.offline = offline
        self.manifest: dict[str, dict] = {}
        self.next_request: dict[str, float] = {}

    def get(self, url: str, *, allow_empty_404: bool = False):
        route = urlsplit(url)
        key = hashlib.sha256(url.encode("utf-8")).hexdigest()
        filename = f"{route.path.rstrip('/').split('/')[-1]}-{key}.json.gz"
        path = self.cache / filename
        if path.exists():
            with gzip.open(path, "rt", encoding="utf-8") as handle:
                entry = json.load(handle)
            if entry["url"] != url or entry["sha256"] != self.digest(entry["data"]):
                raise ValueError(f"Cache incohérent pour {url}")
        else:
            if self.offline:
                raise FileNotFoundError(f"Réponse absente du cache hors ligne pour {url}")
            status, data = self.request(url, route.netloc, allow_empty_404=allow_empty_404)
            entry = {
                "url": url,
                "retrieved_at": datetime.now(timezone.utc).isoformat(),
                "sha256": self.digest(data),
                "data": data,
                "http_status": status,
            }
            self.cache.mkdir(parents=True, exist_ok=True)
            temporary = path.with_name(f"{path.name}.{uuid4().hex}.tmp")
            try:
                temporary.write_bytes(gzip.compress(encode_json(entry), mtime=0))
                temporary.replace(path)
            finally:
                temporary.unlink(missing_ok=True)

        status = entry.get("http_status", 200)
        if status != 200 and not (status == 404 and allow_empty_404):
            raise ValueError(f"HTTP {status} dans le cache pour {url}")
        self.manifest[url] = {
            "url": url,
            "retrieved_at": entry["retrieved_at"],
            "sha256": entry["sha256"],
            "cache_file": filename,
            "http_status": status,
        }
        return entry["data"]

    @staticmethod
    def digest(data) -> str:
        return hashlib.sha256(encode_json(data)).hexdigest()

    def request(self, url: str, host: str, *, allow_empty_404: bool):
        print(f"Téléchargement {url}", flush=True)
        request = Request(url, headers={"Accept": "application/json"})
        for attempt in range(3):
            sleep(max(0, self.next_request.get(host, 0) - monotonic()))
            # OpenF1 fixe une limite de 30 requêtes par minute pour les archives.
            self.next_request[host] = monotonic() + (2.25 if host == "api.openf1.org" else 1.0)
            try:
                with urlopen(request, timeout=35) as response:
                    return response.status, json.load(response)
            except HTTPError as error:
                if error.code == 404 and allow_empty_404:
                    return 404, []
                if attempt == 2 or error.code not in {429, 500, 502, 503, 504}:
                    raise RuntimeError(f"HTTP {error.code} pour {url}") from error
                delay = error.headers.get("Retry-After", "")
                sleep(min(int(delay), 60) if delay.isdigit() else 5 * (attempt + 1))
            except (TimeoutError, URLError) as error:
                if attempt == 2:
                    raise RuntimeError(f"Requête échouée pour {url}: {error}") from error
                sleep(2 * (attempt + 1))
