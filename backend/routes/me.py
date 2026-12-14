"""Responder app: my assignments, accept/decline, progress updates, availability, notifications."""
from urllib.parse import urlencode

from flask import Blueprint, jsonify, request

from extensions import db
from models import AllocationRecord, Assignment, Responder, ResponderNotification
from utils import ApiError, as_bool, as_text, body, current_user, get_or_404, log, role_required

bp = Blueprint("me", __name__, url_prefix="/api/me")

TABS = {"new": ("notified",), "active": ("accepted", "in_progress"), "completed": ("completed",)}
NEXT_STATUS = {"in_progress": "accepted", "completed": "in_progress"}  # target -> required current


def _me():
    r = Responder.query.filter_by(user_id=current_user().id).first()
    if r is None:
        raise ApiError("No responder profile is linked to this account", 404)
    return r


def _mine(assignment_id):
    a = get_or_404(Assignment, assignment_id, "Assignment")
    if a.responder_id != _me().id:
        raise ApiError("Assignment not found", 404)  # don't reveal other responders' work
    return a


def _maps_link(origin, destination):
    if None in (*origin, *destination):
        return None
    return "https://www.google.com/maps/dir/?" + urlencode({
        "api": 1, "origin": f"{origin[0]},{origin[1]}", "destination": f"{destination[0]},{destination[1]}"})


@bp.get("/assignments")
@role_required("responder")
def my_assignments():
    q = Assignment.query.filter_by(responder_id=_me().id)
    tab = request.args.get("status")
    if tab in TABS:
        q = q.filter(Assignment.status.in_(TABS[tab]))
    rows = []
    for a in q.order_by(Assignment.created_at.desc()).all():
        lines = AllocationRecord.query.filter(AllocationRecord.incident_id == a.incident_id,
                                              AllocationRecord.status != "proposed").all()
        rows.append({**a.to_dict(), "area": a.incident.area,
                     "task": "; ".join(f"{l.quantity} {l.item.unit} {l.item.name} from {l.item.centre.name}"
                                       for l in lines)})
    return jsonify(rows)


@bp.get("/assignments/<int:assignment_id>")
@role_required("responder")
def assignment_detail(assignment_id):
    a = _mine(assignment_id)
    inc = a.incident
    lines = AllocationRecord.query.filter(AllocationRecord.incident_id == inc.id,
                                          AllocationRecord.status != "proposed").all()
    pickups = [{"item": l.item.name, "quantity": l.quantity, "unit": l.item.unit,
                "centre": l.item.centre.name, "centre_lat": l.item.centre.lat,
                "centre_lng": l.item.centre.lng,
                "maps_link": _maps_link((l.item.centre.lat, l.item.centre.lng), (inc.lat, inc.lng))}
               for l in lines]
    # victim contacts only for the assigned responder, and not after declining
    contacts = [] if a.status == "declined" else [
        {"code": r.code, "name": r.contact_name, "phone": r.contact_phone, "address": r.address}
        for r in inc.requests]
    me = a.responder
    return jsonify({**a.to_dict(),
                    "incident": {"id": inc.id, "title": inc.title, "disaster_type": inc.disaster_type,
                                 "area": inc.area, "lat": inc.lat, "lng": inc.lng,
                                 "urgency": inc.urgency, **inc.totals()},
                    "pickups": pickups, "contacts": contacts,
                    "maps_link": _maps_link((me.lat, me.lng), (inc.lat, inc.lng))})


@bp.post("/assignments/<int:assignment_id>/accept")
@role_required("responder")
def accept(assignment_id):
    a = _mine(assignment_id)
    if a.status != "notified":
        raise ApiError(f"Assignment is already {a.status}", 409)
    a.status = "accepted"
    log("assignment", a.id, "Assignment accepted", note=a.responder.name)
    db.session.commit()
    return jsonify(a.to_dict())


@bp.post("/assignments/<int:assignment_id>/decline")
@role_required("responder")
def decline(assignment_id):
    a = _mine(assignment_id)
    if a.status != "notified":
        raise ApiError(f"Assignment is already {a.status}", 409)
    a.status, a.decline_reason = "declined", as_text(body().get("reason"), "reason")
    log("assignment", a.id, "Assignment declined", note=f"{a.responder.name}: {a.decline_reason}")
    db.session.commit()
    return jsonify(a.to_dict())


@bp.patch("/assignments/<int:assignment_id>/status")
@role_required("responder")
def update_status(assignment_id):
    """Body: {"status": "in_progress" | "completed", "note": "optional"}"""
    a = _mine(assignment_id)
    d = body()
    target = d.get("status")
    if target not in NEXT_STATUS:
        raise ApiError("'status' must be in_progress or completed")
    if a.status != NEXT_STATUS[target]:
        raise ApiError(f"Cannot move from {a.status} to {target}", 409)
    a.status = target
    if d.get("note"):
        a.note = as_text(d["note"], "note")
    log("assignment", a.id, "Started" if target == "in_progress" else "Task completed",
        note=a.note or a.responder.name)
    db.session.commit()
    return jsonify(a.to_dict())


@bp.patch("/availability")
@role_required("responder")
def availability():
    r = _me()
    r.available = as_bool(body().get("available"), "available")
    log("responder", r.id, "Marked available" if r.available else "Marked unavailable", note=r.name)
    db.session.commit()
    return jsonify(r.to_dict())


@bp.get("/availability")
@role_required("responder")
def get_availability():
    return jsonify(_me().to_dict())


@bp.get("/notifications")
@role_required("responder")
def notifications():
    rows = (ResponderNotification.query.filter_by(responder_id=_me().id)
            .order_by(ResponderNotification.created_at.desc()).limit(50).all())
    return jsonify(unread=sum(1 for n in rows if not n.is_read), notifications=[n.to_dict() for n in rows])


@bp.post("/notifications/<int:notification_id>/read")
@role_required("responder")
def mark_read(notification_id):
    n = get_or_404(ResponderNotification, notification_id, "Notification")
    if n.responder_id != _me().id:
        raise ApiError("Notification not found", 404)
    n.is_read = True
    db.session.commit()
    return jsonify(n.to_dict())
