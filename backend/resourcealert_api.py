"""Member 4 blueprint: alerts, inventory, allocation, shortages, responders."""
from flask import Blueprint, jsonify, request

from extensions import db
from resource_models import (SachetAlert, InventoryItem, AllocationRecord, Shortage,
                             Responder, Assignment, ResponderNotification)
from alerts_service import ingest_alerts
from allocation import allocate, calculate_requirements, haversine_km, DEFAULT_WEIGHTS

resourcealert_bp = Blueprint("resourcealert", __name__, url_prefix="/api")


def err(msg, code=400):
    return jsonify({"error": msg}), code


# ---------------- Alerts ----------------
@resourcealert_bp.post("/alerts/fetch")
def fetch_alerts():
    try:
        return jsonify(ingest_alerts())
    except Exception as e:  # network / XML errors
        return err(f"Could not fetch SACHET feed: {e}", 502)


@resourcealert_bp.get("/alerts")
def list_alerts():
    min_sev = int(request.args.get("min_severity", 1))
    rows = (SachetAlert.query.filter(SachetAlert.severity >= min_sev)
            .order_by(SachetAlert.published_at.desc()).limit(100).all())
    return jsonify([a.to_dict() for a in rows])


# ---------------- Inventory ----------------
@resourcealert_bp.get("/inventory")
def list_inventory():
    q = InventoryItem.query
    if request.args.get("category"):
        q = q.filter_by(category=request.args["category"])
    return jsonify([i.to_dict() for i in q.all()])


@resourcealert_bp.post("/inventory")
def add_inventory():
    d = request.get_json(force=True)
    for f in ("name", "category", "lat", "lon"):
        if f not in d:
            return err(f"'{f}' is required")
    qty = int(d.get("total_quantity", 0))
    item = InventoryItem(name=d["name"], category=d["category"], unit=d.get("unit", "units"),
                         total_quantity=qty, available_quantity=qty,
                         location_name=d.get("location_name"), lat=d["lat"], lon=d["lon"])
    db.session.add(item)
    db.session.commit()
    return jsonify(item.to_dict()), 201


@resourcealert_bp.put("/inventory/<int:item_id>")
def update_inventory(item_id):
    item = db.get_or_404(InventoryItem, item_id)
    d = request.get_json(force=True)
    for f in ("name", "category", "unit", "location_name", "lat", "lon"):
        if f in d:
            setattr(item, f, d[f])
    db.session.commit()
    return jsonify(item.to_dict())


@resourcealert_bp.post("/inventory/<int:item_id>/restock")
def restock(item_id):
    item = db.get_or_404(InventoryItem, item_id)
    qty = int(request.get_json(force=True).get("quantity", 0))
    if qty <= 0:
        return err("quantity must be > 0")
    item.total_quantity += qty
    item.available_quantity += qty
    db.session.commit()
    return jsonify(item.to_dict())


@resourcealert_bp.delete("/inventory/<int:item_id>")
def delete_inventory(item_id):
    item = db.get_or_404(InventoryItem, item_id)
    db.session.delete(item)
    db.session.commit()
    return "", 204


# ---------------- Requirements + Allocation ----------------
@resourcealert_bp.post("/requirements/calculate")
def requirements():
    d = request.get_json(force=True)
    return jsonify(calculate_requirements(int(d["people"]), int(d.get("days", 1)),
                                          d.get("categories")))


@resourcealert_bp.post("/allocate")
def run_allocation():
    """
    Body: {"requests": [{"id": 1, "people": 200, "days": 3, "urgency": 5,
                         "lat": 12.9, "lon": 74.8, "needs": {optional override}}],
           "weights": {optional}}
    """
    d = request.get_json(force=True)
    reqs = []
    for r in d.get("requests", []):
        needs = r.get("needs") or calculate_requirements(int(r["people"]), int(r.get("days", 1)))
        reqs.append({"id": r["id"], "urgency": int(r.get("urgency", 3)),
                     "lat": r["lat"], "lon": r["lon"], "needs": needs})
    if not reqs:
        return err("'requests' list is required")
        # Make allocation idempotent: only allocate what is still outstanding
    for r in reqs:
        done = (db.session.query(AllocationRecord.category,
                                 db.func.sum(AllocationRecord.quantity))
                .filter_by(request_id=r["id"])
                .group_by(AllocationRecord.category).all())
        for cat, qty in done:
            if cat in r["needs"]:
                r["needs"][cat] = max(r["needs"][cat] - int(qty), 0)
        r["needs"] = {c: q for c, q in r["needs"].items() if q > 0}
        # old open shortages are recomputed below
        Shortage.query.filter_by(request_id=r["id"], resolved=False).delete()

    reqs = [r for r in reqs if r["needs"]]
    if not reqs:
        db.session.commit()
        return jsonify({"allocations": [], "shortages": [],
                        "message": "Already fully allocated"})

    weights = {**DEFAULT_WEIGHTS, **d.get("weights", {})}
    items = InventoryItem.query.all()
    plan, shortages = allocate(reqs, items, weights)

    by_id = {i.id: i for i in items}
    for p in plan:
        by_id[p["item_id"]].available_quantity -= p["quantity"]
        db.session.add(AllocationRecord(**p))
    for s in shortages:
        db.session.add(Shortage(**s))
    db.session.commit()
    return jsonify({"allocations": plan, "shortages": shortages})


@resourcealert_bp.get("/allocations")
def allocation_history():
    q = AllocationRecord.query
    if request.args.get("request_id"):
        q = q.filter_by(request_id=int(request.args["request_id"]))
    return jsonify([a.to_dict() for a in q.order_by(AllocationRecord.created_at.desc()).all()])


@resourcealert_bp.get("/shortages")
def list_shortages():
    show_all = request.args.get("all") == "1"
    q = Shortage.query if show_all else Shortage.query.filter_by(resolved=False)
    return jsonify([s.to_dict() for s in q.order_by(Shortage.created_at.desc()).all()])


@resourcealert_bp.post("/shortages/<int:sid>/resolve")
def resolve_shortage(sid):
    s = db.get_or_404(Shortage, sid)
    s.resolved = True
    db.session.commit()
    return jsonify(s.to_dict())


# ---------------- Responders, notifications, assignments ----------------
@resourcealert_bp.post("/responders")
def add_responder():
    d = request.get_json(force=True)
    if "name" not in d:
        return err("'name' is required")
    r = Responder(name=d["name"], phone=d.get("phone"), lat=d.get("lat"), lon=d.get("lon"))
    db.session.add(r)
    db.session.commit()
    return jsonify(r.to_dict()), 201


@resourcealert_bp.get("/responders")
def list_responders():
    return jsonify([r.to_dict() for r in Responder.query.all()])


@resourcealert_bp.post("/assignments")
def assign():
    """Body: {"request_id": 1, "responder_id": optional, "lat":.., "lon":.., "message": optional}
    If responder_id is omitted, the nearest available responder is auto-selected."""
    d = request.get_json(force=True)
    if "request_id" not in d:
        return err("'request_id' is required")

    if d.get("responder_id"):
        responder = db.get_or_404(Responder, d["responder_id"])
    else:
        if "lat" not in d or "lon" not in d:
            return err("lat/lon required for auto-assignment")
        candidates = [r for r in Responder.query.filter_by(available=True).all()
                      if r.lat is not None and r.lon is not None]
        if not candidates:
            return err("No available responders", 404)
        responder = min(candidates, key=lambda r: haversine_km(d["lat"], d["lon"], r.lat, r.lon))

    a = Assignment(request_id=d["request_id"], responder_id=responder.id)
    responder.available = False
    db.session.add(a)
    db.session.add(ResponderNotification(
        responder_id=responder.id,
        message=d.get("message") or f"You have been assigned to request #{d['request_id']}."))
    db.session.commit()
    return jsonify(a.to_dict()), 201


@resourcealert_bp.patch("/assignments/<int:aid>/status")
def update_assignment(aid):
    a = db.get_or_404(Assignment, aid)
    status = request.get_json(force=True).get("status")
    if status not in Assignment.STATUSES:
        return err(f"status must be one of {Assignment.STATUSES}")
    a.status = status
    if status in ("completed", "declined"):
        db.session.get(Responder, a.responder_id).available = True
    db.session.commit()
    return jsonify(a.to_dict())


@resourcealert_bp.get("/assignments")
def list_assignments():
    q = Assignment.query
    if request.args.get("request_id"):
        q = q.filter_by(request_id=int(request.args["request_id"]))
    if request.args.get("responder_id"):
        q = q.filter_by(responder_id=int(request.args["responder_id"]))
    return jsonify([a.to_dict() for a in q.all()])


@resourcealert_bp.get("/notifications/<int:responder_id>")
def notifications(responder_id):
    rows = (ResponderNotification.query.filter_by(responder_id=responder_id)
            .order_by(ResponderNotification.created_at.desc()).all())
    return jsonify([n.to_dict() for n in rows])


@resourcealert_bp.post("/notifications/<int:nid>/read")
def mark_read(nid):
    n = db.get_or_404(ResponderNotification, nid)
    n.is_read = True
    db.session.commit()
    return jsonify(n.to_dict())
