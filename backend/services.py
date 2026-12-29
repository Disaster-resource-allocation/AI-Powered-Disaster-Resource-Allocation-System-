"""Business rules shared by several routes."""
from collections import defaultdict
import json
import logging
import math

from sqlalchemy.orm import joinedload, selectinload

from allocation import calculate_requirements, haversine_km
from extensions import db
from models import (ACTIVE_ASSIGNMENT, URGENCY_RANK, AllocationRecord, Assignment, Incident,
                    Responder)
from utils import iso, utcnow

logger = logging.getLogger(__name__)


# ---------------- ML urgency ----------------
def classify_urgency(immediate_danger, injured, trapped, urgent_medical_need):
    """Returns (urgency, source). Never raises: a model failure flags the request for manual review."""
    try:
        from ml.predictor import predict_urgency
        result = predict_urgency(immediate_danger=int(immediate_danger), injured_count=injured,
                                 trapped_count=trapped, urgent_medical_need=int(urgent_medical_need))
        return result["urgency"], "model"
    except Exception:  # RuntimeError (model missing) or anything unexpected
        logger.exception("Urgency prediction failed; request kept for manual review")
        return None, "manual_review"


# ---------------- rule-based needs estimate (methodology step 5) ----------------
def estimate_needs(people, injured, trapped, help_codes):
    codes = set(help_codes)
    needs = {}
    basic = [c for c in ("water", "food", "shelter", "medical") if c in codes]
    if basic and people > 0:
        needs.update(calculate_requirements(people, 1, basic))  # rates live in allocation.py
    if "medical" in codes:
        needs["medical"] = max(needs.get("medical", 0), injured, 1)
    if "medicines" in codes:
        needs["medicines"] = max(1, math.ceil(people / 10))
    if "rescue" in codes:
        needs["rescue"] = max(1, math.ceil(trapped / 5))
    if "transport" in codes:
        needs["transport"] = max(1, math.ceil(people / 20))
    return {k: v for k, v in needs.items() if v > 0}


def refresh_incident(incident):
    """Recompute automatic urgency and (unless edited by hand) the needs estimate."""
    if incident.urgency_source != "coordinator":
        levels = [r.urgency for r in incident.requests if r.urgency] + (
            [incident.base_urgency] if incident.base_urgency else [])
        if levels:
            incident.urgency = max(levels, key=lambda u: URGENCY_RANK.get(u, 0))
    if not incident.needs_edited:
        t = incident.totals()
        incident.needs = json.dumps(estimate_needs(t["people_affected"], t["injured"],
                                                   t["trapped"], incident.help_codes()))
    incident.updated_at = utcnow()


# ---------------- batch preloaders (avoid N+1 queries on remote DB) ----------------
def incident_allocation_statuses(incidents):
    """Compute allocation_status for many incidents in two queries."""
    ids = [inc.id for inc in incidents]
    if not ids:
        return {}
    rec_statuses = defaultdict(list)
    for inc_id, status in (
        db.session.query(AllocationRecord.incident_id, AllocationRecord.status)
        .filter(AllocationRecord.incident_id.in_(ids))
        .all()
    ):
        rec_statuses[inc_id].append(status)

    assign_statuses = defaultdict(list)
    for inc_id, status in (
        db.session.query(Assignment.incident_id, Assignment.status)
        .filter(Assignment.incident_id.in_(ids), Assignment.status != "declined")
        .all()
    ):
        assign_statuses[inc_id].append(status)

    out = {}
    for inc_id in ids:
        recs = rec_statuses.get(inc_id, [])
        if not any(s in ("approved", "returned") for s in recs):
            out[inc_id] = "Awaiting approval" if recs else "Not allocated"
            continue
        assigns = assign_statuses.get(inc_id, [])
        if assigns and all(s == "completed" for s in assigns):
            out[inc_id] = "Completed"
        elif any(s in ("accepted", "in_progress") for s in assigns):
            out[inc_id] = "In progress"
        else:
            out[inc_id] = "Allocated"
    return out


def responder_active_assignments(responder_ids=None):
    """Map responder_id -> latest active Assignment (with incident preloaded) in one query."""
    q = (Assignment.query
         .options(joinedload(Assignment.incident))
         .filter(Assignment.status.in_(ACTIVE_ASSIGNMENT)))
    if responder_ids is not None:
        ids = list(responder_ids)
        if not ids:
            return {}
        q = q.filter(Assignment.responder_id.in_(ids))
    active = {}
    for a in q.order_by(Assignment.created_at.desc()).all():
        active.setdefault(a.responder_id, a)
    return active


# ---------------- suggestions & distances ----------------
def distance(lat1, lng1, lat2, lng2):
    if None in (lat1, lng1, lat2, lng2):
        return None
    return round(haversine_km(lat1, lng1, lat2, lng2), 1)


def suggest_incidents(disaster_type, lat=None, lng=None, area=None, limit=5, max_km=15):
    """Active incidents of the same type that are nearby or in the same named area."""
    incidents = (Incident.query
                 .options(selectinload(Incident.requests), selectinload(Incident.alerts))
                 .filter_by(status="active").all())
    statuses = incident_allocation_statuses(incidents)
    out = []
    for inc in incidents:
        if disaster_type and inc.disaster_type and inc.disaster_type.lower() != disaster_type.lower():
            continue
        km = distance(lat, lng, inc.lat, inc.lng)
        same_area = bool(area and inc.area and (inc.area.lower() in area.lower()
                                                or area.lower() in inc.area.lower()))
        if (km is not None and km <= max_km) or same_area:
            out.append({**inc.summary_dict(alloc_status=statuses.get(inc.id)), "distance_km": km})
    out.sort(key=lambda x: (x["distance_km"] is None, x["distance_km"] or 0))
    return out[:limit]


def suggest_responders(lat, lng, limit=5):
    responders = (Responder.query
                  .options(joinedload(Responder.user))
                  .filter_by(is_active=True, available=True).all())
    busy = responder_active_assignments([r.id for r in responders])
    rows = []
    for r in responders:
        if r.id in busy:
            continue
        rows.append({**r.to_dict(current=None), "distance_km": distance(lat, lng, r.lat, r.lng)})
    rows.sort(key=lambda x: (x["distance_km"] is None, x["distance_km"] or 0))
    return rows[:limit]


# ---------------- victim tracking (/track) ----------------
STEPS = ["Submitted", "Verified by coordinator", "Resources allocated",
         "Responders on the way", "Completed"]


def track_status(req):
    times = {"Submitted": req.created_at}
    if req.status == "rejected":
        return {"code": req.code, "status": "Rejected", "reason": req.reject_reason,
                "steps": [{"label": "Submitted", "done": True, "at": iso(req.created_at)},
                          {"label": "Rejected", "done": True, "at": None}]}
    inc = req.incident
    if req.status == "verified" and inc is not None:
        times["Verified by coordinator"] = req.verified_at
        approved = (AllocationRecord.query.filter(AllocationRecord.incident_id == inc.id,
                                                  AllocationRecord.approved_at.isnot(None))
                    .order_by(AllocationRecord.approved_at).first())
        if approved:
            times["Resources allocated"] = approved.approved_at
        moving = (Assignment.query.filter(Assignment.incident_id == inc.id,
                                          Assignment.status.in_(("accepted", "in_progress", "completed")))
                  .order_by(Assignment.updated_at).first())
        if moving:
            times["Responders on the way"] = moving.updated_at
        if inc.status == "resolved":
            times["Completed"] = inc.resolved_at
    reached = [s for s in STEPS if s in times]
    current = "Pending verification" if reached == ["Submitted"] else reached[-1]
    if current == "Responders on the way":
        current = "Help on the way"
    return {"code": req.code, "status": current, "disaster_type": req.disaster_type,
            "steps": [{"label": s, "done": s in times, "at": iso(times.get(s))} for s in STEPS]}


def public_status(incident, alloc_status=None):
    status = alloc_status if alloc_status is not None else incident.allocation_status()
    return {"Not allocated": "Response being organised",
            "Awaiting approval": "Response being organised",
            "Allocated": "Help on the way", "In progress": "Help on the way",
            "Completed": "Help delivered"}[status]


def active_assignments_for(incident_id):
    return Assignment.query.filter(Assignment.incident_id == incident_id,
                                   Assignment.status.in_(ACTIVE_ASSIGNMENT)).all()

