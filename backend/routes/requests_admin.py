"""Coordinator side of emergency requests: review, override urgency, group into incidents, reject."""
from flask import Blueprint, jsonify, request

from extensions import db
from models import URGENCY_LEVELS, URGENCY_RANK, EmergencyRequest, Incident
from routes.incidents import create_incident
from services import refresh_incident, suggest_incidents
from utils import ApiError, as_int, as_text, body, get_or_404, log, role_required, utcnow

bp = Blueprint("requests_admin", __name__, url_prefix="/api/requests")


def _pending(req_id):
    r = get_or_404(EmergencyRequest, req_id, "Request")
    if r.status != "pending":
        raise ApiError(f"{r.code} is already {r.status}", 409)
    return r


@bp.get("")
@role_required("coordinator")
def list_requests():
    status = request.args.get("status", "pending")
    q = EmergencyRequest.query
    if status == "grouped":
        q = q.filter(EmergencyRequest.status == "verified")
    elif status != "all":
        q = q.filter_by(status=status)
    if request.args.get("type"):
        q = q.filter(db.func.lower(EmergencyRequest.disaster_type) == request.args["type"].lower())
    rows = q.all()
    if request.args.get("sort") == "newest":
        rows.sort(key=lambda r: r.created_at, reverse=True)
    else:  # urgency first; immediate danger and manual-review cases float up
        rows.sort(key=lambda r: (-URGENCY_RANK.get(r.urgency, 5 if r.urgency is None else 0),
                                 not r.immediate_danger, r.created_at))
    return jsonify([r.to_dict() for r in rows])


@bp.get("/<int:req_id>")
@role_required("coordinator")
def get_request(req_id):
    return jsonify(get_or_404(EmergencyRequest, req_id, "Request").to_dict())


@bp.patch("/<int:req_id>/urgency")
@role_required("coordinator")
def override_urgency(req_id):
    r = get_or_404(EmergencyRequest, req_id, "Request")
    d = body()
    new = d.get("urgency")
    if new not in URGENCY_LEVELS:
        raise ApiError(f"'urgency' must be one of {URGENCY_LEVELS}")
    reason = as_text(d.get("reason"), "reason")
    log("request", r.id, f"Urgency overridden {r.urgency or 'none'} → {new}", note=reason)
    r.urgency, r.urgency_source, r.urgency_reason = new, "coordinator", reason
    if r.incident:
        refresh_incident(r.incident)
    db.session.commit()
    return jsonify(r.to_dict())


@bp.get("/<int:req_id>/suggested-incidents")
@role_required("coordinator")
def suggested(req_id):
    r = get_or_404(EmergencyRequest, req_id, "Request")
    return jsonify(suggest_incidents(r.disaster_type, r.lat, r.lng, r.address))


def _link(r, inc, note):
    r.incident_id, r.status, r.verified_at = inc.id, "verified", utcnow()
    db.session.flush()
    db.session.expire(inc, ["requests"])
    refresh_incident(inc)
    log("request", r.id, "Request verified", note=note)


@bp.post("/<int:req_id>/create-incident")
@role_required("coordinator")
def req_create_incident(req_id):
    r = _pending(req_id)
    area = r.address or "Location from GPS"
    inc = create_incident(body(), {"title": f"{r.disaster_type} – {area}"[:255],
                                   "disaster_type": r.disaster_type, "area": r.address,
                                   "lat": r.lat, "lng": r.lng})
    _link(r, inc, f"New incident #{inc.id}")
    db.session.commit()
    return jsonify(inc.detail_dict()), 201


@bp.post("/<int:req_id>/attach")
@role_required("coordinator")
def req_attach(req_id):
    r = _pending(req_id)
    inc = get_or_404(Incident, as_int(body().get("incident_id"), "incident_id"), "Incident")
    if inc.status != "active":
        raise ApiError("Cannot attach to a resolved incident", 409)
    _link(r, inc, f"Attached to incident #{inc.id}")
    db.session.commit()
    return jsonify(inc.detail_dict())


@bp.post("/<int:req_id>/reject")
@role_required("coordinator")
def reject(req_id):
    r = _pending(req_id)
    r.status = "rejected"
    r.reject_reason = as_text(body().get("reason"), "reason")
    log("request", r.id, "Request rejected", note=r.reject_reason)
    db.session.commit()
    return jsonify(r.to_dict())
