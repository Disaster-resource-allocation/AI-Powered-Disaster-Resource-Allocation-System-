import { useEffect, useState, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { apiRequest } from '../../api/client';
import { DISASTER_TYPES, URGENCY_LEVELS, formatLocalTime, urgencyClass, statusClass } from '../../utils/format';

const RESOURCE_TYPES = ['water', 'food', 'medical', 'medicines', 'shelter', 'blankets', 'rescue', 'transport'];

export default function CoordinatorIncidentDetail() {
  const { id } = useParams();
  const [incident, setIncident] = useState(null);
  const [timeline, setTimeline] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [editForm, setEditForm] = useState({});
  const [urgencyOverride, setUrgencyOverride] = useState({ urgency: 'Critical', reason: '' });
  const [needsForm, setNeedsForm] = useState({});

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [inc, tl] = await Promise.all([
        apiRequest(`/api/incidents/${id}`),
        apiRequest(`/api/incidents/${id}/timeline`),
      ]);
      setIncident(inc);
      setTimeline(Array.isArray(tl) ? tl : []);
      setEditForm({
        title: inc.title || '',
        area: inc.area || '',
        disaster_type: inc.disaster_type || 'Flood',
        lat: inc.lat ?? '',
        lng: inc.lng ?? '',
        people_affected: inc.baseline?.people_affected ?? 0,
        injured: inc.baseline?.injured ?? 0,
        trapped: inc.baseline?.trapped ?? 0,
        immediate_danger: Boolean(inc.immediate_danger),
        is_public: Boolean(inc.is_public),
      });
      setUrgencyOverride({ urgency: inc.urgency || 'High', reason: '' });
      setNeedsForm(inc.needs || {});
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleSaveDetails = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/incidents/${id}`, {
        method: 'PATCH',
        body: {
          ...editForm,
          lat: editForm.lat !== '' ? Number(editForm.lat) : undefined,
          lng: editForm.lng !== '' ? Number(editForm.lng) : undefined,
          people_affected: Number(editForm.people_affected || 0),
          injured: Number(editForm.injured || 0),
          trapped: Number(editForm.trapped || 0),
        },
      });
      setNotice('Incident details updated.');
      await loadDetail();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleUrgencyOverride = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/incidents/${id}`, {
        method: 'PATCH',
        body: { urgency: urgencyOverride.urgency, reason: urgencyOverride.reason.trim() },
      });
      setNotice('Urgency overridden.');
      await loadDetail();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleAutoUrgency = async () => {
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/incidents/${id}`, {
        method: 'PATCH',
        body: { urgency_source: 'auto' },
      });
      setNotice('Urgency reset to automatic.');
      await loadDetail();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSaveNeeds = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const cleaned = {};
      for (const rt of RESOURCE_TYPES) {
        const val = Number(needsForm[rt] || 0);
        if (val > 0) cleaned[rt] = val;
      }
      await apiRequest(`/api/incidents/${id}/needs`, {
        method: 'PUT',
        body: { needs: cleaned },
      });
      setNotice('Needs updated.');
      await loadDetail();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleResetNeeds = async () => {
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/incidents/${id}/needs`, {
        method: 'PUT',
        body: { reset: true },
      });
      setNotice('Needs reset to rule-based estimate.');
      await loadDetail();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDetach = async (payload) => {
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/incidents/${id}/detach`, {
        method: 'POST',
        body: payload,
      });
      setNotice('Item detached and returned to pending.');
      await loadDetail();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleResolve = async () => {
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/incidents/${id}/resolve`, { method: 'POST' });
      setNotice('Incident resolved.');
      await loadDetail();
    } catch (err) {
      setError(err.message);
    }
  };

  if (loading) return <div className="card">Loading incident...</div>;
  if (!incident) return <div className="card alert-box alert-error">{error || 'Incident not found.'}</div>;

  return (
    <div>
      <div className="card-header">
        <div>
          <Link to="/coordinator/incidents">← Back to Incidents</Link>
          <h1 style={{ margin: '0.25rem 0 0' }}>{incident.title}</h1>
        </div>
        <div className="flex-row">
          <Link to={`/coordinator/allocations/${id}`} className="btn">Open Allocations</Link>
          {incident.status === 'active' && (
            <button type="button" className="btn btn-success" onClick={handleResolve}>
              Resolve Incident
            </button>
          )}
        </div>
      </div>

      {error && <div className="alert-box alert-error">{error}</div>}
      {notice && <div className="alert-box alert-success">{notice}</div>}

      <div className="card">
        <div className="flex-row" style={{ justifyContent: 'space-between' }}>
          <div className="flex-row">
            <span className={`badge ${urgencyClass(incident.urgency)}`}>{incident.urgency}</span>
            <span className={`badge ${statusClass(incident.status)}`}>{incident.status}</span>
            <span className={`badge ${statusClass(incident.allocation_status)}`}>{incident.allocation_status}</span>
          </div>
          <span className="text-muted">
            Totals: {incident.people_affected} affected · {incident.injured} injured · {incident.trapped} trapped
          </span>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Edit Incident & Baseline</h3>
          <form onSubmit={handleSaveDetails}>
            <div className="form-group">
              <label>Title</label>
              <input className="form-control" value={editForm.title} onChange={(e) => setEditForm({ ...editForm, title: e.target.value })} />
            </div>
            <div className="grid-2">
              <div className="form-group">
                <label>Disaster Type</label>
                <select className="form-control" value={editForm.disaster_type} onChange={(e) => setEditForm({ ...editForm, disaster_type: e.target.value })}>
                  {DISASTER_TYPES.map((dt) => <option key={dt} value={dt}>{dt}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label>Area</label>
                <input className="form-control" value={editForm.area} onChange={(e) => setEditForm({ ...editForm, area: e.target.value })} />
              </div>
            </div>
            <div className="grid-2">
              <div className="form-group">
                <label>Latitude</label>
                <input type="number" step="any" className="form-control" value={editForm.lat} onChange={(e) => setEditForm({ ...editForm, lat: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Longitude</label>
                <input type="number" step="any" className="form-control" value={editForm.lng} onChange={(e) => setEditForm({ ...editForm, lng: e.target.value })} />
              </div>
            </div>
            <div className="grid-3">
              <div className="form-group">
                <label>Baseline Affected</label>
                <input type="number" min="0" className="form-control" value={editForm.people_affected} onChange={(e) => setEditForm({ ...editForm, people_affected: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Baseline Injured</label>
                <input type="number" min="0" className="form-control" value={editForm.injured} onChange={(e) => setEditForm({ ...editForm, injured: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Baseline Trapped</label>
                <input type="number" min="0" className="form-control" value={editForm.trapped} onChange={(e) => setEditForm({ ...editForm, trapped: e.target.value })} />
              </div>
            </div>
            <div className="flex-row" style={{ marginBottom: '0.8rem', gap: '1.2rem' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <input type="checkbox" checked={editForm.immediate_danger} onChange={(e) => setEditForm({ ...editForm, immediate_danger: e.target.checked })} />
                Immediate Danger
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <input type="checkbox" checked={editForm.is_public} onChange={(e) => setEditForm({ ...editForm, is_public: e.target.checked })} />
                Visible on Public Page
              </label>
            </div>
            <button type="submit" className="btn">Save Details</button>
          </form>
        </div>

        <div>
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Urgency Override</h3>
            <form onSubmit={handleUrgencyOverride}>
              <div className="grid-2">
                <div className="form-group">
                  <label>Urgency</label>
                  <select className="form-control" value={urgencyOverride.urgency} onChange={(e) => setUrgencyOverride({ ...urgencyOverride, urgency: e.target.value })}>
                    {URGENCY_LEVELS.map((u) => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label>Reason *</label>
                  <input className="form-control" value={urgencyOverride.reason} onChange={(e) => setUrgencyOverride({ ...urgencyOverride, reason: e.target.value })} required />
                </div>
              </div>
              <div className="flex-row">
                <button type="submit" className="btn">Override Urgency</button>
                <button type="button" className="btn btn-secondary" onClick={handleAutoUrgency}>Reset to Auto</button>
              </div>
            </form>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 style={{ margin: 0 }}>Estimated Needs</h3>
              {incident.needs_edited && <span className="badge badge-neutral">Edited</span>}
            </div>
            <form onSubmit={handleSaveNeeds}>
              <div className="grid-2">
                {RESOURCE_TYPES.map((rt) => (
                  <div key={rt} className="form-group" style={{ marginBottom: '0.5rem' }}>
                    <label style={{ textTransform: 'capitalize' }}>{rt}</label>
                    <input
                      type="number"
                      min="0"
                      className="form-control"
                      value={needsForm[rt] ?? 0}
                      onChange={(e) => setNeedsForm({ ...needsForm, [rt]: e.target.value })}
                    />
                  </div>
                ))}
              </div>
              <div className="flex-row" style={{ marginTop: '0.5rem' }}>
                <button type="submit" className="btn">Save Needs</button>
                <button type="button" className="btn btn-secondary" onClick={handleResetNeeds}>Reset to Estimate</button>
              </div>
            </form>
          </div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Linked Requests ({incident.requests?.length || 0})</h3>
          {(incident.requests || []).length === 0 ? (
            <p className="text-muted">No linked requests.</p>
          ) : (
            <ul>
              {incident.requests.map((r) => (
                <li key={r.id} style={{ marginBottom: '0.5rem' }}>
                  <strong>{r.code}</strong> — {r.contact_name} ({r.people_affected} affected)
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ marginLeft: 8 }}
                    onClick={() => handleDetach({ request_id: r.id })}
                  >
                    Detach
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card">
          <h3 style={{ marginTop: 0 }}>Linked Alerts ({incident.alerts?.length || 0})</h3>
          {(incident.alerts || []).length === 0 ? (
            <p className="text-muted">No linked alerts.</p>
          ) : (
            <ul>
              {incident.alerts.map((a) => (
                <li key={a.id} style={{ marginBottom: '0.5rem' }}>
                  <strong>{a.title}</strong> ({a.severity_label})
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ marginLeft: 8 }}
                    onClick={() => handleDetach({ alert_id: a.id })}
                  >
                    Detach
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Incident Timeline</h3>
        {timeline.length === 0 ? (
          <p className="text-muted">No timeline entries.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Action</th>
                  <th>Note</th>
                  <th>Actor</th>
                </tr>
              </thead>
              <tbody>
                {timeline.map((t) => (
                  <tr key={t.id}>
                    <td>{formatLocalTime(t.created_at)}</td>
                    <td>{t.action}</td>
                    <td>{t.note || '—'}</td>
                    <td>{t.actor}</td>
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
