
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import {
  getAuthSession,
  verifySessionWithBackend,
} from '../services/authService.js'

export default function ProtectedRoute({ requiredRole, children }) {
  const navigate = useNavigate()
  const [session, setSession] = useState(() => getAuthSession())
  const [checking, setChecking] = useState(true)
  const [verificationError, setVerificationError] = useState('')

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

      let verified
      try {
        verified = await verifySessionWithBackend(current)
      } catch (err) {
        if (active) {
          setVerificationError(err.message || 'Unable to verify your session.')
          setChecking(false)
        }
        return
      }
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
      if (verified.user.must_change_password) {
        navigate('/change-password', { replace: true })
        return
      }
      if (verified.user.role !== requiredRole) {
        navigate(
          verified.user.role === 'coordinator' ? '/coordinator' : '/responder',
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

  if (verificationError) {
    return (
      <main className="auth-shell">
        <div className="auth-card" role="alert">
          <div className="auth-body">
            <p className="auth-error-banner">{verificationError}</p>
            <button
              type="button"
              className="dash-btn dash-btn--primary"
              onClick={() => navigate('/login', { replace: true })}
            >
              Return to login
            </button>
          </div>
        </div>
      </main>
    )
  }

  if (!session) {
    return null
  }

  return typeof children === 'function' ? children(session) : children
}
