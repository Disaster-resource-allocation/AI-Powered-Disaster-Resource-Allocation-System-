"""Inventory page: resource centres and their stock (IDRN-style categories)."""
from flask import Blueprint, jsonify, request
from sqlalchemy.orm import joinedload, selectinload

from extensions import db
from models import IDRN_CATEGORIES, RESOURCE_TYPES, AllocationRecord, InventoryItem, ResourceCentre
from utils import ApiError, as_int, as_text, body, coords, get_or_404, log, role_required

bp = Blueprint("inventory", __name__, url_prefix="/api")


def _choice(value, name, options):
    if value not in options:
        raise ApiError(f"'{name}' must be one of {options}")
    return value


@bp.get("/inventory/options")
@role_required("coordinator")
def options():
    return jsonify(categories=IDRN_CATEGORIES, resource_types=RESOURCE_TYPES)


@bp.get("/centres")
@role_required("coordinator")
def list_centres():
    centres = (ResourceCentre.query
               .options(selectinload(ResourceCentre.items))
               .order_by(ResourceCentre.name).all())
    return jsonify([c.to_dict() for c in centres])


@bp.post("/centres")
@role_required("coordinator")
def add_centre():
    d = body()
    lat, lng = coords(d, required=True)
    c = ResourceCentre(name=as_text(d.get("name"), "name", max_len=150),
                       address=as_text(d.get("address"), "address", required=False), lat=lat, lng=lng)
    db.session.add(c)
    db.session.flush()
    log("centre", c.id, "Centre added", note=c.name)
    db.session.commit()
    return jsonify(c.to_dict()), 201


@bp.patch("/centres/<int:centre_id>")
@role_required("coordinator")
def edit_centre(centre_id):
    c = get_or_404(ResourceCentre, centre_id, "Centre")
    d = body()
    if "name" in d:
        c.name = as_text(d["name"], "name", max_len=150)
    if "address" in d:
        c.address = as_text(d["address"], "address", required=False)
    if "lat" in d or "lng" in d:
        c.lat, c.lng = coords(d, required=True)
    log("centre", c.id, "Centre edited", note=c.name)
    db.session.commit()
    return jsonify(c.to_dict())


@bp.get("/inventory")
@role_required("coordinator")
def list_items():
    q = InventoryItem.query.options(joinedload(InventoryItem.centre))
    for field in ("category", "resource_type"):
        if request.args.get(field):
            q = q.filter(getattr(InventoryItem, field) == request.args[field])
    if request.args.get("centre_id"):
        q = q.filter_by(centre_id=as_int(request.args["centre_id"], "centre_id"))
    rows = [i.to_dict() for i in q.order_by(InventoryItem.centre_id, InventoryItem.name).all()]
    if request.args.get("low") == "1":
        rows = [r for r in rows if r["status"] == "Low"]
    return jsonify(rows)


@bp.post("/inventory")
@role_required("coordinator")
def add_item():
    d = body()
    centre = get_or_404(ResourceCentre, as_int(d.get("centre_id"), "centre_id"), "Centre")
    qty = as_int(d.get("total_quantity"), "total_quantity")
    item = InventoryItem(
        centre_id=centre.id, name=as_text(d.get("name"), "name", max_len=120),
        category=_choice(d.get("category"), "category", IDRN_CATEGORIES),
        resource_type=_choice(d.get("resource_type"), "resource_type", RESOURCE_TYPES),
        unit=as_text(d.get("unit"), "unit", required=False, max_len=30) or "units",
        total_quantity=qty, available_quantity=qty,
        low_stock_threshold=as_int(d.get("low_stock_threshold"), "low_stock_threshold", default=0))
    db.session.add(item)
    db.session.flush()
    log("inventory", item.id, "Item added", note=f"{item.name} ×{qty} at {centre.name}")
    db.session.commit()
    return jsonify(item.to_dict()), 201


@bp.patch("/inventory/<int:item_id>")
@role_required("coordinator")
def edit_item(item_id):
    """Changing total_quantity (e.g. new supplies arrived) moves available by the same amount."""
    item = get_or_404(InventoryItem, item_id, "Inventory item")
    d = body()
    if "name" in d:
        item.name = as_text(d["name"], "name", max_len=120)
    if "unit" in d:
        item.unit = as_text(d["unit"], "unit", max_len=30)
    if "category" in d:
        item.category = _choice(d["category"], "category", IDRN_CATEGORIES)
    if "resource_type" in d:
        item.resource_type = _choice(d["resource_type"], "resource_type", RESOURCE_TYPES)
    if "low_stock_threshold" in d:
        item.low_stock_threshold = as_int(d["low_stock_threshold"], "low_stock_threshold")
    if "total_quantity" in d:
        new_total = as_int(d["total_quantity"], "total_quantity")
        delta = new_total - item.total_quantity
        if item.available_quantity + delta < 0:
            raise ApiError("Total cannot go below the quantity already allocated", 409)
        item.total_quantity, item.available_quantity = new_total, item.available_quantity + delta
        log("inventory", item.id, "Stock updated", note=f"{item.name}: total {new_total} ({delta:+d})")
    else:
        log("inventory", item.id, "Item edited", note=item.name)
    db.session.commit()
    return jsonify(item.to_dict())


@bp.delete("/inventory/<int:item_id>")
@role_required("coordinator")
def delete_item(item_id):
    item = get_or_404(InventoryItem, item_id, "Inventory item")
    if AllocationRecord.query.filter_by(item_id=item.id).first():
        raise ApiError("This item has allocation records and can't be deleted. Set its quantity to 0 instead.", 409)
    log("inventory", item.id, "Item deleted", note=item.name)
    db.session.delete(item)
    db.session.commit()
    return "", 204
