# ReliefNet — AI-Powered Disaster Resource Allocation System

ReliefNet is a full-stack disaster response and resource allocation web application built with **React (Vite)**, **Flask + SQLAlchemy**, and a **scikit-learn Random Forest** urgency classifier. It connects citizens in need, operations coordinators, and field responders through public emergency intake, SACHET (NDMA) alert monitoring, weighted resource allocation, and assignment tracking.

---

## Key Features

### Public Portal (No Login Required)
- **Active Incidents Feed & Details** (`/` and `/incidents/:id`): Displays public active incidents sorted by urgency, nearby relief centres within 30 km, and emergency helplines (`112`).
- **Emergency Request Intake** (`/victim`, `/emergency-request`): Victims submit disaster type, location (with OpenStreetMap Photon address autocomplete + optional GPS coordinates), people affected, injured, trapped, immediate danger, medical need, and required assistance. Validated against `people_affected >= max(injured, trapped)`.
- **Request Tracking** (`/track`): Victims track live progress using their Request ID (`REQ-XXXX`) and contact phone number across 5 stages (`Submitted` → `Verified by coordinator` → `Resources allocated` → `Responders on the way` → `Completed`).

### Coordinator Command Portal (`/coordinator/login`, `/coordinator`)
- **Dashboard Overview**: Live KPIs, interactive Leaflet map of active incidents and resource centres, needs-attention queue, and recent activity feed.
- **SACHET Alerts**: Fetches and deduplicates live alerts from the NDMA SACHET RSS/HTML feed (`alerts_service.py`), flags possible duplicates, and lets coordinators create incidents, attach alerts to existing incidents, or discard with a reason.
- **Emergency Requests Triage**: Displays ML-predicted urgency (`Critical`, `High`, `Medium`) with optional coordinator override (logged with reason), nearby incident suggestions, incident grouping/creation, and rejection.
- **Incidents Management**: Edit baseline details/location (`lat`/`lng`), toggle public visibility, edit or reset rule-based resource needs (`food`, `water`, `medical`, `medicines`, `shelter`, `blankets`, `rescue`, `transport`), detach linked requests/alerts, and resolve incidents (automatically returning `rescue` and `transport` assets to inventory).
- **Weighted Resource Allocation**: Recommends optimal supply allocations across relief centres scored by urgency, haversine distance, and stock availability (`allocation.py`), flags shortfalls, lets coordinators modify/approve/discard lines, and dispatches selected responders.
- **Inventory & Responders**: Manage relief centres, stock levels, low-stock thresholds, and responder accounts (temporary password issuance, activation/deactivation, password reset).
- **Audit History & CSV Export**: Filterable `StatusLog` timeline with CSV download.

### Field Responder Portal (`/responder/login`, `/responder`)
- **Forced First-Login Password Change** (`/change-password`): Responders created with temporary passwords must set a new password before accessing assignments.
- **Assignment Workflow**: Toggle dispatch availability, inspect pickup centres and victim contacts, view interactive Leaflet routes & Google Maps directions, accept or decline (with reason) assignments, and progress status (`Accepted` → `In Progress` → `Completed`).
- **Notifications**: Assignment notifications with unread counters and mark-read actions.

### Standalone Offline Demo Mode
- Setting `VITE_USE_BACKEND=false` runs the frontend purely on `localStorage`-persisted demo data (`disasterStore.js`) with heuristic urgency/demand simulation (`aiClassifier.js`), allowing UI testing without a running Flask/DB server.

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 19, Vite 8, React Router DOM 7, Axios, Leaflet, Lucide React |
| **Backend** | Python 3.13, Flask 3.1, Flask-SQLAlchemy 3.1, SQLAlchemy 2.1, Flask-JWT-Extended 4.7, Flask-CORS |
| **Database** | MySQL / TiDB Cloud (via PyMySQL) or SQLite fallback |
| **ML Module** | scikit-learn 1.9.1 (`RandomForestClassifier`, 300 estimators), pandas, joblib |
| **Testing & Lint** | `oxlint`, Node `node --test`, Python ML validation & Flask `test_client` |

---

## Project Structure

```text
AI-Powered-Disaster-Resource-Allocation-System-/
├── backend/
│   ├── app.py                   # Flask app factory, DB config, JWT error handlers, blueprints
│   ├── models.py                # 12 SQLAlchemy models & domain constants
│   ├── services.py              # ML call wrapper, rule-based needs, batch preloaders, tracking
│   ├── allocation.py            # Requirement rates, haversine distance, weighted greedy allocator
│   ├── alerts_service.py        # SACHET RSS/HTML parser, severity detection, deduplication
│   ├── utils.py                 # Auth decorators, input validators, StatusLog helper
│   ├── extensions.py            # SQLAlchemy db instance
│   ├── requirements.txt         # Pinned Python dependencies
│   ├── README_BACKEND.md        # Backend endpoint & rule summary
│   ├── routes/                  # Modular Flask blueprints (public, auth, dashboard, alerts,
│   │                            # requests_admin, incidents, allocations, inventory,
│   │                            # responders, me, history)
│   └── ml/
│       ├── data/                # Synthetic train/test urgency CSV datasets
│       ├── models/              # Trained random_forest_final.joblib artifact
│       ├── preprocessing.py     # Shared validation & feature capping rules
│       ├── predictor.py         # predict_urgency() inference interface
│       ├── train_model.py       # Training & evaluation script
│       ├── test_predictor.py    # 21 valid/invalid input predictor tests
│       └── validate_model_rules.py # Exhaustive 32-combination R1–R7 check
├── frontend/
│   ├── package.json
│   ├── vite.config.js           # Dev proxy (/api -> http://127.0.0.1:5000)
│   ├── test/                    # Node built-in validation tests
│   └── src/
│       ├── main.jsx & Router.jsx
│       ├── App.jsx              # Public Victim Emergency Request form
│       ├── pages/               # HomePage, TrackRequestPage, IncidentDetailPage,
│       │                        # ChangePasswordPage, CoordinatorDashboard, ResponderDashboard
│       ├── components/          # DashboardLayout, InteractiveMap, NearestResponderPanel,
│       │                        # ProtectedRoute, RoleLoginPage, StatusBadges
│       ├── services/            # apiClient, authService, disasterApi, disasterStore,
│       │                        # requestValidation, aiClassifier
│       └── data/                # Mock accounts, requests, responders, dispatch seed data
├── DEMO_CREDENTIALS.md          # Offline mock mode login accounts
├── ML_HANDOVER.md               # ML model specification & R1–R7 triage rules
└── PENDING_WORK.md              # Implementation & testing checklist
```

---

## Getting Started

### Prerequisites
- **Python 3.13** (recommended to match pinned `backend/requirements.txt` and trained `joblib` artifact)
- **Node.js** (v18+ with built-in `node --test`) & **npm**

### 1. Backend Setup

```bash
cd backend
python3 -m venv ../venv
source ../venv/bin/activate        # Windows: ..\venv\Scripts\activate
pip install -r requirements.txt
```

Configure `backend/.env` as needed:

```env
# Omit DB_URL to use local SQLite (backend/disaster.db)
DB_URL=mysql+pymysql://USER:PASSWORD@HOST:4000/disaster_db
JWT_SECRET_KEY=replace-with-a-strong-random-secret
CORS_ORIGINS=http://localhost:5173
AUTO_FETCH_ALERTS=0
ALERT_FETCH_MINUTES=15
HELPLINES_JSON=[{"name": "Emergency", "number": "112"}]
```

Start the Flask API server (from inside `backend/` so `ml.predictor` resolves correctly):

```bash
cd backend
python app.py
```

The API listens on `http://127.0.0.1:5000` (health check: `GET /api/health`).

### 2. Frontend Setup

```bash
cd frontend
npm install
npm run dev
```

The Vite dev server starts on `http://localhost:5173` and proxies `/api` requests to `http://127.0.0.1:5000` (override with `VITE_API_PROXY_TARGET` or `VITE_API_BASE_URL`).

To run in **standalone offline demo mode** without the backend:

```bash
cd frontend
VITE_USE_BACKEND=false npm run dev
```

See [DEMO_CREDENTIALS.md](DEMO_CREDENTIALS.md) for offline mock credentials (e.g., `coordinator@test.com` / `admin123`, `ravi@test.com` / `responder123`).

---

## Running Tests & Checks

### Frontend (from `frontend/`)
```bash
npm run lint     # oxlint static checks
npm test         # Node built-in test runner (validation tests)
npm run build    # Production Vite build
```

### ML Module (from repository root)
```bash
python -m backend.ml.test_predictor
python -m backend.ml.validate_model_rules
python -m pip check
```

To retrain the Random Forest artifact:
```bash
python -m backend.ml.train_model
```

---

## API Overview

All backend routes are prefixed with `/api`:

- **Public**: `GET /health`, `GET /public/incidents`, `GET /public/incidents/:id`, `GET /public/form-options`, `POST /requests`, `POST /requests/track`
- **Auth**: `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`, `POST /auth/change-password`
- **Coordinator** (`role=coordinator`):
  - `/dashboard/summary`, `/dashboard/map`, `/dashboard/attention`, `/dashboard/recent`
  - `/alerts`, `/alerts/fetch`, `/alerts/:id/create-incident`, `/alerts/:id/attach`, `/alerts/:id/discard`
  - `/requests`, `/requests/:id`, `/requests/:id/urgency`, `/requests/:id/suggested-incidents`, `/requests/:id/create-incident`, `/requests/:id/attach`, `/requests/:id/reject`
  - `/incidents`, `/incidents/:id`, `/incidents/:id/needs`, `/incidents/:id/detach`, `/incidents/:id/resolve`, `/incidents/:id/timeline`
  - `/allocations`, `/allocations/:incidentId`, `/allocations/:incidentId/recommend`, `/allocations/:incidentId/approve`
  - `/centres`, `/inventory/options`, `/inventory`
  - `/responders`, `/responders/:id/deactivate`, `/responders/:id/activate`, `/responders/:id/reset-password`
  - `/history`, `/history/export`
- **Responder** (`role=responder`):
  - `/me/assignments`, `/me/assignments/:id`, `/me/assignments/:id/accept`, `/me/assignments/:id/decline`, `/me/assignments/:id/status`
  - `/me/availability`, `/me/notifications`, `/me/notifications/:id/read`

---

## Additional Documentation

- [backend/README_BACKEND.md](backend/README_BACKEND.md) — Backend architecture, business rules, and endpoint details
- [ML_HANDOVER.md](ML_HANDOVER.md) — Random Forest urgency model features, R1–R7 classification rules, and error handling
- [DEMO_CREDENTIALS.md](DEMO_CREDENTIALS.md) — Mock demo accounts for offline frontend mode
- [PENDING_WORK.md](PENDING_WORK.md) — Completed fixes and remaining browser QA checklist
