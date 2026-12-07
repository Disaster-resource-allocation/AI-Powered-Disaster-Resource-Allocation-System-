"""Member 4 blueprint: alerts, inventory, allocation, shortages, responders."""
import math
from flask import Blueprint, jsonify, request

from extensions import db
from resource_models import (SachetAlert, InventoryItem, AllocationRecord, Shortage,
                             Responder, Assignment, ResponderNotification)
from alerts_service import ingest_alerts
from allocation import allocate, calculate_requirements, haversine_km, DEFAULT_WEIGHTS

resourcealert_bp = Blueprint("resourcealert", __name__, url_prefix="/api")


def err(msg, code=400):
    return jsonify({"error": msg}), code


def _json_body():
    d = request.get_json(force=True, silent=True)
    if not isinstance(d, dict):
        return None, err("Valid JSON object body is required")
    return d, None


def _parse_int(val, name):
    if isinstance(val, bool) or val is None:
        raise ValueError(f"'{name}' must be an integer")
    return int(val)


def _parse_float(val, name):
    if isinstance(val, bool) or val is None:
        raise ValueError(f"'{name}' must be a number")
    num = float(val)
    if not math.isfinite(num):
        raise ValueError(f"'{name}' must be finite")
    return num


# ---------------- Alerts ----------------
@resourcealert_bp.post("/alerts/fetch")
def fetch_alerts():
    try:
        return jsonify(ingest_alerts())
    except Exception as e:  # network / XML errors
        return err(f"Could not fetch SACHET feed: {e}", 502)


@resourcealert_bp.get("/alerts")
def list_alerts():
    try:
        min_sev = _parse_int(request.args.get("min_severity", 1), "min_severity")
    except ValueError as e:
        return err(str(e))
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
    d, bad = _json_body()
    if bad:
        return bad
    for f in ("name", "category", "lat", "lon"):
        if d.get(f) is None or (isinstance(d.get(f), str) and not d[f].strip()):
            return err(f"'{f}' is required")
    try:
        qty = _parse_int(d.get("total_quantity", 0), "total_quantity")
        lat = _parse_float(d["lat"], "lat")
        lon = _parse_float(d["lon"], "lon")
    except ValueError as e:
        return err(str(e))
    if qty < 0:
        return err("total_quantity must be >= 0")

    item = InventoryItem(
        name=str(d["name"]).strip(),
        category=str(d["category"]).strip(),
        unit=str(d.get("unit") or "units").strip(),
        total_quantity=qty,
        available_quantity=qty,
        location_name=d.get("location_name"),
        lat=lat,
        lon=lon,
    )
    db.session.add(item)
    db.session.commit()
    return jsonify(item.to_dict()), 201


@resourcealert_bp.put("/inventory/<int:item_id>")
def update_inventory(item_id):
    item = db.get_or_404(InventoryItem, item_id)
    d, bad = _json_body()
    if bad:
        return bad
    for f in ("name", "category", "unit", "location_name"):
        if f in d:
            if f in ("name", "category") and (not isinstance(d[f], str) or not d[f].strip()):
                return err(f"'{f}' must be a non-empty string")
            setattr(item, f, d[f].strip() if isinstance(d[f], str) else d[f])
    for f in ("lat", "lon"):
        if f in d:
            try:
                setattr(item, f, _parse_float(d[f], f))
            except ValueError as e:
                return err(str(e))
    db.session.commit()
    return jsonify(item.to_dict())


@resourcealert_bp.post("/inventory/<int:item_id>/restock")
def restock(item_id):
    item = db.get_or_404(InventoryItem, item_id)
    d, bad = _json_body()
    if bad:
        return bad
    try:
        qty = _parse_int(d.get("quantity", 0), "quantity")
    except ValueError as e:
        return err(str(e))
    if qty <= 0:
        return err("quantity must be > 0")
    item.total_quantity += qty
    item.available_quantity += qty
    db.session.commit()
    return jsonify(item.to_dict())


@resourcealert_bp.delete("/inventory/<int:item_id>")
def delete_inventory(item_id):
    item = db.get_or_404(InventoryItem, item_id)
    if AllocationRecord.query.filter_by(item_id=item_id).first():
        return err("Cannot delete inventory item with existing allocation records", 409)
    db.session.delete(item)
    db.session.commit()
    return "", 204


# ---------------- Requirements + Allocation ----------------
@resourcealert_bp.post("/requirements/calculate")
def requirements():
    d, bad = _json_body()
    if bad:
        return bad
    if "people" not in d:
        return err("'people' is required")
    cats = d.get("categories")
    if cats is not None and not isinstance(cats, (list, tuple, set, str)):
        return err("'categories' must be a list of category names")
    try:
        people = _parse_int(d["people"], "people")
        days = _parse_int(d.get("days", 1), "days")
        return jsonify(calculate_requirements(people, days, cats))
    except ValueError as e:
        return err(str(e))


@resourcealert_bp.post("/allocate")
def run_allocation():
    """
    Body: {"requests": [{"id": 1, "people": 200, "days": 3, "urgency": 5,
                         "lat": 12.9, "lon": 74.8, "needs": {optional override}}],
           "weights": {optional}}
    """
    d, bad = _json_body()
    if bad:
        return bad
    raw_reqs = d.get("requests")
    if not isinstance(raw_reqs, list) or not raw_reqs:
        return err("'requests' list is required")

    raw_weights = d.get("weights")
    if raw_weights is None:
        raw_weights = {}
    elif not isinstance(raw_weights, dict):
        return err("'weights' must be an object")
    try:
        weights = {
            **DEFAULT_WEIGHTS,
            **{k: _parse_float(v, f"weights.{k}") for k, v in raw_weights.items()},
        }
    except ValueError as e:
        return err(str(e))

    reqs = []
    seen_ids = set()
    for r in raw_reqs:
        if not isinstance(r, dict):
            return err("each request must be an object")
        for f in ("id", "lat", "lon"):
            if r.get(f) is None:
                return err(f"'{f}' is required in each request")
        try:
            req_id = _parse_int(r["id"], "id")
            lat = _parse_float(r["lat"], "lat")
            lon = _parse_float(r["lon"], "lon")
            urgency = _parse_int(r.get("urgency", 3), "urgency")
        except ValueError as e:
            return err(str(e))
        if req_id in seen_ids:
            return err(f"Duplicate request id: {req_id}")
        seen_ids.add(req_id)

        if "needs" in r and r["needs"] is not None:
            if not isinstance(r["needs"], dict):
                return err("'needs' must be an object mapping category to quantity")
            needs = {}
            for cat, qty in r["needs"].items():
                try:
                    q = _parse_int(qty, f"needs.{cat}")
                except ValueError as e:
                    return err(str(e))
                if q < 0:
                    return err(f"needs.{cat} must be >= 0")
                if q > 0:
                    needs[str(cat)] = q
        else:
            if r.get("people") is None:
                return err("'people' or 'needs' is required in each request")
            try:
                people = _parse_int(r["people"], "people")
                days = _parse_int(r.get("days", 1), "days")
                needs = calculate_requirements(people, days)
            except ValueError as e:
                return err(str(e))

        reqs.append({"id": req_id, "urgency": urgency, "lat": lat, "lon": lon, "needs": needs})

    # Make allocation idempotent: only allocate what is still outstanding
    for r in reqs:
        done = (db.session.query(AllocationRecord.category,
                                 db.func.sum(AllocationRecord.quantity))
                .filter_by(request_id=r["id"])
                .group_by(AllocationRecord.category).all())
        for cat, qty in done:
            if cat in r["needs"] and qty is not None:
                r["needs"][cat] = max(r["needs"][cat] - int(qty), 0)
        r["needs"] = {c: q for c, q in r["needs"].items() if q > 0}
        # old open shortages are recomputed below
        Shortage.query.filter_by(request_id=r["id"], resolved=False).delete()

    reqs = [r for r in reqs if r["needs"]]
    if not reqs:
        db.session.commit()
        return jsonify({"allocations": [], "shortages": [],
                        "message": "Already fully allocated"})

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
        try:
            q = q.filter_by(request_id=_parse_int(request.args["request_id"], "request_id"))
        except ValueError as e:
            return err(str(e))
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
    d, bad = _json_body()
    if bad:
        return bad
    name = d.get("name")
    if not isinstance(name, str) or not name.strip():
        return err("'name' is required")
    try:
        lat = _parse_float(d["lat"], "lat") if d.get("lat") is not None else None
        lon = _parse_float(d["lon"], "lon") if d.get("lon") is not None else None
    except ValueError as e:
        return err(str(e))
    r = Responder(name=name.strip(), phone=d.get("phone"), lat=lat, lon=lon)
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
    d, bad = _json_body()
    if bad:
        return bad
    if d.get("request_id") is None:
        return err("'request_id' is required")
    try:
        request_id = _parse_int(d["request_id"], "request_id")
    except ValueError as e:
        return err(str(e))

    if d.get("responder_id") is not None:
        try:
            responder_id = _parse_int(d["responder_id"], "responder_id")
        except ValueError as e:
            return err(str(e))
        responder = db.get_or_404(Responder, responder_id)
        if not responder.available:
            return err("Responder is not available", 409)
    else:
        if d.get("lat") is None or d.get("lon") is None:
            return err("lat/lon required for auto-assignment")
        try:
            lat = _parse_float(d["lat"], "lat")
            lon = _parse_float(d["lon"], "lon")
        except ValueError as e:
            return err(str(e))
        candidates = [r for r in Responder.query.filter_by(available=True).all()
                      if r.lat is not None and r.lon is not None]
        if not candidates:
            return err("No available responders", 404)
        responder = min(candidates, key=lambda r: haversine_km(lat, lon, r.lat, r.lon))

    a = Assignment(request_id=request_id, responder_id=responder.id)
    responder.available = False
    db.session.add(a)
    db.session.add(ResponderNotification(
        responder_id=responder.id,
        message=d.get("message") or f"You have been assigned to request #{request_id}."))
    db.session.commit()
    return jsonify(a.to_dict()), 201


@resourcealert_bp.patch("/assignments/<int:aid>/status")
def update_assignment(aid):
    a = db.get_or_404(Assignment, aid)
    d, bad = _json_body()
    if bad:
        return bad
    status = d.get("status")
    if status not in Assignment.STATUSES:
        return err(f"status must be one of {Assignment.STATUSES}")
    a.status = status
    responder = db.session.get(Responder, a.responder_id)
    if responder is not None:
        if status in ("completed", "declined"):
            other_active = Assignment.query.filter(
                Assignment.responder_id == responder.id,
                Assignment.id != a.id,
                Assignment.status.notin_(["completed", "declined"]),
            ).first()
            responder.available = other_active is None
        else:
            responder.available = False
    db.session.commit()
    return jsonify(a.to_dict())


@resourcealert_bp.get("/assignments")
def list_assignments():
    q = Assignment.query
    try:
        if request.args.get("request_id"):
            q = q.filter_by(request_id=_parse_int(request.args["request_id"], "request_id"))
        if request.args.get("responder_id"):
            q = q.filter_by(responder_id=_parse_int(request.args["responder_id"], "responder_id"))
    except ValueError as e:
        return err(str(e))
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
