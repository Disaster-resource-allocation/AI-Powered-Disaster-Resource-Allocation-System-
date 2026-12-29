"""Flask entry point. Run from the backend/ folder:  python app.py"""
import logging
import os
from datetime import timedelta

from dotenv import load_dotenv
from flask import Flask, jsonify
from flask_cors import CORS
from flask_jwt_extended import JWTManager

from extensions import db
from utils import ApiError

load_dotenv()
logging.basicConfig(level=logging.INFO)

basedir = os.path.abspath(os.path.dirname(__file__))
DEV_SECRET = "dev-secret-change-me-in-production-32b"

app = Flask(__name__)
db_uri = os.getenv("DB_URL", "sqlite:///" + os.path.join(basedir, "disaster.db"))
app.config["SQLALCHEMY_DATABASE_URI"] = db_uri
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
engine_options = {"pool_pre_ping": True}  # survives MySQL idle timeouts
if not db_uri.startswith("sqlite"):
    engine_options.update({"pool_size": 15, "max_overflow": 20, "pool_recycle": 300})
app.config["SQLALCHEMY_ENGINE_OPTIONS"] = engine_options
app.config["JWT_SECRET_KEY"] = os.getenv("JWT_SECRET_KEY", DEV_SECRET)
app.config["JWT_ACCESS_TOKEN_EXPIRES"] = timedelta(hours=12)
app.json.sort_keys = False

if app.config["JWT_SECRET_KEY"] == DEV_SECRET:
    app.logger.warning("Using the development JWT secret. Set JWT_SECRET_KEY in .env before deploying.")

CORS(app, resources={r"/api/*": {"origins": os.getenv("CORS_ORIGINS", "*").split(",")}})
db.init_app(app)
jwt = JWTManager(app)

import models  # noqa: E402,F401  (registers all tables)
from routes import (alerts, allocations, auth, dashboard, history, incidents,  # noqa: E402
                    inventory, me, public, requests_admin, responders)

for module in (auth, public, dashboard, alerts, requests_admin, incidents, allocations,
               inventory, responders, me, history):
    app.register_blueprint(module.bp)

with app.app_context():
    db.create_all()


# ---------------- consistent {"error": "..."} responses ----------------
@app.errorhandler(ApiError)
def api_error(e):
    db.session.rollback()
    return jsonify(error=e.msg), e.code


@jwt.unauthorized_loader
def missing_token(_reason):
    return jsonify(error="Login required"), 401


@jwt.invalid_token_loader
def bad_token(_reason):
    return jsonify(error="Invalid login token"), 401


@jwt.expired_token_loader
def expired_token(_header, _payload):
    return jsonify(error="Session expired, please log in again"), 401


@app.errorhandler(404)
def not_found(_):
    return jsonify(error="Not found"), 404


@app.errorhandler(405)
def method_not_allowed(_):
    return jsonify(error="Method not allowed"), 405


@app.errorhandler(500)
def server_error(_):
    db.session.rollback()
    return jsonify(error="Internal server error"), 500


@app.get("/api/health")
def health():
    from ml.predictor import model
    db.session.execute(db.text("SELECT 1"))
    return jsonify(status="ok", db="connected", ml_model="loaded" if model is not None else "unavailable")


@app.get("/")
def home():
    return jsonify(message="Disaster Resource Allocation API is running", health="/api/health")


# Optional background SACHET refresh. With the debug reloader, only start it in the child process.
_reloader_child = os.environ.get("WERKZEUG_RUN_MAIN") == "true"
if os.getenv("AUTO_FETCH_ALERTS") == "1" and (_reloader_child or os.getenv("FLASK_DEBUG") == "0"):
    from alerts_service import auto_fetch_loop
    auto_fetch_loop(app, int(os.getenv("ALERT_FETCH_MINUTES", "15")))


if __name__ == "__main__":
    app.run(debug=os.getenv("FLASK_DEBUG", "1") == "1", port=int(os.getenv("PORT", "5000")))
