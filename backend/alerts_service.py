"""Fetch, validate and de-duplicate SACHET (NDMA) RSS alerts."""
import hashlib
import os
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from html.parser import HTMLParser
import re
from urllib.parse import parse_qs, urlparse
import requests

from extensions import db
from models import SachetAlert

# Verify this URL on https://sachet.ndma.gov.in (RSS section); override via env var if it differs.
SACHET_RSS_URL = os.getenv(
    "SACHET_RSS_URL", "https://sachet.ndma.gov.in/cap_public_website/rss/rss_india.xml"
)
MAX_AGE_DAYS = 7

# checked top-down, first match wins
SEVERITY_PATTERNS = [
    (5, r"\b(extremely\s+heavy|very\s+heavy|extreme|cyclone|tsunami|flood|earthquake|landslide|red\s+alert)\b"),
    (4, r"\b(heavy\s+rain(fall)?|severe|orange|squally|heat\s?wave|cold\s?wave|forest\s+fire|very\s+high)\b"),
    (3, r"\b(moderate|yellow|thunderstorm|lightning|gusty|strong (surface )?wind)\b"),
]


class _SachetHTMLParser(HTMLParser):
    """Parse SACHET's XSLT-rendered HTML feed (<dd><a>title</a></dd><dt><span class='comments'>pubDate</span></dt>)."""

    def __init__(self):
        super().__init__()
        self.items = []
        self._in_dd = False
        self._in_dd_a = False
        self._in_dt = False
        self._in_date = False
        self._current = None
        self._buf = []

    def handle_starttag(self, tag, attrs):
        attrs_dict = dict(attrs)
        if tag == "dd":
            self._in_dd = True
            self._current = {"title": "", "description": "", "link": "", "guid": "", "pubDate": ""}
        elif tag == "a" and self._in_dd:
            self._in_dd_a = True
            self._current["link"] = (attrs_dict.get("href") or "").strip()
            self._buf = []
        elif tag == "dt" and self._current is not None:
            self._in_dt = True
        elif tag == "span" and self._in_dt and "comments" in (attrs_dict.get("class") or ""):
            self._in_date = True
            self._buf = []

    def handle_endtag(self, tag):
        if tag == "a" and self._in_dd_a:
            self._current["title"] = "".join(self._buf).strip()
            self._in_dd_a = False
        elif tag == "dd":
            self._in_dd = False
        elif tag == "span" and self._in_date:
            self._current["pubDate"] = "".join(self._buf).strip()
            self._in_date = False
        elif tag == "dt" and self._in_dt:
            self._in_dt = False
            if self._current and self._current["link"]:
                qs = parse_qs(urlparse(self._current["link"]).query)
                self._current["guid"] = (qs.get("identifier") or [self._current["link"]])[0]
                self.items.append(self._current)
            self._current = None

    def handle_data(self, data):
        if self._in_dd_a or self._in_date:
            self._buf.append(data)


def _utcnow():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def detect_severity(text):
    t = (text or "").lower()
    for level, pattern in SEVERITY_PATTERNS:
        if re.search(pattern, t):
            return level
    return 2


def parse_feed_content(content):
    text = content.decode("utf-8", errors="replace") if isinstance(content, (bytes, bytearray)) else str(content)
    try:
        root = ET.fromstring(content)
        items = []
        for it in root.iter("item"):
            g = lambda tag: (it.findtext(tag) or "").strip()
            items.append({
                "title": g("title"), "description": g("description"), "link": g("link"),
                "guid": g("guid") or g("link"), "pubDate": g("pubDate"),
            })
        return items
    except ET.ParseError:
        if "<html" in text.lower() or "<dd" in text.lower():
            parser = _SachetHTMLParser()
            parser.feed(text)
            parser.close()
            if parser.items:
                return parser.items
        raise


def fetch_feed(url=SACHET_RSS_URL):
    resp = requests.get(
        url,
        timeout=15,
        headers={"User-Agent": "DisasterResourceSystem/1.0"},
    )
    resp.raise_for_status()
    return parse_feed_content(resp.content)


def parse_date(s):
    if not s or not isinstance(s, str):
        return None
    s = s.strip()
    if not s:
        return None
    try:
        dt = parsedate_to_datetime(s)
        return dt.astimezone(timezone.utc).replace(tzinfo=None) if dt.tzinfo else dt
    except (TypeError, ValueError, IndexError):
        pass
    try:
        dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
        return dt.astimezone(timezone.utc).replace(tzinfo=None) if dt.tzinfo else dt
    except ValueError:
        return None


def validate_item(item):
    """Return (is_valid, reason, published_datetime)."""
    title = (item.get("title") or "").strip()
    guid = (item.get("guid") or item.get("link") or "").strip()
    if len(title) < 5:
        return False, "missing/short title", None
    if not guid:
        return False, "missing guid/link", None
    published = parse_date(item.get("pubDate"))
    if published is None:
        return False, "invalid pubDate", None
    if published < _utcnow() - timedelta(days=MAX_AGE_DAYS):
        return False, "stale alert", None
    return True, "ok", published


def fingerprint(item, published):
    title = (item.get("title") or "").strip().lower()
    desc = (item.get("description") or "").strip()[:200].lower()
    raw = f"{title}|{published.date().isoformat()}|{desc}"
    return hashlib.sha256(raw.encode()).hexdigest()


def _bounded_guid(guid):
    return hashlib.sha256(guid.encode()).hexdigest() if len(guid) > 400 else guid


def ingest_alerts(items=None):
    items = items if items is not None else fetch_feed()
    stats = {"fetched": len(items), "saved": 0, "duplicates": 0, "invalid": 0, "reasons": []}
    seen_guids, seen_fps = set(), set()
    candidates = []

    for item in items:
        ok, reason, published = validate_item(item)
        if not ok:
            stats["invalid"] += 1
            stats["reasons"].append(reason)
            continue

        title = (item.get("title") or "").strip()[:500]
        description = (item.get("description") or "").strip()
        link = (item.get("link") or "").strip()[:500]
        guid = _bounded_guid((item.get("guid") or link).strip())
        fp = fingerprint(item, published)

        if guid in seen_guids or fp in seen_fps:
            stats["duplicates"] += 1
            continue

        seen_guids.add(guid)
        seen_fps.add(fp)
        candidates.append((guid, fp, title, description, link, published))

    if not candidates:
        return stats

    all_guids = [c[0] for c in candidates]
    all_fps = [c[1] for c in candidates]
    existing_guids, existing_fps = set(), set()
    for eg, efp in (
        db.session.query(SachetAlert.guid, SachetAlert.fingerprint)
        .filter((SachetAlert.guid.in_(all_guids)) | (SachetAlert.fingerprint.in_(all_fps)))
        .all()
    ):
        if eg:
            existing_guids.add(eg)
        if efp:
            existing_fps.add(efp)

    fresh = [c for c in candidates if c[0] not in existing_guids and c[1] not in existing_fps]
    stats["duplicates"] += len(candidates) - len(fresh)

    if fresh:
        min_pub = min(c[5] for c in fresh) - timedelta(days=2)
        max_pub = max(c[5] for c in fresh) + timedelta(days=2)
        recent_rows = (
            db.session.query(SachetAlert.id, SachetAlert.title, SachetAlert.published_at)
            .filter(SachetAlert.published_at >= min_pub, SachetAlert.published_at <= max_pub)
            .all()
        )
        title_index = {}
        for aid, atitle, apub in recent_rows:
            if atitle and apub:
                title_index.setdefault(atitle.lower(), []).append((aid, apub))

        for guid, fp, title, description, link, published in fresh:
            low_title = title.lower()
            similar_id = next(
                (aid for aid, apub in title_index.get(low_title, [])
                 if abs((published - apub).total_seconds()) <= 2 * 86400),
                None,
            )
            alert = SachetAlert(
                guid=guid, fingerprint=fp, title=title,
                description=description, link=link,
                severity=detect_severity(f"{title} {description}"),
                published_at=published,
                possible_duplicate_of=similar_id,
            )
            db.session.add(alert)
            stats["saved"] += 1

    db.session.commit()
    return stats


def auto_fetch_loop(app, minutes):
    """Optional background refresh (AUTO_FETCH_ALERTS=1). Runs in a daemon thread."""
    import threading
    import time

    def run():
        while True:
            with app.app_context():
                try:
                    ingest_alerts()
                except Exception:  # network problems must not kill the thread
                    db.session.rollback()
            time.sleep(minutes * 60)

    threading.Thread(target=run, daemon=True, name="sachet-fetch").start()
