import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Bell,
  CheckCheck,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ExternalLink,
  Flag,
  Map as MapIcon,
  MapPin,
  Navigation,
  Phone,
  Siren,
  Truck,
  User,
  X,
  XCircle,
} from 'lucide-react'
import DashboardLayout from '../components/DashboardLayout.jsx'
import InteractiveMap from '../components/InteractiveMap.jsx'
import { StatusBadge, UrgencyBadge } from '../components/StatusBadges.jsx'
import { clearAuthSession } from '../services/authService.js'
import { IS_BACKEND_ENABLED } from '../services/apiClient.js'
import { disasterApi } from '../services/disasterApi.js'
import { loadOpsState } from '../services/disasterStore.js'

const MISSION_STAGES = ['Accepted', 'In Progress', 'Completed']

function formatTime(iso) {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return iso
  }
}

export default function ResponderDashboard({ session }) {
  const navigate = useNavigate()
  const [opsState, setOpsState] = useState(() =>
    IS_BACKEND_ENABLED
      ? {
          requests: [],
          responders: [],
          dispatchAssignments: [],
          notifications: [],
          backendConnected: false,
        }
      : loadOpsState()
  )
  const [activeTab, setActiveTab] = useState('assignments')
  const [assignmentBucket, setAssignmentBucket] = useState('new') // new | active | completed | all
  const [toast, setToast] = useState(null)
  const [notesDraft, setNotesDraft] = useState({})

  const responderId = Number(session?.user?.responder_id)

  const showToast = useCallback((type, text) => {
    setToast({ type, text })
  }, [])

  const loadState = useCallback(async () => {
    try {
      const next = await disasterApi.fetchOperationalState()
      setOpsState(next)
    } catch (err) {
      showToast('error', err.message || 'Unable to sync assignments.')
    }
  }, [showToast])

  useEffect(() => {
    let active = true
    const syncState = () => {
      disasterApi
        .fetchOperationalState()
        .then((next) => {
          if (active) setOpsState(next)
        })
        .catch((error) => {
          if (active) showToast('error', error.message || 'Unable to sync assignments.')
        })
    }
    syncState()
    window.addEventListener('storage', syncState)
    const timer = window.setInterval(syncState, 30000)
    return () => {
      active = false
      window.removeEventListener('storage', syncState)
      window.clearInterval(timer)
    }
  }, [showToast])

  const responderProfile = useMemo(
    () => (opsState?.responders || []).find((r) => Number(r.id) === responderId) || null,
    [opsState, responderId]
  )

  const isAvailable = responderProfile?.availability !== 'Unavailable'

  const myAssignments = useMemo(() => {
    const requests = opsState?.requests || []
    return (opsState?.dispatchAssignments || [])
      .filter((a) => Number(a.responderId) === responderId)
      .map((assignment) => ({
        ...assignment,
        request: assignment.request || requests.find((r) => r.id === assignment.requestId) || null,
      }))
      .sort((a, b) => new Date(b.updatedAt || b.sentAt) - new Date(a.updatedAt || a.sentAt))
  }, [opsState, responderId])

  const counts = useMemo(() => {
    return {
      newPending: myAssignments.filter((a) => a.responseStatus === 'Pending').length,
      active: myAssignments.filter((a) =>
        ['Accepted', 'In Progress', 'En Route', 'Arrived'].includes(a.missionStatus)
      ).length,
      completed: myAssignments.filter((a) => a.missionStatus === 'Completed').length,
    }
  }, [myAssignments])

  const bucketedAssignments = useMemo(() => {
    if (assignmentBucket === 'new') {
      return myAssignments.filter((a) => a.responseStatus === 'Pending')
    }
    if (assignmentBucket === 'active') {
      return myAssignments.filter((a) =>
        ['Accepted', 'In Progress', 'En Route', 'Arrived'].includes(a.missionStatus)
      )
    }
    if (assignmentBucket === 'completed') {
      return myAssignments.filter((a) => a.missionStatus === 'Completed')
    }
    return myAssignments
  }, [assignmentBucket, myAssignments])

  const myNotifications = useMemo(() => {
    return (opsState?.notifications || [])
      .filter((n) => n.targetRole === 'responder' && Number(n.userId) === responderId)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
  }, [opsState, responderId])

  const unreadCount = useMemo(
    () => myNotifications.filter((n) => !n.isRead).length,
    [myNotifications]
  )

  const handleToggleAvailability = async (checked) => {
    try {
      const next = await disasterApi.toggleResponderAvailability(responderId, checked)
      setOpsState(next)
      showToast('success', checked ? 'Marked Available for dispatch.' : 'Marked Unavailable.')
    } catch (error) {
      showToast('error', error.message || 'Unable to update availability.')
    }
  }

  const handleDecision = async (assignmentId, decision) => {
    try {
      const note = notesDraft[assignmentId] || ''
      const next = await disasterApi.respondToAssignment(assignmentId, decision, note)
      setOpsState(next)
      if (decision === 'Accepted') {
        setAssignmentBucket('active')
        showToast('success', 'Assignment accepted. Mission is now Active.')
      } else {
        showToast(
          'success',
          IS_BACKEND_ENABLED
            ? 'Assignment declined.'
            : 'Assignment declined & reassigned to next nearest responder.'
        )
      }
    } catch (err) {
      showToast('error', err.message)
    }
  }

  const handleProgressMission = async (assignmentId, nextStatus) => {
    try {
      const note = notesDraft[assignmentId] || ''
      const next = await disasterApi.updateMissionStatus(
        assignmentId,
        responderId,
        nextStatus,
        note
      )
      setOpsState(next)
      showToast('success', `Status updated to ${nextStatus}.`)
    } catch (err) {
      showToast('error', err.message)
    }
  }

  const handleMarkNotificationRead = async (notificationId) => {
    try {
      const next = await disasterApi.markNotificationRead(
        notificationId,
        'responder',
        responderId
      )
      setOpsState(next)
    } catch (error) {
      showToast('error', error.message || 'Unable to update notification.')
    }
  }

  const handleLogout = () => {
    clearAuthSession()
    navigate('/responder/login', { replace: true })
  }

  const missionMapData = useMemo(() => {
    const markers = []
    const routes = []
    const hasResponderCoordinates =
      Number.isFinite(responderProfile?.lat) && Number.isFinite(responderProfile?.lng)
    if (responderProfile && hasResponderCoordinates) {
      markers.push({
        id: `me-${responderProfile.id}`,
        lat: responderProfile.lat,
        lng: responderProfile.lng,
        type: 'responder',
        shortLabel: 'ME',
        title: `${responderProfile.name} (${responderProfile.responderCode})`,
        subtitle: responderProfile.locationLabel,
        status: responderProfile.availability,
        meta: 'Your Base / Current GPS',
      })
    }
    myAssignments
      .filter((a) => !['Declined', 'Timeout'].includes(a.responseStatus))
      .forEach((a) => {
        if (!a.request) return
        const hasRequestCoordinates =
          Number.isFinite(a.request.lat) && Number.isFinite(a.request.lng)
        if (hasRequestCoordinates) markers.push({
          id: `v-${a.id}`,
          lat: a.request.lat,
          lng: a.request.lng,
          type: 'victim',
          title: `${a.request.clientRef || `#${a.request.id}`} — ${a.request.disasterType}`,
          subtitle: `${a.request.victimName} · ${a.request.location}`,
          status: a.missionStatus === 'Completed' ? 'completed' : a.request.status,
          urgency: a.request.urgency,
          meta: `${a.distanceKm} km · ETA ${a.etaMinutes} min`,
        })
        if (hasResponderCoordinates && hasRequestCoordinates && a.missionStatus !== 'Completed') {
          routes.push({
            id: `rt-${a.id}`,
            from: [responderProfile.lat, responderProfile.lng],
            to: [a.request.lat, a.request.lng],
            color: a.responseStatus === 'Accepted' ? '#16a34a' : '#2563eb',
            dashed: a.responseStatus !== 'Accepted',
          })
        }
      })
    return { markers, routes }
  }, [myAssignments, responderProfile])

  const navItems = [
    {
      id: 'assignments',
      label: 'My Assignments',
      icon: ClipboardCheck,
      count: counts.newPending + counts.active,
    },
    { id: 'map', label: 'Victim Map', icon: MapIcon },
    { id: 'notifications', label: 'Notifications', icon: Bell, count: unreadCount },
  ]

  return (
    <DashboardLayout
      portalTitle="ReliefNet"
      portalRoleLabel={`${session.user.name} (${session.user.responderCode || 'Responder'})`}
      brandIcon={<Siren size={20} />}
      brandAccent="responder"
      navItems={navItems}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      user={session.user}
      onLogout={handleLogout}
      pageTitle={navItems.find((i) => i.id === activeTab)?.label || 'Responder Dashboard'}
      pageSubtitle="Accept assignments, view victim GPS & ETA, and update rescue progress"
      liveLabel={responderProfile?.availability || 'Available'}
      onRefresh={loadState}
      headerActions={
        <button
          type="button"
          className="dash-btn"
          onClick={() => setActiveTab('notifications')}
        >
          <Bell size={15} />
          {unreadCount > 0 ? `${unreadCount} Unread` : 'Alerts'}
        </button>
      }
    >
      {toast && (
        <div
          className={`dash-toast ${
            toast.type === 'error' ? 'dash-toast--error' : 'dash-toast--success'
          }`}
          role="status"
        >
          <span>{toast.text}</span>
          <button type="button" className="dismiss-btn" onClick={() => setToast(null)}>
            <X size={16} />
          </button>
        </div>
      )}

      {/* Availability Toggle Bar (ReliefNet Page 16) */}
      <div className="rn-availability-bar">
        <span style={{ fontWeight: 700, fontSize: '0.96rem', color: 'var(--navy-900)' }}>
          I'm available for emergency dispatch
        </span>
        <label className="rn-switch">
          <input
            type="checkbox"
            checked={isAvailable}
            onChange={(e) => handleToggleAvailability(e.target.checked)}
          />
          <span className="rn-switch-pill">
            {isAvailable ? 'Available' : 'Unavailable'}
          </span>
        </label>
      </div>

      {/* ASSIGNMENTS TAB */}
      {activeTab === 'assignments' && (
        <div className="card-stack">
          <div className="rn-pill-tabs">
            {[
              { id: 'new', label: `New (${counts.newPending})` },
              { id: 'active', label: `Active (${counts.active})` },
              { id: 'completed', label: `Completed (${counts.completed})` },
              { id: 'all', label: `All (${myAssignments.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                className={`rn-pill-tab ${assignmentBucket === t.id ? 'rn-pill-tab--active' : ''}`}
                onClick={() => setAssignmentBucket(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>

          {bucketedAssignments.map((assignment) => {
            const req = assignment.request
            const currentStageIdx = MISSION_STAGES.indexOf(assignment.missionStatus)
            const nextStage =
              currentStageIdx >= 0 && currentStageIdx < MISSION_STAGES.length - 1
                ? MISSION_STAGES[currentStageIdx + 1]
                : null
            const noteVal =
              notesDraft[assignment.id] !== undefined
                ? notesDraft[assignment.id]
                : assignment.notes || ''
            const googleMapsUrl =
              req && typeof req.lat === 'number' && typeof req.lng === 'number'
                ? `https://www.google.com/maps/search/?api=1&query=${req.lat},${req.lng}`
                : null

            return (
              <article key={assignment.id} className="ops-card">
                <div className="ops-card-top">
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '1.04rem' }}>
                        {req?.disasterType || 'Emergency'} – {req?.location?.split(',')[0] || 'Site'}
                      </strong>
                      {req && <UrgencyBadge urgency={req.urgency} />}
                      <StatusBadge status={assignment.missionStatus} />
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--slate-500)', marginTop: 4 }}>
                      {Number.isFinite(assignment.distanceKm)
                        ? `${assignment.distanceKm} km from your base`
                        : 'Distance unavailable'} · ETA{' '}
                      {Number.isFinite(assignment.etaMinutes)
                        ? `${assignment.etaMinutes} min`
                        : 'unavailable'} · Assigned{' '}
                      {formatTime(assignment.sentAt)}
                    </div>
                  </div>
                  <div className="responder-eta-pill">
                    <Navigation size={14} />
                    <strong>
                      {Number.isFinite(assignment.distanceKm)
                        ? `${assignment.distanceKm} km`
                        : '—'}
                    </strong> ·{' '}
                    <Clock size={14} />
                    <strong>
                      {Number.isFinite(assignment.etaMinutes)
                        ? `${assignment.etaMinutes} min`
                        : '—'}
                    </strong>
                  </div>
                </div>

                {/* What to do box (Page 17) */}
                <div className="responder-desc-box">
                  <strong style={{ display: 'block', marginBottom: 4 }}>What to do</strong>
                  {assignment.pickupSummary ? (
                    <div>
                      <div>
                        <strong>Pick up:</strong> {assignment.pickupSummary}
                      </div>
                      <div>
                        <strong>Deliver to:</strong> {assignment.deliverTo || req?.location}
                      </div>
                    </div>
                  ) : (
                    <div>
                      {req?.description || 'See assignment details and contact victim or coordinator if needed.'}
                    </div>
                  )}
                </div>

                {/* Contact on site & Victim Details */}
                {req && (
                  <div className="ops-meta-grid">
                    <div>
                      <span className="ops-meta-label">Contact on site</span>
                      <span className="ops-meta-val">
                        <User size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                        {req.victimName} ·{' '}
                        <a
                          href={`tel:${req.victimContact}`}
                          style={{ color: '#2563eb', textDecoration: 'none' }}
                        >
                          <Phone size={12} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                          {req.victimContact}
                        </a>
                      </span>
                    </div>
                    <div>
                      <span className="ops-meta-label">Affected / Injured / Trapped</span>
                      <span className="ops-meta-val">
                        {req.peopleAffected} affected · {req.injuredPeople} injured ·{' '}
                        {req.trappedPeople} trapped
                      </span>
                    </div>
                    <div>
                      <span className="ops-meta-label">Victim Location</span>
                      <span className="ops-meta-val">
                        <MapPin size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                        {req.location}
                      </span>
                    </div>
                  </div>
                )}

                {/* Map + Open in Google Maps */}
                {req && Number.isFinite(req.lat) && Number.isFinite(req.lng) && (
                  <div>
                    <InteractiveMap
                      markers={[
                        {
                          id: `task-v-${assignment.id}`,
                          lat: req.lat,
                          lng: req.lng,
                          type: 'victim',
                          title: `Victim: ${req.victimName}`,
                          subtitle: req.location,
                          status:
                            assignment.missionStatus === 'Completed' ? 'completed' : req.status,
                          urgency: req.urgency,
                          isSelected: true,
                        },
                        ...(responderProfile &&
                        Number.isFinite(responderProfile.lat) &&
                        Number.isFinite(responderProfile.lng)
                          ? [
                              {
                                id: `task-r-${assignment.id}`,
                                lat: responderProfile.lat,
                                lng: responderProfile.lng,
                                type: 'responder',
                                shortLabel: 'ME',
                                title: responderProfile.name,
                                subtitle: responderProfile.locationLabel,
                                status: responderProfile.availability,
                              },
                            ]
                          : []),
                      ]}
                      routes={
                        responderProfile &&
                        Number.isFinite(responderProfile.lat) &&
                        Number.isFinite(responderProfile.lng)
                          ? [
                              {
                                id: `task-rt-${assignment.id}`,
                                from: [responderProfile.lat, responderProfile.lng],
                                to: [req.lat, req.lng],
                                color:
                                  assignment.responseStatus === 'Accepted'
                                    ? '#16a34a'
                                    : '#2563eb',
                                dashed: assignment.responseStatus !== 'Accepted',
                              },
                            ]
                          : []
                      }
                      height={210}
                      showLegend={false}
                    />
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6, fontSize: '0.8rem' }}>
                      <span style={{ color: 'var(--slate-500)' }}>
                        Map: base → victim ({req.lat.toFixed(4)}, {req.lng.toFixed(4)})
                      </span>
                      {(assignment.mapsLink || googleMapsUrl) && (
                        <a
                          href={assignment.mapsLink || googleMapsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="auth-link-btn"
                        >
                          Open in Google Maps
                          <ExternalLink size={13} />
                        </a>
                      )}
                    </div>
                  </div>
                )}

                {/* Mission Stepper: Accepted -> In Progress -> Completed */}
                {assignment.responseStatus === 'Accepted' && (
                  <div className="mission-stepper" aria-label="Rescue Status Progression">
                    {MISSION_STAGES.map((stage, idx) => {
                      const isDone = idx <= currentStageIdx
                      const isCurrent = idx === currentStageIdx
                      return (
                        <div
                          key={stage}
                          className={`mission-step ${isDone ? 'mission-step--done' : ''} ${
                            isCurrent ? 'mission-step--current' : ''
                          }`}
                        >
                          <span className="mission-step-dot">{idx + 1}</span>
                          <span className="mission-step-label">{stage}</span>
                        </div>
                      )
                    })}
                  </div>
                )}

                <div>
                  <label className="auth-label" style={{ display: 'block', marginBottom: 5 }}>
                    Note (optional; required to decline)
                  </label>
                  <textarea
                    className="dash-textarea"
                    placeholder="e.g., Delivered, 20 more families need water..."
                    value={noteVal}
                    onChange={(e) =>
                      setNotesDraft((prev) => ({ ...prev, [assignment.id]: e.target.value }))
                    }
                  />
                </div>

                {/* Action Buttons */}
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  {assignment.responseStatus === 'Pending' && (
                    <>
                      <button
                        type="button"
                        className="dash-btn"
                        disabled={!noteVal.trim()}
                        onClick={() => handleDecision(assignment.id, 'Declined')}
                      >
                        <XCircle size={15} />
                        Decline
                      </button>
                      <button
                        type="button"
                        className="dash-btn dash-btn--primary"
                        onClick={() => handleDecision(assignment.id, 'Accepted')}
                      >
                        <CheckCircle2 size={15} />
                        Accept
                      </button>
                    </>
                  )}

                  {assignment.responseStatus === 'Accepted' && nextStage && (
                    <button
                      type="button"
                      className={`dash-btn ${
                        nextStage === 'Completed' ? 'dash-btn--green' : 'dash-btn--primary'
                      }`}
                      onClick={() => handleProgressMission(assignment.id, nextStage)}
                    >
                      {nextStage === 'In Progress' && <Truck size={15} />}
                      {nextStage === 'Arrived' && <Flag size={15} />}
                      {nextStage === 'Completed' && <CheckCircle2 size={15} />}
                      Mark as {nextStage}
                    </button>
                  )}

                </div>
              </article>
            )
          })}

          {bucketedAssignments.length === 0 && (
            <div className="ops-card" style={{ textAlign: 'center', color: 'var(--slate-500)', padding: 32 }}>
              No assignments in this tab right now.
            </div>
          )}
        </div>
      )}

      {/* VICTIM MAP TAB */}
      {activeTab === 'map' && (
        <section className="dash-panel">
          <div className="dash-panel-header">
            <h2 className="dash-panel-title">Assigned Victim Locations &amp; Route Map</h2>
          </div>
          <div className="dash-panel-body" style={{ padding: 14 }}>
            <InteractiveMap
              markers={missionMapData.markers}
              routes={missionMapData.routes}
              height={480}
            />
          </div>
        </section>
      )}

      {/* NOTIFICATIONS TAB */}
      {activeTab === 'notifications' && (
        <section className="dash-panel">
          <div className="dash-panel-header">
            <h2 className="dash-panel-title">Notifications ({unreadCount} unread)</h2>
            {unreadCount > 0 && (
              <button
                type="button"
                className="dash-btn"
                onClick={async () => {
                  await handleMarkNotificationRead('all')
                }}
              >
                <CheckCheck size={14} />
                Mark All Read
              </button>
            )}
          </div>
          <div className="dash-panel-body card-stack">
            {myNotifications.map((n) => (
              <div key={n.id} className={`ops-card ${!n.isRead ? 'ops-card--unread' : ''}`}>
                <div className="ops-card-top">
                  <div>
                    <strong>{n.title}</strong>
                    <div style={{ fontSize: '0.76rem', color: 'var(--slate-500)' }}>
                      From: {n.senderName} · {formatTime(n.createdAt)}
                    </div>
                  </div>
                  {!n.isRead ? (
                    <button
                      type="button"
                      className="dash-btn dash-btn--blue"
                      onClick={() => handleMarkNotificationRead(n.id)}
                    >
                      Mark Read
                    </button>
                  ) : (
                    <StatusBadge status="verified" />
                  )}
                </div>
                <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--navy-800)' }}>
                  {n.message}
                </p>
              </div>
            ))}
            {myNotifications.length === 0 && (
              <div className="ops-card" role="status">
                You have no notifications.
              </div>
            )}
          </div>
        </section>
      )}
    </DashboardLayout>
  )
}
