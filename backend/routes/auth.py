"""Login for coordinators and responders. There is no public registration:
coordinators are created with seed.py, responders by a coordinator."""
from flask import Blueprint, jsonify
from flask_jwt_extended import create_access_token, jwt_required
from werkzeug.security import check_password_hash, generate_password_hash

from extensions import db
from models import Responder, User
from utils import ApiError, as_text, body, current_user, log

bp = Blueprint("auth", __name__, url_prefix="/api/auth")


@bp.post("/login")
def login():
    data = body()
    email = as_text(data.get("email"), "email").lower()
    password = data.get("password") or ""
    user = User.query.filter(db.func.lower(User.email) == email).first()
    if not user or not check_password_hash(user.password_hash, password):
        raise ApiError("Invalid email or password", 401)
    if not user.is_active:
        raise ApiError("This account has been deactivated", 403)
    token = create_access_token(identity=str(user.id), additional_claims={"role": user.role})
    user_data = user.to_dict()
    if user.role == "responder":
        r = Responder.query.filter_by(user_id=user.id).first()
        user_data["responder_id"] = r.id if r else None
    return jsonify(token=token, user=user_data)


@bp.post("/logout")
@jwt_required()
def logout():
    # JWTs are stateless: the frontend just deletes its token.
    return jsonify(message="Logged out")


@bp.get("/me")
@jwt_required()
def me():
    user = current_user()
    if user is None:
        raise ApiError("User not found", 404)
    data = user.to_dict()
    if user.role == "responder":
        r = Responder.query.filter_by(user_id=user.id).first()
        data["responder_id"] = r.id if r else None
    return jsonify(data)


@bp.post("/change-password")
@jwt_required()
def change_password():
    user = current_user()
    data = body()
    if not check_password_hash(user.password_hash, data.get("current_password") or ""):
        raise ApiError("Current password is incorrect", 401)
    new = data.get("new_password") or ""
    if len(new) < 8:
        raise ApiError("New password must be at least 8 characters")
    user.password_hash = generate_password_hash(new)
    user.must_change_password = False
    log("user", user.id, "Password changed")
    db.session.commit()
    return jsonify(message="Password changed")
