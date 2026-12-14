import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Navigation,
  ShieldAlert,
  Timer,
  XCircle,
} from 'lucide-react'

export function UrgencyBadge({ urgency }) {
  if (!urgency) {
    return <span className="badge badge--high">Needs manual review</span>
  }
  const normalized = String(urgency).toLowerCase()
  const cls =
    normalized === 'critical'
      ? 'badge--critical'
      : normalized === 'high'
        ? 'badge--high'
        : normalized === 'low'
          ? 'badge--low'
          : 'badge--medium'

  return (
    <span className={`badge ${cls}`}>
      {normalized === 'critical' && <ShieldAlert size={12} aria-hidden="true" />}
      {urgency}
    </span>
  )
}

const CLASS_MAP = {
  pending: 'badge--pending',
  proposed: 'badge--pending',
  verified: 'badge--verified',
  approved: 'badge--approved',
  assigned: 'badge--allocated',
  accepted: 'badge--allocated',
  allocated: 'badge--allocated',
  dispatched: 'badge--allocated',
  en_route: 'badge--in_progress',
  in_progress: 'badge--in_progress',
  in_transit: 'badge--in_progress',
  arrived: 'badge--arrived',
  completed: 'badge--completed',
  delivered: 'badge--completed',
  available: 'badge--completed',
  on_mission: 'badge--in_progress',
  busy: 'badge--high',
  offline: 'badge--neutral',
  idle: 'badge--neutral',
  delayed: 'badge--critical',
  declined: 'badge--critical',
  timeout: 'badge--high',
  open: 'badge--high',
  closed: 'badge--neutral',
  discarded: 'badge--rejected',
  rejected: 'badge--rejected',
}

const LABEL_MAP = {
  pending: 'Pending',
  proposed: 'Proposed',
  verified: 'Verified',
  approved: 'Approved',
  assigned: 'Assigned',
  accepted: 'Accepted',
  allocated: 'Allocated',
  dispatched: 'Dispatched',
  en_route: 'En Route',
  in_progress: 'In Progress',
  in_transit: 'In Transit',
  arrived: 'Arrived',
  completed: 'Completed',
  delivered: 'Delivered',
  available: 'Available',
  on_mission: 'On Mission',
  busy: 'Busy',
  offline: 'Offline',
  idle: 'Idle',
  delayed: 'Delayed',
  declined: 'Declined',
  timeout: 'Timeout',
  open: 'Open',
  closed: 'Closed',
  discarded: 'Discarded',
  rejected: 'Rejected',
}

export function StatusBadge({ status }) {
  const raw = String(status || 'pending')
  const key = raw.toLowerCase().replace(/\s+/g, '_')

  return (
    <span className={`badge ${CLASS_MAP[key] || 'badge--neutral'}`}>
      {(key === 'completed' ||
        key === 'delivered' ||
        key === 'verified' ||
        key === 'approved' ||
        key === 'available') && <CheckCircle2 size={12} aria-hidden="true" />}
      {(key === 'pending' || key === 'in_progress' || key === 'in_transit') && (
        <Clock size={12} aria-hidden="true" />
      )}
      {key === 'en_route' && <Navigation size={12} aria-hidden="true" />}
      {key === 'timeout' && <Timer size={12} aria-hidden="true" />}
      {(key === 'declined' || key === 'rejected') && (
        <XCircle size={12} aria-hidden="true" />
      )}
      {key === 'delayed' && <AlertCircle size={12} aria-hidden="true" />}
      {LABEL_MAP[key] || raw}
    </span>
  )
}
