"""Incidents: grouped, verified events. Allocation happens per incident."""
import json

from flask import Blueprint, jsonify, request
from sqlalchemy.orm import selectinload

from extensions import db
from models import (RESOURCE_TYPES, RETURNABLE_TYPES, URGENCY_LEVELS, URGENCY_RANK,
                    AllocationRecord, Assignment, EmergencyRequest, Incident, SachetAlert,
                    Shortage, StatusLog)
from routes.public import _assistance
from services import active_assignments_for, incident_allocation_statuses, refresh_incident
from utils import (ApiError, as_bool, as_int, as_text, body, coords, current_user_id,
                   get_or_404, log, role_required, utcnow)

bp = Blueprint("incidents", __name__, url_prefix="/api/incidents")


def create_incident(d, defaults):
    """Used by 'Create incident' on both the Alerts and Requests pages."""
    lat, lng = coords(d)
    urgency = d.get("urgency") or defaults.get("base_urgency")
    if urgency and urgency not in URGENCY_LEVELS:
        raise ApiError(f"'urgency' must be one of {URGENCY_LEVELS}")
    inc = Incident(
        title=as_text(d.get("title") or defaults.get("title"), "title"),
        disaster_type=as_text(d.get("disaster_type") or defaults.get("disaster_type"),
                              "disaster_type", max_len=50),
        area=as_text(d.get("area") or defaults.get("area"), "area", required=False),
        lat=lat if lat is not None else defaults.get("lat"),
        lng=lng if lng is not None else defaults.get("lng"),
        people_affected=as_int(d.get("people_affected"), "people_affected", default=0),
        injured=as_int(d.get("injured"), "injured", default=0),
        trapped=as_int(d.get("trapped"), "trapped", default=0),
        immediate_danger=as_bool(d.get("immediate_danger"), "immediate_danger", default=False),
        required_help=json.dumps(_assistance(d.get("required_help"))),
        base_urgency=urgency, urgency=urgency, created_by=current_user_id())
    db.session.add(inc)
    db.session.flush()
    log("incident", inc.id, "Incident created", note=inc.title)
    return inc


def _active_incident(incident_id):
    inc = get_or_404(Incident, incident_id, "Incident")
    if inc.status != "active":
        raise ApiError("Incident is already resolved", 409)
    return inc


@bp.get("")
@role_required("coordinator")
def list_incidents():
    status = request.args.get("status", "active")
    q = Incident.query.options(selectinload(Incident.requests), selectinload(Incident.alerts))
    if status != "all":
        q = q.filter_by(status=status)
    incidents = q.all()
    statuses = incident_allocation_statuses(incidents)
    include_detail = request.args.get("include") == "detail"
    rows = [
        i.detail_dict(alloc_status=statuses.get(i.id))
        if include_detail
        else i.summary_dict(alloc_status=statuses.get(i.id))
        for i in incidents
    ]
    order = {"Not allocated": 0, "Awaiting approval": 1}
    rows.sort(key=lambda r: (-URGENCY_RANK.get(r["urgency"], 0),
                             order.get(r["allocation_status"], 2), r["created_at"]))
    return jsonify(rows)


@bp.get("/<int:incident_id>")
@role_required("coordinator")
def get_incident(incident_id):
    return jsonify(get_or_404(Incident, incident_id, "Incident").detail_dict())


@bp.patch("/<int:incident_id>")
@role_required("coordinator")
def update_incident(incident_id):
    inc = get_or_404(Incident, incident_id, "Incident")
    d = body()
    for field in ("title", "area", "disaster_type"):
        if field in d:
            setattr(inc, field, as_text(d[field], field, required=(field == "title")))
    if "lat" in d or "lng" in d:
        inc.lat, inc.lng = coords(d)
    for field in ("people_affected", "injured", "trapped"):
        if field in d:
            setattr(inc, field, as_int(d[field], field))
    if "immediate_danger" in d:
        inc.immediate_danger = as_bool(d["immediate_danger"], "immediate_danger")
    if "required_help" in d:
        inc.required_help = json.dumps(_assistance(d["required_help"]))
    if "is_public" in d:
        inc.is_public = as_bool(d["is_public"], "is_public")
        log("incident", inc.id, "Shown on public page" if inc.is_public else "Hidden from public page")
    if d.get("urgency_source") == "auto":
        inc.urgency_source = "auto"
        log("incident", inc.id, "Urgency reset to automatic")
    elif "urgency" in d:
        if d["urgency"] not in URGENCY_LEVELS:
            raise ApiError(f"'urgency' must be one of {URGENCY_LEVELS}")
        reason = as_text(d.get("reason"), "reason")
        log("incident", inc.id, f"Urgency overridden {inc.urgency} → {d['urgency']}", note=reason)
        inc.urgency, inc.urgency_source = d["urgency"], "coordinator"
    refresh_incident(inc)
    log("incident", inc.id, "Incident updated")
    db.session.commit()
    return jsonify(inc.detail_dict())


@bp.put("/<int:incident_id>/needs")
@role_required("coordinator")
def set_needs(incident_id):
    """Coordinator edits the estimated resource needs. Send {"needs": {...}} or {"reset": true}."""
    inc = _active_incident(incident_id)
    d = body()
    if d.get("reset"):
        inc.needs_edited = False
        refresh_incident(inc)
        log("incident", inc.id, "Needs estimate reset to rules")
    else:
        needs = d.get("needs")
        if not isinstance(needs, dict):
            raise ApiError("'needs' must be an object like {\"food\": 120}")
        clean = {}
        for rtype, qty in needs.items():
            if rtype not in RESOURCE_TYPES:
                raise ApiError(f"Unknown resource type '{rtype}'. Use one of {RESOURCE_TYPES}")
            q = as_int(qty, f"needs.{rtype}")
            if q > 0:
                clean[rtype] = q
        inc.needs, inc.needs_edited = json.dumps(clean), True
        inc.updated_at = utcnow()
        log("incident", inc.id, "Needs estimate edited", note=json.dumps(clean))
    db.session.commit()
    return jsonify(inc.detail_dict())


@bp.post("/<int:incident_id>/detach")
@role_required("coordinator")
def detach(incident_id):
    """Undo a wrong grouping. Body: {"request_id": n} or {"alert_id": n}. It goes back to Pending."""
    inc = _active_incident(incident_id)
    d = body()
    if d.get("request_id") is not None:
        obj = get_or_404(EmergencyRequest, as_int(d["request_id"], "request_id"), "Request")
        label = obj.code
    elif d.get("alert_id") is not None:
        obj = get_or_404(SachetAlert, as_int(d["alert_id"], "alert_id"), "Alert")
        label = f"Alert #{obj.id}"
    else:
        raise ApiError("Provide request_id or alert_id")
    if obj.incident_id != inc.id:
        raise ApiError(f"{label} is not linked to this incident", 409)
    obj.incident_id, obj.status = None, "pending"
    if isinstance(obj, EmergencyRequest):
        obj.verified_at = None
    db.session.flush()
    db.session.expire(inc, ["requests", "alerts"])
    refresh_incident(inc)
    log("incident", inc.id, f"{label} detached")
    db.session.commit()
    return jsonify(inc.detail_dict())


@bp.post("/<int:incident_id>/resolve")
@role_required("coordinator")
def resolve(incident_id):
    inc = _active_incident(incident_id)
    if active_assignments_for(inc.id):
        raise ApiError("Responders still have active assignments for this incident", 409)
    AllocationRecord.query.filter_by(incident_id=inc.id, status="proposed").delete()
    for rec in AllocationRecord.query.filter_by(incident_id=inc.id, status="approved").all():
        if rec.resource_type in RETURNABLE_TYPES and rec.item:  # teams and vehicles come back
            rec.item.available_quantity = min(rec.item.total_quantity,
                                              rec.item.available_quantity + rec.quantity)
            rec.status = "returned"
    Shortage.query.filter_by(incident_id=inc.id, resolved=False).update({"resolved": True})
    inc.status, inc.resolved_at = "resolved", utcnow()
    log("incident", inc.id, "Incident resolved")
    db.session.commit()
    return jsonify(inc.detail_dict())


@bp.get("/<int:incident_id>/timeline")
@role_required("coordinator")
def timeline(incident_id):
    inc = get_or_404(Incident, incident_id, "Incident")
    req_ids = [r.id for r in inc.requests]
    alert_ids = [a.id for a in inc.alerts]
    assign_ids = [a.id for a in Assignment.query.filter_by(incident_id=inc.id).all()]
    cond = db.or_(
        db.and_(StatusLog.entity_type.in_(("incident", "allocation")), StatusLog.entity_id == inc.id),
        db.and_(StatusLog.entity_type == "request", StatusLog.entity_id.in_(req_ids or [0])),
        db.and_(StatusLog.entity_type == "alert", StatusLog.entity_id.in_(alert_ids or [0])),
        db.and_(StatusLog.entity_type == "assignment", StatusLog.entity_id.in_(assign_ids or [0])))
    rows = StatusLog.query.filter(cond).order_by(StatusLog.created_at, StatusLog.id).all()
    return jsonify([r.to_dict() for r in rows])
