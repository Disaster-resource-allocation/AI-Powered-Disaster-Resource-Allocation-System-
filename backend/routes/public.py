"""No-login endpoints: public incident list, guest emergency requests, request tracking."""
import json
import os
import re
from datetime import timedelta

from flask import Blueprint, jsonify
from sqlalchemy.orm import selectinload

from extensions import db
from models import ASSISTANCE, DISASTER_TYPES, URGENCY_RANK, EmergencyRequest, Incident, ResourceCentre
from services import classify_urgency, distance, incident_allocation_statuses, public_status, track_status
from utils import ApiError, as_bool, as_int, as_text, body, coords, log, utcnow

bp = Blueprint("public", __name__, url_prefix="/api")

MAX_REQUESTS_PER_PHONE_PER_HOUR = 5
HELPLINES = json.loads(os.getenv("HELPLINES_JSON", '[{"name": "Emergency", "number": "112"}]'))


def _public_incident(inc, detail=False, alloc_status=None):
    t = inc.totals()
    data = {"id": inc.id, "title": inc.title, "disaster_type": inc.disaster_type,
            "area": inc.area, "urgency": inc.urgency, "people_affected": t["people_affected"],
            "status": public_status(inc, alloc_status=alloc_status),
            "updated_at": inc.updated_at.isoformat() + "Z"}
    if detail:  # area-level only: no names, phones or exact request locations
        centres = []
        for c in ResourceCentre.query.all():
            km = distance(inc.lat, inc.lng, c.lat, c.lng)
            if km is not None and km <= 30:
                centres.append({"name": c.name, "address": c.address, "distance_km": km})
        data["nearby_centres"] = sorted(centres, key=lambda c: c["distance_km"])[:5]
        data["helplines"] = HELPLINES
    return data


@bp.get("/public/incidents")
def public_incidents():
    rows = (Incident.query
            .options(selectinload(Incident.requests))
            .filter_by(status="active", is_public=True).all())
    statuses = incident_allocation_statuses(rows)
    rows.sort(key=lambda i: (-URGENCY_RANK.get(i.urgency, 0), -i.updated_at.timestamp()))
    return jsonify([_public_incident(i, alloc_status=statuses.get(i.id)) for i in rows])


@bp.get("/public/incidents/<int:incident_id>")
def public_incident(incident_id):
    inc = db.session.get(Incident, incident_id)
    if inc is None or not inc.is_public or inc.status != "active":
        raise ApiError("Incident not found", 404)
    return jsonify(_public_incident(inc, detail=True))


@bp.get("/public/form-options")
def form_options():
    return jsonify(disaster_types=DISASTER_TYPES,
                   assistance=[{"code": k, "label": v} for k, v in ASSISTANCE.items()])


def _phone(value):
    digits = re.sub(r"[\s\-()]", "", as_text(value, "contact_phone", max_len=20))
    if not re.fullmatch(r"\+?\d{10,15}", digits):
        raise ApiError("'contact_phone' must be a valid phone number")
    return digits


def _assistance(values):
    if values is None:
        return []
    if not isinstance(values, list):
        raise ApiError("'assistance' must be a list")
    by_label = {v.lower(): k for k, v in ASSISTANCE.items()}
    codes = []
    for v in values:
        key = str(v).strip().lower()
        code = key if key in ASSISTANCE else by_label.get(key)
        if code is None:
            raise ApiError(f"Unknown assistance option: {v}")
        if code not in codes:
            codes.append(code)
    return codes


@bp.post("/requests")
def submit_request():
    """Guest emergency request (Submit Request page). Returns the Request ID."""
    d = body()
    name = as_text(d.get("contact_name"), "contact_name", max_len=100)
    phone = _phone(d.get("contact_phone"))
    disaster_type = as_text(d.get("disaster_type"), "disaster_type", max_len=50)
    address = as_text(d.get("address"), "address", required=False)
    lat, lng = coords(d)
    if not address and lat is None:
        raise ApiError("Provide a location: type the address or use current location")
    people = as_int(d.get("people_affected"), "people_affected", minimum=1)
    injured = as_int(d.get("injured"), "injured", default=0)
    trapped = as_int(d.get("trapped"), "trapped", default=0)
    if people < max(injured, trapped):  # rule from ML_HANDOVER.md
        raise ApiError("'people_affected' cannot be less than injured or trapped")
    danger = as_bool(d.get("immediate_danger"), "immediate_danger")
    medical = as_bool(d.get("urgent_medical_need"), "urgent_medical_need")
    codes = _assistance(d.get("assistance"))
    if medical and "medical" not in codes:
        codes.append("medical")
    other = as_text(d.get("other_assistance"), "other_assistance", required="other" in codes)
    if not codes:
        raise ApiError("Select at least one type of assistance")

    recent = EmergencyRequest.query.filter(
        EmergencyRequest.contact_phone == phone,
        EmergencyRequest.created_at >= utcnow() - timedelta(hours=1)).count()
    if recent >= MAX_REQUESTS_PER_PHONE_PER_HOUR:
        raise ApiError("Too many requests from this phone number. Please call 112.", 429)

    urgency, source = classify_urgency(danger, injured, trapped, medical)
    r = EmergencyRequest(
        contact_name=name, contact_phone=phone, disaster_type=disaster_type, address=address,
        lat=lat, lng=lng, people_affected=people, injured=injured, trapped=trapped,
        immediate_danger=danger, urgent_medical_need=medical, assistance=json.dumps(codes),
        other_assistance=other if "other" in codes else None,
        description=as_text(d.get("description"), "description", required=False, max_len=2000),
        urgency=urgency, urgency_source=source)
    db.session.add(r)
    db.session.flush()
    log("request", r.id, "Request submitted",
        note=f"Urgency {urgency} (model)" if urgency else "Model unavailable: manual review",
        actor_id=None)
    db.session.commit()
    return jsonify(id=r.id, code=r.code, status="Pending verification",
                   message="Request received. Save your request ID to track it."), 201


@bp.post("/requests/track")
def track():
    d = body()
    req_id = EmergencyRequest.id_from_code(as_text(d.get("code"), "code", max_len=20))
    phone = _phone(d.get("contact_phone"))
    r = db.session.get(EmergencyRequest, req_id) if req_id else None
    if r is None or r.contact_phone != phone:  # same message either way: don't leak which part was wrong
        raise ApiError("No request found with that ID and phone number", 404)
    return jsonify(track_status(r))
