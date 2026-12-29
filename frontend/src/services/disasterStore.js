import {
  createInitialDispatchData,
  getSimulatedBackendNearestResponders,
} from '../data/mockDispatchData.js'
import { createInitialRequests } from '../data/mockRequests.js'
import { createInitialResponders } from '../data/mockResponders.js'
import { classifyRequestUrgency, predictResourceDemand } from './aiClassifier.js'

const VICTIM_STORAGE_KEY = 'emergency_incident_reports'
const OPS_STATE_KEY = 'reliefnet_ops_state_v3'

const FALLBACK_COORDS = [
  { lat: 13.6316, lng: 74.6897 },
  { lat: 13.5087, lng: 75.0956 },
  { lat: 13.4314, lng: 74.7458 },
  { lat: 13.3526, lng: 74.7031 },
]

const memoryStorage = new Map()
const storage = {
  getItem(key) {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key)
    }
    return memoryStorage.has(key) ? memoryStorage.get(key) : null
  },
  setItem(key, value) {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value)
      return
    }
    memoryStorage.set(key, String(value))
  },
}

function createInitialOpsState() {
  const requests = createInitialRequests()
  const responders = createInitialResponders()
  const dispatchData = createInitialDispatchData()

  return {
    requests,
    responders,
    ...dispatchData,
  }
}

export function loadOpsState() {
  let state
  try {
    const raw = storage.getItem(OPS_STATE_KEY)
    state = raw ? JSON.parse(raw) : null
  } catch {
    state = null
  }

  if (
    !state ||
    !Array.isArray(state.requests) ||
    !Array.isArray(state.responders) ||
    !Array.isArray(state.incidents) ||
    !Array.isArray(state.centres)
  ) {
    state = createInitialOpsState()
    saveOpsState(state)
  }

  return ingestVictimLocalReports(state)
}

export function saveOpsState(state) {
  storage.setItem(OPS_STATE_KEY, JSON.stringify(state))
  return state
}

export function resetOpsState() {
  return saveOpsState(createInitialOpsState())
}

function updateVictimReportTracking(clientRef, fields) {
  if (!clientRef) return
  try {
    const raw = storage.getItem(VICTIM_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    if (!Array.isArray(parsed)) return
    let changed = false
    const updated = parsed.map((item) => {
      if (item.id === clientRef) {
        changed = true
        return { ...item, ...fields }
      }
      return item
    })
    if (changed) {
      storage.setItem(VICTIM_STORAGE_KEY, JSON.stringify(updated))
    }
  } catch {
    // ignore storage errors
  }
}

function appendLog(state, { entityType, entityId, who, action, item, note }) {
  state.logs.unshift({
    id: state.nextIds.log++,
    entityType,
    entityId,
    who: who || 'Coordinator',
    action,
    item,
    note: note || '—',
    timestamp: new Date().toISOString(),
  })
}

export function ingestVictimLocalReports(currentState) {
  let victimReports = []
  try {
    const raw = storage.getItem(VICTIM_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    if (Array.isArray(parsed)) victimReports = parsed
  } catch {
    victimReports = []
  }

  if (victimReports.length === 0) return currentState

  const state = structuredClone(currentState)
  const existingRefs = new Set(state.requests.map((r) => r.clientRef).filter(Boolean))
  let mutated = false

  const ordered = [...victimReports].reverse()
  for (let idx = 0; idx < ordered.length; idx += 1) {
    const report = ordered[idx]
    if (!report?.id || existingRefs.has(report.id)) continue
    existingRefs.add(report.id)

    const ai = classifyRequestUrgency({
      disasterType: report.emergencyType,
      peopleAffected: report.peopleAffected,
      injuries: report.injuredPeople,
      trappedPeople: report.trappedPeople,
      immediateDanger: report.immediateDanger === 'Yes',
      medicalResponseRequired: report.medicalResponseRequired === 'Yes',
      helpNeeded: report.helpNeeded || [],
    })
    const demand = predictResourceDemand({
      disasterType: report.emergencyType,
      peopleAffected: report.peopleAffected,
      injuries: report.injuredPeople,
      trappedPeople: report.trappedPeople,
      immediateDanger: report.immediateDanger === 'Yes',
      medicalResponseRequired: report.medicalResponseRequired === 'Yes',
      helpNeeded: report.helpNeeded || [],
      urgency: ai.urgency,
    })

    const coord = FALLBACK_COORDS[(state.nextIds.request + idx) % FALLBACK_COORDS.length]
    const helpList = Array.isArray(report.helpNeeded) ? report.helpNeeded : []
    const newId = state.nextIds.request++
    const nowIso = report.submittedAtIso || new Date().toISOString()

    const generatedDescription =
      report.description ||
      `${report.emergencyType || 'Emergency'} reported at ${report.location || 'scene'}. ` +
        `${report.peopleAffected || 1} affected, ${report.injuredPeople || 0} injured, ` +
        `${report.trappedPeople || 0} trapped. Help requested: ${helpList.join(', ') || 'General Assistance'}.`

    state.requests.unshift({
      id: newId,
      clientRef: report.id,
      victimName: report.victimName || 'Emergency Reporter',
      victimContact: report.victimContact || 'Via Victim Intake Form',
      disasterType: report.emergencyType || 'Other',
      description: generatedDescription,
      location: report.location || 'Reported Location',
      lat: Number(report.lat) || coord.lat,
      lng: Number(report.lng) || coord.lng,
      peopleAffected: Number(report.peopleAffected) || 1,
      injuredPeople: Number(report.injuredPeople) || 0,
      trappedPeople: Number(report.trappedPeople) || 0,
      immediateDanger: report.immediateDanger === 'Yes',
      medicalResponseRequired: report.medicalResponseRequired === 'Yes',
      helpNeeded: helpList,
      status: 'pending',
      verified: false,
      viewedByCoordinator: false,
      incidentId: null,
      assignedResponderId: null,
      assignedResponderName: null,
      assignedEtaMinutes: null,
      urgency: ai.urgency,
      urgencyScore: ai.score,
      urgencyReason: ai.reason,
      urgencySource: 'model',
      predictedDemand: demand,
      rejectionReason: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    })

    state.notifications.unshift({
      id: state.nextIds.notification++,
      targetRole: 'coordinator',
      userId: 1,
      requestId: newId,
      senderName: 'Victim Emergency Intake',
      type: 'new_request',
      title: `New ${ai.urgency} ${report.emergencyType || 'Emergency'} (${report.id})`,
      message: `${report.peopleAffected || 1} affected at ${report.location || 'reported location'}. Requires verification & approval.`,
      isRead: false,
      createdAt: new Date().toISOString(),
    })

    appendLog(state, {
      entityType: 'request',
      entityId: newId,
      who: 'System',
      action: `Victim request received (${ai.urgency})`,
      item: report.id,
      note: `${report.peopleAffected || 1} affected`,
    })

    updateVictimReportTracking(report.id, { coordinatorReceived: true })
    mutated = true
  }

  if (mutated) saveOpsState(state)
  return state
}

const ASSISTANCE_CODE_LABELS = {
  rescue: 'Rescue',
  medical: 'Medical Assistance',
  food: 'Food',
  water: 'Drinking Water',
  shelter: 'Shelter',
  medicines: 'Medicines',
  transport: 'Transportation',
  other: 'Other',
}

export function submitRequestInStore(payload) {
  const peopleAffected = Number(payload.people_affected)
  const injured = Number(payload.injured || 0)
  const trapped = Number(payload.trapped || 0)
  if (!Number.isInteger(peopleAffected) || peopleAffected < 1) {
    throw new Error("'people_affected' must be at least 1")
  }
  if (peopleAffected < Math.max(injured, trapped)) {
    throw new Error("'people_affected' cannot be less than injured or trapped")
  }

  const state = loadOpsState()
  const newId = state.nextIds.request++
  const code = `REQ-${1000 + newId}`
  const nowIso = new Date().toISOString()
  const assistanceCodes = Array.isArray(payload.assistance) ? payload.assistance : []
  const helpNeeded = assistanceCodes.map((c) => ASSISTANCE_CODE_LABELS[c] || c)

  const ai = classifyRequestUrgency({
    disasterType: payload.disaster_type,
    peopleAffected,
    injuries: injured,
    trappedPeople: trapped,
    immediateDanger: Boolean(payload.immediate_danger),
    medicalResponseRequired: Boolean(payload.urgent_medical_need),
    helpNeeded,
  })
  const demand = predictResourceDemand({
    disasterType: payload.disaster_type,
    peopleAffected,
    injuries: injured,
    trappedPeople: trapped,
    immediateDanger: Boolean(payload.immediate_danger),
    medicalResponseRequired: Boolean(payload.urgent_medical_need),
    helpNeeded,
    urgency: ai.urgency,
  })

  const fallbackCoord = FALLBACK_COORDS[newId % FALLBACK_COORDS.length]
  const lat = Number.isFinite(Number(payload.lat)) ? Number(payload.lat) : fallbackCoord.lat
  const lng = Number.isFinite(Number(payload.lng)) ? Number(payload.lng) : fallbackCoord.lng
  const location = String(payload.address || '').trim() || `${lat}, ${lng}`

  state.requests.unshift({
    id: newId,
    clientRef: code,
    victimName: String(payload.contact_name || '').trim(),
    victimContact: String(payload.contact_phone || '').trim(),
    disasterType: payload.disaster_type || 'Other',
    description:
      payload.description ||
      `${payload.disaster_type || 'Emergency'} at ${location}. ${peopleAffected} affected, ${injured} injured, ${trapped} trapped.`,
    location,
    lat,
    lng,
    peopleAffected,
    injuredPeople: injured,
    injuries: injured,
    trappedPeople: trapped,
    trapped,
    immediateDanger: Boolean(payload.immediate_danger),
    medicalResponseRequired: Boolean(payload.urgent_medical_need),
    helpNeeded,
    assistance: assistanceCodes,
    status: 'pending',
    verified: false,
    viewedByCoordinator: false,
    incidentId: null,
    assignedResponderId: null,
    assignedResponderName: null,
    assignedEtaMinutes: null,
    urgency: ai.urgency,
    urgencyScore: ai.score,
    urgencyReason: ai.reason,
    urgencySource: 'model',
    predictedDemand: demand,
    rejectionReason: '',
    createdAt: nowIso,
    updatedAt: nowIso,
  })

  state.notifications.unshift({
    id: state.nextIds.notification++,
    targetRole: 'coordinator',
    userId: 1,
    requestId: newId,
    senderName: 'Victim Emergency Intake',
    type: 'new_request',
    title: `New ${ai.urgency} ${payload.disaster_type || 'Emergency'} (${code})`,
    message: `${peopleAffected} affected at ${location}. Requires verification & approval.`,
    isRead: false,
    createdAt: nowIso,
  })

  appendLog(state, {
    entityType: 'request',
    entityId: newId,
    who: 'System',
    action: `Request submitted (${ai.urgency})`,
    item: code,
    note: `${peopleAffected} affected`,
  })

  saveOpsState(state)
  return {
    id: newId,
    code,
    status: 'Pending verification',
    message: 'Request received. Save your request ID to track it.',
  }
}

export function trackRequestInStore(requestIdOrRef, phone = '') {
  const state = loadOpsState()
  const cleanRef = String(requestIdOrRef || '').trim().toLowerCase()
  const cleanPhone = String(phone || '').replace(/[\s\-()]/g, '').toLowerCase()
  if (!cleanRef) {
    throw new Error('No request found with that ID and phone number.')
  }

  const req = state.requests.find((r) => {
    const matchesRef =
      String(r.clientRef || '').toLowerCase() === cleanRef ||
      String(r.id) === cleanRef ||
      `#${r.id}` === cleanRef
    if (!matchesRef) return false
    if (!cleanPhone) return true
    const reqPhone = String(r.victimContact || '').replace(/[\s\-()]/g, '').toLowerCase()
    return reqPhone === cleanPhone || reqPhone.includes(cleanPhone) || reqPhone.includes('intake')
  })

  if (!req) {
    throw new Error('No request found with that ID and phone number.')
  }

  const attempts = state.dispatchAssignments.filter((a) => a.requestId === req.id)
  const activeAttempt =
    attempts.find((a) => a.responseStatus === 'Accepted') ||
    attempts.find((a) => a.responseStatus === 'Pending') ||
    null

  const isVerified = req.verified || ['approved', 'assigned', 'in_progress', 'completed'].includes(req.status)
  const isAllocated =
    ['assigned', 'in_progress', 'completed'].includes(req.status) ||
    Boolean(activeAttempt)
  const isOnWay =
    req.status === 'in_progress' ||
    req.status === 'completed' ||
    ['Accepted', 'In Progress', 'En Route', 'Arrived', 'Completed'].includes(activeAttempt?.missionStatus)
  const isCompleted = req.status === 'completed' || activeAttempt?.missionStatus === 'Completed'

  let badgeLabel = 'Under review'
  if (req.status === 'rejected') badgeLabel = 'Rejected'
  else if (isCompleted) badgeLabel = 'Completed'
  else if (isOnWay) badgeLabel = 'Help on the way'
  else if (isAllocated) badgeLabel = 'Resources allocated'
  else if (isVerified) badgeLabel = 'Verified'

  return {
    request: req,
    badgeLabel,
    reason: req.rejectionReason || undefined,
    assignedResponder: activeAttempt
      ? `${activeAttempt.responderName} (${activeAttempt.responderCode})`
      : req.assignedResponderName,
    etaMinutes: activeAttempt?.etaMinutes ?? req.assignedEtaMinutes,
    steps: [
      { label: 'Submitted', time: req.createdAt, done: true },
      { label: 'Verified by coordinator', time: isVerified ? req.updatedAt : null, done: isVerified },
      { label: 'Resources allocated', time: isAllocated ? activeAttempt?.sentAt || req.updatedAt : null, done: isAllocated },
      { label: 'Responders on the way', time: isOnWay ? activeAttempt?.respondedAt || req.updatedAt : null, done: isOnWay },
      { label: 'Completed', time: isCompleted ? req.updatedAt : null, done: isCompleted },
    ],
  }
}

export function markRequestViewedInStore(requestId) {
  const state = loadOpsState()
  const req = state.requests.find((r) => r.id === Number(requestId))
  if (!req) return state
  if (!req.viewedByCoordinator) {
    req.viewedByCoordinator = true
    saveOpsState(state)
    updateVictimReportTracking(req.clientRef, {
      coordinatorReceived: true,
      coordinatorViewed: true,
    })
  }
  return state
}

export function updateRequestVerificationInStore({
  requestId,
  action, // 'verify' | 'approve' | 'reject'
  urgencyOverride,
  rejectionReason,
  actorName = 'Asha',
}) {
  const state = loadOpsState()
  const req = state.requests.find((r) => r.id === Number(requestId))
  if (!req) throw new Error('Emergency request not found.')

  const nowIso = new Date().toISOString()
  const prevUrgency = req.urgency
  req.viewedByCoordinator = true
  req.updatedAt = nowIso

  if (urgencyOverride && ['Critical', 'High', 'Medium', 'Low'].includes(urgencyOverride)) {
    if (urgencyOverride !== prevUrgency) {
      appendLog(state, {
        entityType: 'request',
        entityId: req.id,
        who: actorName,
        action: `Urgency overridden ${prevUrgency} → ${urgencyOverride}`,
        item: req.clientRef || `#${req.id}`,
        note: `${req.trappedPeople} trapped`,
      })
    }
    req.urgency = urgencyOverride
    req.urgencySource = 'coordinator'
    req.predictedDemand = predictResourceDemand({ ...req, urgency: urgencyOverride })
  }

  if (action === 'verify') {
    req.verified = true
    if (req.status === 'pending') req.status = 'verified'
    req.rejectionReason = ''
    appendLog(state, {
      entityType: 'request',
      entityId: req.id,
      who: actorName,
      action: 'Request verified',
      item: req.clientRef || `#${req.id}`,
      note: `${req.peopleAffected} affected`,
    })
  } else if (action === 'approve') {
    req.verified = true
    if (['pending', 'verified', 'rejected'].includes(req.status)) {
      req.status = 'approved'
    }
    req.rejectionReason = ''
    appendLog(state, {
      entityType: 'request',
      entityId: req.id,
      who: actorName,
      action: 'Request approved for dispatch',
      item: req.clientRef || `#${req.id}`,
      note: req.location,
    })
  } else if (action === 'reject') {
    req.status = 'rejected'
    req.verified = false
    req.rejectionReason =
      rejectionReason?.trim() || 'Marked duplicate or unverified by coordinator.'
    appendLog(state, {
      entityType: 'request',
      entityId: req.id,
      who: actorName,
      action: 'Request rejected',
      item: req.clientRef || `#${req.id}`,
      note: req.rejectionReason,
    })
  }

  updateVictimReportTracking(req.clientRef, {
    coordinatorReceived: true,
    coordinatorViewed: true,
  })
  return saveOpsState(state)
}

export function groupRequestToIncidentInStore({
  requestId,
  action, // 'create_incident' | 'attach'
  incidentId = null,
  actorName = 'Asha',
}) {
  const state = loadOpsState()
  const req = state.requests.find((r) => r.id === Number(requestId))
  if (!req) throw new Error('Request not found.')

  const nowIso = new Date().toISOString()
  req.verified = true
  req.viewedByCoordinator = true
  if (req.status === 'pending' || req.status === 'verified') {
    req.status = 'approved'
  }
  req.updatedAt = nowIso

  if (action === 'attach') {
    const inc = state.incidents.find((i) => i.id === Number(incidentId))
    if (!inc) throw new Error('Target incident not found.')
    req.incidentId = inc.id
    inc.peopleAffected = Math.max(inc.peopleAffected, req.peopleAffected)
    appendLog(state, {
      entityType: 'incident',
      entityId: inc.id,
      who: actorName,
      action: `Attached ${req.clientRef || `#${req.id}`} to incident`,
      item: inc.title,
      note: `${req.peopleAffected} affected`,
    })
  } else {
    const newIncId = state.nextIds.incident++
    const title = `${req.disasterType} – ${req.location.split(',')[0]}`
    state.incidents.unshift({
      id: newIncId,
      title,
      disasterType: req.disasterType,
      location: req.location,
      lat: req.lat,
      lng: req.lng,
      urgency: req.urgency,
      verified: true,
      showOnPublic: true,
      peopleAffected: req.peopleAffected,
      injuries: req.injuredPeople,
      trapped: req.trappedPeople,
      immediateDanger: req.immediateDanger,
      status: 'open',
      allocationStatus: 'Not allocated',
      estimatedNeeds: {
        foodPackets: req.predictedDemand?.food || req.peopleAffected,
        drinkingWaterL: req.predictedDemand?.water || req.peopleAffected * 3,
        medicalKits: req.predictedDemand?.medical_kit || Math.max(1, req.injuredPeople),
        rescueTeams: req.predictedDemand?.response_unit || 1,
      },
      nearbyCentres: [
        { name: 'Udupi Relief Centre', area: 'Udupi city', distance: '12 km' },
      ],
      createdAt: nowIso,
    })
    req.incidentId = newIncId
    appendLog(state, {
      entityType: 'incident',
      entityId: newIncId,
      who: actorName,
      action: `Created incident from ${req.clientRef || `#${req.id}`}`,
      item: title,
      note: `${req.peopleAffected} affected`,
    })
  }

  return saveOpsState(state)
}

export function handleAlertActionInStore({
  alertId,
  action, // 'create_incident' | 'attach' | 'discard'
  incidentId = null,
  reason = '',
  disasterType = '',
  title = '',
  area = '',
  lat = null,
  lng = null,
  urgency = '',
  peopleAffected = 0,
  injured = 0,
  trapped = 0,
  immediateDanger = null,
  actorName = 'Asha',
}) {
  const state = loadOpsState()
  const alert = state.alerts.find((a) => a.id === Number(alertId))
  if (!alert) throw new Error('Alert not found.')
  if (alert.status !== 'pending') throw new Error(`Alert is already ${alert.status}.`)

  const nowIso = new Date().toISOString()
  if (action === 'discard') {
    if (!String(reason || '').trim()) throw new Error('A discard reason is required.')
    alert.status = 'discarded'
    alert.discard_reason = String(reason).trim()
    appendLog(state, {
      entityType: 'alert',
      entityId: alert.id,
      who: actorName,
      action: 'Alert discarded',
      item: `Alert #${alert.id}`,
      note: alert.discard_reason,
    })
  } else if (action === 'attach') {
    const inc = state.incidents.find((i) => i.id === Number(incidentId))
    if (!inc) throw new Error('Select an active incident before attaching this alert.')
    if (inc.status === 'resolved') throw new Error('Cannot attach to a resolved incident.')
    alert.status = 'verified'
    alert.linkedIncidentId = inc.id
    appendLog(state, {
      entityType: 'alert',
      entityId: alert.id,
      who: actorName,
      action: 'Alert verified & attached to incident',
      item: `Alert #${alert.id}`,
      note: inc.title,
    })
  } else if (action === 'create_incident') {
    alert.status = 'verified'
    const newIncId = state.nextIds.incident++
    const affectedCount = Math.max(0, Number(peopleAffected) || 0)
    const chosenUrgency =
      urgency || (alert.severity === 'Severe' || alert.severity === 'Extreme' ? 'Critical' : 'High')
    state.incidents.unshift({
      id: newIncId,
      title: String(title || '').trim() || alert.title,
      disasterType:
        String(disasterType || '').trim() ||
        (alert.title.toLowerCase().includes('landslide') ? 'Landslide' : 'Flood'),
      location: String(area || '').trim() || alert.location || 'Reported area',
      lat: Number.isFinite(Number(lat)) ? Number(lat) : 13.3409,
      lng: Number.isFinite(Number(lng)) ? Number(lng) : 74.7421,
      urgency: chosenUrgency,
      verified: true,
      showOnPublic: true,
      peopleAffected: affectedCount,
      injuries: Math.max(0, Number(injured) || 0),
      trapped: Math.max(0, Number(trapped) || 0),
      immediateDanger:
        immediateDanger !== null ? Boolean(immediateDanger) : alert.severity === 'Severe',
      status: 'open',
      allocationStatus: 'Not allocated',
      estimatedNeeds: {
        foodPackets: affectedCount * 2 || 35,
        drinkingWaterL: affectedCount * 3 || 105,
        medicalKits: Math.max(1, Number(injured) || 4),
        rescueTeams: Math.max(1, Math.ceil((Number(trapped) || 0) / 5)),
      },
      nearbyCentres: [{ name: 'Udupi Relief Centre', area: 'Udupi city', distance: '8 km' }],
      createdAt: nowIso,
    })
    alert.linkedIncidentId = newIncId
    appendLog(state, {
      entityType: 'alert',
      entityId: alert.id,
      who: actorName,
      action: 'Alert verified by ' + actorName,
      item: `Alert #${alert.id}`,
      note: 'Created Incident #' + newIncId,
    })
  }

  return saveOpsState(state)
}

export function updateIncidentInStore({
  incidentId,
  title,
  disasterType,
  location,
  lat,
  lng,
  peopleAffected,
  injuries,
  trapped,
  immediateDanger,
  urgency,
  reason,
  urgencySource,
  estimatedNeeds,
  resetNeeds,
  showOnPublic,
  status,
  detachRequestId,
  detachAlertId,
  actorName = 'Asha',
}) {
  const state = loadOpsState()
  const inc = state.incidents.find((i) => i.id === Number(incidentId))
  if (!inc) throw new Error('Incident not found.')

  if (typeof title === 'string' && title.trim()) inc.title = title.trim()
  if (typeof disasterType === 'string' && disasterType.trim()) inc.disasterType = disasterType.trim()
  if (typeof location === 'string') inc.location = location.trim()
  if (lat !== undefined && lng !== undefined) {
    inc.lat = lat === null || lat === '' ? null : Number(lat)
    inc.lng = lng === null || lng === '' ? null : Number(lng)
  }
  if (peopleAffected !== undefined) inc.peopleAffected = Math.max(0, Number(peopleAffected) || 0)
  if (injuries !== undefined) inc.injuries = Math.max(0, Number(injuries) || 0)
  if (trapped !== undefined) inc.trapped = Math.max(0, Number(trapped) || 0)
  if (typeof immediateDanger === 'boolean') inc.immediateDanger = immediateDanger

  if (urgencySource === 'auto') {
    inc.urgencySource = 'auto'
    const linked = state.requests.filter((r) => r.incidentId === inc.id && r.urgency)
    if (linked.length > 0) {
      const rank = { Critical: 4, High: 3, Medium: 2, Low: 1 }
      inc.urgency = linked.reduce(
        (best, r) => ((rank[r.urgency] || 0) > (rank[best] || 0) ? r.urgency : best),
        linked[0].urgency
      )
    }
    appendLog(state, {
      entityType: 'incident',
      entityId: inc.id,
      who: actorName,
      action: 'Urgency reset to automatic',
      item: `Incident #${inc.id}`,
      note: inc.urgency,
    })
  } else if (urgency) {
    inc.urgency = urgency
    inc.urgencySource = 'coordinator'
    appendLog(state, {
      entityType: 'incident',
      entityId: inc.id,
      who: actorName,
      action: `Urgency overridden to ${urgency}`,
      item: `Incident #${inc.id}`,
      note: reason || inc.title,
    })
  }

  if (resetNeeds) {
    const people = inc.peopleAffected || 0
    inc.estimatedNeeds = {
      foodPackets: people * 2,
      drinkingWaterL: people * 3,
      medicalKits: Math.max(inc.injuries || 0, Math.ceil(people * 0.05)),
      rescueTeams: Math.max(1, Math.ceil((inc.trapped || 0) / 5)),
      medicines: people > 0 ? Math.max(1, Math.ceil(people / 10)) : 0,
      shelter: Math.ceil(people * 0.2),
      blankets: people,
      transport: people > 0 ? Math.max(1, Math.ceil(people / 20)) : 0,
    }
    inc.needsEdited = false
  } else if (estimatedNeeds) {
    inc.estimatedNeeds = { ...inc.estimatedNeeds, ...estimatedNeeds }
    inc.needsEdited = true
  }

  if (typeof showOnPublic === 'boolean') {
    inc.showOnPublic = showOnPublic
  }

  if (status) {
    if (status === 'resolved') {
      const hasActiveAssignments = state.dispatchAssignments.some(
        (a) =>
          a.incidentId === inc.id &&
          !['Declined', 'Timeout'].includes(a.responseStatus) &&
          a.missionStatus !== 'Completed'
      )
      if (hasActiveAssignments) {
        throw new Error('Responders still have active assignments for this incident.')
      }
      inc.allocationStatus = 'Completed'
    }
    inc.status = status
    appendLog(state, {
      entityType: 'incident',
      entityId: inc.id,
      who: actorName,
      action: `Incident marked ${status}`,
      item: `Incident #${inc.id}`,
      note: inc.title,
    })
  }

  if (detachRequestId) {
    const req = state.requests.find((r) => r.id === Number(detachRequestId))
    if (req) {
      req.incidentId = null
      req.status = 'pending'
      req.verified = false
    }
  }

  if (detachAlertId) {
    const alert = state.alerts.find((a) => a.id === Number(detachAlertId))
    if (alert) {
      alert.linkedIncidentId = null
      alert.status = 'pending'
    }
  }

  inc.updatedAt = new Date().toISOString()
  return saveOpsState(state)
}

export function generateAllocationForIncidentInStore(incidentId, actorName = 'Asha') {
  const state = loadOpsState()
  const inc = state.incidents.find((i) => i.id === Number(incidentId))
  if (!inc) throw new Error('Incident not found.')
  if (inc.status === 'resolved') throw new Error('Incident is resolved.')
  if (!Number.isFinite(Number(inc.lat)) || !Number.isFinite(Number(inc.lng))) {
    throw new Error('Set the incident location (lat/lng) before allocating.')
  }

  const existing = state.resourceAllocations.find(
    (a) => a.incidentId === inc.id && a.status === 'Proposed'
  )
  if (existing) return { state, allocationId: existing.id }

  const needs = inc.estimatedNeeds || {
    foodPackets: 40,
    drinkingWaterL: 120,
    medicalKits: 4,
    rescueTeams: 1,
  }

  const findItemMatch = (itemName, neededQty, lineIdx) => {
    for (const c of state.centres) {
      const found = c.items.find((it) => it.name.toLowerCase() === itemName.toLowerCase())
      if (found) {
        const allocated = Math.min(neededQty, found.available)
        return {
          id: `${inc.id}-${found.id}-${lineIdx}`,
          itemId: found.id,
          item: itemName,
          needed: neededQty,
          centreId: c.id,
          centreName: c.name,
          distance: c.distanceLabel || '10 km',
          allocated,
          shortage: Math.max(0, neededQty - allocated),
          status: 'proposed',
        }
      }
    }
    return {
      id: `${inc.id}-fallback-${lineIdx}`,
      itemId: null,
      item: itemName,
      needed: neededQty,
      centreId: state.centres[0]?.id || 1,
      centreName: state.centres[0]?.name || 'Udupi Relief Centre',
      distance: '12 km',
      allocated: neededQty,
      shortage: 0,
      status: 'proposed',
    }
  }

  const allocId = state.nextIds.allocation++
  state.resourceAllocations.unshift({
    id: allocId,
    incidentId: inc.id,
    incidentTitle: inc.title,
    urgency: inc.urgency,
    peopleAffected: inc.peopleAffected,
    status: 'Proposed',
    lines: [
      findItemMatch('Food packets', Number(needs.foodPackets) || 0, 1),
      findItemMatch('Drinking water (L)', Number(needs.drinkingWaterL) || 0, 2),
      findItemMatch('Medical kits', Number(needs.medicalKits) || 0, 3),
      findItemMatch('Rescue team', Number(needs.rescueTeams) || 1, 4),
    ].filter((l) => l.needed > 0),
    selectedResponderIds: state.responders
      .filter((r) => r.availability === 'Available')
      .slice(0, 2)
      .map((r) => r.id),
    createdAt: new Date().toISOString(),
  })

  inc.allocationStatus = 'Awaiting approval'
  appendLog(state, {
    entityType: 'allocation',
    entityId: allocId,
    who: actorName,
    action: 'Generated allocation recommendation',
    item: `Incident #${inc.id}`,
    note: inc.title,
  })

  return { state: saveOpsState(state), allocationId: allocId }
}

export function updateResourceAllocationInStore({
  allocationId,
  action, // 'approve' | 'discard' | 'modify'
  lines,
  selectedResponderIds,
  actorName = 'Asha',
}) {
  const state = loadOpsState()
  const alloc = state.resourceAllocations.find((a) => a.id === Number(allocationId))
  if (!alloc) throw new Error('Allocation not found.')

  if (lines) alloc.lines = lines
  if (Array.isArray(selectedResponderIds)) alloc.selectedResponderIds = selectedResponderIds

  const inc = state.incidents.find((i) => i.id === alloc.incidentId)

  if (action === 'discard') {
    alloc.status = 'Discarded'
    if (inc) inc.allocationStatus = 'Not allocated'
    appendLog(state, {
      entityType: 'allocation',
      entityId: alloc.id,
      who: actorName,
      action: 'Allocation discarded',
      item: `Incident #${alloc.incidentId}`,
      note: alloc.incidentTitle,
    })
    return saveOpsState(state)
  }

  if (action === 'approve') {
    alloc.status = 'Approved'
    alloc.lines = alloc.lines.map((line) => ({ ...line, status: 'approved' }))
    if (inc) inc.allocationStatus = 'In progress'

    // Deduct stock from centres
    for (const line of alloc.lines) {
      const centre = state.centres.find((c) => c.id === line.centreId)
      const invItem = centre?.items.find(
        (it) => it.name.toLowerCase() === line.item.toLowerCase()
      )
      if (invItem) {
        invItem.available = Math.max(0, invItem.available - (Number(line.allocated) || 0))
      }
    }

    const pickupSummary = alloc.lines
      .filter((l) => l.allocated > 0)
      .map((l) => `${l.allocated} ${l.item} (${l.centreName})`)
      .join(', ')

    const linkedReq =
      state.requests.find((r) => r.incidentId === alloc.incidentId) || state.requests[0]
    const nowIso = new Date().toISOString()

    // Dispatch assignment to selected responders
    for (const respId of alloc.selectedResponderIds || []) {
      const resp = state.responders.find((r) => r.id === Number(respId))
      if (!resp) continue
      const assignId = state.nextIds.assignment++
      state.dispatchAssignments.unshift({
        id: assignId,
        requestId: linkedReq?.id || 101,
        incidentId: alloc.incidentId,
        centreId: alloc.lines[0]?.centreId || 1,
        centreName: alloc.lines[0]?.centreName || 'Udupi Relief Centre',
        pickupSummary,
        deliverTo: inc?.location || linkedReq?.location || 'Incident Site',
        responderId: resp.id,
        responderCode: resp.responderCode,
        responderName: resp.name,
        teamName: resp.teamName,
        distanceKm: resp.distanceKm,
        etaMinutes: resp.etaMinutes,
        rank: 1,
        responseStatus: 'Pending',
        missionStatus: 'Pending',
        notes: `Pick up ${pickupSummary}. Deliver to ${inc?.location || 'incident site'}.`,
        sentAt: nowIso,
        respondedAt: null,
        updatedAt: nowIso,
      })

      resp.assignmentStatus = 'Pending'
      resp.currentRequestId = linkedReq?.id || null
      resp.currentAssignmentLabel = alloc.incidentTitle

      state.notifications.unshift({
        id: state.nextIds.notification++,
        targetRole: 'responder',
        userId: resp.id,
        requestId: linkedReq?.id || null,
        assignmentId: assignId,
        senderName: actorName,
        type: 'assignment',
        title: `New Allocation: ${alloc.incidentTitle}`,
        message: `Pick up ${pickupSummary}. Deliver to ${inc?.location || 'site'}.`,
        isRead: false,
        createdAt: nowIso,
      })
    }

    appendLog(state, {
      entityType: 'allocation',
      entityId: alloc.id,
      who: actorName,
      action: 'Allocation approved',
      item: `Incident #${alloc.incidentId}`,
      note: alloc.incidentTitle,
    })
  }

  return saveOpsState(state)
}

export function addCentreInStore({ name, locationLabel, address, lat, lng, distanceLabel = '10 km' }) {
  const state = loadOpsState()
  if (!name?.trim()) throw new Error('Centre name is required.')
  const hasLat = String(lat ?? '').trim() !== ''
  const hasLng = String(lng ?? '').trim() !== ''
  let coordinates = { lat: 13.45, lng: 74.74 }
  if (hasLat || hasLng) {
    const parsedLat = Number(lat)
    const parsedLng = Number(lng)
    if (
      !hasLat ||
      !hasLng ||
      !Number.isFinite(parsedLat) ||
      Math.abs(parsedLat) > 90 ||
      !Number.isFinite(parsedLng) ||
      Math.abs(parsedLng) > 180
    ) {
      throw new Error('Enter both a valid latitude and longitude.')
    }
    coordinates = { lat: parsedLat, lng: parsedLng }
  }
  state.centres.push({
    id: state.nextIds.centre++,
    name: name.trim(),
    locationLabel: (address || locationLabel)?.trim() || 'District Zone',
    distanceLabel,
    ...coordinates,
    items: [],
  })
  return saveOpsState(state)
}

export function addInventoryItemInStore({
  centreId,
  name,
  category,
  resourceType,
  unit = 'units',
  total,
  available,
  lowThreshold,
  lowStockThreshold,
}) {
  const state = loadOpsState()
  const centre = state.centres.find((c) => c.id === Number(centreId))
  if (!centre) throw new Error('Centre not found.')
  const qty = Number(total) || 0
  centre.items.push({
    id: state.nextIds.item++,
    name: name.trim(),
    category: category || 'Critical supplies',
    resourceType: resourceType || 'water',
    unit,
    total: qty,
    available: available !== undefined ? Number(available) : qty,
    lowThreshold: Number(lowStockThreshold ?? lowThreshold) || 10,
  })
  return saveOpsState(state)
}

export function updateInventoryItemInStore({ centreId, itemId, id, total, available }) {
  const state = loadOpsState()
  const targetId = Number(itemId ?? id)
  const centre = centreId
    ? state.centres.find((c) => c.id === Number(centreId))
    : state.centres.find((c) => c.items.some((it) => it.id === targetId))
  const item = centre?.items.find((it) => it.id === targetId)
  if (!item) throw new Error('Inventory item not found.')
  if (total !== undefined) {
    const newTotal = Math.max(0, Number(total))
    const delta = newTotal - item.total
    item.total = newTotal
    if (available === undefined) {
      if (item.available + delta < 0) {
        throw new Error('Total cannot go below the quantity already allocated')
      }
      item.available = item.available + delta
    }
  }
  if (available !== undefined) item.available = Math.max(0, Number(available))
  return saveOpsState(state)
}

export function deleteInventoryItemInStore(itemId) {
  const state = loadOpsState()
  const targetId = Number(itemId)
  for (const centre of state.centres) {
    const idx = centre.items.findIndex((it) => it.id === targetId)
    if (idx !== -1) {
      centre.items.splice(idx, 1)
      return saveOpsState(state)
    }
  }
  throw new Error('Inventory item not found.')
}

export function addResponderInStore({ name, email, phone, type, base, lat, lng }) {
  const state = loadOpsState()
  if (!name?.trim()) throw new Error('Responder name is required.')
  const id = state.nextIds.responder++
  const tempPassword = Math.random().toString(36).slice(2, 12)
  state.responders.push({
    id,
    responderCode: `RESP-00${id}`,
    name: name.trim(),
    teamName: `${base || 'District'} ${type || 'Rescue'} Team`,
    type: type || 'Rescue',
    base: base || 'Udupi',
    specialty: `${type || 'Rescue'} Operations`,
    vehicle: 'Field Response Vehicle',
    phone: phone?.trim() || '98450 00000',
    email: email?.trim() || `responder${id}@test.com`,
    availability: 'Available',
    statusLabel: 'Available',
    is_active: true,
    assignmentStatus: 'Idle',
    currentRequestId: null,
    currentAssignmentLabel: '—',
    distanceKm: 5.0,
    etaMinutes: 12,
    lat: Number.isFinite(Number(lat)) ? Number(lat) : 13.43,
    lng: Number.isFinite(Number(lng)) ? Number(lng) : 74.74,
    locationLabel: `${base || 'Udupi'} Base`,
  })
  return { ...saveOpsState(state), temporaryPassword: tempPassword }
}

export function updateResponderInStore({
  responderId,
  name,
  email,
  availability,
  isActive,
  base,
  type,
  phone,
}) {
  const state = loadOpsState()
  const resp = state.responders.find((r) => r.id === Number(responderId))
  if (!resp) throw new Error('Responder not found.')
  if (name) resp.name = name
  if (email) resp.email = email
  if (typeof isActive === 'boolean') {
    resp.is_active = isActive
    if (!isActive) {
      resp.availability = 'Deactivated'
      resp.statusLabel = 'Deactivated'
    } else if (resp.availability === 'Deactivated') {
      resp.availability = 'Available'
      resp.statusLabel = 'Available'
    }
  }
  if (availability) {
    resp.availability = availability
    resp.statusLabel = availability
    if (availability === 'Deactivated') resp.is_active = false
    if (availability === 'Available') resp.is_active = true
  }
  if (base !== undefined) resp.base = base
  if (type) resp.type = type
  if (phone) resp.phone = phone
  return saveOpsState(state)
}

export function resetResponderPasswordInStore(responderId) {
  const state = loadOpsState()
  const resp = state.responders.find((r) => r.id === Number(responderId))
  if (!resp) throw new Error('Responder not found.')
  const temporaryPassword = Math.random().toString(36).slice(2, 12)
  appendLog(state, {
    entityType: 'responder',
    entityId: resp.id,
    who: 'Coordinator',
    action: 'Password reset',
    item: resp.name,
    note: 'Temporary password issued',
  })
  return { ...saveOpsState(state), temporaryPassword }
}

export function toggleResponderAvailabilityInStore(responderId, isAvailable) {
  const state = loadOpsState()
  const resp = state.responders.find((r) => r.id === Number(responderId))
  if (!resp) return state
  resp.availability = isAvailable ? 'Available' : 'Unavailable'
  resp.statusLabel = resp.availability
  return saveOpsState(state)
}

export function getNearestRespondersFromStore(requestId) {
  const state = loadOpsState()
  return getSimulatedBackendNearestResponders(requestId, state.responders)
}

export function dispatchRequestToResponderInStore({
  requestId,
  responderId,
  note = '',
  actorName = 'Asha',
}) {
  const state = loadOpsState()
  const req = state.requests.find((r) => r.id === Number(requestId))
  if (!req) throw new Error('Emergency request not found.')

  if (req.status !== 'approved' && req.status !== 'assigned') {
    throw new Error(
      'Only approved requests can be assigned to a responder. Please approve this request first.'
    )
  }

  const candidates = getSimulatedBackendNearestResponders(req.id, state.responders)
  const selected = responderId
    ? candidates.find((c) => Number(c.responderId) === Number(responderId))
    : candidates.find((c) => c.availability === 'Available') || candidates[0]

  if (!selected) throw new Error('No responder found in backend candidate list.')

  const nowIso = new Date().toISOString()
  for (const existing of state.dispatchAssignments) {
    if (existing.requestId === req.id && existing.responseStatus === 'Pending') {
      existing.responseStatus = 'Timeout'
      existing.missionStatus = 'Timeout'
      existing.updatedAt = nowIso
    }
  }

  const assignmentId = state.nextIds.assignment++
  state.dispatchAssignments.unshift({
    id: assignmentId,
    requestId: req.id,
    incidentId: req.incidentId,
    centreId: 1,
    centreName: 'Udupi Relief Centre',
    pickupSummary: `${req.predictedDemand?.food || 40} food packets, ${req.predictedDemand?.water || 120} L water from Udupi Relief Centre`,
    deliverTo: req.location,
    responderId: selected.responderId,
    responderCode: selected.responderCode,
    responderName: selected.name,
    teamName: selected.teamName,
    distanceKm: selected.distanceKm,
    etaMinutes: selected.etaMinutes,
    rank: selected.rank,
    responseStatus: 'Pending',
    missionStatus: 'Pending',
    notes:
      note ||
      `Dispatched to rank #${selected.rank} nearest unit (${selected.distanceKm} km, ETA ${selected.etaMinutes} min).`,
    sentAt: nowIso,
    respondedAt: null,
    updatedAt: nowIso,
  })

  req.status = 'assigned'
  req.updatedAt = nowIso

  const resp = state.responders.find((r) => r.id === selected.responderId)
  if (resp) {
    resp.assignmentStatus = 'Pending'
    resp.currentRequestId = req.id
    resp.currentAssignmentLabel = `${req.disasterType} – ${req.location.split(',')[0]}`
    resp.distanceKm = selected.distanceKm
    resp.etaMinutes = selected.etaMinutes
  }

  state.notifications.unshift({
    id: state.nextIds.notification++,
    targetRole: 'responder',
    userId: selected.responderId,
    requestId: req.id,
    assignmentId,
    senderName: actorName,
    type: 'assignment',
    title: `New Assignment: ${req.disasterType} (${req.clientRef || `#${req.id}`})`,
    message: `${req.location} (${selected.distanceKm} km away, ETA ${selected.etaMinutes} min). Accept or Decline.`,
    isRead: false,
    createdAt: nowIso,
  })

  state.notifications.unshift({
    id: state.nextIds.notification++,
    targetRole: 'coordinator',
    userId: 1,
    requestId: req.id,
    senderName: 'Dispatch Queue',
    type: 'responder_update',
    title: `${req.clientRef || `#${req.id}`} Sent to ${selected.name} (${selected.responderCode})`,
    message: `Awaiting confirmation from rank #${selected.rank} nearest unit (${selected.distanceKm} km, ETA ${selected.etaMinutes} min).`,
    isRead: false,
    createdAt: nowIso,
  })

  appendLog(state, {
    entityType: 'assignment',
    entityId: assignmentId,
    who: actorName,
    action: `Dispatched to ${selected.name} (${selected.responderCode})`,
    item: req.clientRef || `#${req.id}`,
    note: `${selected.distanceKm} km • ETA ${selected.etaMinutes} min`,
  })

  return saveOpsState(state)
}

export function processResponderDecisionInStore({
  assignmentId,
  decision, // 'Accepted' | 'Declined' | 'Timeout'
  notes = '',
  autoReassign = true,
}) {
  const state = loadOpsState()
  const attempt = state.dispatchAssignments.find((a) => a.id === Number(assignmentId))
  if (!attempt) throw new Error('Assignment record not found.')

  const req = state.requests.find((r) => r.id === attempt.requestId)
  const resp = state.responders.find((r) => r.id === attempt.responderId)
  const nowIso = new Date().toISOString()

  attempt.responseStatus = decision
  attempt.respondedAt = nowIso
  attempt.updatedAt = nowIso
  if (notes?.trim()) attempt.notes = notes.trim()

  if (decision === 'Accepted') {
    attempt.missionStatus = 'Accepted'
    if (req) {
      req.status = 'in_progress'
      req.assignedResponderId = attempt.responderId
      req.assignedResponderName = `${attempt.responderName} (${attempt.teamName})`
      req.assignedEtaMinutes = attempt.etaMinutes
      req.updatedAt = nowIso
    }
    if (resp) {
      resp.availability = 'On assignment'
      resp.assignmentStatus = 'Accepted'
      resp.currentRequestId = attempt.requestId
      resp.currentAssignmentLabel = req
        ? `${req.disasterType} – ${req.location.split(',')[0]}`
        : `Assignment #${attempt.id}`
      resp.distanceKm = attempt.distanceKm
      resp.etaMinutes = attempt.etaMinutes
    }

    state.notifications.unshift({
      id: state.nextIds.notification++,
      targetRole: 'coordinator',
      userId: 1,
      requestId: attempt.requestId,
      senderName: `${attempt.responderName} (${attempt.responderCode})`,
      type: 'responder_update',
      title: `Accepted by ${attempt.responderName}`,
      message: `${attempt.teamName} accepted Request #${attempt.requestId} (ETA ${attempt.etaMinutes} min).`,
      isRead: false,
      createdAt: nowIso,
    })

    appendLog(state, {
      entityType: 'assignment',
      entityId: attempt.id,
      who: attempt.responderName,
      action: 'Assignment accepted',
      item: req?.clientRef || `#${attempt.requestId}`,
      note: `ETA ${attempt.etaMinutes} min`,
    })

    return saveOpsState(state)
  }

  attempt.missionStatus = decision
  if (resp) {
    resp.assignmentStatus = decision
    if (resp.currentRequestId === attempt.requestId) {
      resp.currentRequestId = null
      resp.currentAssignmentLabel = '—'
    }
  }

  appendLog(state, {
    entityType: 'assignment',
    entityId: attempt.id,
    who: decision === 'Timeout' ? 'System' : attempt.responderName,
    action: `Assignment ${decision.toLowerCase()}`,
    item: req?.clientRef || `#${attempt.requestId}`,
    note: attempt.notes,
  })

  if (autoReassign && req) {
    const candidates = getSimulatedBackendNearestResponders(req.id, state.responders)
    const triedIds = new Set(
      state.dispatchAssignments
        .filter((a) => a.requestId === req.id && ['Declined', 'Timeout'].includes(a.responseStatus))
        .map((a) => a.responderId)
    )
    triedIds.add(attempt.responderId)

    const nextCandidate =
      candidates.find((c) => !triedIds.has(c.responderId) && c.availability === 'Available') ||
      candidates.find((c) => !triedIds.has(c.responderId))

    if (nextCandidate) {
      const nextAssignmentId = state.nextIds.assignment++
      state.dispatchAssignments.unshift({
        id: nextAssignmentId,
        requestId: req.id,
        incidentId: req.incidentId,
        centreId: attempt.centreId || 1,
        centreName: attempt.centreName || 'Udupi Relief Centre',
        pickupSummary: attempt.pickupSummary,
        deliverTo: attempt.deliverTo || req.location,
        responderId: nextCandidate.responderId,
        responderCode: nextCandidate.responderCode,
        responderName: nextCandidate.name,
        teamName: nextCandidate.teamName,
        distanceKm: nextCandidate.distanceKm,
        etaMinutes: nextCandidate.etaMinutes,
        rank: nextCandidate.rank,
        responseStatus: 'Pending',
        missionStatus: 'Pending',
        notes: `Auto-reassigned to next nearest responder after ${attempt.responderCode} ${decision.toLowerCase()}.`,
        sentAt: nowIso,
        respondedAt: null,
        updatedAt: nowIso,
      })

      req.status = 'assigned'
      const nextResp = state.responders.find((r) => r.id === nextCandidate.responderId)
      if (nextResp) {
        nextResp.assignmentStatus = 'Pending'
        nextResp.currentRequestId = req.id
        nextResp.currentAssignmentLabel = `${req.disasterType} – ${req.location.split(',')[0]}`
        nextResp.distanceKm = nextCandidate.distanceKm
        nextResp.etaMinutes = nextCandidate.etaMinutes
      }

      state.notifications.unshift({
        id: state.nextIds.notification++,
        targetRole: 'responder',
        userId: nextCandidate.responderId,
        requestId: req.id,
        assignmentId: nextAssignmentId,
        senderName: 'Command Coordinator',
        type: 'assignment',
        title: `Reassigned Emergency: ${req.disasterType} (${req.clientRef || `#${req.id}`})`,
        message: `${req.location} (${nextCandidate.distanceKm} km, ETA ${nextCandidate.etaMinutes} min).`,
        isRead: false,
        createdAt: nowIso,
      })

      state.notifications.unshift({
        id: state.nextIds.notification++,
        targetRole: 'coordinator',
        userId: 1,
        requestId: req.id,
        senderName: 'Backend Queue',
        type: 'responder_update',
        title: `${attempt.responderCode} ${decision} → Reassigned to ${nextCandidate.responderCode}`,
        message: `Request #${req.id} routed to next nearest unit ${nextCandidate.name} (${nextCandidate.distanceKm} km, ETA ${nextCandidate.etaMinutes} min).`,
        isRead: false,
        createdAt: nowIso,
      })
    } else {
      req.status = 'approved'
    }
  }

  return saveOpsState(state)
}

export function updateMissionStatusInStore({
  assignmentId,
  responderId,
  missionStatus,
  notes = '',
}) {
  const state = loadOpsState()
  const attempt = state.dispatchAssignments.find((a) => a.id === Number(assignmentId))
  if (!attempt) throw new Error('Assignment not found.')
  if (Number(attempt.responderId) !== Number(responderId)) {
    throw new Error('Forbidden: you can only update missions assigned to you.')
  }

  const nowIso = new Date().toISOString()
  const normalizedTarget =
    missionStatus === 'En Route' || missionStatus === 'Arrived' ? 'In Progress' : missionStatus
  if (attempt.missionStatus === 'Accepted' && normalizedTarget !== 'In Progress') {
    throw new Error('Cannot move from accepted to completed directly. Mark as In Progress first.')
  }
  if (attempt.missionStatus === 'In Progress' && normalizedTarget !== 'Completed') {
    throw new Error(`Cannot move from ${attempt.missionStatus} to ${normalizedTarget}.`)
  }
  attempt.missionStatus = normalizedTarget
  if (attempt.responseStatus === 'Pending') {
    attempt.responseStatus = 'Accepted'
    attempt.respondedAt = nowIso
  }
  if (notes?.trim()) attempt.notes = notes.trim()
  attempt.updatedAt = nowIso

  const req = state.requests.find((r) => r.id === attempt.requestId)
  const resp = state.responders.find((r) => r.id === attempt.responderId)

  if (normalizedTarget === 'Completed') {
    if (req) {
      req.status = 'completed'
      req.updatedAt = nowIso
    }
    if (resp) {
      resp.availability = 'Available'
      resp.statusLabel = 'Available'
      resp.assignmentStatus = 'Idle'
      resp.currentRequestId = null
      resp.currentAssignmentLabel = '—'
    }
  } else {
    if (req) {
      req.status = 'in_progress'
      req.assignedResponderId = attempt.responderId
      req.assignedResponderName = `${attempt.responderName} (${attempt.teamName})`
      req.assignedEtaMinutes = missionStatus === 'Arrived' ? 0 : attempt.etaMinutes
      req.updatedAt = nowIso
    }
    if (resp) {
      resp.availability = 'On assignment'
      resp.statusLabel = 'On assignment'
      resp.assignmentStatus = normalizedTarget
      resp.currentRequestId = attempt.requestId
    }
  }

  state.notifications.unshift({
    id: state.nextIds.notification++,
    targetRole: 'coordinator',
    userId: 1,
    requestId: attempt.requestId,
    senderName: `${attempt.responderName} (${attempt.responderCode})`,
    type: 'responder_update',
    title: `Mission Update: ${req?.clientRef || `#${attempt.requestId}`} is ${missionStatus}`,
    message:
      notes?.trim() ||
      `${attempt.teamName} updated mission status to ${missionStatus}.`,
    isRead: false,
    createdAt: nowIso,
  })

  appendLog(state, {
    entityType: 'assignment',
    entityId: attempt.id,
    who: attempt.responderName,
    action: `Task ${missionStatus.toLowerCase()}`,
    item: `Assignment #${attempt.id}`,
    note: notes?.trim() || '—',
  })

  return saveOpsState(state)
}

export function sendNotificationInStore({
  targetRole = 'responder',
  userId,
  requestId = null,
  title,
  message,
  senderName = 'Asha',
}) {
  const state = loadOpsState()
  if (!message?.trim()) throw new Error('Notification message cannot be empty.')
  state.notifications.unshift({
    id: state.nextIds.notification++,
    targetRole,
    userId: Number(userId),
    requestId,
    senderName,
    type: 'coordinator_message',
    title: title?.trim() || 'Coordinator Update',
    message: message.trim(),
    isRead: false,
    createdAt: new Date().toISOString(),
  })
  return saveOpsState(state)
}

export function markNotificationReadInStore(notificationId, targetRole, userId) {
  const state = loadOpsState()
  for (const n of state.notifications) {
    if (targetRole && n.targetRole !== targetRole) continue
    if (userId && Number(n.userId) !== Number(userId)) continue
    if (notificationId === 'all' || Number(n.id) === Number(notificationId)) {
      n.isRead = true
    }
  }
  return saveOpsState(state)
}
