# Pending Work Checklist

Implementation checklist updated after completing the offline/frontend work. The connected-database browser run remains blocked on access to the configured cloud TiDB instance.

---

## 1. Urgent Fixes (Things That Break Right Now)

- [x] **Wrong current password logs users out (`ChangePasswordPage`)**
  - **What happens:** If a coordinator or responder types the wrong current password while changing their password, the backend returns `401`, and the frontend clears their login session and kicks them back to `/login` instead of showing an error message on the page.
  - **Where:** `frontend/src/services/apiClient.js`, `frontend/src/pages/ChangePasswordPage.jsx`
  - **Note:** A fix for this already exists in the unused file `frontend/src/api/client.js`, but not in the active `apiClient.js`.

- [x] **Responder status buttons fail (`ResponderDashboard`)**
  - **What happens:**
    - When a job is **Accepted**, the screen shows a `"Set Completed"` button, which fails (`409`) because the backend requires going through **In Progress** first (`Accepted -> In Progress -> Completed`).
    - When a job is **In Progress**, it shows a `"Set Accepted"` button, which fails immediately because going backwards is not allowed.
  - **Where:** `frontend/src/pages/ResponderDashboard.jsx`, `frontend/src/services/disasterApi.js`

- [x] **Map can crash if GPS coordinates are missing (`InteractiveMap` & `ResponderDashboard`)**
  - **What happens:** If an incident or responder does not have latitude/longitude (`null`), drawing a route line crashes Leaflet instead of hiding the route safely.
  - **Where:** `frontend/src/components/InteractiveMap.jsx`, `frontend/src/pages/ResponderDashboard.jsx`

- [x] **Demo responder logins don't work in offline/mock mode (`RoleLoginPage` vs `mockAccounts`)**
  - **What happens:** The login screen's quick-fill buttons use `ravi@test.com` / `meena@test.com`, while offline mock data uses `responder1@test.com` / `responder2@test.com`. Also, mock login doesn't set `responder_id`, so the Responder Dashboard shows zero assignments in mock mode.
  - **Where:** `frontend/src/components/RoleLoginPage.jsx`, `frontend/src/data/mockAccounts.js`, `frontend/src/services/authService.js`, `frontend/src/pages/ResponderDashboard.jsx`

---

## 2. Coordinator Dashboard Fixes & Missing Controls

- [x] **Let coordinators switch between incidents in the Allocations tab**
  - **What happens:** Clicking **Allocations** in the sidebar only shows one incident (`resourceAllocations[0]` or the last clicked one). There is no list or dropdown to pick a different incident.
  - **Also fix:** Disable the **Modify** button when there is no pending proposal, and use a unique `line.id` as the React table key instead of `line.item`.
  - **Where:** `frontend/src/pages/CoordinatorDashboard.jsx`

- [x] **Allow editing an incident's location (`lat`/`lng`) and details**
  - **What happens:** If a victim types an address manually without picking a map suggestion, the incident has no `lat`/`lng`, and trying to allocate resources fails with `"Set the incident location (lat/lng) before allocating"`. Right now, there is no form in `CoordinatorDashboard` to set those coordinates.
  - **Where:** `frontend/src/pages/CoordinatorDashboard.jsx`

- [x] **Stop wiping out other resource needs when saving "Estimated needs"**
  - **What happens:** The editable needs box only shows 4 items (`food`, `water`, `medical`, `rescue`). Saving it overwrites `medicines`, `shelter`, `blankets`, and `transport` on the backend.
  - **Where:** `frontend/src/pages/CoordinatorDashboard.jsx`, `frontend/src/services/disasterApi.js`

- [x] **Handle already-allocated incidents when clicking "Assign Nearest Responder" / "Get allocation recommendation"**
  - **What happens:** Clicking these buttons on an incident that is already fully allocated throws a `409` error toast instead of simply opening its Allocation view.
  - **Where:** `frontend/src/pages/CoordinatorDashboard.jsx`

- [x] **Show error messages when Incident actions fail**
  - **What happens:** Clicking **Mark resolved** (when responders are still active), **Detach**, or **Show on public page** has no `try/catch`, so backend errors fail silently.
  - **Where:** `frontend/src/pages/CoordinatorDashboard.jsx`

- [x] **Fix Alerts "Attach to incident" and popup prompts**
  - **What happens:** Clicking **Attach to incident** automatically attaches the alert to `incidents[0]` without letting the coordinator choose which incident (and crashes with `409` if `incidents[0]` is already resolved). Creating an incident from an alert also uses 4 browser `window.prompt()` popups instead of a proper form modal.
  - **Where:** `frontend/src/pages/CoordinatorDashboard.jsx`, `frontend/src/services/disasterApi.js`

- [x] **Fix Responder table & Edit Responder modal**
  - **What happens:**
    - Table shows blank `" km · ETA  min"` in backend mode (missing values).
    - Responders who are `"On assignment"` show a `"Verified"` badge instead of `"On assignment"`.
    - Edit modal opens deactivated responders showing `"Available"`, and picking `"On assignment"` actually marks them **Unavailable**.
    - Missing **Reset Password** button for responders (available in the unused `CoordinatorResponders.jsx` page, missing here).
  - **Where:** `frontend/src/pages/CoordinatorDashboard.jsx`, `frontend/src/services/disasterApi.js`

- [x] **Don't flash fake mock data on load & fix minor Coordinator tab issues**
  - **What happens:**
    - `CoordinatorDashboard` and `ResponderDashboard` load fake mock data initially before the real backend responds.
    - **Requests tab:** `"Approve"` and `"Create new incident"` do the same thing; `"Attach"` buttons on already-grouped requests stay clickable (`409`); clicking any request re-fetches 12+ API calls; `"Completed"` KPI stays `0` in backend mode.
    - **Add Centre modal:** Relies only on external Photon geocoding with no manual `lat`/`lng` fallback if geocoding fails.
    - **History tab:** Missing entity filters (`incident`, `responder`, `centre`, `inventory`, `user`) and hides dates (only shows time).
    - **Notifications tab:** Empty in backend mode (backend only stores responder notifications) with no empty-state text.
  - **Where:** `frontend/src/pages/CoordinatorDashboard.jsx`, `frontend/src/services/disasterApi.js`

---

## 3. Victim, Public & Auth Page Fixes

- [x] **Victim request validation mismatch (`peopleAffected >= 1`)**
  - **What happens:** The form lets you submit `0` people affected, but the backend rejects anything less than `1`.
  - **Where:** `frontend/src/App.jsx`

- [x] **Make the Emergency Report form easier to open and work if options fail**
  - **What happens:** Opening `/victim` hides the form behind a `"File an Emergency Report"` button; also, if `/api/public/form-options` fails to load on page open, there are no default options or retry button so Submit stays disabled.
  - **Where:** `frontend/src/App.jsx`

- [x] **Track Request page fixes (`TrackRequestPage`)**
  - **What happens:** Input placeholder mentions `INC-...` even though only `REQ-...` codes work; when a request isn't found in offline/mock mode, no error message appears; rejected/backend responses leave a trailing `•` when `location` is empty.
  - **Where:** `frontend/src/pages/TrackRequestPage.jsx`

- [x] **Fix CSS & React warnings on Login / Change Password / Victim forms**
  - **What happens:**
    - `ChangePasswordPage` navigates during render instead of inside `useEffect` / `<Navigate>`.
    - `ChangePasswordPage` inputs and `Contact Name` / `Contact Phone` in `App.jsx` have big left padding (`40px`–`42px`) meant for icons that aren't rendered there.
    - `App.css` globally overrides `.btn`, `.card-header`, and `.form-control` styles from `index.css`.
    - `IncidentDetailPage` shows an empty card when there are no relief centres within 30 km.
  - **Where:** `frontend/src/pages/ChangePasswordPage.jsx`, `frontend/src/App.jsx`, `frontend/src/App.css`, `frontend/src/pages/IncidentDetailPage.jsx`

- [x] **Fix minor Responder page UX & mock bugs**
  - **What happens:**
    - Backend assignment cards display `"null km from your base · ETA null min"` (`distanceKm` / `etaMinutes` are `null`).
    - Clicking `"Decline"` fails unless text is typed in `"Note (optional)"` (the reason is actually required).
    - `"Mark Read"` / `"Mark All Read"` notification buttons have no `try/catch`, and empty notifications show a blank card.
    - Mission stepper CSS has 4 columns for 3 steps (`Accepted`, `In Progress`, `Completed`).
  - **Where:** `frontend/src/pages/ResponderDashboard.jsx`, `frontend/src/styles/dashboards.css`

- [x] **Offline/mock mode bugs (`disasterStore`)**
  - **What happens:** Editing inventory stock in mock mode fails (`updateInventoryItemInStore` expects `itemId`, UI passes `id`), and `HomePage` / `IncidentDetailPage` / `App.jsx` fail when `VITE_USE_BACKEND=false` because they ignore that flag.
  - **Where:** `frontend/src/services/disasterStore.js`, `frontend/src/services/disasterApi.js`

---

## 4. Cleanup Pending (Duplicate Files & Git State)

- [x] **Decide on ONE frontend structure and remove the duplicate files**
  - Kept `main.jsx` → `Router.jsx` as the active app and removed the unused nested-page implementation and duplicate client/context/layout/format files from the working tree.

- [x] **Clean up stray / backup files and review uncommitted edits**
  - Removed the duplicate lockfile and `VictimIntakeBridge` storage monkey-patch; no `backend/disaster.db.bak` is present.
  - Reviewed the existing backend/auth, ML test, and active frontend edits; kept all pre-existing work uncommitted and intact.

---

## 5. Testing Still Pending

- [ ] **Real browser click-through testing (with network + database connected)**
  - Run both Flask backend (`python app.py`) and Vite frontend (`npm run dev`) in a real browser and test:
    1. Victim submits request (with Photon address suggestion AND with manual address) -> tracks with `REQ-XXXX` + phone.
    2. Coordinator logs in -> fetches SACHET alerts -> verifies/groups request -> creates/edits incident -> recommends & approves allocation -> edits inventory & responders -> checks History & CSV export.
    3. Responder logs in -> changes temporary password -> toggles availability -> accepts assignment -> updates `In Progress` -> `Completed`.
  - Offline browser smoke tests completed for victim intake, mock responder login/progression, coordinator incident editing, allocation selection, and alert attachment. **Connected-database run remains blocked:** `backend/.env` points to cloud TiDB (`tidbcloud.com`), which needs authorized network/database access.
- [x] **Gracefully recover from API timeouts**
  - Backend operational-state sync now falls back to local demo state when the Flask API or cloud database is unavailable, and timeout errors identify the server response delay.
- [x] **Add automated frontend tests** (focused request-validation tests use Node's built-in test runner).
