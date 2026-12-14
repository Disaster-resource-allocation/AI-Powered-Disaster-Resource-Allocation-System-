import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  ChevronRight,
  PhoneCall,
  Search,
  ShieldAlert,
  ShieldCheck,
  Siren,
} from 'lucide-react'
import { UrgencyBadge } from '../components/StatusBadges.jsx'
import { fetchPublicIncidents } from '../services/disasterApi.js'

function timeAgo(iso) {
  if (!iso) return 'recently'
  const mins = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (mins < 60) return `${mins} min ago`
  const hrs = Math.round(mins / 60)
  return `${hrs} hr ago`
}

export default function HomePage() {
  const [publicIncidents, setPublicIncidents] = useState([])
  const [loadError, setLoadError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    fetchPublicIncidents()
      .then((incidents) => {
        if (!active) return
        setPublicIncidents(incidents)
        setLoadError('')
      })
      .catch((error) => {
        if (active) setLoadError(error.message || 'Unable to load active incidents.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  return (
    <div className="home-shell">
      {/* Top ReliefNet Navigation */}
      <header className="rn-header">
        <div className="rn-header-inner">
          <Link to="/" className="rn-brand">
            <span className="rn-brand-dot" aria-hidden="true" />
            <span>ReliefNet</span>
          </Link>

          <nav className="rn-nav-links" aria-label="Primary Navigation">
            <Link to="/track" className="rn-nav-link">
              Track Request
            </Link>
            <Link to="/coordinator/login" className="rn-nav-link">
              Coordinator Login
            </Link>
            <Link to="/responder/login" className="rn-nav-link">
              Responder Login
            </Link>
            <Link to="/login" className="rn-nav-login-btn">
              Staff Login
            </Link>
          </nav>
        </div>
      </header>

      <main className="home-main">
        {/* Hero */}
        <section className="rn-hero">
          <div className="rn-hero-inner">
            <h1 className="rn-hero-title">Need help in a disaster?</h1>
            <p className="rn-hero-subtitle">
              Send an emergency request and a coordinator will review and dispatch the
              nearest responder immediately. No login needed.
            </p>

            <div className="rn-hero-actions">
              <Link to="/victim" className="rn-cta-red">
                <ShieldAlert size={18} />
                Request help
              </Link>
              <Link to="/track" className="rn-cta-outline">
                <Search size={16} />
                Track an existing request
              </Link>
            </div>
          </div>
        </section>

        {/* Three Role Portal Options */}
        <section className="home-portals-section" aria-label="Select Role Portal">
          <div className="home-section-heading">
            <h2>Select Your Portal</h2>
            <p>Choose Victim Intake, Coordinator Command, or Field Responder access.</p>
          </div>

          <div className="home-portal-grid">
            {/* 1. Victim */}
            <article className="portal-card">
              <div className="portal-card-accent portal-card-accent--victim" />
              <div className="portal-card-body">
                <div className="portal-icon-row">
                  <span className="portal-icon portal-icon--victim" aria-hidden="true">
                    <ShieldAlert size={24} />
                  </span>
                  <span className="portal-tag portal-tag--red">No Login Needed</span>
                </div>
                <h3 className="portal-title">Victim Emergency Request</h3>
                <p className="portal-desc">
                  Submit an emergency request directly with incident type, people affected,
                  medical needs, and location details.
                </p>
                <Link to="/victim" className="portal-btn portal-btn--victim">
                  Open Emergency Request
                  <ArrowRight size={16} />
                </Link>
              </div>
            </article>

            {/* 2. Coordinator */}
            <article className="portal-card">
              <div className="portal-card-accent portal-card-accent--coordinator" />
              <div className="portal-card-body">
                <div className="portal-icon-row">
                  <span className="portal-icon portal-icon--coordinator" aria-hidden="true">
                    <ShieldCheck size={24} />
                  </span>
                  <span className="portal-tag portal-tag--blue">Command Access</span>
                </div>
                <h3 className="portal-title">Coordinator Portal</h3>
                <p className="portal-desc">
                  Verify and approve victim requests, manage alerts and incidents, inspect
                  supply inventory, and dispatch nearest responders.
                </p>
                <Link to="/coordinator/login" className="portal-btn portal-btn--coordinator">
                  Coordinator Login
                  <ArrowRight size={16} />
                </Link>
              </div>
            </article>

            {/* 3. Responder */}
            <article className="portal-card">
              <div className="portal-card-accent portal-card-accent--responder" />
              <div className="portal-card-body">
                <div className="portal-icon-row">
                  <span className="portal-icon portal-icon--responder" aria-hidden="true">
                    <Siren size={24} />
                  </span>
                  <span className="portal-tag portal-tag--navy">Field Unit</span>
                </div>
                <h3 className="portal-title">Responder Portal</h3>
                <p className="portal-desc">
                  Toggle availability, accept or decline emergency assignments, navigate to
                  victim GPS locations, and update rescue progress.
                </p>
                <Link to="/responder/login" className="portal-btn portal-btn--responder">
                  Responder Login
                  <ArrowRight size={16} />
                </Link>
              </div>
            </article>
          </div>
        </section>

        {/* Active Incidents & Helpline (ReliefNet Public View) */}
        <section className="rn-incidents-section" aria-label="Active incidents">
          <div className="rn-incidents-header">
            <h2>Active incidents</h2>
            <Link to="/track" className="rn-inline-link">
              Track your request →
            </Link>
          </div>

          <div className="rn-incidents-list">
            {loadError && (
              <p className="rn-card" role="alert">{loadError}</p>
            )}
            {loading && <p className="rn-card">Loading active incidents...</p>}
            {!loading && !loadError && publicIncidents.length === 0 && (
              <p className="rn-card">No active incidents</p>
            )}
            {publicIncidents.map((inc) => (
              <Link
                key={inc.id}
                to={`/incidents/${inc.id}`}
                className="rn-incident-card"
              >
                <div className="rn-incident-top">
                  <strong>{inc.title}</strong>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <UrgencyBadge urgency={inc.urgency} />
                    <ChevronRight size={16} color="#94a3b8" />
                  </div>
                </div>
                <p className="rn-incident-meta">
                  About {inc.peopleAffected} people affected · Updated{' '}
                  {timeAgo(inc.createdAt)}
                </p>
              </Link>
            ))}
          </div>

          <div className="rn-helpline-box">
            <PhoneCall size={17} color="#1d4ed8" />
            <span>
              Emergency helpline: <strong>112</strong>
            </span>
          </div>
        </section>
      </main>
    </div>
  )
}
