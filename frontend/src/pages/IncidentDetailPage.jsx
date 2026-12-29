import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, MapPin, PhoneCall, ShieldAlert } from 'lucide-react'
import { UrgencyBadge } from '../components/StatusBadges.jsx'
import { fetchPublicIncident } from '../services/disasterApi.js'

function timeAgo(iso) {
  if (!iso) return 'recently'
  const mins = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (mins < 60) return `${mins} min ago`
  return `${Math.round(mins / 60)} hr ago`
}

export default function IncidentDetailPage() {
  const { id } = useParams()
  const [incident, setIncident] = useState(null)
  const [error, setError] = useState('')
  const [loadedId, setLoadedId] = useState(null)
  const loading = loadedId !== id

  useEffect(() => {
    let active = true
    fetchPublicIncident(id)
      .then((data) => {
        if (!active) return
        setIncident(data)
        setError('')
      })
      .catch((loadError) => {
        if (!active) return
        setIncident(null)
        setError(loadError.message || 'Unable to load this incident.')
      })
      .finally(() => {
        if (active) setLoadedId(id)
      })
    return () => {
      active = false
    }
  }, [id])

  return (
    <div className="home-shell">
      <header className="rn-header">
        <div className="rn-header-inner">
          <Link to="/" className="rn-brand">
            <span className="rn-brand-dot" aria-hidden="true" />
            <span>ReliefNet</span>
          </Link>
          <Link to="/login" className="rn-nav-login-btn">
            Login
          </Link>
        </div>
      </header>

      <main className="rn-narrow-page">
        <Link to="/" className="rn-back-link">
          <ArrowLeft size={15} />
          All incidents
        </Link>

        {loading ? (
          <div className="rn-card">Loading incident details...</div>
        ) : !incident ? (
          <div className="rn-card" role="alert">{error || 'Incident not found.'}</div>
        ) : (
          <>
            <div className="rn-incident-detail-head">
              <div>
                <h1 className="rn-page-title" style={{ marginBottom: 4 }}>
                  {incident.title}
                </h1>
                <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--slate-600)' }}>
                  {incident.status === 'resolved'
                    ? 'Incident resolved'
                    : incident.status}{' '}
                  · Updated {timeAgo(incident.updatedAt)}
                </p>
              </div>
              <UrgencyBadge urgency={incident.urgency} />
            </div>

            <div className="rn-card">
              <div className="ops-meta-grid" style={{ background: '#ffffff', border: 'none', padding: 0 }}>
                <div>
                  <span className="ops-meta-label">Disaster type</span>
                  <span className="ops-meta-val">{incident.disasterType}</span>
                </div>
                <div>
                  <span className="ops-meta-label">Affected area</span>
                  <span className="ops-meta-val">{incident.location}</span>
                </div>
                <div>
                  <span className="ops-meta-label">People affected</span>
                  <span className="ops-meta-val">About {incident.peopleAffected}</span>
                </div>
                <div>
                  <span className="ops-meta-label">Status</span>
                  <span className="ops-meta-val">
                    {incident.allocationStatus}
                  </span>
                </div>
              </div>
            </div>

            {(incident.nearbyCentres || []).length > 0 && (
              <div className="rn-card">
                <h2 className="rn-card-heading">Nearby relief centres</h2>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {incident.nearbyCentres.map((c) => (
                    <div key={c.name}>
                      <strong style={{ color: 'var(--navy-900)', fontSize: '0.94rem' }}>
                        {c.name}
                      </strong>
                      <div style={{ fontSize: '0.84rem', color: 'var(--slate-600)' }}>
                        <MapPin size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                        {c.area} · {c.distance}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="rn-helpline-box" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
              <strong style={{ color: 'var(--navy-900)', fontSize: '0.92rem' }}>
                Helplines
              </strong>
              {(incident.helplines || []).map((helpline) => (
                <span key={`${helpline.name}-${helpline.number}`} style={{ fontSize: '0.86rem' }}>
                  <PhoneCall size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                  {helpline.name}: <strong>{helpline.number}</strong>
                </span>
              ))}
            </div>

            <Link to="/victim" className="rn-cta-red" style={{ width: '100%', justifyContent: 'center' }}>
              <ShieldAlert size={18} />
              Request help here
            </Link>
          </>
        )}
      </main>
    </div>
  )
}
