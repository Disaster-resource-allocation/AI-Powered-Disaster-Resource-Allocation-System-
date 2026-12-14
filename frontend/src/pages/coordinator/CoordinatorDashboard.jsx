import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../../api/client';
import { formatLocalTime, urgencyClass, statusClass } from '../../utils/format';

export default function CoordinatorDashboard() {
  const [summary, setSummary] = useState(null);
  const [mapData, setMapData] = useState({ incidents: [], centres: [] });
  const [attention, setAttention] = useState([]);
  const [recent, setRecent] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const [s, m, a, r] = await Promise.all([
        apiRequest('/api/dashboard/summary'),
        apiRequest('/api/dashboard/map'),
        apiRequest('/api/dashboard/attention'),
        apiRequest('/api/dashboard/recent'),
      ]);
      setSummary(s);
      setMapData(m || { incidents: [], centres: [] });
      setAttention(Array.isArray(a) ? a : []);
      setRecent(Array.isArray(r) ? r : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  return (
    <div>
      <div className="card-header">
        <h1 style={{ margin: 0 }}>Coordinator Dashboard</h1>
        <button type="button" className="btn btn-secondary btn-sm" onClick={loadAll} disabled={loading}>
          Refresh
        </button>
      </div>

      {error && <div className="alert-box alert-error">{error}</div>}

      {summary && (
        <div className="grid-5" style={{ marginBottom: '1rem' }}>
          <Link to="/coordinator/alerts" className="stat-card" style={{ color: 'inherit' }}>
            <div className="stat-label">Pending Alerts</div>
            <div className="stat-value">{summary.pending_alerts}</div>
          </Link>
          <Link to="/coordinator/requests" className="stat-card" style={{ color: 'inherit' }}>
            <div className="stat-label">Pending Requests</div>
            <div className="stat-value">{summary.pending_requests}</div>
          </Link>
          <Link to="/coordinator/incidents" className="stat-card" style={{ color: 'inherit' }}>
            <div className="stat-label">Active Incidents</div>
            <div className="stat-value">{summary.active_incidents}</div>
          </Link>
          <div className="stat-card">
            <div className="stat-label">Critical Incidents</div>
            <div className="stat-value" style={{ color: 'var(--danger)' }}>{summary.critical_incidents}</div>
          </div>
          <Link to="/coordinator/inventory" className="stat-card" style={{ color: 'inherit' }}>
            <div className="stat-label">Low Stock Items</div>
            <div className="stat-value" style={{ color: 'var(--warning)' }}>{summary.low_stock_items}</div>
          </Link>
        </div>
      )}

      <div className="grid-2">
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Needs Attention (Unallocated Critical / High)</h3>
          {attention.length === 0 ? (
            <p className="text-muted">All Critical and High incidents are allocated.</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Incident</th>
                    <th>Urgency</th>
                    <th>Allocation</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {attention.map((inc) => (
                    <tr key={inc.id}>
                      <td>
                        <Link to={`/coordinator/incidents/${inc.id}`}>{inc.title}</Link>
                      </td>
                      <td><span className={`badge ${urgencyClass(inc.urgency)}`}>{inc.urgency}</span></td>
                      <td><span className={`badge ${statusClass(inc.allocation_status)}`}>{inc.allocation_status}</span></td>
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

        <div className="card">
          <h3 style={{ marginTop: 0 }}>Map Overview (Coordinates)</h3>
          <p className="text-muted">
            {mapData.incidents?.length || 0} active incidents · {mapData.centres?.length || 0} relief centres
          </p>
          <div className="grid-2">
            <div>
              <strong>Incidents</strong>
              <ul style={{ paddingLeft: '1.1rem', marginTop: '0.4rem' }}>
                {(mapData.incidents || []).map((i) => (
                  <li key={i.id} style={{ marginBottom: '0.3rem' }}>
                    <Link to={`/coordinator/incidents/${i.id}`}>{i.title}</Link>{' '}
                    <span className={`badge ${urgencyClass(i.urgency)}`}>{i.urgency}</span>
                    <div className="text-muted">{i.lat}, {i.lng}</div>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <strong>Centres</strong>
              <ul style={{ paddingLeft: '1.1rem', marginTop: '0.4rem' }}>
                {(mapData.centres || []).map((c) => (
                  <li key={c.id} style={{ marginBottom: '0.3rem' }}>
                    {c.name}
                    <div className="text-muted">{c.lat}, {c.lng}</div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h3 style={{ margin: 0 }}>Recent Activity</h3>
          <Link to="/coordinator/history">View Full History →</Link>
        </div>
        {recent.length === 0 ? (
          <p className="text-muted">No recent activity.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Entity</th>
                  <th>Action</th>
                  <th>Note</th>
                  <th>Actor</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((log) => (
                  <tr key={log.id}>
                    <td>{formatLocalTime(log.created_at)}</td>
                    <td>{log.entity_type} #{log.entity_id}</td>
                    <td>{log.action}</td>
                    <td>{log.note || '—'}</td>
                    <td>{log.actor}</td>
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
