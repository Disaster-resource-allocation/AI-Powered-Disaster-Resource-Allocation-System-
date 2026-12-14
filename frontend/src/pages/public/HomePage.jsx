import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../../api/client';
import { formatLocalTime, urgencyClass } from '../../utils/format';

export default function HomePage() {
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    apiRequest('/api/public/incidents', { auth: false })
      .then((data) => {
        if (active) setIncidents(Array.isArray(data) ? data : []);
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
  }, []);

  return (
    <div>
      <div className="card-header">
        <div>
          <h1 style={{ margin: 0 }}>Active Disaster Incidents</h1>
          <p className="text-muted" style={{ margin: '0.25rem 0 0' }}>
            Live public status of ongoing relief operations.
          </p>
        </div>
        <div className="flex-row">
          <Link to="/request" className="btn btn-danger">Request Emergency Help</Link>
          <Link to="/track" className="btn btn-secondary">Track My Request</Link>
        </div>
      </div>

      {error && <div className="alert-box alert-error">{error}</div>}

      {loading ? (
        <div className="card">Loading active incidents...</div>
      ) : incidents.length === 0 ? (
        <div className="card">
          <p style={{ margin: 0 }}>No active incidents</p>
        </div>
      ) : (
        <div className="grid-2">
          {incidents.map((inc) => (
            <div key={inc.id} className="card" style={{ marginBottom: 0 }}>
              <div className="card-header" style={{ marginBottom: '0.5rem' }}>
                <span className={`badge ${urgencyClass(inc.urgency)}`}>{inc.urgency}</span>
                <span className="badge badge-neutral">{inc.status}</span>
              </div>
              <h3 style={{ margin: '0.25rem 0' }}>
                <Link to={`/incident/${inc.id}`}>{inc.title}</Link>
              </h3>
              <p className="text-muted" style={{ margin: '0.25rem 0' }}>
                <strong>Type:</strong> {inc.disaster_type} · <strong>Area:</strong> {inc.area || 'N/A'}
              </p>
              <p className="text-muted" style={{ margin: '0.25rem 0' }}>
                <strong>People affected:</strong> {inc.people_affected}
              </p>
              <p className="text-muted" style={{ margin: '0.5rem 0 0', fontSize: '0.8rem' }}>
                Updated {formatLocalTime(inc.updated_at)}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
