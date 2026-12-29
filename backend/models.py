"""All database tables in one place (matches the team ER diagram plus agreed changes)."""
import json

from extensions import db
from utils import iso, utcnow

# ---------------- shared constants ----------------
URGENCY_LEVELS = ["Critical", "High", "Medium", "Low"]
URGENCY_RANK = {"Critical": 4, "High": 3, "Medium": 2, "Low": 1}
ALLOCATOR_URGENCY = {"Critical": 5, "High": 4, "Medium": 3, "Low": 2}  # allocation.py expects 1-5

# form option code -> label shown on the Submit Request form
ASSISTANCE = {
    "rescue": "Rescue", "medical": "Medical Assistance", "food": "Food",
    "water": "Drinking Water", "shelter": "Shelter", "medicines": "Medicines",
    "transport": "Transportation", "other": "Other",
}
DISASTER_TYPES = ["Flood", "Cyclone", "Earthquake", "Landslide", "Fire",
                  "Building Collapse", "Heavy Rain", "Other"]
IDRN_CATEGORIES = ["Equipment", "Human resources", "Critical supplies"]
RESOURCE_TYPES = ["water", "food", "medical", "medicines", "shelter", "blankets",
                  "rescue", "transport"]
RETURNABLE_TYPES = {"rescue", "transport"}  # teams/vehicles come back when an incident is resolved
RESPONDER_TYPES = ["Rescue", "Medical", "Fire", "Logistics", "Volunteer"]
ACTIVE_ASSIGNMENT = ("notified", "accepted", "in_progress")


def _json(text, default):
    try:
        return json.loads(text) if text else default
    except ValueError:
        return default


class User(db.Model):
    __tablename__ = "users"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    email = db.Column(db.String(120), unique=True, nullable=False)
    password_hash = db.Column(db.String(255), nullable=False)
    role = db.Column(db.String(20), nullable=False)  # coordinator | responder
    phone = db.Column(db.String(20))
    is_active = db.Column(db.Boolean, default=True, nullable=False)
    must_change_password = db.Column(db.Boolean, default=False, nullable=False)
    created_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {"id": self.id, "name": self.name, "email": self.email, "role": self.role,
                "phone": self.phone, "is_active": self.is_active,
                "must_change_password": self.must_change_password}


_UNSET = object()


class Responder(db.Model):
    __tablename__ = "responders"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), unique=True, nullable=False)
    name = db.Column(db.String(120), nullable=False)
    phone = db.Column(db.String(30))
    responder_type = db.Column(db.String(30), default="Volunteer")
    base_location = db.Column(db.String(200))
    lat = db.Column(db.Float)
    lng = db.Column(db.Float)
    available = db.Column(db.Boolean, default=True, nullable=False)  # on-duty toggle
    is_active = db.Column(db.Boolean, default=True, nullable=False)
    created_at = db.Column(db.DateTime, default=utcnow)
    user = db.relationship("User")

    def active_assignment(self):
        return (Assignment.query.filter(Assignment.responder_id == self.id,
                                        Assignment.status.in_(ACTIVE_ASSIGNMENT))
                .order_by(Assignment.created_at.desc()).first())

    def status_label(self, current=_UNSET):
        if not self.is_active:
            return "Deactivated"
        active = self.active_assignment() if current is _UNSET else current
        if active:
            return "On assignment"
        return "Available" if self.available else "Unavailable"

    def to_dict(self, current=_UNSET):
        active = self.active_assignment() if current is _UNSET else current
        return {"id": self.id, "user_id": self.user_id, "name": self.name, "phone": self.phone,
                "email": self.user.email if self.user else None,
                "responder_type": self.responder_type, "base_location": self.base_location,
                "lat": self.lat, "lng": self.lng, "available": self.available,
                "is_active": self.is_active, "status": self.status_label(current=active),
                "current_assignment": ({"id": active.id, "incident_id": active.incident_id,
                                        "incident_title": active.incident.title if active.incident else None,
                                        "status": active.status} if active else None)}


class SachetAlert(db.Model):
    __tablename__ = "sachet_alerts"
    SEVERITY_LABELS = {5: "Extreme", 4: "Severe", 3: "Moderate"}
    id = db.Column(db.Integer, primary_key=True)
    guid = db.Column(db.String(400), unique=True, index=True)
    fingerprint = db.Column(db.String(64), unique=True, index=True)
    title = db.Column(db.String(500), nullable=False)
    description = db.Column(db.Text)
    link = db.Column(db.String(500))
    severity = db.Column(db.Integer, default=2)  # 1 (low) .. 5 (extreme)
    published_at = db.Column(db.DateTime)
    fetched_at = db.Column(db.DateTime, default=utcnow)
    status = db.Column(db.String(20), default="pending", index=True)  # pending|verified|discarded
    discard_reason = db.Column(db.String(255))
    possible_duplicate_of = db.Column(db.Integer, db.ForeignKey("sachet_alerts.id"))
    incident_id = db.Column(db.Integer, db.ForeignKey("incidents.id"))

    def to_dict(self):
        return {"id": self.id, "title": self.title, "description": self.description,
                "link": self.link, "severity": self.severity,
                "severity_label": self.SEVERITY_LABELS.get(self.severity, "Minor"),
                "published_at": iso(self.published_at), "fetched_at": iso(self.fetched_at),
                "status": self.status, "discard_reason": self.discard_reason,
                "possible_duplicate_of": self.possible_duplicate_of,
                "incident_id": self.incident_id}


class Incident(db.Model):
    __tablename__ = "incidents"
    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(255), nullable=False)
    disaster_type = db.Column(db.String(50))
    area = db.Column(db.String(255))  # area-level name shown publicly
    lat = db.Column(db.Float)
    lng = db.Column(db.Float)
    # baseline numbers entered by the coordinator (e.g. from an alert); linked requests are added on top
    people_affected = db.Column(db.Integer, default=0)
    injured = db.Column(db.Integer, default=0)
    trapped = db.Column(db.Integer, default=0)
    immediate_danger = db.Column(db.Boolean, default=False)
    base_urgency = db.Column(db.String(10))  # set when created from an alert
    urgency = db.Column(db.String(10))
    urgency_source = db.Column(db.String(20), default="auto")  # auto | coordinator
    required_help = db.Column(db.Text)  # JSON list of assistance codes
    needs = db.Column(db.Text)  # JSON {resource_type: qty}
    needs_edited = db.Column(db.Boolean, default=False)
    is_public = db.Column(db.Boolean, default=True)
    status = db.Column(db.String(20), default="active", index=True)  # active | resolved
    created_by = db.Column(db.Integer, db.ForeignKey("users.id"))
    created_at = db.Column(db.DateTime, default=utcnow)
    updated_at = db.Column(db.DateTime, default=utcnow, onupdate=utcnow)
    resolved_at = db.Column(db.DateTime)

    requests = db.relationship("EmergencyRequest", backref="incident", lazy="select")
    alerts = db.relationship("SachetAlert", backref="incident", lazy="select",
                             foreign_keys="SachetAlert.incident_id")

    # ----- derived values -----
    def totals(self):
        reqs = self.requests
        return {
            "people_affected": (self.people_affected or 0) + sum(r.people_affected or 0 for r in reqs),
            "injured": (self.injured or 0) + sum(r.injured or 0 for r in reqs),
            "trapped": (self.trapped or 0) + sum(r.trapped or 0 for r in reqs),
            "immediate_danger": bool(self.immediate_danger or any(r.immediate_danger for r in reqs)),
        }

    def help_codes(self):
        codes = set(_json(self.required_help, []))
        for r in self.requests:
            codes.update(_json(r.assistance, []))
        return sorted(codes)

    def needs_dict(self):
        return _json(self.needs, {})

    def allocation_status(self, recs=None, assigns=None):
        if recs is None:
            recs = AllocationRecord.query.filter_by(incident_id=self.id).all()
        approved = [r for r in recs if r.status in ("approved", "returned")]
        if not approved:
            return "Awaiting approval" if recs else "Not allocated"
        if assigns is None:
            assigns = Assignment.query.filter(Assignment.incident_id == self.id,
                                              Assignment.status != "declined").all()
        else:
            assigns = [a for a in assigns if a.status != "declined"]
        if assigns and all(a.status == "completed" for a in assigns):
            return "Completed"
        if any(a.status in ("accepted", "in_progress") for a in assigns):
            return "In progress"
        return "Allocated"

    def summary_dict(self, alloc_status=None):
        return {"id": self.id, "title": self.title, "disaster_type": self.disaster_type,
                "area": self.area, "lat": self.lat, "lng": self.lng, "urgency": self.urgency,
                "urgency_source": self.urgency_source, "status": self.status,
                "is_public": self.is_public, **self.totals(),
                "linked_requests": len(self.requests), "linked_alerts": len(self.alerts),
                "allocation_status": alloc_status if alloc_status is not None else self.allocation_status(),
                "created_at": iso(self.created_at), "updated_at": iso(self.updated_at)}

    def detail_dict(self, alloc_status=None):
        d = self.summary_dict(alloc_status=alloc_status)
        d.update({
            "baseline": {"people_affected": self.people_affected, "injured": self.injured,
                         "trapped": self.trapped, "immediate_danger": self.immediate_danger},
            "required_help": self.help_codes(), "needs": self.needs_dict(),
            "needs_edited": self.needs_edited, "resolved_at": iso(self.resolved_at),
            "requests": [r.to_dict() for r in self.requests],
            "alerts": [a.to_dict() for a in self.alerts],
        })
        return d


class EmergencyRequest(db.Model):
    __tablename__ = "emergency_requests"
    id = db.Column(db.Integer, primary_key=True)
    contact_name = db.Column(db.String(100), nullable=False)
    contact_phone = db.Column(db.String(20), nullable=False, index=True)
    incident_id = db.Column(db.Integer, db.ForeignKey("incidents.id"), index=True)
    disaster_type = db.Column(db.String(50), nullable=False)
    address = db.Column(db.String(255))
    lat = db.Column(db.Float)
    lng = db.Column(db.Float)
    people_affected = db.Column(db.Integer, default=1)
    injured = db.Column(db.Integer, default=0)
    trapped = db.Column(db.Integer, default=0)
    immediate_danger = db.Column(db.Boolean, default=False)
    urgent_medical_need = db.Column(db.Boolean, default=False)
    assistance = db.Column(db.Text)  # JSON list of codes, see ASSISTANCE
    other_assistance = db.Column(db.String(255))
    description = db.Column(db.Text)
    urgency = db.Column(db.String(10))  # Critical | High | Medium | Low (None = manual review)
    urgency_source = db.Column(db.String(20), default="model")  # model | coordinator | manual_review
    urgency_reason = db.Column(db.String(255))
    status = db.Column(db.String(20), default="pending", index=True)  # pending|verified|rejected
    reject_reason = db.Column(db.String(255))
    verified_at = db.Column(db.DateTime)
    created_at = db.Column(db.DateTime, default=utcnow)

    @property
    def code(self):
        return f"REQ-{1000 + self.id}"

    @staticmethod
    def id_from_code(code):
        text = str(code).strip().upper().replace("REQ-", "")
        if not text.isdigit() or int(text) <= 1000:
            return None
        return int(text) - 1000

    def to_dict(self):
        return {"id": self.id, "code": self.code, "contact_name": self.contact_name,
                "contact_phone": self.contact_phone, "incident_id": self.incident_id,
                "disaster_type": self.disaster_type, "address": self.address,
                "lat": self.lat, "lng": self.lng, "people_affected": self.people_affected,
                "injured": self.injured, "trapped": self.trapped,
                "immediate_danger": self.immediate_danger,
                "urgent_medical_need": self.urgent_medical_need,
                "assistance": _json(self.assistance, []), "other_assistance": self.other_assistance,
                "description": self.description, "urgency": self.urgency,
                "urgency_source": self.urgency_source, "urgency_reason": self.urgency_reason,
                "status": self.status, "reject_reason": self.reject_reason,
                "created_at": iso(self.created_at)}


class ResourceCentre(db.Model):
    __tablename__ = "resource_centres"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(150), nullable=False)
    address = db.Column(db.String(255))
    lat = db.Column(db.Float, nullable=False)
    lng = db.Column(db.Float, nullable=False)
    created_at = db.Column(db.DateTime, default=utcnow)
    items = db.relationship("InventoryItem", backref="centre", lazy="select")

    def to_dict(self):
        return {"id": self.id, "name": self.name, "address": self.address, "lat": self.lat,
                "lng": self.lng, "item_count": len(self.items),
                "low_stock_count": sum(1 for i in self.items if i.is_low())}


class InventoryItem(db.Model):
    __tablename__ = "inventory_items"
    id = db.Column(db.Integer, primary_key=True)
    centre_id = db.Column(db.Integer, db.ForeignKey("resource_centres.id"), nullable=False, index=True)
    name = db.Column(db.String(120), nullable=False)
    category = db.Column(db.String(50), nullable=False)  # IDRN-style group
    resource_type = db.Column(db.String(30), nullable=False, index=True)  # what the allocator matches on
    unit = db.Column(db.String(30), default="units")
    total_quantity = db.Column(db.Integer, default=0)
    available_quantity = db.Column(db.Integer, default=0)
    low_stock_threshold = db.Column(db.Integer, default=0)
    updated_at = db.Column(db.DateTime, default=utcnow, onupdate=utcnow)

    def is_low(self):
        return self.available_quantity <= (self.low_stock_threshold or 0)

    def to_dict(self):
        return {"id": self.id, "centre_id": self.centre_id,
                "centre_name": self.centre.name if self.centre else None,
                "name": self.name, "category": self.category, "resource_type": self.resource_type,
                "unit": self.unit, "total_quantity": self.total_quantity,
                "available_quantity": self.available_quantity,
                "low_stock_threshold": self.low_stock_threshold,
                "status": "Low" if self.is_low() else "OK", "updated_at": iso(self.updated_at)}


class AllocationRecord(db.Model):
    __tablename__ = "allocation_records"
    id = db.Column(db.Integer, primary_key=True)
    incident_id = db.Column(db.Integer, db.ForeignKey("incidents.id"), index=True, nullable=False)
    item_id = db.Column(db.Integer, db.ForeignKey("inventory_items.id"), nullable=False)
    resource_type = db.Column(db.String(30))
    quantity = db.Column(db.Integer, nullable=False)
    score = db.Column(db.Float)
    distance_km = db.Column(db.Float)
    status = db.Column(db.String(20), default="proposed")  # proposed | approved | returned
    approved_by = db.Column(db.Integer, db.ForeignKey("users.id"))
    approved_at = db.Column(db.DateTime)
    created_at = db.Column(db.DateTime, default=utcnow)
    item = db.relationship("InventoryItem")

    def to_dict(self):
        return {"id": self.id, "incident_id": self.incident_id, "item_id": self.item_id,
                "item_name": self.item.name if self.item else None,
                "centre_id": self.item.centre_id if self.item else None,
                "centre_name": self.item.centre.name if self.item and self.item.centre else None,
                "resource_type": self.resource_type, "quantity": self.quantity,
                "unit": self.item.unit if self.item else None, "score": self.score,
                "distance_km": self.distance_km, "status": self.status,
                "approved_at": iso(self.approved_at)}


class Shortage(db.Model):
    __tablename__ = "shortages"
    id = db.Column(db.Integer, primary_key=True)
    incident_id = db.Column(db.Integer, db.ForeignKey("incidents.id"), index=True, nullable=False)
    resource_type = db.Column(db.String(30))
    required = db.Column(db.Integer)
    allocated = db.Column(db.Integer)
    shortfall = db.Column(db.Integer)
    resolved = db.Column(db.Boolean, default=False)
    created_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {"id": self.id, "incident_id": self.incident_id, "resource_type": self.resource_type,
                "required": self.required, "allocated": self.allocated,
                "shortfall": self.shortfall, "resolved": self.resolved}


class Assignment(db.Model):
    __tablename__ = "assignments"
    STATUSES = ["notified", "accepted", "in_progress", "completed", "declined"]
    id = db.Column(db.Integer, primary_key=True)
    incident_id = db.Column(db.Integer, db.ForeignKey("incidents.id"), index=True, nullable=False)
    responder_id = db.Column(db.Integer, db.ForeignKey("responders.id"), index=True, nullable=False)
    status = db.Column(db.String(20), default="notified")
    note = db.Column(db.String(255))
    decline_reason = db.Column(db.String(255))
    created_at = db.Column(db.DateTime, default=utcnow)
    updated_at = db.Column(db.DateTime, default=utcnow, onupdate=utcnow)
    incident = db.relationship("Incident")
    responder = db.relationship("Responder")

    def to_dict(self):
        return {"id": self.id, "incident_id": self.incident_id,
                "incident_title": self.incident.title if self.incident else None,
                "urgency": self.incident.urgency if self.incident else None,
                "responder_id": self.responder_id,
                "responder_name": self.responder.name if self.responder else None,
                "status": self.status, "note": self.note, "decline_reason": self.decline_reason,
                "created_at": iso(self.created_at), "updated_at": iso(self.updated_at)}


class ResponderNotification(db.Model):
    __tablename__ = "responder_notifications"
    id = db.Column(db.Integer, primary_key=True)
    responder_id = db.Column(db.Integer, db.ForeignKey("responders.id"), index=True, nullable=False)
    assignment_id = db.Column(db.Integer, db.ForeignKey("assignments.id"))
    message = db.Column(db.String(500), nullable=False)
    is_read = db.Column(db.Boolean, default=False)
    created_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {"id": self.id, "assignment_id": self.assignment_id, "message": self.message,
                "is_read": self.is_read, "created_at": iso(self.created_at)}


class StatusLog(db.Model):
    __tablename__ = "status_log"
    id = db.Column(db.Integer, primary_key=True)
    entity_type = db.Column(db.String(50), nullable=False, index=True)  # request|alert|incident|allocation|...
    entity_id = db.Column(db.Integer, nullable=False, index=True)
    action = db.Column(db.String(100), nullable=False)
    actor_id = db.Column(db.Integer, db.ForeignKey("users.id"))
    note = db.Column(db.String(255))
    created_at = db.Column(db.DateTime, default=utcnow, index=True)
    actor = db.relationship("User")

    def to_dict(self):
        return {"id": self.id, "entity_type": self.entity_type, "entity_id": self.entity_id,
                "action": self.action, "note": self.note, "actor_id": self.actor_id,
                "actor": (f"{self.actor.name} ({self.actor.role})" if self.actor else "System"),
                "created_at": iso(self.created_at)}
