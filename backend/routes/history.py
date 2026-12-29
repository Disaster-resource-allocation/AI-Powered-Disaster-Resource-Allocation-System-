"""History page: read-only decision log with filters and CSV export."""
import csv
import io
import re
from datetime import datetime, timedelta

from flask import Blueprint, Response, jsonify, request
from sqlalchemy.orm import joinedload

from extensions import db
from models import EmergencyRequest, StatusLog, User
from utils import ApiError, as_int, role_required

bp = Blueprint("history", __name__, url_prefix="/api/history")


def _query():
    q = StatusLog.query.options(joinedload(StatusLog.actor))
    a = request.args
    try:
        if a.get("from"):
            q = q.filter(StatusLog.created_at >= datetime.fromisoformat(a["from"]))
        if a.get("to"):
            q = q.filter(StatusLog.created_at < datetime.fromisoformat(a["to"]) + timedelta(days=1))
    except ValueError:
        raise ApiError("Dates must look like 2026-12-10")
    if a.get("type"):
        q = q.filter(StatusLog.entity_type == a["type"])
    if a.get("actor"):
        q = q.filter(StatusLog.actor_id == as_int(a["actor"], "actor"))
    if a.get("q"):
        text = a["q"].strip()
        req_id = EmergencyRequest.id_from_code(text) if text.upper().startswith("REQ-") else None
        number = re.search(r"\d+", text)
        if req_id:
            q = q.filter(StatusLog.entity_type == "request", StatusLog.entity_id == req_id)
        elif number and re.fullmatch(r"(?i)(incident|alert|assignment)?\s*#?\s*\d+", text):
            q = q.filter(StatusLog.entity_id == int(number.group()))
        else:
            like = f"%{text}%"
            q = q.filter(db.or_(StatusLog.action.ilike(like), StatusLog.note.ilike(like)))
    return q.order_by(StatusLog.created_at.desc(), StatusLog.id.desc())


@bp.get("")
@role_required("coordinator")
def history():
    limit = min(as_int(request.args.get("limit"), "limit", minimum=1, default=50), 500)
    offset = as_int(request.args.get("offset"), "offset", default=0)
    q = _query()
    return jsonify(total=q.count(), rows=[r.to_dict() for r in q.offset(offset).limit(limit).all()],
                   actors=[{"id": u.id, "name": u.name, "role": u.role}
                           for u in User.query.order_by(User.name).all()])


@bp.get("/export")
@role_required("coordinator")
def export_csv():
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["time_utc", "who", "item_type", "item_id", "action", "note"])
    for r in _query().all():
        d = r.to_dict()
        w.writerow([d["created_at"], d["actor"], d["entity_type"], d["entity_id"], d["action"], d["note"] or ""])
    return Response(out.getvalue(), mimetype="text/csv",
                    headers={"Content-Disposition": "attachment; filename=history.csv"})
