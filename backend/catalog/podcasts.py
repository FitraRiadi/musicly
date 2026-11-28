"""Podcast discovery and episode lookup.

Discovery uses Apple's public iTunes Search API (no key required). Episodes are
read from the show's own RSS feed, parsed with the standard library so no new
dependency is needed.
"""

from __future__ import annotations

import html
import re
import xml.etree.ElementTree as ET
from time import time
from typing import Any, Callable

import requests

SESSION = requests.Session()
SESSION.headers.update({"User-Agent": "Musicly/1.0 (+https://musicly.local)"})
TIMEOUT = 12
SEARCH_TTL = 600
EPISODES_TTL = 900
TOP_TTL = 3600
ITUNES = "https://itunes.apple.com"
TOP_CHARTS = "https://itunes.apple.com/us/rss/toppodcasts/limit=25/json"
ITUNES_NS = "{http://www.itunes.com/dtds/podcast-1.0.dtd}"

_cache: dict[str, tuple[float, Any]] = {}


def _cached(key: str, ttl: int, loader: Callable[[], Any]) -> Any:
    hit = _cache.get(key)
    if hit and time() - hit[0] < ttl:
        return hit[1]
    value = loader()
    _cache[key] = (time(), value)
    return value


def _itunes(path: str, params: dict[str, Any]) -> dict[str, Any]:
    response = SESSION.get(f"{ITUNES}{path}", params=params, timeout=TIMEOUT)
    response.raise_for_status()
    payload = response.json()
    return payload if isinstance(payload, dict) else {}


def _podcast_from_result(item: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": str(item.get("collectionId") or ""),
        "title": item.get("collectionName") or "",
        "author": item.get("artistName") or "",
        "artwork": item.get("artworkUrl600") or item.get("artworkUrl100") or "",
        "genre": item.get("primaryGenreName") or "",
        "episodes": int(item.get("trackCount") or 0),
    }


def search_podcasts(query: str, limit: int = 24) -> dict[str, Any]:
    term = " ".join((query or "").split())[:120]
    if not term:
        # An empty search is the landing state: show the Apple top chart, but
        # never let a chart outage hide the search box.
        try:
            return {"query": "", "items": top_podcasts(limit)}
        except (requests.RequestException, ValueError):
            return {"query": "", "items": []}

    def load() -> dict[str, Any]:
        payload = _itunes(
            "/search",
            {"media": "podcast", "entity": "podcast", "term": term, "limit": limit},
        )
        items = [
            _podcast_from_result(item)
            for item in payload.get("results", [])
            if isinstance(item, dict) and item.get("feedUrl")
        ]
        return {"query": term, "items": items}

    return _cached(f"search:{term.lower()}:{limit}", SEARCH_TTL, load)


def _top_from_result(entry: dict[str, Any]) -> dict[str, Any]:
    images = entry.get("im:image") or []
    artwork = str(images[-1].get("label") or "") if images else ""
    category = (entry.get("category") or {}).get("attributes") or {}
    ident = (entry.get("id") or {}).get("attributes") or {}
    return {
        "id": str(ident.get("im:id") or ""),
        "title": (entry.get("im:name") or {}).get("label") or "",
        "author": (entry.get("im:artist") or {}).get("label") or "",
        "artwork": artwork.replace("170x170", "600x600"),
        "genre": category.get("label") or "",
        "episodes": 0,
    }


def top_podcasts(limit: int = 24) -> list[dict[str, Any]]:
    def load() -> list[dict[str, Any]]:
        response = SESSION.get(TOP_CHARTS, timeout=TIMEOUT)
        response.raise_for_status()
        feed = response.json().get("feed") or {}
        entries = feed.get("entry") or []
        return [_top_from_result(entry) for entry in entries if isinstance(entry, dict)][:limit]

    return _cached(f"top:{limit}", TOP_TTL, load)


def _feed_url(podcast_id: str) -> str:
    def load() -> str:
        payload = _itunes("/lookup", {"id": podcast_id, "entity": "podcast"})
        for item in payload.get("results", []):
            if isinstance(item, dict) and item.get("feedUrl"):
                return str(item["feedUrl"])
        return ""

    return _cached(f"feed:{podcast_id}", EPISODES_TTL, load)


def _node_text(node: ET.Element, names: tuple[str, ...]) -> str:
    for name in names:
        found = node.find(name)
        if found is not None and (found.text or "").strip():
            return (found.text or "").strip()
    return ""


def _duration(value: str) -> int:
    """Episodes report whole seconds or an [hh:]mm:ss clock."""
    text = (value or "").strip()
    if not text:
        return 0
    if text.isdigit():
        return int(text)
    total = 0
    for part in text.split(":"):
        try:
            total = total * 60 + int(float(part.strip() or 0))
        except ValueError:
            return 0
    return total


def _episode_from_item(item: ET.Element) -> dict[str, Any] | None:
    enclosure = item.find("enclosure")
    audio = enclosure.get("url") if enclosure is not None else ""
    if not audio:
        return None
    description = _node_text(item, ["description", f"{ITUNES_NS}summary"])
    plain = " ".join(re.sub(r"<[^>]+>", " ", html.unescape(description)).split())
    image = item.find(f"{ITUNES_NS}image")
    return {
        "id": _node_text(item, ["guid"]) or audio,
        "title": _node_text(item, ["title"]) or "Untitled episode",
        "description": plain[:400],
        "published": _node_text(item, ["pubDate"]),
        "duration": _duration(_node_text(item, [f"{ITUNES_NS}duration", "duration"])),
        "audio": audio,
        "artwork": (image.get("href") or "") if image is not None else "",
    }


def podcast_episodes(podcast_id: str, limit: int = 60) -> dict[str, Any]:
    def load() -> dict[str, Any]:
        feed = _feed_url(podcast_id)
        if not feed:
            return {"id": podcast_id, "feed": "", "artwork": "", "items": []}
        response = SESSION.get(feed, timeout=TIMEOUT)
        response.raise_for_status()
        try:
            root = ET.fromstring(response.content)
        except ET.ParseError as exc:
            raise ValueError("unreadable feed") from exc
        channel = root.find("channel")
        if channel is None:
            return {"id": podcast_id, "feed": feed, "artwork": "", "items": []}
        artwork_node = channel.find(f"{ITUNES_NS}image")
        artwork = (artwork_node.get("href") or "") if artwork_node is not None else ""
        items = []
        for item in channel.findall("item")[:limit]:
            episode = _episode_from_item(item)
            if episode is None:
                continue
            episode["artwork"] = episode["artwork"] or artwork
            items.append(episode)
        return {"id": podcast_id, "feed": feed, "artwork": artwork, "items": items}

    return _cached(f"episodes:{podcast_id}:{limit}", EPISODES_TTL, load)
