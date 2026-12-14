import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../../api/client';
import { urgencyClass, statusClass } from '../../utils/format';

const STATUS_FILTERS = [
  { value: '', label: 'All Active' },
  { value: 'not_allocated', label: 'Not Allocated' },
  { value: 'awaiting_approval', label: 'Awaiting Approval' },
  { value: 'allocated', label: 'Allocated' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'completed', label: 'Completed' },
];

export default function CoordinatorAllocations() {
  const [status, setStatus] = useState('');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadList = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = status ? `?status=${status}` : '';
      const data = await apiRequest(`/api/allocations${qs}`);
      setItems(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  return (
    <div>
      <div className="card-header">
        <h1 style={{ margin: 0 }}>Resource Allocations</h1>
      </div>

      {error && <div className="alert-box alert-error">{error}</div>}

      <div className="card">
        <div className="tabs">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              className={`tab-btn ${status === f.value ? 'active' : ''}`}
              onClick={() => setStatus(f.value)}
            >
              {f.label}
            </button>
          ))}
        </div>

        {loading ? (
          <p>Loading allocations...</p>
        ) : items.length === 0 ? (
          <p className="text-muted">No incidents match this filter.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Incident</th>
                  <th>Urgency</th>
                  <th>Allocation Status</th>
                  <th>Items Allocated</th>
                  <th>Shortages</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {items.map((inc) => (
                  <tr key={inc.id}>
                    <td>
                      <strong>{inc.title}</strong>
                      <div className="text-muted">{inc.disaster_type} · {inc.area || 'N/A'}</div>
                    </td>
                    <td><span className={`badge ${urgencyClass(inc.urgency)}`}>{inc.urgency}</span></td>
                    <td><span className={`badge ${statusClass(inc.allocation_status)}`}>{inc.allocation_status}</span></td>
                    <td>{inc.items_allocated ?? 0}</td>
                    <td>
                      {inc.shortage_count > 0 ? (
                        <span className="badge badge-critical">{inc.shortage_count} shortages</span>
                      ) : (
                        <span className="text-muted">None</span>
                      )}
                    </td>
                    <td>
                      <Link to={`/coordinator/allocations/${inc.id}`} className="btn btn-sm">
                        Manage
                      </Link>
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
