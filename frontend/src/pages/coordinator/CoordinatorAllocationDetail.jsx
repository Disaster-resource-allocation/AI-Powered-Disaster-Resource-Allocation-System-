import { useEffect, useState, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { apiRequest } from '../../api/client';
import { urgencyClass, statusClass, formatLocalTime } from '../../utils/format';

export default function CoordinatorAllocationDetail() {
  const { incidentId } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selectedResponders, setSelectedResponders] = useState([]);
  const [editQuantities, setEditQuantities] = useState({});

  const syncFromData = (res) => {
    setData(res);
    setSelectedResponders(res.preselected_responder_ids || []);
    const qMap = {};
    (res.lines || []).forEach((l) => {
      if (l.status === 'proposed') {
        qMap[l.item_id] = l.quantity;
      }
    });
    setEditQuantities(qMap);
  };

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest(`/api/allocations/${incidentId}`);
      syncFromData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [incidentId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleRecommend = async () => {
    setError('');
    setNotice('');
    try {
      const res = await apiRequest(`/api/allocations/${incidentId}/recommend`, { method: 'POST' });
      syncFromData(res);
      setNotice('Allocation recommendation generated.');
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSaveModify = async () => {
    setError('');
    setNotice('');
    try {
      const lines = Object.entries(editQuantities)
        .map(([item_id, quantity]) => ({ item_id: Number(item_id), quantity: Number(quantity) }))
        .filter((l) => l.quantity > 0);
      await apiRequest(`/api/allocations/${incidentId}`, {
        method: 'PUT',
        body: { lines },
      });
      setNotice('Proposed lines updated.');
      await loadDetail();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleApprove = async () => {
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/allocations/${incidentId}/approve`, {
        method: 'POST',
        body: { responder_ids: selectedResponders },
      });
      setNotice('Allocation approved, stock deducted, and responders notified.');
      await loadDetail();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDiscard = async () => {
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/allocations/${incidentId}`, { method: 'DELETE' });
      setNotice('Pending recommendation discarded.');
      await loadDetail();
    } catch (err) {
      setError(err.message);
    }
  };

  const toggleResponder = (id) => {
    setSelectedResponders((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  if (loading) return <div className="card">Loading allocation...</div>;
  if (!data) return <div className="card alert-box alert-error">{error || 'Not found.'}</div>;

  const { incident, allocation_status, needs = [], lines = [], shortages = [], stock = [], suggested_responders = [], assignments = [] } = data;
  const proposedLines = lines.filter((l) => l.status === 'proposed');
  const hasProposed = proposedLines.length > 0;

  return (
    <div>
      <div className="card-header">
        <div>
          <Link to="/coordinator/allocations">← Back to Allocations</Link>
          <h1 style={{ margin: '0.25rem 0 0' }}>{incident?.title}</h1>
          <div className="flex-row" style={{ marginTop: '0.25rem' }}>
            <span className={`badge ${urgencyClass(incident?.urgency)}`}>{incident?.urgency}</span>
            <span className={`badge ${statusClass(allocation_status)}`}>{allocation_status}</span>
          </div>
        </div>
        <div className="flex-row">
          <button type="button" className="btn" onClick={handleRecommend}>
            Recommend Allocation
          </button>
          {hasProposed && (
            <button type="button" className="btn btn-danger" onClick={handleDiscard}>
              Discard Proposal
            </button>
          )}
        </div>
      </div>

      {error && <div className="alert-box alert-error">{error}</div>}
      {notice && <div className="alert-box alert-success">{notice}</div>}

      {shortages.length > 0 && (
        <div className="alert-box alert-error">
          <strong>Resource Shortages:</strong>
          <ul style={{ margin: '0.4rem 0 0', paddingLeft: '1.2rem' }}>
            {shortages.map((s, i) => (
              <li key={i}>
                {s.resource_type}: required {s.required}, allocated {s.allocated}, shortfall {s.shortfall}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Needs Summary</h3>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Resource Type</th>
                <th>Needed</th>
                <th>Approved</th>
                <th>Proposed</th>
                <th>Shortage</th>
              </tr>
            </thead>
            <tbody>
              {needs.map((n, i) => (
                <tr key={i}>
                  <td style={{ textTransform: 'capitalize' }}>{n.resource_type}</td>
                  <td>{n.needed}</td>
                  <td>{n.approved}</td>
                  <td>{n.proposed}</td>
                  <td>{n.shortage > 0 ? <span className="badge badge-critical">{n.shortage}</span> : 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h3 style={{ margin: 0 }}>Allocation Lines</h3>
          <div className="flex-row">
            {hasProposed && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleSaveModify}>
                Save Modified Quantities
              </button>
            )}
            <button type="button" className="btn btn-success btn-sm" onClick={handleApprove} disabled={!hasProposed}>
              Approve Allocation
            </button>
          </div>
        </div>
        {lines.length === 0 ? (
          <p className="text-muted">No allocation lines yet. Click &quot;Recommend Allocation&quot; to generate.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Centre</th>
                  <th>Type</th>
                  <th>Quantity</th>
                  <th>Distance</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.id}>
                    <td>{l.item_name}</td>
                    <td>{l.centre_name}</td>
                    <td>{l.resource_type}</td>
                    <td>
                      {l.status === 'proposed' ? (
                        <input
                          type="number"
                          min="0"
                          className="form-control"
                          style={{ width: 90 }}
                          value={editQuantities[l.item_id] ?? l.quantity}
                          onChange={(e) => setEditQuantities({ ...editQuantities, [l.item_id]: e.target.value })}
                        />
                      ) : (
                        `${l.quantity} ${l.unit}`
                      )}
                    </td>
                    <td>{l.distance_km} km</td>
                    <td><span className={`badge ${statusClass(l.status)}`}>{l.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="grid-2">
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Suggested Responders</h3>
          {suggested_responders.length === 0 ? (
            <p className="text-muted">No suggested responders.</p>
          ) : (
            suggested_responders.map((r) => (
              <label key={r.id} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.45rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={selectedResponders.includes(r.id)}
                  onChange={() => toggleResponder(r.id)}
                />
                <span>
                  <strong>{r.name}</strong> ({r.responder_type}) — {r.distance_km} km
                </span>
              </label>
            ))
          )}
        </div>

        <div className="card">
          <h3 style={{ marginTop: 0 }}>Responder Assignments</h3>
          {assignments.length === 0 ? (
            <p className="text-muted">No assignments yet.</p>
          ) : (
            <ul>
              {assignments.map((a) => (
                <li key={a.id} style={{ marginBottom: '0.4rem' }}>
                  <strong>{a.responder_name}</strong> —{' '}
                  <span className={`badge ${statusClass(a.status)}`}>{a.status}</span>
                  <div className="text-muted">Updated {formatLocalTime(a.updated_at)}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Available Stock (Read-Only)</h3>
        {stock.length === 0 ? (
          <p className="text-muted">No stock data.</p>
        ) : (
          stock.map((c) => (
            <div key={c.centre_id} style={{ marginBottom: '0.75rem' }}>
              <strong>{c.centre_name}</strong> ({c.distance_km} km)
              <ul style={{ margin: '0.25rem 0', paddingLeft: '1.2rem' }}>
                {(c.items || []).map((it) => (
                  <li key={it.item_id}>
                    {it.name} ({it.resource_type}): {it.available} {it.unit}
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
