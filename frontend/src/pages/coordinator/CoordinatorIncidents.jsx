import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../../api/client';
import { formatLocalTime, urgencyClass, statusClass } from '../../utils/format';

export default function CoordinatorIncidents() {
  const [status, setStatus] = useState('active');
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadIncidents = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest(`/api/incidents?status=${status}`);
      setIncidents(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    loadIncidents();
  }, [loadIncidents]);

  return (
    <div>
      <div className="card-header">
        <h1 style={{ margin: 0 }}>Incidents</h1>
      </div>

      {error && <div className="alert-box alert-error">{error}</div>}

      <div className="card">
        <div className="tabs">
          {['active', 'resolved', 'all'].map((s) => (
            <button
              key={s}
              type="button"
              className={`tab-btn ${status === s ? 'active' : ''}`}
              onClick={() => setStatus(s)}
            >
              {s.charAt(0).toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>

        {loading ? (
          <p>Loading incidents...</p>
        ) : incidents.length === 0 ? (
          <p className="text-muted">No incidents found.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Type & Area</th>
                  <th>Urgency</th>
                  <th>People</th>
                  <th>Linked</th>
                  <th>Allocation</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {incidents.map((inc) => (
                  <tr key={inc.id}>
                    <td>
                      <Link to={`/coordinator/incidents/${inc.id}`}><strong>{inc.title}</strong></Link>
                      <div className="text-muted">
                        {inc.is_public ? 'Public' : 'Hidden'} · Updated {formatLocalTime(inc.updated_at)}
                      </div>
                    </td>
                    <td>
                      {inc.disaster_type}
                      <div className="text-muted">{inc.area || `${inc.lat}, ${inc.lng}`}</div>
                    </td>
                    <td>
                      <span className={`badge ${urgencyClass(inc.urgency)}`}>{inc.urgency}</span>
                      {inc.urgency_source === 'coordinator' && (
                        <span className="badge badge-neutral" style={{ marginLeft: 4 }}>edited</span>
                      )}
                    </td>
                    <td>
                      {inc.people_affected} affected
                      <div className="text-muted">{inc.injured} inj · {inc.trapped} trap</div>
                    </td>
                    <td>
                      {inc.linked_requests} req · {inc.linked_alerts} alerts
                    </td>
                    <td><span className={`badge ${statusClass(inc.allocation_status)}`}>{inc.allocation_status}</span></td>
                    <td><span className={`badge ${statusClass(inc.status)}`}>{inc.status}</span></td>
                    <td>
                      <Link to={`/coordinator/allocations/${inc.id}`} className="btn btn-sm">Allocate</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
