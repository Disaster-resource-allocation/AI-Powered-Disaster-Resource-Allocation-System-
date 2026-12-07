"""Member 4 models: alerts, inventory, allocation history, shortages, responders."""
from datetime import datetime, timezone
from extensions import db


def utcnow():
    return datetime.now(timezone.utc).replace(tzinfo=None)


class SachetAlert(db.Model):
    __tablename__ = "sachet_alerts"
    id = db.Column(db.Integer, primary_key=True)
    guid = db.Column(db.String(400), unique=True, index=True)
    fingerprint = db.Column(db.String(64), unique=True, index=True)  # duplicate detection
    title = db.Column(db.String(500), nullable=False)
    description = db.Column(db.Text)
    link = db.Column(db.String(500))
    severity = db.Column(db.Integer, default=2)  # 1 (low) .. 5 (extreme)
    published_at = db.Column(db.DateTime)
    fetched_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id, "title": self.title, "description": self.description,
            "link": self.link, "severity": self.severity,
            "published_at": self.published_at.isoformat() if self.published_at else None,
        }


class InventoryItem(db.Model):
    __tablename__ = "inventory_items"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), nullable=False)
    category = db.Column(db.String(50), nullable=False, index=True)  # water, food, medical, blankets, shelter
    unit = db.Column(db.String(30), default="units")
    total_quantity = db.Column(db.Integer, default=0)
    available_quantity = db.Column(db.Integer, default=0)
    location_name = db.Column(db.String(200))
    lat = db.Column(db.Float, nullable=False)
    lon = db.Column(db.Float, nullable=False)
    updated_at = db.Column(db.DateTime, default=utcnow, onupdate=utcnow)

    def to_dict(self):
        return {c.name: getattr(self, c.name) for c in self.__table__.columns
                if c.name != "updated_at"}


class AllocationRecord(db.Model):
    __tablename__ = "allocation_records"
    id = db.Column(db.Integer, primary_key=True)
    request_id = db.Column(db.Integer, index=True)
    item_id = db.Column(db.Integer, db.ForeignKey("inventory_items.id"))
    category = db.Column(db.String(50))
    quantity = db.Column(db.Integer)
    score = db.Column(db.Float)
    distance_km = db.Column(db.Float)
    created_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        d = {c.name: getattr(self, c.name) for c in self.__table__.columns}
        d["created_at"] = self.created_at.isoformat() if self.created_at else None
        return d


class Shortage(db.Model):
    __tablename__ = "shortages"
    id = db.Column(db.Integer, primary_key=True)
    request_id = db.Column(db.Integer, index=True)
    category = db.Column(db.String(50))
    required = db.Column(db.Integer)
    allocated = db.Column(db.Integer)
    shortfall = db.Column(db.Integer)
    resolved = db.Column(db.Boolean, default=False)
    created_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        d = {c.name: getattr(self, c.name) for c in self.__table__.columns}
        d["created_at"] = self.created_at.isoformat() if self.created_at else None
        return d


class Responder(db.Model):
    __tablename__ = "responders"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), nullable=False)
    phone = db.Column(db.String(30))
    lat = db.Column(db.Float)
    lon = db.Column(db.Float)
    available = db.Column(db.Boolean, default=True)

    def to_dict(self):
        return {c.name: getattr(self, c.name) for c in self.__table__.columns}


class Assignment(db.Model):
    __tablename__ = "assignments"
    STATUSES = ["notified", "accepted", "en_route", "completed", "declined"]
    id = db.Column(db.Integer, primary_key=True)
    request_id = db.Column(db.Integer, index=True)
    responder_id = db.Column(db.Integer, db.ForeignKey("responders.id"))
    status = db.Column(db.String(20), default="notified")
    created_at = db.Column(db.DateTime, default=utcnow)
    updated_at = db.Column(db.DateTime, default=utcnow, onupdate=utcnow)

    def to_dict(self):
        return {"id": self.id, "request_id": self.request_id,
                "responder_id": self.responder_id, "status": self.status,
                "updated_at": self.updated_at.isoformat() if self.updated_at else None}


class ResponderNotification(db.Model):
    __tablename__ = "responder_notifications"
    id = db.Column(db.Integer, primary_key=True)
    responder_id = db.Column(db.Integer, db.ForeignKey("responders.id"), index=True)
    message = db.Column(db.String(500))
    is_read = db.Column(db.Boolean, default=False)
    created_at = db.Column(db.DateTime, default=utcnow)

    def to_dict(self):
        return {"id": self.id, "message": self.message, "is_read": self.is_read,
                "created_at": self.created_at.isoformat() if self.created_at else None}
