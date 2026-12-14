import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiRequest } from '../../api/client';
import { DISASTER_TYPES } from '../../utils/format';

const initialForm = {
  contact_name: '',
  contact_phone: '',
  disaster_type: 'Flood',
  address: '',
  lat: '',
  lng: '',
  people_affected: 1,
  injured: 0,
  trapped: 0,
  immediate_danger: false,
  urgent_medical_need: false,
  assistance: [],
  other_assistance: '',
  description: '',
};

export default function RequestPage() {
  const navigate = useNavigate();
  const [options, setOptions] = useState({ disaster_types: DISASTER_TYPES, assistance: [] });
  const [form, setForm] = useState(initialForm);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [locating, setLocating] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  useEffect(() => {
    apiRequest('/api/public/form-options', { auth: false })
      .then((data) => {
        if (data) setOptions(data);
      })
      .catch(() => {
        // fallback to defaults
      });
  }, []);

  const handleField = (name, value) => {
    setForm((prev) => {
      const next = { ...prev, [name]: value };
      if (name === 'urgent_medical_need' && value === true) {
        if (!next.assistance.includes('medical')) {
          next.assistance = [...next.assistance, 'medical'];
        }
      }
      return next;
    });
  };

  const toggleAssistance = (code) => {
    setForm((prev) => {
      const exists = prev.assistance.includes(code);
      const nextAssistance = exists
        ? prev.assistance.filter((c) => c !== code)
        : [...prev.assistance, code];
      return { ...prev, assistance: nextAssistance };
    });
  };

  const handleUseLocation = () => {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by your browser.');
      return;
    }
    setLocating(true);
    setError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((prev) => ({
          ...prev,
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        }));
        setLocating(false);
      },
      (err) => {
        setError(`Could not get location: ${err.message}`);
        setLocating(false);
      }
    );
  };

  const validate = () => {
    if (!form.contact_name.trim()) return 'Contact name is required.';
    const digits = form.contact_phone.replace(/[\s-]/g, '').replace(/^\+/, '');
    if (!/^\d{10,15}$/.test(digits)) {
      return 'Contact phone must have 10 to 15 digits (spaces, dashes, and leading + are allowed).';
    }
    if (!form.disaster_type) return 'Disaster type is required.';
    const hasAddress = Boolean(form.address.trim());
    const hasCoords = form.lat !== '' && form.lng !== '';
    if (!hasAddress && !hasCoords) {
      return 'Please provide an address or use your current location (lat and lng).';
    }
    const affected = Number(form.people_affected);
    const injured = Number(form.injured || 0);
    const trapped = Number(form.trapped || 0);
    if (!Number.isFinite(affected) || affected < 1) {
      return 'People affected must be at least 1.';
    }
    if (affected < injured || affected < trapped) {
      return 'People affected cannot be less than injured or trapped.';
    }
    if (form.assistance.length === 0) {
      return 'Please select at least one assistance type.';
    }
    if (form.assistance.includes('other') && !form.other_assistance.trim()) {
      return 'Please describe the other assistance needed.';
    }
    return '';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const payload = {
        contact_name: form.contact_name.trim(),
        contact_phone: form.contact_phone.trim(),
        disaster_type: form.disaster_type,
        address: form.address.trim() || undefined,
        lat: form.lat !== '' ? Number(form.lat) : undefined,
        lng: form.lng !== '' ? Number(form.lng) : undefined,
        people_affected: Number(form.people_affected),
        injured: Number(form.injured || 0),
        trapped: Number(form.trapped || 0),
        immediate_danger: Boolean(form.immediate_danger),
        urgent_medical_need: Boolean(form.urgent_medical_need),
        assistance: form.assistance,
        other_assistance: form.other_assistance.trim(),
        description: form.description.trim(),
      };
      const res = await apiRequest('/api/requests', {
        method: 'POST',
        body: payload,
        auth: false,
      });
      navigate('/request/success', {
        state: { code: res.code, phone: form.contact_phone.trim(), message: res.message },
      });
    } catch (err) {
      if (err.status === 429) {
        setError('Too many requests from this phone number. Please call 112 for immediate emergency help.');
      } else {
        setError(err.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="card" style={{ maxWidth: 760, margin: '0 auto' }}>
      <div className="card-header">
        <div>
          <h1 style={{ margin: 0 }}>Request Emergency Help</h1>
          <p className="text-muted" style={{ margin: '0.25rem 0 0' }}>
            No login required. Submit your location and needs for immediate coordination.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setShowClearConfirm(true)}
        >
          Clear Form
        </button>
      </div>

      {error && <div className="alert-box alert-error">{error}</div>}

      <form onSubmit={handleSubmit}>
        <div className="grid-2">
          <div className="form-group">
            <label htmlFor="contact_name">Contact Name *</label>
            <input
              id="contact_name"
              className="form-control"
              value={form.contact_name}
              onChange={(e) => handleField('contact_name', e.target.value)}
              required
            />
          </div>
          <div className="form-group">
            <label htmlFor="contact_phone">Contact Phone * (10–15 digits)</label>
            <input
              id="contact_phone"
              className="form-control"
              placeholder="+91 98450 12345"
              value={form.contact_phone}
              onChange={(e) => handleField('contact_phone', e.target.value)}
              required
            />
          </div>
        </div>

        <div className="form-group">
          <label htmlFor="disaster_type">Disaster Type *</label>
          <select
            id="disaster_type"
            className="form-control"
            value={form.disaster_type}
            onChange={(e) => handleField('disaster_type', e.target.value)}
          >
            {(options.disaster_types || DISASTER_TYPES).map((dt) => (
              <option key={dt} value={dt}>{dt}</option>
            ))}
          </select>
        </div>

        <div className="form-group">
          <label htmlFor="address">Address / Landmark (or use coordinates below)</label>
          <input
            id="address"
            className="form-control"
            value={form.address}
            onChange={(e) => handleField('address', e.target.value)}
          />
        </div>

        <div className="grid-3" style={{ alignItems: 'end' }}>
          <div className="form-group">
            <label htmlFor="lat">Latitude</label>
            <input
              id="lat"
              type="number"
              step="any"
              className="form-control"
              value={form.lat}
              onChange={(e) => handleField('lat', e.target.value)}
            />
          </div>
          <div className="form-group">
            <label htmlFor="lng">Longitude</label>
            <input
              id="lng"
              type="number"
              step="any"
              className="form-control"
              value={form.lng}
              onChange={(e) => handleField('lng', e.target.value)}
            />
          </div>
          <div className="form-group">
            <button
              type="button"
              className="btn btn-secondary"
              style={{ width: '100%' }}
              onClick={handleUseLocation}
              disabled={locating}
            >
              {locating ? 'Locating...' : 'Use my current location'}
            </button>
          </div>
        </div>

        <div className="grid-3">
          <div className="form-group">
            <label htmlFor="people_affected">People Affected *</label>
            <input
              id="people_affected"
              type="number"
              min="1"
              className="form-control"
              value={form.people_affected}
              onChange={(e) => handleField('people_affected', e.target.value)}
              required
            />
          </div>
          <div className="form-group">
            <label htmlFor="injured">Injured</label>
            <input
              id="injured"
              type="number"
              min="0"
              className="form-control"
              value={form.injured}
              onChange={(e) => handleField('injured', e.target.value)}
            />
          </div>
          <div className="form-group">
            <label htmlFor="trapped">Trapped</label>
            <input
              id="trapped"
              type="number"
              min="0"
              className="form-control"
              value={form.trapped}
              onChange={(e) => handleField('trapped', e.target.value)}
            />
          </div>
        </div>

        <div className="flex-row" style={{ marginBottom: '1rem', gap: '1.5rem' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={form.immediate_danger}
              onChange={(e) => handleField('immediate_danger', e.target.checked)}
            />
            Immediate Danger
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={form.urgent_medical_need}
              onChange={(e) => handleField('urgent_medical_need', e.target.checked)}
            />
            Urgent Medical Need
          </label>
        </div>

        <div className="form-group">
          <label>Assistance Needed * (select at least one)</label>
          <div className="grid-3" style={{ gap: '0.5rem' }}>
            {(options.assistance || []).map((item) => (
              <label key={item.code} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 400, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={form.assistance.includes(item.code)}
                  onChange={() => toggleAssistance(item.code)}
                />
                {item.label}
              </label>
            ))}
          </div>
        </div>

        {form.assistance.includes('other') && (
          <div className="form-group">
            <label htmlFor="other_assistance">Other Assistance Details *</label>
            <input
              id="other_assistance"
              className="form-control"
              value={form.other_assistance}
              onChange={(e) => handleField('other_assistance', e.target.value)}
              required
            />
          </div>
        )}

        <div className="form-group">
          <label htmlFor="description">Additional Description (optional)</label>
          <textarea
            id="description"
            rows="3"
            className="form-control"
            value={form.description}
            onChange={(e) => handleField('description', e.target.value)}
          />
        </div>

        <button type="submit" className="btn btn-danger" disabled={submitting}>
          {submitting ? 'Submitting...' : 'Submit Emergency Request'}
        </button>
      </form>

      {showClearConfirm && (
        <div className="modal-backdrop">
          <div className="modal">
            <h3 style={{ marginTop: 0 }}>Clear Form?</h3>
            <p>This will reset all fields you have entered.</p>
            <div className="flex-row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setShowClearConfirm(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  setForm(initialForm);
                  setError('');
                  setShowClearConfirm(false);
                }}
              >
                Yes, Clear Form
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
