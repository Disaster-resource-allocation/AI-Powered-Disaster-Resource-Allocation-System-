"""SACHET alerts: list, refresh, verify (create/attach incident), discard."""
from flask import Blueprint, jsonify, request

from alerts_service import ingest_alerts
from extensions import db
from models import Incident, SachetAlert
from routes.incidents import create_incident
from services import refresh_incident
from utils import ApiError, as_int, as_text, body, get_or_404, log, role_required, utcnow

bp = Blueprint("alerts", __name__, url_prefix="/api/alerts")

SEVERITY_TO_URGENCY = {5: "High", 4: "High", 3: "Medium"}


def _pending_alert(alert_id):
    alert = get_or_404(SachetAlert, alert_id, "Alert")
    if alert.status != "pending":
        raise ApiError(f"Alert is already {alert.status}", 409)
    return alert


@bp.get("")
@role_required("coordinator")
def list_alerts():
    status = request.args.get("status", "pending")
    q = SachetAlert.query if status == "all" else SachetAlert.query.filter_by(status=status)
    min_sev = as_int(request.args.get("min_severity"), "min_severity", default=1)
    rows = (q.filter(SachetAlert.severity >= min_sev)
            .order_by(SachetAlert.published_at.desc()).limit(200).all())
    last = db.session.query(db.func.max(SachetAlert.fetched_at)).scalar()
    return jsonify(alerts=[a.to_dict() for a in rows],
                   last_fetched_at=(last.isoformat() + "Z") if last else None)


@bp.get("/<int:alert_id>")
@role_required("coordinator")
def get_alert(alert_id):
    alert = get_or_404(SachetAlert, alert_id, "Alert")
    data = alert.to_dict()
    if alert.possible_duplicate_of:
        dup = db.session.get(SachetAlert, alert.possible_duplicate_of)
        data["duplicate_of"] = dup.to_dict() if dup else None
    return jsonify(data)


@bp.post("/fetch")
@role_required("coordinator")
def fetch_now():
    try:
        stats = ingest_alerts()
    except Exception as e:  # network / feed format problems
        db.session.rollback()
        raise ApiError(f"Could not fetch the SACHET feed: {e}", 502)
    log("alert", 0, "SACHET feed fetched", note=f"{stats['saved']} new, {stats['duplicates']} duplicates")
    db.session.commit()
    return jsonify(stats)


@bp.post("/<int:alert_id>/create-incident")
@role_required("coordinator")
def alert_create_incident(alert_id):
    alert = _pending_alert(alert_id)
    inc = create_incident(body(), {"title": alert.title[:255],
                                   "base_urgency": SEVERITY_TO_URGENCY.get(alert.severity, "Low")})
    alert.status, alert.incident_id = "verified", inc.id
    db.session.flush()
    db.session.expire(inc, ["alerts"])
    refresh_incident(inc)
    log("alert", alert.id, "Alert verified", note=f"New incident #{inc.id}")
    db.session.commit()
    return jsonify(inc.detail_dict()), 201


@bp.post("/<int:alert_id>/attach")
@role_required("coordinator")
def alert_attach(alert_id):
    alert = _pending_alert(alert_id)
    inc = get_or_404(Incident, as_int(body().get("incident_id"), "incident_id"), "Incident")
    if inc.status != "active":
        raise ApiError("Cannot attach to a resolved incident", 409)
    alert.status, alert.incident_id = "verified", inc.id
    inc.updated_at = utcnow()
    log("alert", alert.id, "Alert verified", note=f"Attached to incident #{inc.id}")
    db.session.commit()
    return jsonify(inc.detail_dict())


@bp.post("/<int:alert_id>/discard")
@role_required("coordinator")
def discard(alert_id):
    alert = _pending_alert(alert_id)
    alert.status = "discarded"
    alert.discard_reason = as_text(body().get("reason"), "reason")
    log("alert", alert.id, "Alert discarded", note=alert.discard_reason)
    db.session.commit()
    return jsonify(alert.to_dict())
