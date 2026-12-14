import { useEffect, useState, useCallback } from 'react';
import { apiRequest } from '../../api/client';
import { formatLocalTime, statusClass } from '../../utils/format';

export default function CoordinatorInventory() {
  const [centres, setCentres] = useState([]);
  const [items, setItems] = useState([]);
  const [options, setOptions] = useState({ categories: [], resource_types: [] });
  const [filters, setFilters] = useState({ centre_id: '', category: '', resource_type: '', low: false });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [centreModal, setCentreModal] = useState(false);
  const [centreForm, setCentreForm] = useState({ name: '', address: '', lat: '', lng: '' });

  const [itemModal, setItemModal] = useState(null); // null | 'create' | itemObject
  const [itemForm, setItemForm] = useState({
    centre_id: '',
    name: '',
    category: 'Critical supplies',
    resource_type: 'water',
    unit: 'units',
    total_quantity: 0,
    low_stock_threshold: 10,
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (filters.centre_id) params.set('centre_id', filters.centre_id);
      if (filters.category) params.set('category', filters.category);
      if (filters.resource_type) params.set('resource_type', filters.resource_type);
      if (filters.low) params.set('low', '1');

      const [c, inv, opts] = await Promise.all([
        apiRequest('/api/centres'),
        apiRequest(`/api/inventory?${params.toString()}`),
        apiRequest('/api/inventory/options'),
      ]);
      setCentres(Array.isArray(c) ? c : []);
      setItems(Array.isArray(inv) ? inv : []);
      if (opts) setOptions(opts);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreateCentre = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/centres', {
        method: 'POST',
        body: {
          name: centreForm.name.trim(),
          address: centreForm.address.trim(),
          lat: Number(centreForm.lat),
          lng: Number(centreForm.lng),
        },
      });
      setCentreModal(false);
      setCentreForm({ name: '', address: '', lat: '', lng: '' });
      setNotice('Relief centre added.');
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSaveItem = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const payload = {
        ...itemForm,
        centre_id: Number(itemForm.centre_id),
        total_quantity: Number(itemForm.total_quantity),
        low_stock_threshold: Number(itemForm.low_stock_threshold),
      };
      if (itemModal === 'create') {
        await apiRequest('/api/inventory', { method: 'POST', body: payload });
        setNotice('Inventory item added.');
      } else {
        await apiRequest(`/api/inventory/${itemModal.id}`, { method: 'PATCH', body: payload });
        setNotice('Inventory item updated.');
      }
      setItemModal(null);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeleteItem = async (id) => {
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/inventory/${id}`, { method: 'DELETE' });
      setNotice('Item deleted.');
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div>
      <div className="card-header">
        <h1 style={{ margin: 0 }}>Inventory & Relief Centres</h1>
        <div className="flex-row">
          <button type="button" className="btn btn-secondary" onClick={() => setCentreModal(true)}>
            + Add Centre
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setItemForm({
                centre_id: centres[0]?.id || '',
                name: '',
                category: options.categories?.[0] || 'Critical supplies',
                resource_type: options.resource_types?.[0] || 'water',
                unit: 'units',
                total_quantity: 0,
                low_stock_threshold: 10,
              });
              setItemModal('create');
            }}
          >
            + Add Item
          </button>
        </div>
      </div>

      {error && <div className="alert-box alert-error">{error}</div>}
      {notice && <div className="alert-box alert-success">{notice}</div>}

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Relief Centres ({centres.length})</h3>
        <div className="grid-3">
          {centres.map((c) => (
            <div key={c.id} className="stat-card">
              <strong>{c.name}</strong>
              <div className="text-muted">{c.address || `${c.lat}, ${c.lng}`}</div>
              <div className="text-muted" style={{ marginTop: '0.4rem' }}>
                {c.item_count} items · {c.low_stock_count} low stock
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <div className="flex-row" style={{ marginBottom: '1rem' }}>
          <select
            className="form-control"
            style={{ width: 180 }}
            value={filters.centre_id}
            onChange={(e) => setFilters({ ...filters, centre_id: e.target.value })}
          >
            <option value="">All Centres</option>
            {centres.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select
            className="form-control"
            style={{ width: 180 }}
            value={filters.category}
            onChange={(e) => setFilters({ ...filters, category: e.target.value })}
          >
            <option value="">All Categories</option>
            {(options.categories || []).map((cat) => <option key={cat} value={cat}>{cat}</option>)}
          </select>
          <select
            className="form-control"
            style={{ width: 170 }}
            value={filters.resource_type}
            onChange={(e) => setFilters({ ...filters, resource_type: e.target.value })}
          >
            <option value="">All Resource Types</option>
            {(options.resource_types || []).map((rt) => <option key={rt} value={rt}>{rt}</option>)}
          </select>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={filters.low}
              onChange={(e) => setFilters({ ...filters, low: e.target.checked })}
            />
            Low stock only
          </label>
        </div>

        {loading ? (
          <p>Loading inventory...</p>
        ) : items.length === 0 ? (
          <p className="text-muted">No inventory items found.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Centre</th>
                  <th>Category / Type</th>
                  <th>Available / Total</th>
                  <th>Status</th>
                  <th>Updated</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((it) => (
                  <tr key={it.id}>
                    <td><strong>{it.name}</strong></td>
                    <td>{it.centre_name}</td>
                    <td>{it.category} · {it.resource_type}</td>
                    <td>{it.available_quantity} / {it.total_quantity} {it.unit}</td>
                    <td><span className={`badge ${statusClass(it.status)}`}>{it.status}</span></td>
                    <td>{formatLocalTime(it.updated_at)}</td>
                    <td>
                      <div className="flex-row">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            setItemForm({
                              centre_id: it.centre_id,
                              name: it.name,
                              category: it.category,
                              resource_type: it.resource_type,
                              unit: it.unit,
                              total_quantity: it.total_quantity,
                              low_stock_threshold: it.low_stock_threshold,
                            });
                            setItemModal(it);
                          }}
                        >
                          Edit
                        </button>
                        <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDeleteItem(it.id)}>
                          Delete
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

      {centreModal && (
        <div className="modal-backdrop">
          <div className="modal">
            <h3 style={{ marginTop: 0 }}>Add Relief Centre</h3>
            <form onSubmit={handleCreateCentre}>
              <div className="form-group">
                <label>Name *</label>
                <input className="form-control" value={centreForm.name} onChange={(e) => setCentreForm({ ...centreForm, name: e.target.value })} required />
              </div>
              <div className="form-group">
                <label>Address</label>
                <input className="form-control" value={centreForm.address} onChange={(e) => setCentreForm({ ...centreForm, address: e.target.value })} />
              </div>
              <div className="grid-2">
                <div className="form-group">
                  <label>Latitude *</label>
                  <input type="number" step="any" className="form-control" value={centreForm.lat} onChange={(e) => setCentreForm({ ...centreForm, lat: e.target.value })} required />
                </div>
                <div className="form-group">
                  <label>Longitude *</label>
                  <input type="number" step="any" className="form-control" value={centreForm.lng} onChange={(e) => setCentreForm({ ...centreForm, lng: e.target.value })} required />
                </div>
              </div>
              <div className="flex-row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setCentreModal(false)}>Cancel</button>
                <button type="submit" className="btn">Create Centre</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {itemModal && (
        <div className="modal-backdrop">
          <div className="modal">
            <h3 style={{ marginTop: 0 }}>{itemModal === 'create' ? 'Add Inventory Item' : 'Edit Inventory Item'}</h3>
            <form onSubmit={handleSaveItem}>
              <div className="form-group">
                <label>Centre *</label>
                <select className="form-control" value={itemForm.centre_id} onChange={(e) => setItemForm({ ...itemForm, centre_id: e.target.value })} required>
                  {centres.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label>Item Name *</label>
                <input className="form-control" value={itemForm.name} onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })} required />
              </div>
              <div className="grid-2">
                <div className="form-group">
                  <label>Category *</label>
                  <select className="form-control" value={itemForm.category} onChange={(e) => setItemForm({ ...itemForm, category: e.target.value })}>
                    {(options.categories || []).map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label>Resource Type *</label>
                  <select className="form-control" value={itemForm.resource_type} onChange={(e) => setItemForm({ ...itemForm, resource_type: e.target.value })}>
                    {(options.resource_types || []).map((rt) => <option key={rt} value={rt}>{rt}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid-3">
                <div className="form-group">
                  <label>Unit *</label>
                  <input className="form-control" value={itemForm.unit} onChange={(e) => setItemForm({ ...itemForm, unit: e.target.value })} required />
                </div>
                <div className="form-group">
                  <label>Total Quantity *</label>
                  <input type="number" min="0" className="form-control" value={itemForm.total_quantity} onChange={(e) => setItemForm({ ...itemForm, total_quantity: e.target.value })} required />
                </div>
                <div className="form-group">
                  <label>Low Threshold *</label>
                  <input type="number" min="0" className="form-control" value={itemForm.low_stock_threshold} onChange={(e) => setItemForm({ ...itemForm, low_stock_threshold: e.target.value })} required />
                </div>
              </div>
              <div className="flex-row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setItemModal(null)}>Cancel</button>
                <button type="submit" className="btn">Save</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
