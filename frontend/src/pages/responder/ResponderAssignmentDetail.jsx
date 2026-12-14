import { useEffect, useState, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { apiRequest } from '../../api/client';
import { urgencyClass, statusClass, formatLocalTime } from '../../utils/format';

export default function ResponderAssignmentDetail() {
  const { id } = useParams();
  const [assignment, setAssignment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [declineReason, setDeclineReason] = useState('');
  const [showDecline, setShowDecline] = useState(false);
  const [statusNote, setStatusNote] = useState('');

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest(`/api/me/assignments/${id}`);
      setAssignment(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleAccept = async () => {
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/me/assignments/${id}/accept`, { method: 'POST' });
      setNotice('Assignment accepted.');
      await loadDetail();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDecline = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/me/assignments/${id}/decline`, {
        method: 'POST',
        body: { reason: declineReason.trim() },
      });
      setShowDecline(false);
      setNotice('Assignment declined.');
      await loadDetail();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleUpdateStatus = async (nextStatus) => {
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/me/assignments/${id}/status`, {
        method: 'PATCH',
        body: { status: nextStatus, note: statusNote.trim() || undefined },
      });
      setStatusNote('');
      setNotice(`Status updated to ${nextStatus}.`);
      await loadDetail();
    } catch (err) {
      setError(err.message);
    }
  };

  if (loading) return <div className="card">Loading assignment...</div>;
  if (!assignment) return <div className="card alert-box alert-error">{error || 'Assignment not found.'}</div>;

  const inc = assignment.incident || {};
  const pickups = assignment.pickups || [];
  const contacts = assignment.contacts || [];

  return (
    <div>
      <div className="card-header">
        <div>
          <Link to="/responder">← Back to My Assignments</Link>
          <h1 style={{ margin: '0.25rem 0 0' }}>{inc.title || assignment.incident_title}</h1>
        </div>
        {assignment.maps_link && (
          <a href={assignment.maps_link} target="_blank" rel="noreferrer" className="btn">
            Open in Google Maps
          </a>
        )}
      </div>

      {error && <div className="alert-box alert-error">{error}</div>}
      {notice && <div className="alert-box alert-success">{notice}</div>}

      <div className="card">
        <div className="flex-row" style={{ justifyContent: 'space-between' }}>
          <div className="flex-row">
            <span className={`badge ${urgencyClass(inc.urgency || assignment.urgency)}`}>
              {inc.urgency || assignment.urgency}
            </span>
            <span className={`badge ${statusClass(assignment.status)}`}>{assignment.status}</span>
          </div>
          <span className="text-muted">Updated {formatLocalTime(assignment.updated_at)}</span>
        </div>

        <p style={{ marginTop: '0.75rem' }}>
          <strong>Type:</strong> {inc.disaster_type} · <strong>Area:</strong> {inc.area || 'N/A'} ·{' '}
          <strong>People Affected:</strong> {inc.people_affected} ({inc.injured} injured, {inc.trapped} trapped)
        </p>

        {assignment.status === 'notified' && (
          <div className="flex-row" style={{ marginTop: '1rem' }}>
            <button type="button" className="btn btn-success" onClick={handleAccept}>
              Accept Assignment
            </button>
            <button type="button" className="btn btn-danger" onClick={() => setShowDecline(true)}>
              Decline
            </button>
          </div>
        )}

        {(assignment.status === 'accepted' || assignment.status === 'in_progress') && (
          <div style={{ marginTop: '1rem', borderTop: '1px solid var(--border)', paddingTop: '1rem' }}>
            <div className="form-group">
              <label>Progress Note (optional)</label>
              <input
                className="form-control"
                placeholder="e.g. Picked up supplies, en route..."
                value={statusNote}
                onChange={(e) => setStatusNote(e.target.value)}
              />
            </div>
            <div className="flex-row">
              {assignment.status === 'accepted' && (
                <button type="button" className="btn" onClick={() => handleUpdateStatus('in_progress')}>
                  Mark In Progress
                </button>
              )}
              {assignment.status === 'in_progress' && (
                <button type="button" className="btn btn-success" onClick={() => handleUpdateStatus('completed')}>
                  Mark Completed
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="grid-2">
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Pickups</h3>
          {pickups.length === 0 ? (
            <p className="text-muted">No pickups listed.</p>
          ) : (
            <ul style={{ paddingLeft: '1.1rem' }}>
              {pickups.map((p, idx) => (
                <li key={idx} style={{ marginBottom: '0.6rem' }}>
                  <strong>{p.item}</strong>: {p.quantity} {p.unit} from <strong>{p.centre}</strong>
                  {p.maps_link && (
                    <div>
                      <a href={p.maps_link} target="_blank" rel="noreferrer">Directions to {p.centre}</a>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card">
          <h3 style={{ marginTop: 0 }}>Victim Contacts</h3>
          {contacts.length === 0 ? (
            <p className="text-muted">No contacts available.</p>
          ) : (
            <ul style={{ paddingLeft: '1.1rem' }}>
              {contacts.map((c, idx) => (
                <li key={idx} style={{ marginBottom: '0.5rem' }}>
                  <strong>{c.code}</strong> — {c.name} ({c.phone})
                  {c.address && <div className="text-muted">{c.address}</div>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {showDecline && (
        <div className="modal-backdrop">
          <div className="modal">
            <h3 style={{ marginTop: 0 }}>Decline Assignment</h3>
            <form onSubmit={handleDecline}>
              <div className="form-group">
                <label>Reason *</label>
                <input
                  className="form-control"
                  value={declineReason}
                  onChange={(e) => setDeclineReason(e.target.value)}
                  required
                />
              </div>
              <div className="flex-row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowDecline(false)}>Cancel</button>
                <button type="submit" className="btn btn-danger">Confirm Decline</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
