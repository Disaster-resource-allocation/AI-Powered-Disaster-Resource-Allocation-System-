"""Allocation per incident: recommend (weighted greedy) -> coordinator modifies/approves -> stock is deducted."""
from collections import defaultdict
from types import SimpleNamespace

from flask import Blueprint, jsonify, request
from sqlalchemy.orm import joinedload, selectinload

from allocation import allocate, haversine_km, score_pair
from extensions import db
from models import (ALLOCATOR_URGENCY, AllocationRecord, Assignment, Incident, InventoryItem,
                    ResourceCentre, Responder, ResponderNotification, Shortage)
from services import distance, incident_allocation_statuses, responder_active_assignments, suggest_responders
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


def _format_detail(inc, recs, shortages, assigns, centres, available_responders, alloc_status):
    approved = _sum_by_type([r for r in recs if r.status in ("approved", "returned")])
    proposed = _sum_by_type([r for r in recs if r.status == "proposed"])
    needs = inc.needs_dict()
    rows = [{"resource_type": t, "needed": q, "approved": approved.get(t, 0),
             "proposed": proposed.get(t, 0),
             "shortage": max(q - approved.get(t, 0) - proposed.get(t, 0), 0)} for t, q in needs.items()]

    stock = []  # read-only panel: what nearby centres hold of the needed types
    if inc.lat is not None and inc.lng is not None and needs:
        for c in centres:
            items = [{"item_id": i.id, "name": i.name, "resource_type": i.resource_type,
                      "available": i.available_quantity, "unit": i.unit}
                     for i in c.items if i.resource_type in needs]
            if items:
                stock.append({"centre_id": c.id, "centre_name": c.name, "items": items,
                              "distance_km": round(haversine_km(inc.lat, inc.lng, c.lat, c.lng), 1)})
        stock.sort(key=lambda s: s["distance_km"])

    responders = []
    if inc.lat is not None and inc.lng is not None:
        responders = [{**r_dict, "distance_km": distance(inc.lat, inc.lng, r_dict["lat"], r_dict["lng"])}
                      for r_dict in available_responders]
        responders.sort(key=lambda x: (x["distance_km"] is None, x["distance_km"] or 0))
        responders = responders[:5]

    return {"incident": inc.summary_dict(alloc_status=alloc_status),
            "allocation_status": alloc_status,
            "needs": rows,
            "lines": [r.to_dict() for r in recs],
            "shortages": [s.to_dict() for s in shortages],
            "stock": stock,
            "suggested_responders": responders,
            "preselected_responder_ids": [r["id"] for r in responders[:2]],
            "assignments": [a.to_dict() for a in assigns]}


def _detail(inc):
    recs = (AllocationRecord.query
            .options(joinedload(AllocationRecord.item).joinedload(InventoryItem.centre))
            .filter_by(incident_id=inc.id).order_by(AllocationRecord.id).all())
    shortages = Shortage.query.filter_by(incident_id=inc.id, resolved=False).all()
    assigns = (Assignment.query
               .options(joinedload(Assignment.incident), joinedload(Assignment.responder))
               .filter_by(incident_id=inc.id).all())
    centres = ResourceCentre.query.options(selectinload(ResourceCentre.items)).all()
    responders = suggest_responders(inc.lat, inc.lng) if inc.lat is not None else []
    alloc_status = inc.allocation_status(recs=recs, assigns=assigns)
    avail_dicts = [dict(r) for r in responders]
    out = _format_detail(inc, recs, shortages, assigns, centres, avail_dicts, alloc_status)
    out["suggested_responders"] = responders
    out["preselected_responder_ids"] = [r["id"] for r in responders[:2]]
    return out


@bp.get("")
@role_required("coordinator")
def list_allocations():
    raw_status = request.args.get("status", "")
    wanted = STATUS_FILTERS.get(raw_status)
    q = Incident.query.options(selectinload(Incident.requests), selectinload(Incident.alerts))
    if raw_status != "all" and wanted != "Completed":
        q = q.filter_by(status="active")
    incidents = q.all()
    statuses = incident_allocation_statuses(incidents)
    filtered = [inc for inc in incidents if not wanted or statuses.get(inc.id) == wanted]
    order = {"Not allocated": 0, "Awaiting approval": 1}

    if request.args.get("include") == "detail":
        inc_ids = [inc.id for inc in filtered]
        recs_by_inc = defaultdict(list)
        shortages_by_inc = defaultdict(list)
        assigns_by_inc = defaultdict(list)
        if inc_ids:
            for rec in (AllocationRecord.query
                        .options(joinedload(AllocationRecord.item).joinedload(InventoryItem.centre))
                        .filter(AllocationRecord.incident_id.in_(inc_ids))
                        .order_by(AllocationRecord.id).all()):
                recs_by_inc[rec.incident_id].append(rec)
            for s in Shortage.query.filter(Shortage.incident_id.in_(inc_ids),
                                           Shortage.resolved.is_(False)).all():
                shortages_by_inc[s.incident_id].append(s)
            for a in (Assignment.query
                      .options(joinedload(Assignment.incident), joinedload(Assignment.responder))
                      .filter(Assignment.incident_id.in_(inc_ids)).all()):
                assigns_by_inc[a.incident_id].append(a)
        centres = ResourceCentre.query.options(selectinload(ResourceCentre.items)).all()
        avail_pool = (Responder.query.options(joinedload(Responder.user))
                      .filter_by(is_active=True, available=True).all())
        busy = responder_active_assignments([r.id for r in avail_pool])
        avail_dicts = [r.to_dict(current=None) for r in avail_pool if r.id not in busy]

        rows = [
            _format_detail(
                inc,
                recs_by_inc[inc.id],
                shortages_by_inc[inc.id],
                assigns_by_inc[inc.id],
                centres,
                avail_dicts,
                statuses.get(inc.id, "Not allocated"),
            )
            for inc in filtered
        ]
        rows.sort(key=lambda r: (order.get(r["allocation_status"], 2), r["incident"]["created_at"]))
        return jsonify(rows)

    inc_ids = [inc.id for inc in filtered]
    shortage_counts = {}
    alloc_counts = {}
    if inc_ids:
        shortage_counts = dict(
            db.session.query(Shortage.incident_id, db.func.count(Shortage.id))
            .filter(Shortage.incident_id.in_(inc_ids), Shortage.resolved.is_(False))
            .group_by(Shortage.incident_id).all()
        )
        alloc_counts = dict(
            db.session.query(AllocationRecord.incident_id, db.func.count(AllocationRecord.id))
            .filter(AllocationRecord.incident_id.in_(inc_ids), AllocationRecord.status != "proposed")
            .group_by(AllocationRecord.incident_id).all()
        )

    rows = [
        {**inc.summary_dict(alloc_status=statuses.get(inc.id)),
         "shortage_count": shortage_counts.get(inc.id, 0),
         "items_allocated": alloc_counts.get(inc.id, 0)}
        for inc in filtered
    ]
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
             for i in InventoryItem.query.options(joinedload(InventoryItem.centre)).all()
             if i.centre and i.available_quantity > 0]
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
