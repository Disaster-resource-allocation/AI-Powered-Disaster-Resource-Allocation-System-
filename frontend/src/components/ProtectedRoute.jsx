import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function ProtectedRoute({ allowedRole, allowPasswordChange = false, children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return <div className="card">Loading session...</div>;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.must_change_password && !allowPasswordChange) {
    return <Navigate to="/change-password" replace />;
  }

  if (allowedRole && user.role !== allowedRole) {
    return <Navigate to={user.role === 'coordinator' ? '/coordinator' : '/responder'} replace />;
  }

  return children;
}
