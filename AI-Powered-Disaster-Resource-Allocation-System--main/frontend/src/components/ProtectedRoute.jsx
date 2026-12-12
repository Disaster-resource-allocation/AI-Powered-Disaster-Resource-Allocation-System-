import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Loader2, LogOut, ShieldAlert } from 'lucide-react'
import {
  clearAuthSession,
  getAuthSession,
  verifySessionWithBackend,
} from '../services/authService.js'

export default function ProtectedRoute({ requiredRole, children }) {
  const navigate = useNavigate()
  const [session, setSession] = useState(() => getAuthSession())
  const [checking, setChecking] = useState(true)

  useEffect(() => {
    let active = true
    const check = async () => {
      const current = getAuthSession()
      if (!current) {
        if (active) {
          setSession(null)
          setChecking(false)
          navigate(
            requiredRole === 'coordinator' ? '/coordinator/login' : '/responder/login',
            { replace: true }
          )
        }
        return
      }

      const verified = await verifySessionWithBackend(current)
      if (!active) return
      if (!verified) {
        setSession(null)
        setChecking(false)
        navigate(
          requiredRole === 'coordinator' ? '/coordinator/login' : '/responder/login',
          { replace: true }
        )
        return
      }
      setSession(verified)
      setChecking(false)
    }

    check()
    return () => {
      active = false
    }
  }, [navigate, requiredRole])

  if (checking) {
    return (
      <main className="auth-shell">
        <div className="auth-card" style={{ padding: 32, textAlign: 'center' }}>
          <Loader2 size={24} className="spin-icon" style={{ marginBottom: 10 }} />
          <p style={{ margin: 0, color: 'var(--slate-600)', fontWeight: 600 }}>
            Verifying role authorization...
          </p>
        </div>
      </main>
    )
  }

  if (!session) {
    return null
  }

  if (session.user.role !== requiredRole) {
    const ownDashboard =
      session.user.role === 'coordinator'
        ? '/coordinator/dashboard'
        : session.user.role === 'responder'
          ? '/responder/dashboard'
          : '/'

    return (
      <main className="auth-shell">
        <div className="auth-card">
          <div className="auth-accent auth-accent--responder" />
          <div className="auth-body">
            <div className="auth-brand-row">
              <span className="auth-role-icon auth-role-icon--responder">
                <ShieldAlert size={24} />
              </span>
              <div>
                <p className="auth-kicker">403 — Role Access Restricted</p>
                <h1 className="auth-title">Unauthorized Dashboard</h1>
              </div>
            </div>
            <p className="auth-subtitle">
              You are currently signed in as <strong>{session.user.name}</strong> (role:{' '}
              <strong>{session.user.role}</strong>). Access to the{' '}
              <strong>{requiredRole}</strong> dashboard is prohibited.
            </p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="dash-btn dash-btn--primary"
                onClick={() => navigate(ownDashboard)}
              >
                Return to My Dashboard
              </button>
              <button
                type="button"
                className="dash-btn"
                onClick={() => {
                  clearAuthSession()
                  navigate(
                    requiredRole === 'coordinator'
                      ? '/coordinator/login'
                      : '/responder/login'
                  )
                }}
              >
                <LogOut size={15} />
                Sign Out &amp; Switch Account
              </button>
            </div>
          </div>
        </div>
      </main>
    )
  }

  return typeof children === 'function' ? children(session) : children
}
