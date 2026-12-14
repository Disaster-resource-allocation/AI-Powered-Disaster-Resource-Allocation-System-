import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';

import HomePage from './pages/public/HomePage';
import IncidentPublicPage from './pages/public/IncidentPublicPage';
import RequestPage from './pages/public/RequestPage';
import RequestSuccessPage from './pages/public/RequestSuccessPage';
import TrackPage from './pages/public/TrackPage';
import LoginPage from './pages/auth/LoginPage';
import ChangePasswordPage from './pages/auth/ChangePasswordPage';

import CoordinatorDashboard from './pages/coordinator/CoordinatorDashboard';
import CoordinatorAlerts from './pages/coordinator/CoordinatorAlerts';
import CoordinatorRequests from './pages/coordinator/CoordinatorRequests';
import CoordinatorIncidents from './pages/coordinator/CoordinatorIncidents';
import CoordinatorIncidentDetail from './pages/coordinator/CoordinatorIncidentDetail';
import CoordinatorAllocations from './pages/coordinator/CoordinatorAllocations';
import CoordinatorAllocationDetail from './pages/coordinator/CoordinatorAllocationDetail';
import CoordinatorInventory from './pages/coordinator/CoordinatorInventory';
import CoordinatorResponders from './pages/coordinator/CoordinatorResponders';
import CoordinatorHistory from './pages/coordinator/CoordinatorHistory';

import ResponderDashboard from './pages/responder/ResponderDashboard';
import ResponderAssignmentDetail from './pages/responder/ResponderAssignmentDetail';

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Layout>
          <Routes>
            {/* Public routes */}
            <Route path="/" element={<HomePage />} />
            <Route path="/incident/:id" element={<IncidentPublicPage />} />
            <Route path="/request" element={<RequestPage />} />
            <Route path="/request/success" element={<RequestSuccessPage />} />
            <Route path="/track" element={<TrackPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/change-password"
              element={
                <ProtectedRoute allowPasswordChange>
                  <ChangePasswordPage />
                </ProtectedRoute>
              }
            />

            {/* Coordinator routes */}
            <Route
              path="/coordinator"
              element={
                <ProtectedRoute allowedRole="coordinator">
                  <CoordinatorDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/coordinator/alerts"
              element={
                <ProtectedRoute allowedRole="coordinator">
                  <CoordinatorAlerts />
                </ProtectedRoute>
              }
            />
            <Route
              path="/coordinator/requests"
              element={
                <ProtectedRoute allowedRole="coordinator">
                  <CoordinatorRequests />
                </ProtectedRoute>
              }
            />
            <Route
              path="/coordinator/incidents"
              element={
                <ProtectedRoute allowedRole="coordinator">
                  <CoordinatorIncidents />
                </ProtectedRoute>
              }
            />
            <Route
              path="/coordinator/incidents/:id"
              element={
                <ProtectedRoute allowedRole="coordinator">
                  <CoordinatorIncidentDetail />
                </ProtectedRoute>
              }
            />
            <Route
              path="/coordinator/allocations"
              element={
                <ProtectedRoute allowedRole="coordinator">
                  <CoordinatorAllocations />
                </ProtectedRoute>
              }
            />
            <Route
              path="/coordinator/allocations/:incidentId"
              element={
                <ProtectedRoute allowedRole="coordinator">
                  <CoordinatorAllocationDetail />
                </ProtectedRoute>
              }
            />
            <Route
              path="/coordinator/inventory"
              element={
                <ProtectedRoute allowedRole="coordinator">
                  <CoordinatorInventory />
                </ProtectedRoute>
              }
            />
            <Route
              path="/coordinator/responders"
              element={
                <ProtectedRoute allowedRole="coordinator">
                  <CoordinatorResponders />
                </ProtectedRoute>
              }
            />
            <Route
              path="/coordinator/history"
              element={
                <ProtectedRoute allowedRole="coordinator">
                  <CoordinatorHistory />
                </ProtectedRoute>
              }
            />

            {/* Responder routes */}
            <Route
              path="/responder"
              element={
                <ProtectedRoute allowedRole="responder">
                  <ResponderDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/responder/assignments/:id"
              element={
                <ProtectedRoute allowedRole="responder">
                  <ResponderAssignmentDetail />
                </ProtectedRoute>
              }
            />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Layout>
      </AuthProvider>
    </BrowserRouter>
  );
}
