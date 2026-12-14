import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { apiRequest } from '../../api/client';
import { formatLocalTime, urgencyClass, statusClass } from '../../utils/format';

export default function ResponderDashboard() {
  const [statusTab, setStatusTab] = useState('new');
  const [assignments, setAssignments] = useState([]);
  const [available, setAvailable] = useState(true);
  const [notifications, setNotifications] = useState([]);
  const [unread, setUnread] = useState(0);
  const [showNotifs, setShowNotifs] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadAssignments = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest(`/api/me/assignments?status=${statusTab}`);
      setAssignments(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [statusTab]);

  const loadNotifications = useCallback(async () => {
    try {
      const data = await apiRequest('/api/me/notifications');
      setNotifications(data.notifications || []);
      setUnread(data.unread ?? 0);
    } catch {
      // ignore background poll errors
    }
  }, []);

  useEffect(() => {
    loadAssignments();
  }, [loadAssignments]);

  useEffect(() => {
    loadNotifications();
    const timer = setInterval(loadNotifications, 30000);
    return () => clearInterval(timer);
  }, [loadNotifications]);

  const handleToggleAvailability = async () => {
    const next = !available;
    setError('');
    try {
      await apiRequest('/api/me/availability', {
        method: 'PATCH',
        body: { available: next },
      });
      setAvailable(next);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleMarkRead = async (id) => {
    try {
      await apiRequest(`/api/me/notifications/${id}/read`, { method: 'POST' });
      await loadNotifications();
    } catch {
      // ignore
    }
  };

  return (
    <div>
      <div className="card-header">
        <h1 style={{ margin: 0 }}>My Assignments</h1>
        <div className="flex-row">
          <button
            type="button"
            className={`btn btn-sm ${available ? 'btn-success' : 'btn-secondary'}`}
            onClick={handleToggleAvailability}
          >
            {available ? 'Available: ON' : 'Available: OFF'}
          </button>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setShowNotifs((v) => !v)}
          >
            <Bell size={16} />
            Notifications {unread > 0 && <span className="badge badge-critical">{unread}</span>}
          </button>
        </div>
      </div>

      {error && <div className="alert-box alert-error">{error}</div>}

      {showNotifs && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Notifications</h3>
          {notifications.length === 0 ? (
            <p className="text-muted">No notifications.</p>
          ) : (
            <ul style={{ paddingLeft: '1.1rem', margin: 0 }}>
              {notifications.map((n) => (
                <li key={n.id} style={{ marginBottom: '0.5rem', opacity: n.is_read ? 0.65 : 1 }}>
                  <Link to={`/responder/assignments/${n.assignment_id}`}>{n.message}</Link>
                  <span className="text-muted" style={{ marginLeft: 8 }}>{formatLocalTime(n.created_at)}</span>
                  {!n.is_read && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ marginLeft: 8 }}
                      onClick={() => handleMarkRead(n.id)}
                    >
                      Mark read
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="card">
        <div className="tabs">
          {[
            { key: 'new', label: 'New' },
            { key: 'active', label: 'Active' },
            { key: 'completed', label: 'Completed' },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              className={`tab-btn ${statusTab === t.key ? 'active' : ''}`}
              onClick={() => setStatusTab(t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>

        {loading ? (
          <p>Loading assignments...</p>
        ) : assignments.length === 0 ? (
          <p className="text-muted">No assignments in this tab.</p>
        ) : (
          <div className="grid-2">
            {assignments.map((a) => (
              <div key={a.id} className="card" style={{ marginBottom: 0 }}>
                <div className="card-header" style={{ marginBottom: '0.5rem' }}>
                  <span className={`badge ${urgencyClass(a.urgency)}`}>{a.urgency}</span>
                  <span className={`badge ${statusClass(a.status)}`}>{a.status}</span>
                </div>
                <h3 style={{ margin: '0.25rem 0' }}>{a.incident_title}</h3>
                {a.area && <p className="text-muted" style={{ margin: '0.2rem 0' }}>Area: {a.area}</p>}
                {a.task && <p style={{ margin: '0.4rem 0' }}>{a.task}</p>}
                <div className="flex-row" style={{ justifyContent: 'space-between', marginTop: '0.6rem' }}>
                  <span className="text-muted">{formatLocalTime(a.updated_at)}</span>
                  <Link to={`/responder/assignments/${a.id}`} className="btn btn-sm">
                    Open Assignment
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
