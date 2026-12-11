"""Allocation per incident: recommend (weighted greedy) -> coordinator modifies/approves -> stock is deducted."""
from collections import defaultdict
from types import SimpleNamespace

from flask import Blueprint, jsonify, request

from allocation import allocate, haversine_km, score_pair
from extensions import db
from models import (ALLOCATOR_URGENCY, AllocationRecord, Assignment, Incident, InventoryItem,
                    ResourceCentre, Responder, ResponderNotification, Shortage)
from services import suggest_responders
from utils import ApiError, as_int, body, current_user_id, get_or_404, log, role_required, utcnow

bp = Blueprint("allocations", __name__, url_prefix="/api/allocations")

STATUS_FILTERS = {"not_allocated": "Not allocated", "awaiting_approval": "Awaiting approval",
                  "allocated": "Allocated", "in_progress": "In progress", "completed": "Completed"}


def _incident(incident_id, need_location=True):
    inc = get_or_404(Incident, incident_id, "Incident")
    if inc.status != "active":
        raise ApiError("Incident is resolved", 409)
    if need_location and (inc.lat is None or inc.lng is None):
        raise ApiError("Set the incident location (lat/lng) before allocating", 400)
    return inc


def _sum_by_type(records):
    totals = defaultdict(int)
    for r in records:
        totals[r.resource_type] += r.quantity
    return totals


def _outstanding(inc):
    approved = _sum_by_type(AllocationRecord.query.filter(
        AllocationRecord.incident_id == inc.id,
        AllocationRecord.status.in_(("approved", "returned"))).all())
    out = {t: q - approved.get(t, 0) for t, q in inc.needs_dict().items()}
    return {t: q for t, q in out.items() if q > 0}


def _rebuild_shortages(inc):
    Shortage.query.filter_by(incident_id=inc.id, resolved=False).delete()
    proposed = _sum_by_type(AllocationRecord.query.filter_by(incident_id=inc.id, status="proposed").all())
    for rtype, need in _outstanding(inc).items():
        got = proposed.get(rtype, 0)
        if got < need:
            db.session.add(Shortage(incident_id=inc.id, resource_type=rtype, required=need,
                                    allocated=got, shortfall=need - got))


def _detail(inc):
    recs = AllocationRecord.query.filter_by(incident_id=inc.id).order_by(AllocationRecord.id).all()
    approved = _sum_by_type([r for r in recs if r.status in ("approved", "returned")])
    proposed = _sum_by_type([r for r in recs if r.status == "proposed"])
    needs = inc.needs_dict()
    rows = [{"resource_type": t, "needed": q, "approved": approved.get(t, 0),
             "proposed": proposed.get(t, 0),
             "shortage": max(q - approved.get(t, 0) - proposed.get(t, 0), 0)} for t, q in needs.items()]

    stock = []  # read-only panel: what nearby centres hold of the needed types
    for c in ResourceCentre.query.all():
        items = [{"item_id": i.id, "name": i.name, "resource_type": i.resource_type,
                  "available": i.available_quantity, "unit": i.unit}
                 for i in c.items if i.resource_type in needs]
        if items and inc.lat is not None:
            stock.append({"centre_id": c.id, "centre_name": c.name, "items": items,
                          "distance_km": round(haversine_km(inc.lat, inc.lng, c.lat, c.lng), 1)})
    stock.sort(key=lambda s: s["distance_km"])

    responders = suggest_responders(inc.lat, inc.lng) if inc.lat is not None else []
    return {"incident": inc.summary_dict(), "allocation_status": inc.allocation_status(),
            "needs": rows,
            "lines": [r.to_dict() for r in recs],
            "shortages": [s.to_dict() for s in Shortage.query.filter_by(incident_id=inc.id,
                                                                         resolved=False).all()],
            "stock": stock,
            "suggested_responders": responders,
            "preselected_responder_ids": [r["id"] for r in responders[:2]],
            "assignments": [a.to_dict() for a in Assignment.query.filter_by(incident_id=inc.id).all()]}


@bp.get("")
@role_required("coordinator")
def list_allocations():
    wanted = STATUS_FILTERS.get(request.args.get("status", ""))
    q = Incident.query if wanted == "Completed" else Incident.query.filter_by(status="active")
    rows = []
    for inc in q.all():
        state = inc.allocation_status()
        if wanted and state != wanted:
            continue
        rows.append({**inc.summary_dict(),
                     "shortage_count": Shortage.query.filter_by(incident_id=inc.id, resolved=False).count(),
                     "items_allocated": AllocationRecord.query.filter(
                         AllocationRecord.incident_id == inc.id,
                         AllocationRecord.status != "proposed").count()})
    order = {"Not allocated": 0, "Awaiting approval": 1}
    rows.sort(key=lambda r: (order.get(r["allocation_status"], 2), r["created_at"]))
    return jsonify(rows)


@bp.get("/<int:incident_id>")
@role_required("coordinator")
def get_allocation(incident_id):
    return jsonify(_detail(get_or_404(Incident, incident_id, "Incident")))


@bp.post("/<int:incident_id>/recommend")
@role_required("coordinator")
def recommend(incident_id):
    inc = _incident(incident_id)
    if not inc.needs_dict():
        raise ApiError("This incident has no resource needs yet. Edit its needs first.")
    AllocationRecord.query.filter_by(incident_id=inc.id, status="proposed").delete()
    outstanding = _outstanding(inc)
    if not outstanding:
        raise ApiError("All needs of this incident are already allocated", 409)
    # allocation.py works on objects with .category/.lat/.lon, so adapt inventory items
    items = [SimpleNamespace(id=i.id, category=i.resource_type, available_quantity=i.available_quantity,
                             lat=i.centre.lat, lon=i.centre.lng)
             for i in InventoryItem.query.all() if i.centre and i.available_quantity > 0]
    plan, _ = allocate([{"id": inc.id, "urgency": ALLOCATOR_URGENCY.get(inc.urgency, 3),
                         "lat": inc.lat, "lon": inc.lng, "needs": outstanding}], items)
    for p in plan:
        db.session.add(AllocationRecord(incident_id=inc.id, item_id=p["item_id"],
                                        resource_type=p["category"], quantity=p["quantity"],
                                        score=p["score"], distance_km=p["distance_km"]))
    db.session.flush()
    _rebuild_shortages(inc)
    log("allocation", inc.id, "Recommendation generated", note=f"{len(plan)} lines")
    db.session.commit()
    return jsonify(_detail(inc))


@bp.put("/<int:incident_id>")
@role_required("coordinator")
def modify(incident_id):
    """Replace the proposed lines. Body: {"lines": [{"item_id": 3, "quantity": 120}, ...]}"""
    inc = _incident(incident_id)
    lines = body().get("lines")
    if not isinstance(lines, list):
        raise ApiError("'lines' must be a list of {item_id, quantity}")
    outstanding = _outstanding(inc)
    AllocationRecord.query.filter_by(incident_id=inc.id, status="proposed").delete()
    used = defaultdict(int)
    for line in lines:
        if not isinstance(line, dict):
            raise ApiError("Each line must be an object")
        item = get_or_404(InventoryItem, as_int(line.get("item_id"), "item_id"), "Inventory item")
        qty = as_int(line.get("quantity"), "quantity", minimum=1)
        if item.resource_type not in outstanding:
            raise ApiError(f"This incident has no outstanding need for '{item.resource_type}'")
        used[item.id] += qty
        if used[item.id] > item.available_quantity:
            raise ApiError(f"Only {item.available_quantity} {item.unit} of {item.name} available "
                           f"at {item.centre.name}", 409)
        dist = haversine_km(inc.lat, inc.lng, item.centre.lat, item.centre.lng)
        db.session.add(AllocationRecord(
            incident_id=inc.id, item_id=item.id, resource_type=item.resource_type, quantity=qty,
            distance_km=round(dist, 1),
            score=score_pair(ALLOCATOR_URGENCY.get(inc.urgency, 3), dist, item.available_quantity,
                             outstanding[item.resource_type])))
    db.session.flush()
    _rebuild_shortages(inc)
    log("allocation", inc.id, "Recommendation modified")
    db.session.commit()
    return jsonify(_detail(inc))


@bp.post("/<int:incident_id>/approve")
@role_required("coordinator")
def approve(incident_id):
    """Body (optional): {"responder_ids": [1, 2]}. Deducts stock, creates assignments, notifies."""
    inc = _incident(incident_id)
    lines = AllocationRecord.query.filter_by(incident_id=inc.id, status="proposed").all()
    if not lines:
        raise ApiError("Nothing to approve. Generate a recommendation first.", 409)
    data = request.get_json(silent=True) or {}
    ids = data.get("responder_ids") or []
    if not isinstance(ids, list):
        raise ApiError("'responder_ids' must be a list")

    responders = []
    for rid in dict.fromkeys(as_int(x, "responder_ids") for x in ids):
        r = get_or_404(Responder, rid, f"Responder #{rid}")
        if not r.is_active or not r.available or r.active_assignment():
            raise ApiError(f"{r.name} is not available", 409)
        responders.append(r)

    for line in lines:  # check all before changing anything
        if line.item.available_quantity < line.quantity:
            raise ApiError(f"Stock changed: only {line.item.available_quantity} {line.item.unit} of "
                           f"{line.item.name} left at {line.item.centre.name}. Regenerate or modify.", 409)
    now, uid = utcnow(), current_user_id()
    for line in lines:
        line.item.available_quantity -= line.quantity
        line.status, line.approved_by, line.approved_at = "approved", uid, now

    summary = ", ".join(f"{l.quantity} {l.item.unit} {l.item.name} from {l.item.centre.name}"
                        for l in lines[:3]) + (" …" if len(lines) > 3 else "")
    for r in responders:
        a = Assignment(incident_id=inc.id, responder_id=r.id)
        db.session.add(a)
        db.session.flush()
        db.session.add(ResponderNotification(
            responder_id=r.id, assignment_id=a.id,
            message=f"New assignment: {inc.title}. {summary}"[:500]))
        log("assignment", a.id, "Responder assigned", note=f"{r.name} → incident #{inc.id}")
    log("allocation", inc.id, "Allocation approved",
        note=f"{len(lines)} lines, {len(responders)} responders")
    db.session.commit()
    return jsonify(_detail(inc))


@bp.delete("/<int:incident_id>")
@role_required("coordinator")
def discard(incident_id):
    inc = _incident(incident_id, need_location=False)
    deleted = AllocationRecord.query.filter_by(incident_id=inc.id, status="proposed").delete()
    if not deleted:
        raise ApiError("There is no pending recommendation to discard", 409)
    Shortage.query.filter_by(incident_id=inc.id, resolved=False).delete()
    log("allocation", inc.id, "Recommendation discarded")
    db.session.commit()
    return jsonify(_detail(inc))
