"""Resilient YouTube URL parser, transcript extractor, and ~45-second segment grouper."""

from __future__ import annotations

import html
import json
import re
import time
import xml.etree.ElementTree as ET
from typing import Any
from urllib.parse import parse_qs, urlparse

import requests

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

HEADERS = {
    "User-Agent": USER_AGENT,
    "Accept-Language": "en-US,en;q=0.9",
}


def extract_video_id(raw_url: str) -> str:
    """Parse an 11-character YouTube video ID from watch, youtu.be, /shorts/, /embed/, or /live/ URLs."""
    if not raw_url or not isinstance(raw_url, str):
        raise ValueError("Please enter a valid YouTube URL.")

    candidate = raw_url.strip()
    if re.fullmatch(r"[A-Za-z0-9_-]{11}", candidate):
        return candidate

    if not re.match(r"^https?://", candidate, re.IGNORECASE):
        candidate = f"https://{candidate}"

    parsed = urlparse(candidate)
    host = (parsed.netloc or "").lower().split(":")[0]
    if host.startswith("www."):
        host = host[4:]
    if host.startswith("m."):
        host = host[2:]

    valid_hosts = {"youtube.com", "youtube-nocookie.com", "youtu.be", "music.youtube.com"}
    if host not in valid_hosts:
        raise ValueError("URL must be a valid YouTube link (youtube.com or youtu.be).")

    path_parts = [p for p in parsed.path.split("/") if p]

    if host == "youtu.be" and path_parts:
        vid = path_parts[0]
        if re.fullmatch(r"[A-Za-z0-9_-]{11}", vid):
            return vid

    query_v = parse_qs(parsed.query).get("v", [])
    if query_v and re.fullmatch(r"[A-Za-z0-9_-]{11}", query_v[0]):
        return query_v[0]

    for prefix in ("shorts", "embed", "live", "v"):
        if len(path_parts) >= 2 and path_parts[0] == prefix:
            vid = path_parts[1]
            if re.fullmatch(r"[A-Za-z0-9_-]{11}", vid):
                return vid

    raise ValueError("Could not extract a valid 11-character YouTube video ID from that URL.")


def format_timestamp(seconds: float) -> str:
    """Format seconds as MM:SS (or H:MM:SS for videos >= 1 hour)."""
    total = max(0, int(seconds))
    hrs, rem = divmod(total, 3600)
    mins, secs = divmod(rem, 60)
    if hrs > 0:
        return f"{hrs}:{mins:02d}:{secs:02d}"
    return f"{mins:02d}:{secs:02d}"


def clean_caption_text(text: str) -> str:
    """Clean HTML entities, newlines, and non-speech markers from caption text."""
    unescaped = html.unescape(text or "")
    unescaped = unescaped.replace("\n", " ").replace("\r", " ")
    unescaped = re.sub(r"\s+", " ", unescaped).strip()
    return unescaped


def group_cues_into_segments(cues: list[dict[str, Any]], segment_seconds: int = 45) -> list[dict[str, str]]:
    """Group timestamped caption cues into ~45-second study segments labeled MM:SS."""
    if not cues:
        return []

    segments: list[dict[str, str]] = []
    bucket_start = float(cues[0].get("start", 0.0))
    bucket_texts: list[str] = []

    for cue in cues:
        start = float(cue.get("start", 0.0))
        text = clean_caption_text(str(cue.get("text", "")))
        if not text:
            continue

        if bucket_texts and (start - bucket_start) >= segment_seconds:
            segments.append({
                "label": format_timestamp(bucket_start),
                "text": " ".join(bucket_texts).strip(),
            })
            bucket_start = start
            bucket_texts = [text]
        else:
            if not bucket_texts:
                bucket_start = start
            bucket_texts.append(text)

    if bucket_texts:
        segments.append({
            "label": format_timestamp(bucket_start),
            "text": " ".join(bucket_texts).strip(),
        })

    return segments


def _pick_caption_track(tracks: list[dict[str, Any]]) -> dict[str, Any] | None:
    """Prefer manual English captions over ASR English, then manual non-English, then any."""
    if not tracks:
        return None

    def score(track: dict[str, Any]) -> tuple[int, int]:
        lang = (track.get("languageCode") or "").lower()
        is_asr = (track.get("kind") or "").lower() == "asr"
        is_en = lang == "en" or lang.startswith("en-")
        if is_en and not is_asr:
            return (0, 0)
        if is_en and is_asr:
            return (1, 0)
        if not is_asr:
            return (2, 0)
        return (3, 0)

    return sorted(tracks, key=score)[0]


def _parse_json3_captions(payload: str) -> list[dict[str, Any]]:
    data = json.loads(payload)
    cues: list[dict[str, Any]] = []
    for event in data.get("events", []):
        segs = event.get("segs")
        if not segs:
            continue
        text = "".join(seg.get("utf8", "") for seg in segs)
        cleaned = clean_caption_text(text)
        if not cleaned:
            continue
        start_ms = event.get("tStartMs", 0)
        dur_ms = event.get("dDurationMs", 0)
        cues.append({
            "start": float(start_ms) / 1000.0,
            "duration": float(dur_ms) / 1000.0,
            "text": cleaned,
        })
    return cues


def _parse_xml_captions(payload: str) -> list[dict[str, Any]]:
    root = ET.fromstring(payload)
    cues: list[dict[str, Any]] = []
    # Standard timedtext <text start="" dur="">
    for elem in root.findall(".//text"):
        txt = clean_caption_text("".join(elem.itertext()))
        if not txt:
            continue
        start = float(elem.attrib.get("start", "0") or 0)
        dur = float(elem.attrib.get("dur", "0") or 0)
        cues.append({"start": start, "duration": dur, "text": txt})
    if cues:
        return cues

    # srv3 <p t="" d="">
    for elem in root.findall(".//p"):
        txt = clean_caption_text("".join(elem.itertext()))
        if not txt:
            continue
        start = float(elem.attrib.get("t", "0") or 0) / 1000.0
        dur = float(elem.attrib.get("d", "0") or 0) / 1000.0
        cues.append({"start": start, "duration": dur, "text": txt})
    return cues


def _download_caption_track(base_url: str, session: requests.Session) -> list[dict[str, Any]]:
    """Download captions preferring youtube-nocookie.com rewrite + json3, with XML fallback."""
    urls_to_try: list[str] = []
    nocookie_url = base_url.replace("https://www.youtube.com/", "https://www.youtube-nocookie.com/")
    for candidate in (nocookie_url, base_url):
        if "fmt=" not in candidate:
            sep = "&" if "?" in candidate else "?"
            urls_to_try.append(f"{candidate}{sep}fmt=json3")
        urls_to_try.append(candidate)

    for url in urls_to_try:
        try:
            resp = session.get(url, headers=HEADERS, timeout=15)
            if resp.status_code != 200 or not resp.text.strip():
                continue
            body = resp.text.strip()
            if body.startswith("{"):
                cues = _parse_json3_captions(body)
                if cues:
                    return cues
            elif body.startswith("<"):
                cues = _parse_xml_captions(body)
                if cues:
                    return cues
        except Exception:
            continue
    return []


def _fetch_oembed_title(video_id: str, session: requests.Session) -> str | None:
    try:
        oembed_url = f"https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v={video_id}&format=json"
        resp = session.get(oembed_url, headers=HEADERS, timeout=8)
        if resp.status_code == 200:
            title = resp.json().get("title")
            if title:
                return str(title).strip()
    except Exception:
        pass
    return None


def _fetch_via_innertube(video_id: str, session: requests.Session) -> tuple[str | None, list[dict[str, Any]]]:
    """Primary resilient path: youtube-nocookie embed -> Innertube ANDROID/IOS player API."""
    embed_url = f"https://www.youtube-nocookie.com/embed/{video_id}"
    resp = session.get(embed_url, headers=HEADERS, timeout=15)
    html_text = resp.text if resp.status_code == 200 else ""

    api_key_match = re.search(r'"INNERTUBE_API_KEY"\s*:\s*"([^"]+)"', html_text)
    if not api_key_match:
        return None, []

    api_key = api_key_match.group(1)
    title_match = re.search(r"<title>(.*?)</title>", html_text, re.IGNORECASE | re.DOTALL)
    embed_title = html.unescape(title_match.group(1)).replace("- YouTube", "").strip() if title_match else None

    clients = [
        {
            "clientName": "ANDROID",
            "clientVersion": "20.10.38",
            "androidSdkVersion": 34,
            "hl": "en",
            "gl": "US",
        },
        {
            "clientName": "IOS",
            "clientVersion": "20.10.4",
            "deviceMake": "Apple",
            "deviceModel": "iPhone16,2",
            "hl": "en",
            "gl": "US",
        },
    ]

    endpoints = [
        f"https://www.youtube-nocookie.com/youtubei/v1/player?key={api_key}",
        f"https://youtubei.googleapis.com/youtubei/v1/player?key={api_key}",
    ]

    detected_title = embed_title
    for client_ctx in clients:
        for endpoint in endpoints:
            try:
                payload = {
                    "videoId": video_id,
                    "context": {"client": client_ctx},
                }
                player_resp = session.post(
                    endpoint,
                    json=payload,
                    headers={
                        **HEADERS,
                        "Content-Type": "application/json",
                        "X-YouTube-Client-Name": "3" if client_ctx["clientName"] == "ANDROID" else "5",
                        "X-YouTube-Client-Version": client_ctx["clientVersion"],
                    },
                    timeout=15,
                )
                if player_resp.status_code != 200:
                    continue
                data = player_resp.json()
                video_details = data.get("videoDetails") or {}
                if video_details.get("title"):
                    detected_title = str(video_details["title"]).strip()

                tracks = (
                    data.get("captions", {})
                    .get("playerCaptionsTracklistRenderer", {})
                    .get("captionTracks", [])
                )
                selected = _pick_caption_track(tracks)
                if selected and selected.get("baseUrl"):
                    cues = _download_caption_track(selected["baseUrl"], session)
                    if cues:
                        return detected_title, cues
            except Exception:
                continue

    return detected_title, []


def _fetch_via_watch_html(video_id: str, session: requests.Session) -> tuple[str | None, list[dict[str, Any]]]:
    """Fallback path: scrape ytInitialPlayerResponse from youtube.com/watch."""
    try:
        watch_url = f"https://www.youtube.com/watch?v={video_id}&hl=en"
        resp = session.get(watch_url, headers=HEADERS, timeout=15)
        if resp.status_code != 200:
            return None, []
        match = re.search(r"ytInitialPlayerResponse\s*=\s*(\{.+?\});", resp.text)
        if not match:
            return None, []
        data = json.loads(match.group(1))
        title = (data.get("videoDetails") or {}).get("title")
        tracks = (
            data.get("captions", {})
            .get("playerCaptionsTracklistRenderer", {})
            .get("captionTracks", [])
        )
        selected = _pick_caption_track(tracks)
        if selected and selected.get("baseUrl"):
            cues = _download_caption_track(selected["baseUrl"], session)
            if cues:
                return title, cues
        return title, []
    except Exception:
        return None, []


def _fetch_via_transcript_api(video_id: str) -> list[dict[str, Any]]:
    """Final fallback using youtube-transcript-api (supports v1.x and v0.6.x)."""
    from youtube_transcript_api import YouTubeTranscriptApi

    cues: list[dict[str, Any]] = []
    if hasattr(YouTubeTranscriptApi, "get_transcript"):
        # Legacy v0.6.x static API
        raw = YouTubeTranscriptApi.get_transcript(video_id, languages=["en", "en-US", "en-GB"])
        for entry in raw:
            cues.append({
                "start": float(entry.get("start", 0.0)),
                "duration": float(entry.get("duration", 0.0)),
                "text": str(entry.get("text", "")),
            })
        return cues

    # v1.x instance API
    api = YouTubeTranscriptApi()
    try:
        fetched = api.fetch(video_id, languages=["en", "en-US", "en-GB"])
    except Exception:
        tlist = api.list(video_id)
        transcript = next(iter(tlist))
        fetched = transcript.fetch()

    for snippet in fetched:
        if isinstance(snippet, dict):
            cues.append({
                "start": float(snippet.get("start", 0.0)),
                "duration": float(snippet.get("duration", 0.0)),
                "text": str(snippet.get("text", "")),
            })
        else:
            cues.append({
                "start": float(getattr(snippet, "start", 0.0)),
                "duration": float(getattr(snippet, "duration", 0.0)),
                "text": str(getattr(snippet, "text", "")),
            })
    return cues


def extract_youtube_material(url: str) -> dict[str, Any]:
    """Extract YouTube video metadata + ~45s segmented captions as a StudyPulse material dict."""
    video_id = extract_video_id(url)
    canonical_url = f"https://www.youtube.com/watch?v={video_id}"

    session = requests.Session()
    title: str | None = None
    cues: list[dict[str, Any]] = []

    try:
        title, cues = _fetch_via_innertube(video_id, session)
    except Exception:
        pass

    if not cues:
        watch_title, watch_cues = _fetch_via_watch_html(video_id, session)
        title = title or watch_title
        cues = watch_cues

    if not cues:
        try:
            cues = _fetch_via_transcript_api(video_id)
        except Exception as exc:
            raise ValueError(
                f"Could not extract captions for YouTube video '{video_id}'. "
                "The video may have captions disabled, be age/region-restricted, or be unavailable."
            ) from exc

    if not cues:
        raise ValueError(
            f"No caption segments found for YouTube video '{video_id}'."
        )

    if not title or title.lower() in ("youtube", ""):
        title = _fetch_oembed_title(video_id, session) or f"YouTube Lecture ({video_id})"

    segments = group_cues_into_segments(cues, segment_seconds=45)
    if not segments:
        raise ValueError("Transcript was empty after cleaning caption segments.")

    full_text = "\n\n".join(f"[{seg['label']}]\n{seg['text']}" for seg in segments)
    words = re.findall(r"\b[\w'-]+\b", " ".join(seg["text"] for seg in segments))

    return {
        "id": f"mat-{int(time.time() * 1000)}",
        "sourceType": "youtube",
        "title": title,
        "url": canonical_url,
        "sections": segments,
        "text": full_text,
        "wordCount": len(words),
        "charCount": len(full_text),
    }
