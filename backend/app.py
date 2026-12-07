import os
from flask import Flask, jsonify
from flask_cors import CORS
from flask_jwt_extended import JWTManager
from dotenv import load_dotenv
from extensions import db

load_dotenv()

basedir = os.path.abspath(os.path.dirname(__file__))

app = Flask(__name__)
CORS(app)
app.config["SQLALCHEMY_DATABASE_URI"] = os.getenv(
    "DB_URL", "sqlite:///" + os.path.join(basedir, "disaster.db")
)
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
app.config["JWT_SECRET_KEY"] = os.getenv(
    "JWT_SECRET_KEY", "dev-secret-change-me-in-production-32b"
)
db.init_app(app)
JWTManager(app)

import db_models          # noqa: E402
import resource_models    # noqa: E402  (registers Member 4 tables)
from auth import auth_bp                      # noqa: E402
from requests_api import req_bp               # noqa: E402
from resourcealert_api import resourcealert_bp  # noqa: E402

app.register_blueprint(auth_bp)
app.register_blueprint(req_bp)
app.register_blueprint(resourcealert_bp)

with app.app_context():
    db.create_all()


@app.errorhandler(404)
def not_found(_):
    return jsonify(error="Not found"), 404


@app.errorhandler(405)
def method_not_allowed(_):
    return jsonify(error="Method not allowed"), 405


@app.route("/api/health")
def health():
    db.session.execute(db.text("SELECT 1"))
    return jsonify(status="ok", db="connected")


@app.route("/")
def home():
    return jsonify(
        message="Disaster Resource Allocation API is running",
        try_these=["/api/health", "/api/alerts", "/api/inventory",
                   "/api/allocations", "/api/shortages", "/api/responders"],
    )


if __name__ == "__main__":
    app.run(debug=True, port=5000)