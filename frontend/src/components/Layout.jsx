import { NavLink, Link, useNavigate } from 'react-router-dom';
import { ShieldAlert, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Layout({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <Link to="/" className="topbar-brand">
          <ShieldAlert size={20} />
          <span>DRAS · Disaster Response</span>
        </Link>

        <nav className="topbar-nav">
          {!user && (
            <>
              <NavLink to="/" end>Public Incidents</NavLink>
              <NavLink to="/request">Request Help</NavLink>
              <NavLink to="/track">Track Request</NavLink>
              <NavLink to="/login">Staff Login</NavLink>
            </>
          )}

          {user && user.role === 'coordinator' && (
            <>
              <NavLink to="/coordinator" end>Dashboard</NavLink>
              <NavLink to="/coordinator/alerts">Alerts</NavLink>
              <NavLink to="/coordinator/requests">Requests</NavLink>
              <NavLink to="/coordinator/incidents">Incidents</NavLink>
              <NavLink to="/coordinator/allocations">Allocations</NavLink>
              <NavLink to="/coordinator/inventory">Inventory</NavLink>
              <NavLink to="/coordinator/responders">Responders</NavLink>
              <NavLink to="/coordinator/history">History</NavLink>
              <button type="button" className="nav-link" onClick={handleLogout}>
                <LogOut size={15} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                Logout ({user.name})
              </button>
            </>
          )}

          {user && user.role === 'responder' && (
            <>
              <NavLink to="/responder" end>My Assignments</NavLink>
              <button type="button" className="nav-link" onClick={handleLogout}>
                <LogOut size={15} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                Logout ({user.name})
              </button>
            </>
          )}
        </nav>
      </header>

      <main className="main-content">{children}</main>
    </div>
  );
}
