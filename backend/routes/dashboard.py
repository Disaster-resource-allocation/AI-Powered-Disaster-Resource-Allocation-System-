"""Coordinator dashboard: summary cards, map, needs-attention list, recent activity."""
from flask import Blueprint, jsonify
from sqlalchemy.orm import joinedload

from models import (URGENCY_RANK, EmergencyRequest, Incident, InventoryItem, ResourceCentre,
                    SachetAlert, StatusLog)
from services import incident_allocation_statuses
from utils import role_required

bp = Blueprint("dashboard", __name__, url_prefix="/api/dashboard")


@bp.get("/summary")
@role_required("coordinator")
def summary():
    active = Incident.query.filter_by(status="active").all()
    return jsonify(
        pending_alerts=SachetAlert.query.filter_by(status="pending").count(),
        pending_requests=EmergencyRequest.query.filter_by(status="pending").count(),
        active_incidents=len(active),
        critical_incidents=sum(1 for i in active if i.urgency == "Critical"),
        low_stock_items=sum(1 for i in InventoryItem.query.all() if i.is_low()),
    )


@bp.get("/map")
@role_required("coordinator")
def map_data():
    incidents = [{"id": i.id, "title": i.title, "urgency": i.urgency, "lat": i.lat, "lng": i.lng}
                 for i in Incident.query.filter_by(status="active").all() if i.lat is not None]
    centres = [{"id": c.id, "name": c.name, "lat": c.lat, "lng": c.lng}
               for c in ResourceCentre.query.all()]
    return jsonify(incidents=incidents, centres=centres)


@bp.get("/attention")
@role_required("coordinator")
def attention():
    active = Incident.query.filter_by(status="active").all()
    statuses = incident_allocation_statuses(active)
    rows = []
    for inc in active:
        state = statuses.get(inc.id, "Not allocated")
        if inc.urgency in ("Critical", "High") and state in ("Not allocated", "Awaiting approval"):
            rows.append({"id": inc.id, "title": inc.title, "urgency": inc.urgency,
                         "allocation_status": state})
    rows.sort(key=lambda r: -URGENCY_RANK.get(r["urgency"], 0))
    return jsonify(rows)


@bp.get("/recent")
@role_required("coordinator")
def recent():
    rows = (StatusLog.query.options(joinedload(StatusLog.actor))
            .order_by(StatusLog.created_at.desc(), StatusLog.id.desc()).limit(10).all())
    return jsonify([r.to_dict() for r in rows])
