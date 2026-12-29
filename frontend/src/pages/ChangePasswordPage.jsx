import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { AlertCircle, ArrowLeft, Eye, EyeOff, Lock } from 'lucide-react'
import { changePassword, getAuthSession } from '../services/authService.js'

export default function ChangePasswordPage() {
  const navigate = useNavigate()
  const session = getAuthSession()
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showCurrent, setShowCurrent] = useState(false)
  const [showNew, setShowNew] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  if (!session?.token) {
    return <Navigate to="/login" replace />
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('The new passwords do not match.')
      return
    }

    setSubmitting(true)
    try {
      await changePassword(currentPassword, newPassword)
      navigate(session.user.role === 'coordinator' ? '/coordinator' : '/responder', {
        replace: true,
      })
    } catch (err) {
      setError(err.message || 'Unable to change password.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="auth-shell">
      <div className="auth-top-nav">
        <Link to="/" className="auth-back-pill">
          <ArrowLeft size={15} />
          Back to ReliefNet Home
        </Link>
      </div>
      <div className="auth-card">
        <div className="auth-accent auth-accent--coordinator" />
        <div className="auth-body">
          <div className="auth-brand-row">
            <span className="auth-role-icon auth-role-icon--coordinator" aria-hidden="true">
              <Lock size={22} />
            </span>
            <div>
              <p className="auth-kicker">ReliefNet Operations</p>
              <h1 className="auth-title">Change your password</h1>
            </div>
          </div>
          <p className="auth-subtitle">
            Set a new password to continue to your {session.user.role} account.
          </p>
          {error && (
            <div className="auth-error-banner" role="alert">
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{error}</span>
            </div>
          )}
          <form className="auth-form" onSubmit={handleSubmit}>
            <div className="auth-field">
              <label className="auth-label" htmlFor="current-password">Current password</label>
              <div className="auth-input-wrap">
                <span className="auth-input-icon" aria-hidden="true">
                  <Lock size={17} />
                </span>
                <input
                  id="current-password"
                  className="auth-input"
                  type={showCurrent ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  required
                />
                <button
                  type="button"
                  className="auth-toggle-pw"
                  onClick={() => setShowCurrent((prev) => !prev)}
                  aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
                >
                  {showCurrent ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>
            <div className="auth-field">
              <label className="auth-label" htmlFor="new-password">New password</label>
              <div className="auth-input-wrap">
                <span className="auth-input-icon" aria-hidden="true">
                  <Lock size={17} />
                </span>
                <input
                  id="new-password"
                  className="auth-input"
                  type={showNew ? 'text' : 'password'}
                  autoComplete="new-password"
                  minLength={8}
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  required
                />
                <button
                  type="button"
                  className="auth-toggle-pw"
                  onClick={() => setShowNew((prev) => !prev)}
                  aria-label={showNew ? 'Hide new password' : 'Show new password'}
                >
                  {showNew ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>
            <div className="auth-field">
              <label className="auth-label" htmlFor="confirm-password">Confirm new password</label>
              <div className="auth-input-wrap">
                <span className="auth-input-icon" aria-hidden="true">
                  <Lock size={17} />
                </span>
                <input
                  id="confirm-password"
                  className="auth-input"
                  type={showConfirm ? 'text' : 'password'}
                  autoComplete="new-password"
                  minLength={8}
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  required
                />
                <button
                  type="button"
                  className="auth-toggle-pw"
                  onClick={() => setShowConfirm((prev) => !prev)}
                  aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                >
                  {showConfirm ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>
            <button type="submit" className="auth-submit-btn auth-submit-btn--coordinator" disabled={submitting}>
              {submitting ? 'Updating password...' : 'Update password'}
            </button>
          </form>
        </div>
      </div>
    </main>
  )
}
