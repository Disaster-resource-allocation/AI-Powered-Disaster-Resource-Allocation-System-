"""Coordinator manages responder accounts (there is no public registration)."""
import secrets
import string

from flask import Blueprint, jsonify, request
from sqlalchemy.orm import joinedload
from werkzeug.security import generate_password_hash

from extensions import db
from models import RESPONDER_TYPES, Assignment, Responder, User
from services import responder_active_assignments
from utils import ApiError, as_bool, as_text, body, coords, get_or_404, log, role_required

bp = Blueprint("responders", __name__, url_prefix="/api/responders")

STATUS_FILTERS = {"available": "Available", "on_assignment": "On assignment",
                  "unavailable": "Unavailable", "deactivated": "Deactivated"}


def _temp_password():
    alphabet = string.ascii_letters + string.digits
    return "".join(secrets.choice(alphabet) for _ in range(10))


def _type(value):
    if value not in RESPONDER_TYPES:
        raise ApiError(f"'responder_type' must be one of {RESPONDER_TYPES}")
    return value


@bp.get("")
@role_required("coordinator")
def list_responders():
    responders = Responder.query.options(joinedload(Responder.user)).order_by(Responder.name).all()
    active_map = responder_active_assignments([r.id for r in responders])
    rows = [r.to_dict(current=active_map.get(r.id)) for r in responders]
    wanted = STATUS_FILTERS.get(request.args.get("status", ""))
    if wanted:
        rows = [r for r in rows if r["status"] == wanted]
    if request.args.get("type"):
        rows = [r for r in rows if r["responder_type"] == request.args["type"]]
    if request.args.get("q"):
        q = request.args["q"].lower()
        rows = [r for r in rows if q in r["name"].lower() or q in (r["phone"] or "")]
    return jsonify(rows)


@bp.get("/<int:responder_id>")
@role_required("coordinator")
def get_responder(responder_id):
    r = get_or_404(Responder, responder_id, "Responder")
    history = (Assignment.query
               .options(joinedload(Assignment.incident), joinedload(Assignment.responder))
               .filter_by(responder_id=r.id)
               .order_by(Assignment.created_at.desc()).all())
    return jsonify({**r.to_dict(), "assignments": [a.to_dict() for a in history]})


@bp.post("")
@role_required("coordinator")
def create_responder():
    d = body()
    email = as_text(d.get("email"), "email", max_len=120).lower()
    if User.query.filter(db.func.lower(User.email) == email).first():
        raise ApiError("A user with this email already exists", 409)
    name = as_text(d.get("name"), "name", max_len=120)
    phone = as_text(d.get("phone"), "phone", max_len=30)
    lat, lng = coords(d)
    temp = _temp_password()
    user = User(name=name, email=email, phone=phone, role="responder",
                password_hash=generate_password_hash(temp), must_change_password=True)
    db.session.add(user)
    db.session.flush()
    r = Responder(user_id=user.id, name=name, phone=phone,
                  responder_type=_type(d.get("responder_type", "Volunteer")),
                  base_location=as_text(d.get("base_location"), "base_location", required=False),
                  lat=lat, lng=lng)
    db.session.add(r)
    db.session.flush()
    log("responder", r.id, "Responder account created", note=name)
    db.session.commit()
    # shown once so the coordinator can pass it on; the responder must change it at first login
    return jsonify({**r.to_dict(), "temporary_password": temp}), 201


@bp.patch("/<int:responder_id>")
@role_required("coordinator")
def edit_responder(responder_id):
    r = get_or_404(Responder, responder_id, "Responder")
    d = body()
    if "name" in d:
        r.name = r.user.name = as_text(d["name"], "name", max_len=120)
    if "phone" in d:
        r.phone = r.user.phone = as_text(d["phone"], "phone", max_len=30)
    if "email" in d:
        email = as_text(d["email"], "email", max_len=120).lower()
        clash = User.query.filter(db.func.lower(User.email) == email, User.id != r.user_id).first()
        if clash:
            raise ApiError("A user with this email already exists", 409)
        r.user.email = email
    if "responder_type" in d:
        r.responder_type = _type(d["responder_type"])
    if "base_location" in d:
        r.base_location = as_text(d["base_location"], "base_location", required=False)
    if "lat" in d or "lng" in d:
        r.lat, r.lng = coords(d)
    if "available" in d:
        r.available = as_bool(d["available"], "available")
    log("responder", r.id, "Responder edited", note=r.name)
    db.session.commit()
    return jsonify(r.to_dict())


@bp.post("/<int:responder_id>/deactivate")
@role_required("coordinator")
def deactivate(responder_id):
    """Deactivate instead of delete, so history stays intact."""
    r = get_or_404(Responder, responder_id, "Responder")
    if r.active_assignment():
        raise ApiError("This responder has an active assignment. Reassign it first.", 409)
    r.is_active = r.user.is_active = False
    log("responder", r.id, "Responder deactivated", note=r.name)
    db.session.commit()
    return jsonify(r.to_dict())


@bp.post("/<int:responder_id>/activate")
@role_required("coordinator")
def activate(responder_id):
    r = get_or_404(Responder, responder_id, "Responder")
    r.is_active = r.user.is_active = True
    log("responder", r.id, "Responder reactivated", note=r.name)
    db.session.commit()
    return jsonify(r.to_dict())


@bp.post("/<int:responder_id>/reset-password")
@role_required("coordinator")
def reset_password(responder_id):
    r = get_or_404(Responder, responder_id, "Responder")
    temp = _temp_password()
    r.user.password_hash = generate_password_hash(temp)
    r.user.must_change_password = True
    log("responder", r.id, "Password reset", note=r.name)
    db.session.commit()
    return jsonify(temporary_password=temp)
