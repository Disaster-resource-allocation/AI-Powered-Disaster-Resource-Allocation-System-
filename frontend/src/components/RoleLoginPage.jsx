import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  ShieldCheck,
  Siren,
  User,
} from 'lucide-react'
import { getAuthSession, loginWithRole } from '../services/authService.js'

export default function RoleLoginPage({ role = 'coordinator' }) {
  const navigate = useNavigate()
  const isStaff = role === 'staff'
  const isCoordinator = role === 'coordinator'

  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [fieldErrors, setFieldErrors] = useState({})
  const [authError, setAuthError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    const existing = getAuthSession()
    if (!existing?.token || !existing?.user?.role) return
    if (existing.user.must_change_password) {
      navigate('/change-password', { replace: true })
      return
    }
    if (isStaff || existing.user.role === role) {
      navigate(
        existing.user.role === 'coordinator'
          ? '/coordinator/dashboard'
          : '/responder/dashboard',
        { replace: true }
      )
    }
  }, [isStaff, navigate, role])

  const validate = () => {
    const next = {}
    const cleanId = identifier.trim()
    if (!cleanId) {
      next.identifier = 'Please enter your email or ID.'
    } else if (cleanId.includes('@') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanId)) {
      next.identifier = 'Please enter a valid email address.'
    }

    if (!password) {
      next.password = 'Please enter your password.'
    } else if (password.length < 4) {
      next.password = 'Password must be at least 4 characters.'
    }
    return next
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setAuthError('')

    const errors = validate()
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      return
    }
    setFieldErrors({})
    setIsSubmitting(true)

    try {
      const session = await loginWithRole({
        identifier: identifier.trim(),
        password,
        expectedRole: role,
      })
      if (session.user.must_change_password) {
        navigate('/change-password', { replace: true })
      } else {
        navigate(
          session.user.role === 'coordinator'
            ? '/coordinator/dashboard'
            : '/responder/dashboard',
          { replace: true }
        )
      }
    } catch (err) {
      setAuthError(err.message || 'Invalid login credentials.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const fillDemoCredentials = (demoId, demoPw) => {
    setIdentifier(demoId)
    setPassword(demoPw)
    setFieldErrors({})
    setAuthError('')
  }

  const headingTitle = isStaff
    ? 'Staff login'
    : isCoordinator
      ? 'Coordinator Login'
      : 'Responder Login'

  return (
    <main className="auth-shell">
      <div className="auth-top-nav">
        <Link to="/" className="auth-back-pill">
          <ArrowLeft size={15} />
          Back to ReliefNet Home
        </Link>
      </div>

      <div className="auth-card">
        <div
          className={`auth-accent ${
            isCoordinator || isStaff ? 'auth-accent--coordinator' : 'auth-accent--responder'
          }`}
        />

        <div className="auth-body">
          <div className="auth-brand-row">
            <span
              className={`auth-role-icon ${
                isCoordinator || isStaff
                  ? 'auth-role-icon--coordinator'
                  : 'auth-role-icon--responder'
              }`}
              aria-hidden="true"
            >
              {isCoordinator || isStaff ? <ShieldCheck size={24} /> : <Siren size={24} />}
            </span>
            <div>
              <p className="auth-kicker">ReliefNet Operations</p>
              <h1 className="auth-title">{headingTitle}</h1>
            </div>
          </div>

          <p className="auth-subtitle">
            {isStaff
              ? 'For coordinators and responders. Need help? You do not have to log in.'
              : isCoordinator
                ? 'Sign in with authorized coordinator credentials to verify requests, manage incidents, and allocate resources.'
                : 'Sign in with your responder ID or email to view assignments, update availability, and complete rescues.'}
          </p>

          {authError && (
            <div className="auth-error-banner" role="alert">
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{authError}</span>
            </div>
          )}

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            <div className="auth-field">
              <label htmlFor="login-identifier" className="auth-label">
                {isCoordinator ? 'Email or Username' : isStaff ? 'Email or Responder ID' : 'Responder Email or ID'}
              </label>
              <div className="auth-input-wrap">
                <span className="auth-input-icon" aria-hidden="true">
                  <User size={17} />
                </span>
                <input
                  id="login-identifier"
                  type="text"
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value)
                    if (fieldErrors.identifier) {
                      setFieldErrors((prev) => ({ ...prev, identifier: '' }))
                    }
                  }}
                  placeholder={
                    isCoordinator
                      ? 'coordinator@test.com'
                      : 'ravi@test.com'
                  }
                  className={`auth-input ${
                    fieldErrors.identifier ? 'auth-input--error' : ''
                  }`}
                  aria-invalid={Boolean(fieldErrors.identifier)}
                />
              </div>
              {fieldErrors.identifier && (
                <span className="auth-field-error" role="alert">
                  <AlertCircle size={13} />
                  {fieldErrors.identifier}
                </span>
              )}
            </div>

            <div className="auth-field">
              <label htmlFor="login-password" className="auth-label">
                Password
              </label>
              <div className="auth-input-wrap">
                <span className="auth-input-icon" aria-hidden="true">
                  <Lock size={17} />
                </span>
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value)
                    if (fieldErrors.password) {
                      setFieldErrors((prev) => ({ ...prev, password: '' }))
                    }
                  }}
                  placeholder="Enter your password"
                  className={`auth-input ${
                    fieldErrors.password ? 'auth-input--error' : ''
                  }`}
                  aria-invalid={Boolean(fieldErrors.password)}
                />
                <button
                  type="button"
                  className="auth-toggle-pw"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
              {fieldErrors.password && (
                <span className="auth-field-error" role="alert">
                  <AlertCircle size={13} />
                  {fieldErrors.password}
                </span>
              )}
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className={`auth-submit-btn ${
                isCoordinator || isStaff
                  ? 'auth-submit-btn--coordinator'
                  : 'auth-submit-btn--responder'
              }`}
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={17} className="spin-icon" />
                  Signing in...
                </>
              ) : (
                <>
                  Log in
                  <ArrowRight size={17} />
                </>
              )}
            </button>
          </form>

          <div className="auth-demo-box">
            <p className="auth-demo-title">Demo Credentials (Click to Fill)</p>
            <div className="auth-demo-row">
              {(isCoordinator || isStaff) && (
                <button
                  type="button"
                  className="auth-demo-fill-btn"
                  onClick={() => fillDemoCredentials('coordinator@test.com', 'admin123')}
                >
                  Coordinator: <code>coordinator@test.com</code> / <code>admin123</code>
                </button>
              )}
              {(!isCoordinator || isStaff) && (
                <>
                  <button
                    type="button"
                    className="auth-demo-fill-btn"
                    onClick={() => fillDemoCredentials('ravi@test.com', 'responder123')}
                  >
                    Responder: <code>ravi@test.com</code>
                  </button>
                  <button
                    type="button"
                    className="auth-demo-fill-btn"
                    onClick={() => fillDemoCredentials('meena@test.com', 'responder123')}
                  >
                    <code>meena@test.com</code>
                  </button>
                </>
              )}
            </div>
          </div>

          <div style={{ marginTop: 14 }}>
            <Link to="/victim" className="rn-cta-red" style={{ width: '100%', justifyContent: 'center' }}>
              Request help instead
            </Link>
          </div>
        </div>
      </div>
    </main>
  )
}
