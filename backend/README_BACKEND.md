# Backend – AI-Powered Disaster Resource Allocation System

Flask + SQLAlchemy (MySQL or SQLite) + JWT + scikit-learn urgency model.

## Run it

```bash
cd backend
python -m venv venv && venv\Scripts\activate      # Windows  (Linux/macOS: source venv/bin/activate)
pip install -r requirements.txt
python app.py                    # http://localhost:5000/api/health
```

Demo logins: `coordinator@test.com / admin123`; responders `ravi@test.com`, `meena@test.com`,
`suresh@test.com`, `anita@test.com` with password `responder123`.

## Files

| File | Purpose |
|---|---|
| `app.py` | App setup, blueprint registration, error handling |
| `models.py` | All 11 tables (one file, matches the ER diagram + agreed changes) |
| `services.py` | Shared rules: ML call, needs estimate, incident urgency, tracking status, suggestions |
| `utils.py` | Role checks, input validation, status-log helper |
| `allocation.py` | Weighted greedy allocator (unchanged) |
| `alerts_service.py` | SACHET fetch, validation, de-duplication (+ possible-duplicate flag, optional auto-fetch) |
| `ml/` | Urgency model (unchanged) |
| `routes/` | One file per page area (see below) |
| `seed.py` | Demo data; `--reset` rebuilds the database |
| `test_backend.py` | 119 end-to-end checks |

## Key rules

- Victims submit and track **without login** (`/api/requests`, `/api/requests/track` with Request ID + phone, max 5 requests per phone per hour).
- No public registration. Coordinators come from `seed.py`; coordinators create responder accounts (temporary password, must be changed at first login).
- Every request gets an ML urgency (Critical/High/Medium). If the model fails, the request is still saved and marked `manual_review`.
- Coordinators group requests and SACHET alerts into **incidents**. Incident urgency = highest of its requests unless overridden. Needs are estimated by rules and can be edited.
- Allocation is **per incident**: recommend → modify → approve. Stock is deducted only on approval. Rescue teams and vehicles return to stock when the incident is resolved.
- Every action is written to `status_log` (History page and incident timeline).
- Public endpoints never return names, phone numbers or exact request locations.

## Endpoints (all under /api)

Public: `GET /public/incidents`, `GET /public/incidents/:id`, `GET /public/form-options`, `POST /requests`, `POST /requests/track`, `GET /health`

Auth: `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`, `POST /auth/change-password`

Coordinator:
- Dashboard: `GET /dashboard/summary`, `/dashboard/map`, `/dashboard/attention`, `/dashboard/recent`
- Alerts: `GET /alerts?status=`, `GET /alerts/:id`, `POST /alerts/fetch`, `POST /alerts/:id/create-incident`, `/attach`, `/discard`
- Requests: `GET /requests?status=pending|grouped|rejected|all&sort=&type=`, `GET /requests/:id`, `PATCH /requests/:id/urgency`, `GET /requests/:id/suggested-incidents`, `POST /requests/:id/create-incident`, `/attach`, `/reject`
- Incidents: `GET /incidents?status=`, `GET /incidents/:id`, `PATCH /incidents/:id`, `PUT /incidents/:id/needs`, `POST /incidents/:id/detach`, `/resolve`, `GET /incidents/:id/timeline`
- Allocations: `GET /allocations?status=`, `GET /allocations/:incidentId`, `POST /allocations/:incidentId/recommend`, `PUT /allocations/:incidentId`, `POST /allocations/:incidentId/approve`, `DELETE /allocations/:incidentId`
- Inventory: `GET|POST /centres`, `PATCH /centres/:id`, `GET /inventory/options`, `GET|POST /inventory`, `PATCH|DELETE /inventory/:id`
- Responders: `GET|POST /responders`, `GET|PATCH /responders/:id`, `POST /responders/:id/deactivate`, `/activate`, `/reset-password`
- History: `GET /history?from=&to=&type=&actor=&q=`, `GET /history/export`

Responder: `GET /me/assignments?status=new|active|completed`, `GET /me/assignments/:id`, `POST /me/assignments/:id/accept`, `/decline`, `PATCH /me/assignments/:id/status`, `PATCH /me/availability`, `GET /me/notifications`, `POST /me/notifications/:id/read`

All errors come back as `{"error": "message"}` with a matching status code.
