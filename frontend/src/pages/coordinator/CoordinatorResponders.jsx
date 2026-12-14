import { useEffect, useState, useCallback } from 'react';
import { apiRequest } from '../../api/client';
import { statusClass } from '../../utils/format';

const RESPONDER_TYPES = ['Rescue', 'Medical', 'Fire', 'Logistics', 'Volunteer'];

export default function CoordinatorResponders() {
  const [filters, setFilters] = useState({ status: '', type: '', q: '' });
  const [responders, setResponders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tempPasswordInfo, setTempPasswordInfo] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    responder_type: 'Rescue',
    base_location: '',
    lat: '',
    lng: '',
  });

  const loadResponders = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (filters.status) params.set('status', filters.status);
      if (filters.type) params.set('type', filters.type);
      if (filters.q) params.set('q', filters.q);
      const data = await apiRequest(`/api/responders?${params.toString()}`);
      setResponders(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    loadResponders();
  }, [loadResponders]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    setTempPasswordInfo('');
    try {
      const res = await apiRequest('/api/responders', {
        method: 'POST',
        body: {
          ...form,
          lat: form.lat !== '' ? Number(form.lat) : undefined,
          lng: form.lng !== '' ? Number(form.lng) : undefined,
        },
      });
      setShowCreate(false);
      setTempPasswordInfo(`Responder ${form.name} created. Temporary password (shown once): ${res.temporary_password}`);
      setForm({ name: '', email: '', phone: '', responder_type: 'Rescue', base_location: '', lat: '', lng: '' });
      await loadResponders();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleToggleActive = async (r) => {
    setError('');
    try {
      const action = r.is_active ? 'deactivate' : 'activate';
      await apiRequest(`/api/responders/${r.id}/${action}`, { method: 'POST' });
      await loadResponders();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleResetPassword = async (r) => {
    setError('');
    setTempPasswordInfo('');
    try {
      const res = await apiRequest(`/api/responders/${r.id}/reset-password`, { method: 'POST' });
      setTempPasswordInfo(`Password reset for ${r.name}. Temporary password (shown once): ${res.temporary_password}`);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div>
      <div className="card-header">
        <h1 style={{ margin: 0 }}>Responders</h1>
        <button type="button" className="btn" onClick={() => setShowCreate(true)}>
          + Add Responder
        </button>
      </div>

      {error && <div className="alert-box alert-error">{error}</div>}
      {tempPasswordInfo && (
        <div className="alert-box alert-warning">
          <strong>{tempPasswordInfo}</strong>
        </div>
      )}

      <div className="card">
        <div className="flex-row" style={{ marginBottom: '1rem' }}>
          <input
            className="form-control"
            style={{ width: 220 }}
            placeholder="Search name, email, phone..."
            value={filters.q}
            onChange={(e) => setFilters({ ...filters, q: e.target.value })}
          />
          <select
            className="form-control"
            style={{ width: 170 }}
            value={filters.status}
            onChange={(e) => setFilters({ ...filters, status: e.target.value })}
          >
            <option value="">All Statuses</option>
            <option value="available">Available</option>
            <option value="on_assignment">On Assignment</option>
            <option value="unavailable">Unavailable</option>
            <option value="deactivated">Deactivated</option>
          </select>
          <select
            className="form-control"
            style={{ width: 160 }}
            value={filters.type}
            onChange={(e) => setFilters({ ...filters, type: e.target.value })}
          >
            <option value="">All Types</option>
            {RESPONDER_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>

        {loading ? (
          <p>Loading responders...</p>
        ) : responders.length === 0 ? (
          <p className="text-muted">No responders found.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Type</th>
                  <th>Base Location</th>
                  <th>Status</th>
                  <th>Current Assignment</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {responders.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <strong>{r.name}</strong>
                      <div className="text-muted">{r.email} · {r.phone}</div>
                    </td>
                    <td>{r.responder_type}</td>
                    <td>{r.base_location || `${r.lat ?? '—'}, ${r.lng ?? '—'}`}</td>
                    <td><span className={`badge ${statusClass(r.status)}`}>{r.status}</span></td>
                    <td>
                      {r.current_assignment
                        ? `${r.current_assignment.incident_title} (${r.current_assignment.status})`
                        : '—'}
                    </td>
                    <td>
                      <div className="flex-row">
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleResetPassword(r)}>
                          Reset Password
                        </button>
                        <button
                          type="button"
                          className={`btn btn-sm ${r.is_active ? 'btn-danger' : 'btn-success'}`}
                          onClick={() => handleToggleActive(r)}
                        >
                          {r.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showCreate && (
        <div className="modal-backdrop">
          <div className="modal">
            <h3 style={{ marginTop: 0 }}>Create Responder Account</h3>
            <form onSubmit={handleCreate}>
              <div className="form-group">
                <label>Name *</label>
                <input className="form-control" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              </div>
              <div className="grid-2">
                <div className="form-group">
                  <label>Email *</label>
                  <input type="email" className="form-control" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
                </div>
                <div className="form-group">
                  <label>Phone *</label>
                  <input className="form-control" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required />
                </div>
              </div>
              <div className="grid-2">
                <div className="form-group">
                  <label>Responder Type</label>
                  <select className="form-control" value={form.responder_type} onChange={(e) => setForm({ ...form, responder_type: e.target.value })}>
                    {RESPONDER_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label>Base Location</label>
                  <input className="form-control" value={form.base_location} onChange={(e) => setForm({ ...form, base_location: e.target.value })} />
                </div>
              </div>
              <div className="grid-2">
                <div className="form-group">
                  <label>Latitude</label>
                  <input type="number" step="any" className="form-control" value={form.lat} onChange={(e) => setForm({ ...form, lat: e.target.value })} />
                </div>
                <div className="form-group">
                  <label>Longitude</label>
                  <input type="number" step="any" className="form-control" value={form.lng} onChange={(e) => setForm({ ...form, lng: e.target.value })} />
                </div>
              </div>
              <div className="flex-row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowCreate(false)}>Cancel</button>
                <button type="submit" className="btn">Create Responder</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
