"""Shared helpers: time, JSON parsing/validation, role checks and the status log."""
import math
from datetime import datetime, timezone
from functools import wraps

from flask import jsonify, request
from flask_jwt_extended import get_jwt, get_jwt_identity, verify_jwt_in_request

from extensions import db


def utcnow():
    """Naive UTC datetime (MySQL DATETIME has no timezone)."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def iso(dt):
    return dt.isoformat() + "Z" if dt else None


class ApiError(Exception):
    """Raise anywhere in a route; app.py turns it into {"error": msg} with the status code."""

    def __init__(self, msg, code=400):
        super().__init__(msg)
        self.msg, self.code = msg, code


# ---------------- auth ----------------
def role_required(*roles):
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            verify_jwt_in_request()
            if get_jwt().get("role") not in roles:
                return jsonify(error="Forbidden"), 403
            user = current_user()
            if user is None or not user.is_active:
                return jsonify(error="Account is deactivated"), 403
            return fn(*args, **kwargs)
        return wrapper
    return decorator


def current_user():
    from models import User
    return db.session.get(User, int(get_jwt_identity()))


def current_user_id():
    try:
        return int(get_jwt_identity())
    except Exception:  # no JWT (public endpoints)
        return None


# ---------------- input parsing ----------------
def body():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ApiError("A JSON object body is required")
    return data


def as_int(value, name, minimum=0, default=None):
    if value is None or value == "":
        if default is not None:
            return default
        raise ApiError(f"'{name}' is required")
    if isinstance(value, bool) or (isinstance(value, float) and not value.is_integer()):
        raise ApiError(f"'{name}' must be a whole number")
    try:
        number = int(value)
    except (TypeError, ValueError):
        raise ApiError(f"'{name}' must be a whole number")
    if minimum is not None and number < minimum:
        raise ApiError(f"'{name}' must be at least {minimum}")
    return number


def as_float(value, name, required=True, lo=None, hi=None):
    if value is None or value == "":
        if required:
            raise ApiError(f"'{name}' is required")
        return None
    if isinstance(value, bool):
        raise ApiError(f"'{name}' must be a number")
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise ApiError(f"'{name}' must be a number")
    if not math.isfinite(number) or (lo is not None and number < lo) or (hi is not None and number > hi):
        raise ApiError(f"'{name}' is out of range")
    return number


def as_bool(value, name, default=None):
    if value is None:
        if default is not None:
            return default
        raise ApiError(f"'{name}' is required (yes/no)")
    if isinstance(value, bool):
        return value
    if value in (0, 1):
        return bool(value)
    text = str(value).strip().lower()
    if text in ("yes", "true", "1", "y"):
        return True
    if text in ("no", "false", "0", "n"):
        return False
    raise ApiError(f"'{name}' must be yes or no")


def as_text(value, name, required=True, max_len=255):
    if value is None or (isinstance(value, str) and not value.strip()):
        if required:
            raise ApiError(f"'{name}' is required")
        return None
    if not isinstance(value, str):
        raise ApiError(f"'{name}' must be text")
    value = value.strip()
    if len(value) > max_len:
        raise ApiError(f"'{name}' must be at most {max_len} characters")
    return value


def coords(data, required=False):
    """Read optional lat/lng (accepts 'lon' too) from a body."""
    lat = as_float(data.get("lat"), "lat", required=required, lo=-90, hi=90)
    lng = as_float(data.get("lng", data.get("lon")), "lng", required=required, lo=-180, hi=180)
    if (lat is None) != (lng is None):
        raise ApiError("Provide both lat and lng, or neither")
    return lat, lng


def get_or_404(model, obj_id, label):
    obj = db.session.get(model, obj_id)
    if obj is None:
        raise ApiError(f"{label} not found", 404)
    return obj


# ---------------- status log (History page) ----------------
def log(entity_type, entity_id, action, note=None, actor_id=None):
    from models import StatusLog
    db.session.add(StatusLog(
        entity_type=entity_type, entity_id=entity_id, action=action,
        note=(note[:255] if note else None),
        actor_id=actor_id if actor_id is not None else current_user_id(),
    ))
