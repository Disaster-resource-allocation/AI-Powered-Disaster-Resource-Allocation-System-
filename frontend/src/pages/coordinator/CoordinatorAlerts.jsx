import { useEffect, useState, useCallback } from 'react';
import { apiRequest } from '../../api/client';
import { DISASTER_TYPES, URGENCY_LEVELS, formatLocalTime, statusClass } from '../../utils/format';

export default function CoordinatorAlerts() {
  const [status, setStatus] = useState('pending');
  const [minSeverity, setMinSeverity] = useState('');
  const [alerts, setAlerts] = useState([]);
  const [lastFetchedAt, setLastFetchedAt] = useState(null);
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fetchingFeed, setFetchingFeed] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [selectedAlert, setSelectedAlert] = useState(null);
  const [modalMode, setModalMode] = useState(null); // 'create' | 'attach' | 'discard' | 'detail'
  const [createForm, setCreateForm] = useState({
    disaster_type: 'Flood',
    title: '',
    area: '',
    lat: '',
    lng: '',
    people_affected: 0,
    injured: 0,
    trapped: 0,
    immediate_danger: false,
    urgency: 'High',
  });
  const [attachIncidentId, setAttachIncidentId] = useState('');
  const [discardReason, setDiscardReason] = useState('');

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ status });
      if (minSeverity) params.set('min_severity', minSeverity);
      const data = await apiRequest(`/api/alerts?${params.toString()}`);
      setAlerts(data.alerts || []);
      setLastFetchedAt(data.last_fetched_at);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [status, minSeverity]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  useEffect(() => {
    apiRequest('/api/incidents?status=active')
      .then((data) => setIncidents(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, []);

  const handleFetchFeed = async () => {
    setFetchingFeed(true);
    setError('');
    setNotice('');
    try {
      const res = await apiRequest('/api/alerts/fetch', { method: 'POST' });
      setNotice(`Feed fetched: ${res.saved ?? 0} saved, ${res.duplicates ?? 0} duplicates, ${res.invalid ?? 0} invalid.`);
      await loadAlerts();
    } catch (err) {
      setError(err.message);
    } finally {
      setFetchingFeed(false);
    }
  };

  const openDetail = async (alert) => {
    setError('');
    try {
      const detail = await apiRequest(`/api/alerts/${alert.id}`);
      setSelectedAlert(detail);
      setModalMode('detail');
    } catch (err) {
      setError(err.message);
    }
  };

  const openCreate = (alert) => {
    setSelectedAlert(alert);
    setCreateForm({
      disaster_type: 'Flood',
      title: alert.title || '',
      area: '',
      lat: '',
      lng: '',
      people_affected: 0,
      injured: 0,
      trapped: 0,
      immediate_danger: false,
      urgency: alert.severity >= 4 ? 'Critical' : alert.severity === 3 ? 'High' : 'Medium',
    });
    setModalMode('create');
  };

  const handleCreateIncident = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest(`/api/alerts/${selectedAlert.id}/create-incident`, {
        method: 'POST',
        body: {
          ...createForm,
          lat: Number(createForm.lat),
          lng: Number(createForm.lng),
          people_affected: Number(createForm.people_affected || 0),
          injured: Number(createForm.injured || 0),
          trapped: Number(createForm.trapped || 0),
        },
      });
      setModalMode(null);
      setNotice('Incident created from alert.');
      await loadAlerts();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleAttach = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest(`/api/alerts/${selectedAlert.id}/attach`, {
        method: 'POST',
        body: { incident_id: Number(attachIncidentId) },
      });
      setModalMode(null);
      setNotice('Alert attached to incident.');
      await loadAlerts();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDiscard = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest(`/api/alerts/${selectedAlert.id}/discard`, {
        method: 'POST',
        body: { reason: discardReason.trim() },
      });
      setModalMode(null);
      setDiscardReason('');
      setNotice('Alert discarded.');
      await loadAlerts();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div>
      <div className="card-header">
        <div>
          <h1 style={{ margin: 0 }}>SACHET Alerts</h1>
          {lastFetchedAt && (
            <span className="text-muted">Last fetched: {formatLocalTime(lastFetchedAt)}</span>
          )}
        </div>
        <button type="button" className="btn" onClick={handleFetchFeed} disabled={fetchingFeed}>
          {fetchingFeed ? 'Fetching SACHET Feed...' : 'Fetch SACHET Feed'}
        </button>
      </div>

      {error && <div className="alert-box alert-error">{error}</div>}
      {notice && <div className="alert-box alert-success">{notice}</div>}

      <div className="card">
        <div className="flex-row" style={{ justifyContent: 'space-between', marginBottom: '1rem' }}>
          <div className="tabs" style={{ marginBottom: 0, borderBottom: 'none' }}>
            {['pending', 'verified', 'discarded', 'all'].map((s) => (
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
          <select
            className="form-control"
            style={{ width: 180 }}
            value={minSeverity}
            onChange={(e) => setMinSeverity(e.target.value)}
          >
            <option value="">All severities</option>
            <option value="5">Severity 5</option>
            <option value="4">Severity 4+</option>
            <option value="3">Severity 3+</option>
            <option value="2">Severity 2+</option>
          </select>
        </div>

        {loading ? (
          <p>Loading alerts...</p>
        ) : alerts.length === 0 ? (
          <p className="text-muted">No alerts found.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Severity</th>
                  <th>Published</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {alerts.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <button
                        type="button"
                        style={{ background: 'none', border: 'none', padding: 0, color: 'var(--primary)', cursor: 'pointer', fontWeight: 600, textAlign: 'left' }}
                        onClick={() => openDetail(a)}
                      >
                        {a.title}
                      </button>
                      {a.possible_duplicate_of && (
                        <span className="badge badge-manual" style={{ marginLeft: 6 }}>Possible duplicate</span>
                      )}
                      {a.discard_reason && (
                        <div className="text-muted">Discard reason: {a.discard_reason}</div>
                      )}
                    </td>
                    <td>{a.severity_label} ({a.severity})</td>
                    <td>{formatLocalTime(a.published_at)}</td>
                    <td><span className={`badge ${statusClass(a.status)}`}>{a.status}</span></td>
                    <td>
                      {a.status === 'pending' && (
                        <div className="flex-row">
                          <button type="button" className="btn btn-sm" onClick={() => openCreate(a)}>
                            Create Incident
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setSelectedAlert(a);
                              setAttachIncidentId(incidents[0]?.id || '');
                              setModalMode('attach');
                            }}
                          >
                            Attach
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => {
                              setSelectedAlert(a);
                              setDiscardReason('');
                              setModalMode('discard');
                            }}
                          >
                            Discard
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalMode === 'detail' && selectedAlert && (
        <div className="modal-backdrop">
          <div className="modal">
            <h3 style={{ marginTop: 0 }}>{selectedAlert.title}</h3>
            <p>{selectedAlert.description}</p>
            {selectedAlert.link && (
              <p><a href={selectedAlert.link} target="_blank" rel="noreferrer">View SACHET Link</a></p>
            )}
            {selectedAlert.duplicate_of && (
              <div className="alert-box alert-warning">
                <strong>Possible duplicate of:</strong> {selectedAlert.duplicate_of.title} (ID #{selectedAlert.duplicate_of.id})
              </div>
            )}
            <div className="flex-row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setModalMode(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {modalMode === 'create' && selectedAlert && (
        <div className="modal-backdrop">
          <div className="modal">
            <h3 style={{ marginTop: 0 }}>Create Incident from Alert</h3>
            <form onSubmit={handleCreateIncident}>
              <div className="form-group">
                <label>Disaster Type *</label>
                <select
                  className="form-control"
                  value={createForm.disaster_type}
                  onChange={(e) => setCreateForm({ ...createForm, disaster_type: e.target.value })}
                >
                  {DISASTER_TYPES.map((dt) => <option key={dt} value={dt}>{dt}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label>Title</label>
                <input
                  className="form-control"
                  value={createForm.title}
                  onChange={(e) => setCreateForm({ ...createForm, title: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label>Area</label>
                <input
                  className="form-control"
                  value={createForm.area}
                  onChange={(e) => setCreateForm({ ...createForm, area: e.target.value })}
                />
              </div>
              <div className="grid-2">
                <div className="form-group">
                  <label>Latitude *</label>
                  <input
                    type="number"
                    step="any"
                    className="form-control"
                    value={createForm.lat}
                    onChange={(e) => setCreateForm({ ...createForm, lat: e.target.value })}
                    required
                  />
                </div>
                <div className="form-group">
                  <label>Longitude *</label>
                  <input
                    type="number"
                    step="any"
                    className="form-control"
                    value={createForm.lng}
                    onChange={(e) => setCreateForm({ ...createForm, lng: e.target.value })}
                    required
                  />
                </div>
              </div>
              <div className="form-group">
                <label>Urgency</label>
                <select
                  className="form-control"
                  value={createForm.urgency}
                  onChange={(e) => setCreateForm({ ...createForm, urgency: e.target.value })}
                >
                  {URGENCY_LEVELS.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
              <div className="flex-row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModalMode(null)}>Cancel</button>
                <button type="submit" className="btn">Create Incident</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modalMode === 'attach' && selectedAlert && (
        <div className="modal-backdrop">
          <div className="modal">
            <h3 style={{ marginTop: 0 }}>Attach Alert to Incident</h3>
            <form onSubmit={handleAttach}>
              <div className="form-group">
                <label>Select Active Incident</label>
                <select
                  className="form-control"
                  value={attachIncidentId}
                  onChange={(e) => setAttachIncidentId(e.target.value)}
                  required
                >
                  <option value="">-- Select --</option>
                  {incidents.map((inc) => (
                    <option key={inc.id} value={inc.id}>
                      #{inc.id} {inc.title} ({inc.disaster_type})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex-row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModalMode(null)}>Cancel</button>
                <button type="submit" className="btn">Attach</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modalMode === 'discard' && selectedAlert && (
        <div className="modal-backdrop">
          <div className="modal">
            <h3 style={{ marginTop: 0 }}>Discard Alert</h3>
            <form onSubmit={handleDiscard}>
              <div className="form-group">
                <label>Reason *</label>
                <input
                  className="form-control"
                  value={discardReason}
                  onChange={(e) => setDiscardReason(e.target.value)}
                  required
                />
              </div>
              <div className="flex-row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModalMode(null)}>Cancel</button>
                <button type="submit" className="btn btn-danger">Discard</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
