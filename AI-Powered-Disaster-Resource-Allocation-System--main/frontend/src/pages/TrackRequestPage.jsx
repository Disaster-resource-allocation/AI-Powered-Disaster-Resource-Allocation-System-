import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, Clock, Search, ShieldAlert } from 'lucide-react'
import { disasterApi } from '../services/disasterApi.js'

function formatTime(iso) {
  if (!iso) return ''
  try {
    return new Date(iso).toLocaleString(undefined, {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return ''
  }
}

export default function TrackRequestPage() {
  const [searchParams] = useSearchParams()
  const [requestId, setRequestId] = useState(() => searchParams.get('id') || 'REQ-1042')
  const [phone, setPhone] = useState('')
  const [result, setResult] = useState(null)
  const [notFound, setNotFound] = useState(false)

  const handleTrack = async (e) => {
    e?.preventDefault()
    setNotFound(false)
    const found = await disasterApi.trackRequest(requestId, phone)
    if (!found) {
      setResult(null)
      setNotFound(true)
    } else {
      setResult(found)
    }
  }

  useEffect(() => {
    const initialId = searchParams.get('id') || 'REQ-1042'
    disasterApi.trackRequest(initialId, '').then((found) => {
      if (found) setResult(found)
    })
  }, [searchParams])

  return (
    <div className="home-shell">
      <header className="rn-header">
        <div className="rn-header-inner">
          <Link to="/" className="rn-brand">
            <span className="rn-brand-dot" aria-hidden="true" />
            <span>ReliefNet</span>
          </Link>
          <nav className="rn-nav-links">
            <Link to="/victim" className="rn-nav-link">
              Request Help
            </Link>
            <Link to="/login" className="rn-nav-login-btn">
              Login
            </Link>
          </nav>
        </div>
      </header>

      <main className="rn-narrow-page">
        <Link to="/" className="rn-back-link">
          <ArrowLeft size={15} />
          Back to home
        </Link>

        <h1 className="rn-page-title">Track your request</h1>

        <form className="rn-card" onSubmit={handleTrack}>
          <div className="auth-field" style={{ marginBottom: 14 }}>
            <label htmlFor="track-id" className="auth-label">
              Request ID
            </label>
            <input
              id="track-id"
              type="text"
              className="dash-input"
              style={{ width: '100%', height: 44 }}
              placeholder="e.g., REQ-1042 or INC-..."
              value={requestId}
              onChange={(e) => setRequestId(e.target.value)}
              required
            />
          </div>

          <div className="auth-field" style={{ marginBottom: 18 }}>
            <label htmlFor="track-phone" className="auth-label">
              Phone used in the request (optional)
            </label>
            <input
              id="track-phone"
              type="text"
              className="dash-input"
              style={{ width: '100%', height: 44 }}
              placeholder="e.g., 98450 12345"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>

          <button type="submit" className="rn-btn-dark">
            <Search size={16} />
            Track
          </button>

          <div className="rn-demo-chips">
            <span>Try sample IDs:</span>
            {['REQ-1042', 'REQ-1034', 'REQ-1028'].map((sample) => (
              <button
                key={sample}
                type="button"
                className="auth-demo-fill-btn"
                onClick={() => {
                  setRequestId(sample)
                  setPhone('')
                  disasterApi.trackRequest(sample, '').then((found) => {
                    if (found) {
                      setResult(found)
                      setNotFound(false)
                    }
                  })
                }}
              >
                {sample}
              </button>
            ))}
          </div>
        </form>

        {notFound && (
          <div className="rn-card" style={{ borderColor: '#fecaca', background: '#fef2f2' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#991b1b' }}>
              <ShieldAlert size={18} />
              <strong>No matching request found for "{requestId}".</strong>
            </div>
          </div>
        )}

        {result && (
          <section className="rn-card" aria-label="Request tracking result">
            <div className="rn-track-header">
              <div>
                <h2 style={{ margin: 0, fontSize: '1.15rem', color: 'var(--navy-900)' }}>
                  {result.request.clientRef || `#${result.request.id}`}
                </h2>
                <p style={{ margin: '3px 0 0', fontSize: '0.84rem', color: 'var(--slate-600)' }}>
                  {result.request.disasterType} • {result.request.location}
                </p>
              </div>
              <span
                className={`badge ${
                  result.badgeLabel === 'Completed' || result.badgeLabel === 'Help on the way'
                    ? 'badge--completed'
                    : result.badgeLabel === 'Rejected'
                      ? 'badge--rejected'
                      : 'badge--verified'
                }`}
              >
                {result.badgeLabel}
              </span>
            </div>

            {result.assignedResponder && (
              <div className="rn-track-responder-note">
                Assigned Responder: <strong>{result.assignedResponder}</strong>
                {result.etaMinutes ? ` • ETA ${result.etaMinutes} min` : ''}
              </div>
            )}

            <ul className="rn-timeline">
              {result.steps.map((step) => (
                <li
                  key={step.label}
                  className={`rn-timeline-item ${step.done ? 'rn-timeline-item--done' : ''}`}
                >
                  <span className="rn-timeline-icon">
                    {step.done ? <CheckCircle2 size={15} /> : <Clock size={15} />}
                  </span>
                  <div>
                    <span className="rn-timeline-label">{step.label}</span>
                    {step.done && step.time && (
                      <span className="rn-timeline-time"> · {formatTime(step.time)}</span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  )
}
