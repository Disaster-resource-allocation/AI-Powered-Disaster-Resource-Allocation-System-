"""Fetch, validate and de-duplicate SACHET (NDMA) RSS alerts."""
import hashlib
import os
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta
from email.utils import parsedate_to_datetime
import re
import requests

from extensions import db
from resource_models import SachetAlert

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


def detect_severity(text):
    t = (text or "").lower()
    for level, pattern in SEVERITY_PATTERNS:
        if re.search(pattern, t):
            return level
    return 2


def fetch_feed(url=SACHET_RSS_URL):
    resp = requests.get(url, timeout=15)
    resp.raise_for_status()
    root = ET.fromstring(resp.content)
    items = []
    for it in root.iter("item"):
        g = lambda tag: (it.findtext(tag) or "").strip()
        items.append({
            "title": g("title"), "description": g("description"), "link": g("link"),
            "guid": g("guid") or g("link"), "pubDate": g("pubDate"),
        })
    return items


def parse_date(s):
    try:
        dt = parsedate_to_datetime(s)
        return dt.replace(tzinfo=None) if dt.tzinfo else dt
    except (TypeError, ValueError):
        return None


def validate_item(item):
    """Return (is_valid, reason, published_datetime)."""
    if len(item["title"]) < 5:
        return False, "missing/short title", None
    if not item["guid"]:
        return False, "missing guid/link", None
    published = parse_date(item["pubDate"])
    if published is None:
        return False, "invalid pubDate", None
    if published < datetime.utcnow() - timedelta(days=MAX_AGE_DAYS):
        return False, "stale alert", None
    return True, "ok", published


def fingerprint(item, published):
    raw = f"{item['title'].lower()}|{published.date().isoformat()}|{item['description'][:200].lower()}"
    return hashlib.sha256(raw.encode()).hexdigest()


def ingest_alerts(items=None):
    items = items if items is not None else fetch_feed()
    stats = {"fetched": len(items), "saved": 0, "duplicates": 0, "invalid": 0, "reasons": []}
    for item in items:
        ok, reason, published = validate_item(item)
        if not ok:
            stats["invalid"] += 1
            stats["reasons"].append(reason)
            continue
        fp = fingerprint(item, published)
        exists = SachetAlert.query.filter(
            (SachetAlert.guid == item["guid"]) | (SachetAlert.fingerprint == fp)
        ).first()
        if exists:
            stats["duplicates"] += 1
            continue
        db.session.add(SachetAlert(
            guid=item["guid"], fingerprint=fp, title=item["title"],
            description=item["description"], link=item["link"],
            severity=detect_severity(item["title"] + " " + item["description"]),
            published_at=published,
        ))
        stats["saved"] += 1
    db.session.commit()
    return stats
