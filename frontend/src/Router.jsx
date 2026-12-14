import { useEffect } from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom'
import { ArrowLeft, Search, ShieldAlert } from 'lucide-react'
import App from './App.jsx'
import ProtectedRoute from './components/ProtectedRoute.jsx'
import RoleLoginPage from './components/RoleLoginPage.jsx'
import CoordinatorDashboard from './pages/CoordinatorDashboard.jsx'
import ChangePasswordPage from './pages/ChangePasswordPage.jsx'
import HomePage from './pages/HomePage.jsx'
import IncidentDetailPage from './pages/IncidentDetailPage.jsx'
import ResponderDashboard from './pages/ResponderDashboard.jsx'
import TrackRequestPage from './pages/TrackRequestPage.jsx'
import { ingestVictimLocalReports, loadOpsState } from './services/disasterStore.js'
import './styles/dashboards.css'

/**
 * Wraps the existing Victim Emergency Request page (`App.jsx`) without modifying it,
 * while syncing submitted victim reports into the shared operational state.
 */
function VictimIntakeBridge() {
  useEffect(() => {
    ingestVictimLocalReports(loadOpsState())

    const originalSetItem = window.localStorage.setItem.bind(window.localStorage)
    window.localStorage.setItem = function patchedSetItem(key, value) {
      originalSetItem(key, value)
      if (key === 'emergency_incident_reports') {
        ingestVictimLocalReports(loadOpsState())
      }
    }

    return () => {
      window.localStorage.setItem = originalSetItem
    }
  }, [])

  return (
    <div className="victim-bridge-wrap">
      <div className="victim-portal-bar">
        <div className="victim-portal-bar-inner">
          <Link to="/" className="victim-back-link">
            <ArrowLeft size={15} />
            Back to ReliefNet Home
          </Link>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <Link to="/track" className="victim-back-link">
              <Search size={14} />
              Track Existing Request
            </Link>
            <span className="victim-portal-tag">
              <ShieldAlert size={14} />
              Public Victim Emergency Intake
            </span>
          </div>
        </div>
      </div>
      <App />
    </div>
  )
}

export default function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/victim" element={<VictimIntakeBridge />} />
        <Route path="/emergency-request" element={<VictimIntakeBridge />} />
        <Route path="/track" element={<TrackRequestPage />} />
        <Route path="/incidents/:id" element={<IncidentDetailPage />} />
        <Route path="/change-password" element={<ChangePasswordPage />} />

        <Route path="/login" element={<RoleLoginPage role="staff" />} />
        <Route path="/coordinator/login" element={<RoleLoginPage role="coordinator" />} />
        <Route
          path="/coordinator"
          element={
            <ProtectedRoute requiredRole="coordinator">
              {(session) => <CoordinatorDashboard session={session} />}
            </ProtectedRoute>
          }
        />
        <Route
          path="/coordinator/dashboard"
          element={
            <ProtectedRoute requiredRole="coordinator">
              {(session) => <CoordinatorDashboard session={session} />}
            </ProtectedRoute>
          }
        />

        <Route path="/responder/login" element={<RoleLoginPage role="responder" />} />
        <Route
          path="/responder"
          element={
            <ProtectedRoute requiredRole="responder">
              {(session) => <ResponderDashboard session={session} />}
            </ProtectedRoute>
          }
        />
        <Route
          path="/responder/dashboard"
          element={
            <ProtectedRoute requiredRole="responder">
              {(session) => <ResponderDashboard session={session} />}
            </ProtectedRoute>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
