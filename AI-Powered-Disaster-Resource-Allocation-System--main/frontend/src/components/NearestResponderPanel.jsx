import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  MapPin,
  Navigation,
  Phone,
  Radio,
  Send,
  ShieldCheck,
  Timer,
  Truck,
  UserCheck,
  XCircle,
} from 'lucide-react'
import { disasterApi } from '../services/disasterApi.js'
import InteractiveMap from './InteractiveMap.jsx'
import { StatusBadge, UrgencyBadge } from './StatusBadges.jsx'

function formatTime(iso) {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
  } catch {
    return iso
  }
}

/**
 * Nearest Responder Assignment Interface.
 * Consumes backend-sorted nearest responder lists via disasterApi without
 * implementing any allocation or sorting algorithm on the frontend.
 */
export default function NearestResponderPanel({
  requests,
  dispatchAssignments,
  selectedRequestId,
  onSelectRequestId,
  onStateUpdated,
  onToast,
  actorName,
}) {
  const [rawCandidates, setRawCandidates] = useState([])
  const [loadedRequestId, setLoadedRequestId] = useState(null)
  const [dispatchNote, setDispatchNote] = useState('')

  // Only approved (or already assigned/in-progress) requests may be assigned responders
  const assignableRequests = useMemo(
    () =>
      requests.filter((r) =>
        ['approved', 'assigned', 'in_progress'].includes(r.status)
      ),
    [requests]
  )

  const unapprovedCount = useMemo(
    () => requests.filter((r) => ['pending', 'verified'].includes(r.status)).length,
    [requests]
  )

  const activeRequest = useMemo(() => {
    const exact = assignableRequests.find(
      (r) => String(r.id) === String(selectedRequestId)
    )
    return exact || assignableRequests[0] || null
  }, [assignableRequests, selectedRequestId])

  const backendCandidates = useMemo(
    () => (activeRequest && loadedRequestId === activeRequest.id ? rawCandidates : []),
    [activeRequest, loadedRequestId, rawCandidates]
  )
  const loadingCandidates = Boolean(activeRequest && loadedRequestId !== activeRequest.id)

  useEffect(() => {
    if (!activeRequest) return
    let active = true
    disasterApi
      .fetchNearestResponders(activeRequest.id)
      .then((list) => {
        if (active) {
          setRawCandidates(Array.isArray(list) ? list : [])
          setLoadedRequestId(activeRequest.id)
        }
      })
      .catch(() => {
        if (active) {
          setRawCandidates([])
          setLoadedRequestId(activeRequest.id)
        }
      })
    return () => {
      active = false
    }
  }, [activeRequest, dispatchAssignments])

  const requestAttempts = useMemo(() => {
    if (!activeRequest) return []
    return dispatchAssignments
      .filter((a) => a.requestId === activeRequest.id)
      .sort((a, b) => new Date(b.sentAt) - new Date(a.sentAt))
  }, [activeRequest, dispatchAssignments])

  const acceptedAttempt = useMemo(
    () => requestAttempts.find((a) => a.responseStatus === 'Accepted') || null,
    [requestAttempts]
  )

  const pendingAttempt = useMemo(
    () => requestAttempts.find((a) => a.responseStatus === 'Pending') || null,
    [requestAttempts]
  )

  const latestFailedAttempt = useMemo(
    () =>
      requestAttempts.find((a) =>
        ['Declined', 'Timeout'].includes(a.responseStatus)
      ) || null,
    [requestAttempts]
  )

  const nextAvailableCandidate = useMemo(() => {
    const triedIds = new Set(
      requestAttempts
        .filter((a) => ['Declined', 'Timeout', 'Pending', 'Accepted'].includes(a.responseStatus))
        .map((a) => a.responderId)
    )
    return (
      backendCandidates.find(
        (c) => !triedIds.has(c.responderId) && c.availability === 'Available'
      ) || backendCandidates.find((c) => !triedIds.has(c.responderId)) || null
    )
  }, [backendCandidates, requestAttempts])

  const handleDispatch = async (responderId) => {
    if (!activeRequest) return
    try {
      const next = await disasterApi.dispatchToResponder(
        activeRequest.id,
        responderId,
        { note: dispatchNote, actorName }
      )
      setDispatchNote('')
      onStateUpdated(next)
      onToast(
        'success',
        `Emergency request #${activeRequest.id} dispatched to responder.`
      )
    } catch (err) {
      onToast('error', err.message)
    }
  }

  const handleResponderDecision = async (assignmentId, decision) => {
    try {
      const notes =
        decision === 'Timeout'
          ? 'Responder did not acknowledge within SLA window (simulated timeout).'
          : decision === 'Declined'
            ? 'Unit declined dispatch due to field capacity (simulated).'
            : 'Unit confirmed acceptance and preparing immediate rollout.'
      const next = await disasterApi.respondToAssignment(
        assignmentId,
        decision,
        notes
      )
      onStateUpdated(next)
      onToast(
        decision === 'Accepted' ? 'success' : 'error',
        decision === 'Accepted'
          ? 'Responder accepted dispatch! Final responder & ETA confirmed.'
          : `Responder ${decision.toLowerCase()} — request reassigned to next nearest responder.`
      )
    } catch (err) {
      onToast('error', err.message)
    }
  }

  const mapMarkers = useMemo(() => {
    if (!activeRequest) return []
    const items = [
      {
        id: `victim-${activeRequest.id}`,
        lat: activeRequest.lat,
        lng: activeRequest.lng,
        type: 'victim',
        title: `Victim #${activeRequest.id}: ${activeRequest.disasterType}`,
        subtitle: activeRequest.location,
        status: activeRequest.status,
        urgency: activeRequest.urgency,
        meta: `${activeRequest.peopleAffected} affected • ${activeRequest.victimName}`,
        isSelected: true,
      },
    ]

    backendCandidates.forEach((cand) => {
      items.push({
        id: `cand-${cand.responderId}`,
        lat: cand.lat,
        lng: cand.lng,
        type: 'responder',
        shortLabel: `#${cand.rank}`,
        title: `${cand.name} (${cand.responderCode})`,
        subtitle: `${cand.teamName} • ${cand.distanceKm} km away`,
        status: cand.availability,
        meta: `ETA ${cand.etaMinutes} min • ${cand.availability}`,
      })
    })
    return items
  }, [activeRequest, backendCandidates])

  const mapRoutes = useMemo(() => {
    if (!activeRequest) return []
    const focusAttempt = acceptedAttempt || pendingAttempt
    if (!focusAttempt) return []
    const cand = backendCandidates.find(
      (c) => c.responderId === focusAttempt.responderId
    )
    if (!cand) return []
    return [
      {
        id: `route-${focusAttempt.id}`,
        from: [cand.lat, cand.lng],
        to: [activeRequest.lat, activeRequest.lng],
        color: acceptedAttempt ? '#16a34a' : '#2563eb',
        dashed: !acceptedAttempt,
        label: `${cand.name}: ${cand.distanceKm} km (ETA ${cand.etaMinutes} min)`,
      },
    ]
  }, [acceptedAttempt, activeRequest, backendCandidates, pendingAttempt])

  return (
    <div className="card-stack">
      {/* Selector & Policy Banner */}
      <section className="dash-panel">
        <div className="dash-panel-header">
          <div>
            <h2 className="dash-panel-title">
              <Navigation size={18} color="#2563eb" />
              Nearest Responder Assignment Interface
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: 'var(--slate-500)' }}>
              Displays backend-sorted responders by distance &amp; ETA. Only verified &amp;{' '}
              <strong>approved</strong> requests can be assigned.
            </p>
          </div>

          <div className="dash-filter-bar">
            <select
              className="dash-select"
              style={{ minWidth: 280 }}
              value={activeRequest?.id || ''}
              onChange={(e) => onSelectRequestId(Number(e.target.value))}
            >
              {assignableRequests.length === 0 ? (
                <option value="">No approved requests ready for dispatch</option>
              ) : (
                assignableRequests.map((r) => (
                  <option key={r.id} value={r.id}>
                    #{r.id} [{r.urgency}] {r.disasterType} — {r.location} ({r.status})
                  </option>
                ))
              )}
            </select>
          </div>
        </div>

        {unapprovedCount > 0 && (
          <div className="assign-policy-bar">
            <AlertTriangle size={15} />
            <span>
              <strong>{unapprovedCount}</strong> pending/unapproved request(s) are held in
              triage. Approve them in <strong>Emergency Requests</strong> before assigning a
              responder.
            </span>
          </div>
        )}
      </section>

      {!activeRequest ? (
        <section className="dash-panel">
          <div className="dash-panel-body" style={{ textAlign: 'center', padding: 36 }}>
            <ShieldCheck size={32} color="#64748b" style={{ marginBottom: 8 }} />
            <h3 style={{ margin: '0 0 6px', color: 'var(--navy-900)' }}>
              No Approved Requests Selected
            </h3>
            <p style={{ margin: 0, color: 'var(--slate-500)', fontSize: '0.9rem' }}>
              Verify and approve a victim emergency request first to view backend-ranked
              nearest responders.
            </p>
          </div>
        </section>
      ) : (
        <>
          {/* Final Assigned Responder OR Active Dispatch Status Banner */}
          {acceptedAttempt ? (
            <div className="assign-status-banner assign-status-banner--confirmed">
              <div className="assign-status-left">
                <span className="assign-status-icon assign-status-icon--green">
                  <UserCheck size={22} />
                </span>
                <div>
                  <span className="assign-kicker">Final Assigned Responder &amp; ETA</span>
                  <h3 className="assign-banner-title">
                    {acceptedAttempt.responderName} ({acceptedAttempt.responderCode}) —{' '}
                    {acceptedAttempt.teamName}
                  </h3>
                  <p className="assign-banner-sub">
                    Distance: <strong>{acceptedAttempt.distanceKm} km</strong> • Estimated
                    Arrival: <strong>{acceptedAttempt.etaMinutes} mins</strong> • Mission
                    Status: <StatusBadge status={acceptedAttempt.missionStatus} />
                  </p>
                </div>
              </div>
              <div className="assign-status-meta">
                <StatusBadge status="Accepted" />
              </div>
            </div>
          ) : pendingAttempt ? (
            <div className="assign-status-banner assign-status-banner--pending">
              <div className="assign-status-left">
                <span className="assign-status-icon assign-status-icon--blue">
                  <Radio size={22} />
                </span>
                <div>
                  <span className="assign-kicker">
                    Request Sent — Awaiting Responder Confirmation
                  </span>
                  <h3 className="assign-banner-title">
                    Rank #{pendingAttempt.rank} Responder: {pendingAttempt.responderName} (
                    {pendingAttempt.responderCode})
                  </h3>
                  <p className="assign-banner-sub">
                    Distance: <strong>{pendingAttempt.distanceKm} km</strong> • ETA:{' '}
                    <strong>{pendingAttempt.etaMinutes} mins</strong> • Sent at{' '}
                    {formatTime(pendingAttempt.sentAt)}
                  </p>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="dash-btn dash-btn--green"
                  onClick={() => handleResponderDecision(pendingAttempt.id, 'Accepted')}
                >
                  <CheckCircle2 size={14} />
                  Simulate Accept
                </button>
                <button
                  type="button"
                  className="dash-btn dash-btn--danger"
                  onClick={() => handleResponderDecision(pendingAttempt.id, 'Declined')}
                >
                  <XCircle size={14} />
                  Simulate Decline
                </button>
                <button
                  type="button"
                  className="dash-btn"
                  onClick={() => handleResponderDecision(pendingAttempt.id, 'Timeout')}
                >
                  <Timer size={14} />
                  Simulate Timeout
                </button>
              </div>
            </div>
          ) : (
            <div className="assign-status-banner assign-status-banner--ready">
              <div className="assign-status-left">
                <span className="assign-status-icon assign-status-icon--amber">
                  <Truck size={22} />
                </span>
                <div>
                  <span className="assign-kicker">Approved &amp; Ready for Assignment</span>
                  <h3 className="assign-banner-title">
                    Request #{activeRequest.id} — {activeRequest.disasterType} at{' '}
                    {activeRequest.location}
                  </h3>
                  <p className="assign-banner-sub">
                    Select the nearest available responder below to dispatch the emergency
                    request.
                  </p>
                </div>
              </div>
              {nextAvailableCandidate && (
                <button
                  type="button"
                  className="dash-btn dash-btn--blue"
                  onClick={() => handleDispatch(nextAvailableCandidate.responderId)}
                >
                  <Send size={15} />
                  Dispatch Nearest ({nextAvailableCandidate.responderCode} •{' '}
                  {nextAvailableCandidate.distanceKm} km)
                </button>
              )}
            </div>
          )}

          {/* Reassignment Alert when a prior responder declined or timed out */}
          {latestFailedAttempt && !acceptedAttempt && (
            <div className="assign-reassigned-callout">
              <AlertTriangle size={16} />
              <div>
                <strong>Reassignment Active:</strong>{' '}
                {latestFailedAttempt.responderName} ({latestFailedAttempt.responderCode})
                marked as <StatusBadge status={latestFailedAttempt.responseStatus} />.{' '}
                {pendingAttempt ? (
                  <>
                    Request automatically routed to next nearest responder:{' '}
                    <strong>
                      {pendingAttempt.responderName} ({pendingAttempt.responderCode})
                    </strong>{' '}
                    — {pendingAttempt.distanceKm} km (ETA {pendingAttempt.etaMinutes} min).
                  </>
                ) : nextAvailableCandidate ? (
                  <>
                    Next recommended responder:{' '}
                    <strong>
                      {nextAvailableCandidate.name} ({nextAvailableCandidate.responderCode})
                    </strong>{' '}
                    — {nextAvailableCandidate.distanceKm} km.
                  </>
                ) : (
                  'All queued responders have been contacted.'
                )}
              </div>
            </div>
          )}

          <div className="dash-two-col">
            {/* Backend-Sorted Candidate Table */}
            <section className="dash-panel">
              <div className="dash-panel-header">
                <h3 className="dash-panel-title">
                  Backend-Sorted Responders ({backendCandidates.length})
                </h3>
                <UrgencyBadge urgency={activeRequest.urgency} />
              </div>

              <div className="dash-panel-body" style={{ paddingBottom: 10 }}>
                <div style={{ display: 'flex', gap: 10, marginBottom: 12 }}>
                  <input
                    type="text"
                    className="dash-input"
                    style={{ flex: 1 }}
                    placeholder="Optional dispatch note for responder..."
                    value={dispatchNote}
                    onChange={(e) => setDispatchNote(e.target.value)}
                  />
                </div>
              </div>

              <div className="dash-table-wrap">
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th>Rank</th>
                      <th>Responder Unit</th>
                      <th>Distance &amp; ETA</th>
                      <th>Availability</th>
                      <th>Dispatch Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loadingCandidates ? (
                      <tr>
                        <td colSpan={6} style={{ textAlign: 'center', padding: 24 }}>
                          Loading backend nearest-responder results...
                        </td>
                      </tr>
                    ) : (
                      backendCandidates.map((cand) => {
                        const attempt = requestAttempts.find(
                          (a) => a.responderId === cand.responderId
                        )
                        const isCurrentHolder =
                          pendingAttempt?.responderId === cand.responderId ||
                          acceptedAttempt?.responderId === cand.responderId
                        const isNextUp =
                          !acceptedAttempt &&
                          !pendingAttempt &&
                          nextAvailableCandidate?.responderId === cand.responderId

                        return (
                          <tr
                            key={cand.responderId}
                            className={
                              isCurrentHolder
                                ? 'assign-row--active'
                                : isNextUp
                                  ? 'assign-row--next'
                                  : ''
                            }
                          >
                            <td>
                              <span className="rank-pill">#{cand.rank}</span>
                            </td>
                            <td>
                              <strong>
                                {cand.name} ({cand.responderCode})
                              </strong>
                              <div style={{ fontSize: '0.76rem', color: 'var(--slate-500)' }}>
                                {cand.teamName} • {cand.specialty}
                              </div>
                              <div style={{ fontSize: '0.73rem', color: 'var(--slate-500)' }}>
                                <Phone size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                                {cand.phone}
                              </div>
                            </td>
                            <td>
                              <strong>{cand.distanceKm} km</strong>
                              <div style={{ fontSize: '0.76rem', color: 'var(--slate-500)' }}>
                                <Clock size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                                ETA {cand.etaMinutes} min
                              </div>
                            </td>
                            <td>
                              <StatusBadge status={cand.availability} />
                            </td>
                            <td>
                              {attempt ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                  <StatusBadge status={attempt.responseStatus} />
                                  {attempt.responseStatus === 'Accepted' && (
                                    <span style={{ fontSize: '0.72rem', color: 'var(--green-700)', fontWeight: 700 }}>
                                      Final Assigned
                                    </span>
                                  )}
                                  {attempt.responseStatus === 'Pending' && (
                                    <span style={{ fontSize: '0.72rem', color: '#1d4ed8', fontWeight: 700 }}>
                                      Received Request
                                    </span>
                                  )}
                                </div>
                              ) : isNextUp ? (
                                <span className="badge badge--verified">Next in Queue</span>
                              ) : (
                                <span style={{ fontSize: '0.78rem', color: 'var(--slate-400)' }}>
                                  Standby
                                </span>
                              )}
                            </td>
                            <td>
                              <button
                                type="button"
                                className="dash-btn dash-btn--blue"
                                disabled={
                                  Boolean(acceptedAttempt) ||
                                  pendingAttempt?.responderId === cand.responderId
                                }
                                onClick={() => handleDispatch(cand.responderId)}
                              >
                                <Send size={13} />
                                {pendingAttempt?.responderId === cand.responderId
                                  ? 'Sent'
                                  : 'Assign'}
                              </button>
                            </td>
                          </tr>
                        )
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Interactive Map + Reassignment Timeline */}
            <div className="card-stack">
              <section className="dash-panel">
                <div className="dash-panel-header">
                  <h3 className="dash-panel-title">
                    <MapPin size={17} color="#dc2626" />
                    Proximity &amp; Dispatch Route Map
                  </h3>
                  <span style={{ fontSize: '0.78rem', color: 'var(--slate-500)' }}>
                    GPS: {activeRequest.lat?.toFixed(4)}, {activeRequest.lng?.toFixed(4)}
                  </span>
                </div>
                <div className="dash-panel-body" style={{ padding: 12 }}>
                  <InteractiveMap
                    markers={mapMarkers}
                    routes={mapRoutes}
                    height={300}
                    showLegend={true}
                  />
                </div>
              </section>

              <section className="dash-panel">
                <div className="dash-panel-header">
                  <h3 className="dash-panel-title">
                    Dispatch &amp; Reassignment History (#{activeRequest.id})
                  </h3>
                </div>
                <div className="dash-panel-body card-stack">
                  {requestAttempts.length === 0 ? (
                    <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--slate-500)' }}>
                      No dispatch attempts yet for Request #{activeRequest.id}. Click{' '}
                      <strong>Assign</strong> on the nearest responder to start dispatch.
                    </p>
                  ) : (
                    requestAttempts.map((attempt) => (
                      <div key={attempt.id} className="ops-card" style={{ padding: 12 }}>
                        <div className="ops-card-top">
                          <div>
                            <strong>
                              Rank #{attempt.rank} <ArrowRight size={13} style={{ verticalAlign: 'middle' }} />{' '}
                              {attempt.responderName} ({attempt.responderCode})
                            </strong>
                            <div style={{ fontSize: '0.76rem', color: 'var(--slate-500)' }}>
                              {attempt.distanceKm} km • ETA {attempt.etaMinutes} min • Sent{' '}
                              {formatTime(attempt.sentAt)}
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <StatusBadge status={attempt.responseStatus} />
                            {attempt.responseStatus === 'Accepted' && (
                              <StatusBadge status={attempt.missionStatus} />
                            )}
                          </div>
                        </div>
                        {attempt.notes && (
                          <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--slate-600)' }}>
                            {attempt.notes}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
