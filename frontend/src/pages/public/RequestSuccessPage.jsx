import { useLocation, Link } from 'react-router-dom';

export default function RequestSuccessPage() {
  const { state } = useLocation();
  const code = state?.code;
  const phone = state?.phone;
  const message = state?.message;

  return (
    <div className="card" style={{ maxWidth: 600, margin: '0 auto' }}>
      <h1 style={{ marginTop: 0, color: 'var(--success)' }}>Emergency Request Submitted</h1>
      {message && <p>{message}</p>}

      {code ? (
        <div className="alert-box alert-warning">
          <p style={{ margin: '0 0 0.5rem', fontWeight: 600 }}>Your Tracking Code:</p>
          <div style={{ fontSize: '1.6rem', fontWeight: 700, letterSpacing: '0.05em' }}>{code}</div>
          {phone && (
            <p style={{ margin: '0.5rem 0 0' }}>
              Phone: <strong>{phone}</strong>
            </p>
          )}
          <p style={{ margin: '0.75rem 0 0', fontSize: '0.9rem' }}>
            Please keep both your <strong>tracking code</strong> and <strong>phone number</strong> safe — you will need both to track your request.
          </p>
        </div>
      ) : (
        <p className="text-muted">No tracking code found in navigation state.</p>
      )}

      <div className="flex-row">
        <Link to="/track" className="btn">Track Request</Link>
        <Link to="/" className="btn btn-secondary">Back to Public Incidents</Link>
      </div>
    </div>
  );
}
