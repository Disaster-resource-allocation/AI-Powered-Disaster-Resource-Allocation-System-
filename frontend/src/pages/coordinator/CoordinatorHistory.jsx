import { useEffect, useState, useCallback } from 'react';
import { apiRequest, downloadCsv } from '../../api/client';
import { formatLocalTime } from '../../utils/format';

const ENTITY_TYPES = ['request', 'alert', 'incident', 'allocation', 'assignment', 'responder', 'centre', 'inventory', 'user'];

export default function CoordinatorHistory() {
  const [filters, setFilters] = useState({ from: '', to: '', type: '', actor: '', q: '' });
  const [rows, setRows] = useState([]);
  const [actors, setActors] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const buildParams = useCallback(() => {
    const params = new URLSearchParams({ limit: '50', offset: '0' });
    if (filters.from) params.set('from', filters.from);
    if (filters.to) params.set('to', filters.to);
    if (filters.type) params.set('type', filters.type);
    if (filters.actor) params.set('actor', filters.actor);
    if (filters.q) params.set('q', filters.q);
    return params.toString();
  }, [filters]);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest(`/api/history?${buildParams()}`);
      setRows(data.rows || []);
      setActors(data.actors || []);
      setTotal(data.total ?? 0);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [buildParams]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleExport = async () => {
    setError('');
    try {
      await downloadCsv(`/api/history/export?${buildParams()}`, 'audit_history.csv');
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div>
      <div className="card-header">
        <div>
          <h1 style={{ margin: 0 }}>Audit History</h1>
          <span className="text-muted">Read-only log ({total} total entries)</span>
        </div>
        <button type="button" className="btn btn-secondary" onClick={handleExport}>
          Export CSV
        </button>
      </div>

      {error && <div className="alert-box alert-error">{error}</div>}

      <div className="card">
        <div className="flex-row" style={{ marginBottom: '1rem' }}>
          <input
            type="date"
            className="form-control"
            style={{ width: 150 }}
            value={filters.from}
            onChange={(e) => setFilters({ ...filters, from: e.target.value })}
          />
          <input
            type="date"
            className="form-control"
            style={{ width: 150 }}
            value={filters.to}
            onChange={(e) => setFilters({ ...filters, to: e.target.value })}
          />
          <select
            className="form-control"
            style={{ width: 150 }}
            value={filters.type}
            onChange={(e) => setFilters({ ...filters, type: e.target.value })}
          >
            <option value="">All Types</option>
            {ENTITY_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <select
            className="form-control"
            style={{ width: 170 }}
            value={filters.actor}
            onChange={(e) => setFilters({ ...filters, actor: e.target.value })}
          >
            <option value="">Who: All</option>
            {actors.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <input
            className="form-control"
            style={{ width: 220 }}
            placeholder="Search ID, action, note..."
            value={filters.q}
            onChange={(e) => setFilters({ ...filters, q: e.target.value })}
          />
        </div>

        {loading ? (
          <p>Loading history...</p>
        ) : rows.length === 0 ? (
          <p className="text-muted">No history entries found.</p>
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
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>{formatLocalTime(r.created_at)}</td>
                    <td>{r.entity_type} #{r.entity_id}</td>
                    <td>{r.action}</td>
                    <td>{r.note || '—'}</td>
                    <td>{r.actor}</td>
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
