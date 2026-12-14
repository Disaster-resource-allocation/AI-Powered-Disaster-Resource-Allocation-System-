import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { apiRequest } from '../../api/client';
import { formatLocalTime, urgencyClass } from '../../utils/format';

export default function IncidentPublicPage() {
  const { id } = useParams();
  const [incident, setIncident] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    apiRequest(`/api/public/incidents/${id}`, { auth: false })
      .then((data) => {
        if (active) setIncident(data);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  if (loading) return <div className="card">Loading incident details...</div>;

  if (error) {
    return (
      <div className="card">
        <div className="alert-box alert-error">{error}</div>
        <Link to="/" className="btn btn-secondary">Back to Public Incidents</Link>
      </div>
    );
  }

  if (!incident) return null;

  return (
    <div>
      <div style={{ marginBottom: '1rem' }}>
        <Link to="/">← Back to Public Incidents</Link>
      </div>

      <div className="card">
        <div className="card-header">
          <div className="flex-row">
            <span className={`badge ${urgencyClass(incident.urgency)}`}>{incident.urgency}</span>
            <span className="badge badge-neutral">{incident.status}</span>
          </div>
          <span className="text-muted">Updated {formatLocalTime(incident.updated_at)}</span>
        </div>
        <h1 style={{ marginTop: 0 }}>{incident.title}</h1>
        <p>
          <strong>Disaster Type:</strong> {incident.disaster_type} ·{' '}
          <strong>Area:</strong> {incident.area || 'N/A'} ·{' '}
          <strong>People Affected:</strong> {incident.people_affected}
        </p>
      </div>

      <div className="grid-2">
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Nearby Relief Centres (within 30 km)</h3>
          {incident.nearby_centres && incident.nearby_centres.length > 0 ? (
            <ul>
              {incident.nearby_centres.map((c, idx) => (
                <li key={idx} style={{ marginBottom: '0.5rem' }}>
                  <strong>{c.name}</strong> ({c.distance_km} km away)
                  {c.address && <div className="text-muted">{c.address}</div>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">No nearby relief centres within 30 km.</p>
          )}
        </div>

        <div className="card">
          <h3 style={{ marginTop: 0 }}>Emergency Helplines</h3>
          {incident.helplines && incident.helplines.length > 0 ? (
            <ul>
              {incident.helplines.map((h, idx) => (
                <li key={idx} style={{ marginBottom: '0.4rem' }}>
                  <strong>{h.name}:</strong> {h.number}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">No helplines listed.</p>
          )}
        </div>
      </div>
    </div>
  );
}
