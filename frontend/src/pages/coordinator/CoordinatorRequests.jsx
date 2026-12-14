import { useEffect, useState, useCallback } from 'react';
import { apiRequest } from '../../api/client';
import { DISASTER_TYPES, URGENCY_LEVELS, formatLocalTime, urgencyClass, statusClass } from '../../utils/format';

export default function CoordinatorRequests() {
  const [status, setStatus] = useState('pending');
  const [sort, setSort] = useState('urgency');
  const [typeFilter, setTypeFilter] = useState('');
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [selectedReq, setSelectedReq] = useState(null);
  const [modalMode, setModalMode] = useState(null); // 'urgency' | 'attach' | 'reject'
  const [urgencyForm, setUrgencyForm] = useState({ urgency: 'Critical', reason: '' });
  const [suggestedIncidents, setSuggestedIncidents] = useState([]);
  const [attachIncidentId, setAttachIncidentId] = useState('');
  const [rejectReason, setRejectReason] = useState('');

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ status, sort });
      if (typeFilter) params.set('type', typeFilter);
      const data = await apiRequest(`/api/requests?${params.toString()}`);
      setRequests(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [status, sort, typeFilter]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const handleOverrideUrgency = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest(`/api/requests/${selectedReq.id}/urgency`, {
        method: 'PATCH',
        body: { urgency: urgencyForm.urgency, reason: urgencyForm.reason.trim() },
      });
      setModalMode(null);
      setNotice(`Urgency updated for ${selectedReq.code}.`);
      await loadRequests();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleCreateIncident = async (reqItem) => {
    setError('');
    try {
      await apiRequest(`/api/requests/${reqItem.id}/create-incident`, {
        method: 'POST',
        body: {},
      });
      setNotice(`Created incident from ${reqItem.code}.`);
      await loadRequests();
    } catch (err) {
      setError(err.message);
    }
  };

  const openAttach = async (reqItem) => {
    setSelectedReq(reqItem);
    setError('');
    try {
      const suggested = await apiRequest(`/api/requests/${reqItem.id}/suggested-incidents`);
      const list = Array.isArray(suggested) ? suggested : [];
      setSuggestedIncidents(list);
      setAttachIncidentId(list[0]?.id || '');
      setModalMode('attach');
    } catch (err) {
      setError(err.message);
    }
  };

  const handleAttach = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest(`/api/requests/${selectedReq.id}/attach`, {
        method: 'POST',
        body: { incident_id: Number(attachIncidentId) },
      });
      setModalMode(null);
      setNotice(`Attached ${selectedReq.code} to incident #${attachIncidentId}.`);
      await loadRequests();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleReject = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest(`/api/requests/${selectedReq.id}/reject`, {
        method: 'POST',
        body: { reason: rejectReason.trim() },
      });
      setModalMode(null);
      setRejectReason('');
      setNotice(`Rejected ${selectedReq.code}.`);
      await loadRequests();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div>
      <div className="card-header">
        <h1 style={{ margin: 0 }}>Victim Requests</h1>
      </div>

      {error && <div className="alert-box alert-error">{error}</div>}
      {notice && <div className="alert-box alert-success">{notice}</div>}

      <div className="card">
        <div className="flex-row" style={{ justifyContent: 'space-between', marginBottom: '1rem' }}>
          <div className="tabs" style={{ marginBottom: 0, borderBottom: 'none' }}>
            {['pending', 'grouped', 'rejected', 'all'].map((s) => (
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

          <div className="flex-row">
            <select className="form-control" style={{ width: 150 }} value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="urgency">Sort: Urgency</option>
              <option value="newest">Sort: Newest</option>
            </select>
            <select className="form-control" style={{ width: 170 }} value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
              <option value="">All types</option>
              {DISASTER_TYPES.map((dt) => <option key={dt} value={dt}>{dt}</option>)}
            </select>
          </div>
        </div>

        {loading ? (
          <p>Loading requests...</p>
        ) : requests.length === 0 ? (
          <p className="text-muted">No requests found.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Contact</th>
                  <th>Type & Location</th>
                  <th>People</th>
                  <th>Urgency</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <strong>{r.code}</strong>
                      <div className="text-muted">{formatLocalTime(r.created_at)}</div>
                    </td>
                    <td>
                      {r.contact_name}
                      <div className="text-muted">{r.contact_phone}</div>
                    </td>
                    <td>
                      <strong>{r.disaster_type}</strong>
                      {r.immediate_danger && <span className="badge badge-critical" style={{ marginLeft: 6 }}>Immediate danger</span>}
                      <div className="text-muted">{r.address || `${r.lat}, ${r.lng}`}</div>
                      <div className="text-muted">Help: {(r.assistance || []).join(', ')}</div>
                    </td>
                    <td>
                      {r.people_affected} affected
                      <div className="text-muted">{r.injured} injured · {r.trapped} trapped</div>
                    </td>
                    <td>
                      {r.urgency ? (
                        <span className={`badge ${urgencyClass(r.urgency)}`}>{r.urgency}</span>
                      ) : (
                        <span className="badge badge-manual">Needs manual review</span>
                      )}
                      {r.urgency_source === 'coordinator' && (
                        <span className="badge badge-neutral" style={{ marginLeft: 4 }}>edited</span>
                      )}
                    </td>
                    <td><span className={`badge ${statusClass(r.status)}`}>{r.status}</span></td>
                    <td>
                      <div className="flex-row">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            setSelectedReq(r);
                            setUrgencyForm({ urgency: r.urgency || 'High', reason: '' });
                            setModalMode('urgency');
                          }}
                        >
                          Set Urgency
                        </button>
                        {r.status === 'pending' && (
                          <>
                            <button type="button" className="btn btn-sm" onClick={() => handleCreateIncident(r)}>
                              Create Incident
                            </button>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => openAttach(r)}>
                              Attach
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => {
                                setSelectedReq(r);
                                setRejectReason('');
                                setModalMode('reject');
                              }}
                            >
                              Reject
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalMode === 'urgency' && selectedReq && (
        <div className="modal-backdrop">
          <div className="modal">
            <h3 style={{ marginTop: 0 }}>Override Urgency ({selectedReq.code})</h3>
            <form onSubmit={handleOverrideUrgency}>
              <div className="form-group">
                <label>Urgency *</label>
                <select
                  className="form-control"
                  value={urgencyForm.urgency}
                  onChange={(e) => setUrgencyForm({ ...urgencyForm, urgency: e.target.value })}
                >
                  {URGENCY_LEVELS.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label>Reason *</label>
                <input
                  className="form-control"
                  value={urgencyForm.reason}
                  onChange={(e) => setUrgencyForm({ ...urgencyForm, reason: e.target.value })}
                  required
                />
              </div>
              <div className="flex-row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModalMode(null)}>Cancel</button>
                <button type="submit" className="btn">Save Urgency</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modalMode === 'attach' && selectedReq && (
        <div className="modal-backdrop">
          <div className="modal">
            <h3 style={{ marginTop: 0 }}>Attach {selectedReq.code} to Incident</h3>
            <form onSubmit={handleAttach}>
              {suggestedIncidents.length === 0 ? (
                <p className="text-muted">No nearby active incidents of the same type found.</p>
              ) : (
                <div className="form-group">
                  <label>Suggested Incidents</label>
                  <select
                    className="form-control"
                    value={attachIncidentId}
                    onChange={(e) => setAttachIncidentId(e.target.value)}
                    required
                  >
                    {suggestedIncidents.map((inc) => (
                      <option key={inc.id} value={inc.id}>
                        #{inc.id} {inc.title} ({inc.distance_km} km away)
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="flex-row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModalMode(null)}>Cancel</button>
                {suggestedIncidents.length > 0 && <button type="submit" className="btn">Attach</button>}
              </div>
            </form>
          </div>
        </div>
      )}

      {modalMode === 'reject' && selectedReq && (
        <div className="modal-backdrop">
          <div className="modal">
            <h3 style={{ marginTop: 0 }}>Reject Request {selectedReq.code}</h3>
            <form onSubmit={handleReject}>
              <div className="form-group">
                <label>Reason *</label>
                <input
                  className="form-control"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  required
                />
              </div>
              <div className="flex-row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModalMode(null)}>Cancel</button>
                <button type="submit" className="btn btn-danger">Reject</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
