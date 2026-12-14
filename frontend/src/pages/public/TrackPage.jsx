import { useState } from 'react';
import { apiRequest } from '../../api/client';
import { formatLocalTime } from '../../utils/format';

export default function TrackPage() {
  const [code, setCode] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setResult(null);
    setLoading(true);
    try {
      const data = await apiRequest('/api/requests/track', {
        method: 'POST',
        body: { code: code.trim(), contact_phone: contactPhone.trim() },
        auth: false,
      });
      setResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ maxWidth: 650, margin: '0 auto' }}>
      <div className="card">
        <h1 style={{ marginTop: 0 }}>Track Your Request</h1>
        <p className="text-muted">
          Enter your request code (e.g. REQ-1001) and the same phone number you used when submitting.
        </p>

        {error && <div className="alert-box alert-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="grid-2">
            <div className="form-group">
              <label htmlFor="track_code">Request Code</label>
              <input
                id="track_code"
                className="form-control"
                placeholder="REQ-1001"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="track_phone">Contact Phone</label>
              <input
                id="track_phone"
                className="form-control"
                placeholder="98450 12345"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                required
              />
            </div>
          </div>
          <button type="submit" className="btn" disabled={loading}>
            {loading ? 'Checking...' : 'Track Request'}
          </button>
        </form>
      </div>

      {result && (
        <div className="card">
          <div className="card-header">
            <div>
              <h2 style={{ margin: 0 }}>{result.code || code}</h2>
              {result.disaster_type && (
                <span className="text-muted">Disaster Type: {result.disaster_type}</span>
              )}
            </div>
            <span className={`badge ${result.status === 'Rejected' ? 'badge-critical' : 'badge-low'}`}>
              {result.status}
            </span>
          </div>

          {result.status === 'Rejected' && result.reason && (
            <div className="alert-box alert-error">
              <strong>Rejection Reason:</strong> {result.reason}
            </div>
          )}

          {Array.isArray(result.steps) && (
            <ul className="timeline">
              {result.steps.map((step, idx) => (
                <li key={idx} className="timeline-item">
                  <span className={`timeline-dot ${step.done ? 'done' : ''}`} />
                  <div>
                    <div style={{ fontWeight: step.done ? 600 : 400 }}>{step.label}</div>
                    {step.at && <div className="text-muted">{formatLocalTime(step.at)}</div>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
