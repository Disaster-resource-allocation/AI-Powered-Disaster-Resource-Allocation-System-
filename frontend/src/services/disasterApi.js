import apiClient, { IS_BACKEND_ENABLED } from './apiClient.js'
import {
  addCentreInStore,
  addInventoryItemInStore,
  addResponderInStore,
  dispatchRequestToResponderInStore,
  generateAllocationForIncidentInStore,
  getNearestRespondersFromStore,
  groupRequestToIncidentInStore,
  handleAlertActionInStore,
  loadOpsState,
  markNotificationReadInStore,
  markRequestViewedInStore,
  processResponderDecisionInStore,
  resetOpsState,
  resetResponderPasswordInStore,
  sendNotificationInStore,
  submitRequestInStore,
  toggleResponderAvailabilityInStore,
  trackRequestInStore,
  updateIncidentInStore,
  updateInventoryItemInStore,
  updateMissionStatusInStore,
  updateRequestVerificationInStore,
  updateResourceAllocationInStore,
  updateResponderInStore,
} from './disasterStore.js'

const ASSISTANCE_LABELS = {
  rescue: 'Rescue',
  medical: 'Medical Assistance',
  food: 'Food',
  water: 'Drinking Water',
  shelter: 'Shelter',
  medicines: 'Medicines',
  transport: 'Transportation',
  other: 'Other',
}

export const DEFAULT_DISASTER_TYPES = [
  'Flood',
  'Cyclone',
  'Earthquake',
  'Landslide',
  'Fire',
  'Building Collapse',
  'Heavy Rain',
  'Other',
]

export const DEFAULT_ASSISTANCE = Object.entries(ASSISTANCE_LABELS).map(([code, label]) => ({
  code,
  label,
}))

function currentSession() {
  const raw = window.localStorage.getItem('disaster_auth_session')
  return raw ? JSON.parse(raw) : null
}

function normalizePublicIncident(row) {
  return {
    ...row,
    disasterType: row.disaster_type,
    location: row.area || '',
    peopleAffected: row.people_affected,
    createdAt: row.updated_at,
    updatedAt: row.updated_at,
    status: 'open',
    allocationStatus: row.status,
    showOnPublic: true,
  }
}

function normalizeRequest(row) {
  const status = row.status === 'verified' ? 'approved' : row.status
  const helpNeeded = (row.assistance || []).map((code) => ASSISTANCE_LABELS[code] || code)
  return {
    id: row.id,
    clientRef: row.code,
    victimName: row.contact_name,
    victimContact: row.contact_phone,
    disasterType: row.disaster_type,
    description: row.description || '',
    location: row.address || (
      Number.isFinite(row.lat) && Number.isFinite(row.lng)
        ? `${row.lat}, ${row.lng}`
        : 'Location not provided'
    ),
    lat: row.lat,
    lng: row.lng,
    peopleAffected: row.people_affected,
    injuredPeople: row.injured,
    injuries: row.injured,
    trappedPeople: row.trapped,
    trapped: row.trapped,
    immediateDanger: row.immediate_danger,
    medicalResponseRequired: row.urgent_medical_need,
    helpNeeded,
    assistance: row.assistance || [],
    status,
    backendStatus: row.status,
    incidentId: row.incident_id,
    urgency: row.urgency,
    urgencySource: row.urgency_source,
    urgencyReason: row.urgency_reason,
    rejectionReason: row.reject_reason,
    createdAt: row.created_at,
    updatedAt: row.created_at,
    verified: row.status === 'verified',
    viewedByCoordinator: false,
  }
}

function normalizeIncident(row) {
  const needs = row.needs || {}
  return {
    ...row,
    disasterType: row.disaster_type,
    location: row.area || '',
    peopleAffected: row.people_affected || 0,
    injuries: row.injured || 0,
    injured: row.injured || 0,
    trapped: row.trapped || 0,
    immediateDanger: Boolean(row.immediate_danger),
    baseline: row.baseline || {
      people_affected: row.people_affected || 0,
      injured: row.injured || 0,
      trapped: row.trapped || 0,
      immediate_danger: Boolean(row.immediate_danger),
    },
    linkedRequests: row.linked_requests || 0,
    linkedAlerts: row.linked_alerts || 0,
    allocationStatus: row.allocation_status,
    showOnPublic: row.is_public,
    status: row.status === 'active' ? 'open' : row.status,
    backendStatus: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    requiredHelp: row.required_help || [],
    estimatedNeeds: {
      foodPackets: needs.food || 0,
      drinkingWaterL: needs.water || 0,
      medicalKits: needs.medical || 0,
      rescueTeams: needs.rescue || 0,
      medicines: needs.medicines || 0,
      shelter: needs.shelter || 0,
      blankets: needs.blankets || 0,
      transport: needs.transport || 0,
    },
  }
}

function normalizeAlert(row) {
  const labels = { 5: 'Extreme', 4: 'Severe', 3: 'Moderate' }
  return {
    ...row,
    severityValue: row.severity,
    severity: row.severity_label || labels[row.severity] || 'Minor',
    source: row.link || 'SACHET',
    publishedAt: row.published_at,
    linkedIncidentId: row.incident_id,
    possibleDuplicateOf: row.possible_duplicate_of,
  }
}

function normalizeResponder(row) {
  return {
    ...row,
    is_active: row.is_active !== false,
    responderCode: `#${row.id}`,
    teamName: row.responder_type,
    type: row.responder_type,
    base: row.base_location || '',
    locationLabel: row.base_location || '',
    availability: row.available ? 'Available' : 'Unavailable',
    statusLabel: row.status,
    currentAssignmentLabel: row.current_assignment?.incident_title || null,
    distanceKm: row.distance_km,
    etaMinutes: null,
  }
}

function normalizeCentre(row, items) {
  return {
    ...row,
    locationLabel: row.address || '',
    items: items
      .filter((item) => item.centre_id === row.id)
      .map((item) => ({
        ...item,
        centreId: item.centre_id,
        total: item.total_quantity,
        available: item.available_quantity,
        lowThreshold: item.low_stock_threshold,
      })),
  }
}

function normalizeLog(row) {
  const entityLabel = row.entity_type === 'request'
    ? `REQ-${1000 + row.entity_id}`
    : `${row.entity_type[0]?.toUpperCase() || ''}${row.entity_type.slice(1)} ${row.entity_id}`
  return {
    ...row,
    entityType: row.entity_type,
    entityId: row.entity_id,
    who: row.actor || 'System',
    action: row.action,
    item: entityLabel,
    note: row.note || '',
    timestamp: row.created_at,
  }
}

function normalizeAllocation(data) {
  const needs = data.needs || []
  const lines = (data.lines || []).map((line) => {
    const need = needs.find((row) => row.resource_type === line.resource_type)
    return {
      ...line,
      item: line.item_name,
      itemId: line.item_id,
      centreName: line.centre_name,
      distance: Number.isFinite(line.distance_km) ? `${line.distance_km} km` : '—',
      needed: need?.needed || 0,
      allocated: line.quantity,
      shortage: need?.shortage || 0,
    }
  })
  return {
    id: data.incident?.id,
    incidentId: data.incident?.id,
    incidentTitle: data.incident?.title,
    urgency: data.incident?.urgency,
    peopleAffected: data.incident?.people_affected,
    status: data.allocation_status,
    allocationStatus: data.allocation_status,
    lines,
    needs,
    shortages: data.shortages || [],
    stock: data.stock || [],
    suggestedResponders: (data.suggested_responders || []).map(normalizeResponder),
    selectedResponderIds: data.preselected_responder_ids || [],
    assignments: data.assignments || [],
    incident: data.incident ? normalizeIncident(data.incident) : null,
  }
}

function normalizeAssignment(assignment, detail, profile) {
  const incident = detail?.incident || {}
  const contact = detail?.contacts?.[0] || {}
  const status = assignment.status
  const missionStatus = {
    notified: 'Pending',
    accepted: 'Accepted',
    in_progress: 'In Progress',
    completed: 'Completed',
    declined: 'Declined',
  }[status] || status
  const pickups = detail?.pickups || []
  const request = {
    id: incident.id,
    clientRef: contact.code || `INC-${incident.id}`,
    victimName: contact.name || 'Incident contact',
    victimContact: contact.phone || '',
    disasterType: incident.disaster_type,
    location: incident.area || contact.address || '',
    lat: incident.lat,
    lng: incident.lng,
    urgency: incident.urgency,
    peopleAffected: incident.people_affected,
    injuredPeople: incident.injured,
    trappedPeople: incident.trapped,
    immediateDanger: incident.immediate_danger,
    description: assignment.note || '',
    status: missionStatus,
  }
  return {
    ...assignment,
    responderId: assignment.responder_id,
    requestId: incident.id,
    responseStatus: status === 'notified'
      ? 'Pending'
      : status === 'declined'
        ? 'Declined'
        : 'Accepted',
    missionStatus,
    request,
    notes: assignment.note || '',
    sentAt: assignment.created_at,
    updatedAt: assignment.updated_at,
    distanceKm: Number.isFinite(detail?.distance_km)
      ? detail.distance_km
      : Number.isFinite(assignment.distance_km)
        ? assignment.distance_km
        : null,
    etaMinutes: null,
    pickupSummary: pickups.map((pickup) => `${pickup.quantity} ${pickup.unit} ${pickup.item}`).join(', '),
    deliverTo: incident.area || '',
    mapsLink: detail?.maps_link,
    responderProfile: profile,
  }
}

async function fetchCoordinatorState() {
  const [
    summaryResponse,
    mapResponse,
    attentionResponse,
    recentResponse,
    requestsResponse,
    alertsResponse,
    incidentsResponse,
    allocationsResponse,
    centresResponse,
    inventoryResponse,
    respondersResponse,
    historyResponse,
  ] = await Promise.all([
    apiClient.get('/dashboard/summary'),
    apiClient.get('/dashboard/map'),
    apiClient.get('/dashboard/attention'),
    apiClient.get('/dashboard/recent'),
    apiClient.get('/requests', { params: { status: 'all' } }),
    apiClient.get('/alerts', { params: { status: 'all' } }),
    apiClient.get('/incidents', { params: { status: 'all', include: 'detail' } }),
    apiClient.get('/allocations', { params: { status: 'all', include: 'detail' } }),
    apiClient.get('/centres'),
    apiClient.get('/inventory'),
    apiClient.get('/responders'),
    apiClient.get('/history', { params: { limit: 500, offset: 0 } }),
  ])
  const requests = requestsResponse.data.map(normalizeRequest)
  const alerts = alertsResponse.data.alerts.map(normalizeAlert)
  const incidents = incidentsResponse.data.map(normalizeIncident)
  const centres = centresResponse.data.map((row) =>
    normalizeCentre(row, inventoryResponse.data)
  )
  const responders = respondersResponse.data.map(normalizeResponder)
  const allocations = allocationsResponse.data.map(normalizeAllocation)
  const dispatchAssignments = allocations.flatMap((allocation) =>
    (allocation.assignments || []).map((assignment) => ({
      ...assignment,
      responderId: assignment.responder_id,
      requestId: allocation.incidentId,
      missionStatus: {
        notified: 'Pending',
        accepted: 'Accepted',
        in_progress: 'In Progress',
        completed: 'Completed',
        declined: 'Declined',
      }[assignment.status] || assignment.status,
      responseStatus: assignment.status === 'notified'
        ? 'Pending'
        : assignment.status === 'declined'
          ? 'Declined'
          : 'Accepted',
      sentAt: assignment.created_at,
      updatedAt: assignment.updated_at,
    }))
  )
  const logs = [
    ...historyResponse.data.rows,
    ...recentResponse.data,
  ]
    .reduce((unique, row) => {
      if (!unique.some((item) => item.id === row.id)) unique.push(row)
      return unique
    }, [])
    .map(normalizeLog)
    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))

  return {
    requests,
    alerts,
    incidents,
    centres,
    responders,
    resourceAllocations: allocations,
    dispatchAssignments,
    logs,
    notifications: [],
    lastFetchedAt: alertsResponse.data.last_fetched_at,
    dashboard: {
      ...summaryResponse.data,
      map: mapResponse.data,
      attention: attentionResponse.data,
    },
    backendConnected: true,
  }
}

async function fetchResponderState() {
  const [userResponse, availabilityResponse, notificationsResponse, listResponse] = await Promise.all([
    apiClient.get('/auth/me'),
    apiClient.get('/me/availability'),
    apiClient.get('/me/notifications'),
    apiClient.get('/me/assignments', { params: { status: 'all', include: 'detail' } }),
  ])
  const profile = normalizeResponder(availabilityResponse.data)
  const assignments = listResponse.data.map((row) =>
    normalizeAssignment(row, row, profile)
  )
  const notifications = notificationsResponse.data.notifications.map((row) => ({
    ...row,
    targetRole: 'responder',
    userId: userResponse.data.responder_id,
    title: 'Assignment update',
    senderName: 'ReliefNet operations',
    isRead: row.is_read,
    createdAt: row.created_at,
  }))
  return {
    requests: assignments.map((assignment) => assignment.request),
    responders: [profile],
    dispatchAssignments: assignments,
    notifications,
    incidents: [],
    alerts: [],
    centres: [],
    resourceAllocations: [],
    logs: [],
    responderId: userResponse.data.responder_id,
    unreadNotifications: notificationsResponse.data.unread,
    backendConnected: true,
  }
}

async function refreshState() {
  return disasterApi.fetchOperationalState()
}

async function geocodeLocation(location) {
  const query = String(location || '').trim()
  if (!query) throw new Error('Enter a location before saving.')
  const response = await fetch(
    `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=1&lang=en`
  )
  if (!response.ok) throw new Error('Could not look up coordinates for this location.')
  const data = await response.json()
  const coordinates = data?.features?.[0]?.geometry?.coordinates
  if (!Array.isArray(coordinates) || coordinates.length < 2) {
    throw new Error(`No coordinates found for "${query}". Add a more specific location.`)
  }
  return { lng: Number(coordinates[0]), lat: Number(coordinates[1]) }
}

export async function fetchPublicIncidents() {
  if (!IS_BACKEND_ENABLED) {
    return loadOpsState().incidents
      .filter((incident) => incident.showOnPublic !== false && incident.status !== 'resolved')
      .map((incident) => ({
        ...incident,
        disasterType: incident.disasterType || incident.disaster_type,
        location: incident.location || incident.area || '',
        peopleAffected: incident.peopleAffected ?? incident.people_affected ?? 0,
        updatedAt: incident.updatedAt || incident.createdAt,
        allocationStatus: incident.allocationStatus || incident.status,
      }))
  }
  const { data } = await apiClient.get('/public/incidents')
  return data.map(normalizePublicIncident)
}

export async function fetchPublicIncident(id) {
  if (!IS_BACKEND_ENABLED) {
    const incident = loadOpsState().incidents.find(
      (row) =>
        String(row.id) === String(id) &&
        row.showOnPublic !== false &&
        row.status !== 'resolved'
    )
    if (!incident) throw new Error('Incident not found.')
    return {
      ...incident,
      disasterType: incident.disasterType || incident.disaster_type,
      location: incident.location || incident.area || '',
      peopleAffected: incident.peopleAffected ?? incident.people_affected ?? 0,
      updatedAt: incident.updatedAt || incident.createdAt,
      allocationStatus: incident.allocationStatus || incident.status,
      nearbyCentres: incident.nearbyCentres || [],
      helplines: incident.helplines?.length
        ? incident.helplines
        : [{ name: 'Emergency', number: '112' }],
    }
  }
  const { data } = await apiClient.get(`/public/incidents/${id}`)
  return {
    ...normalizePublicIncident(data),
    nearbyCentres: (data.nearby_centres || []).map((centre) => ({
      ...centre,
      area: centre.address,
      distance: `${centre.distance_km} km`,
    })),
    helplines: data.helplines || [],
  }
}

export async function fetchFormOptions() {
  if (!IS_BACKEND_ENABLED) {
    return { disaster_types: DEFAULT_DISASTER_TYPES, assistance: DEFAULT_ASSISTANCE }
  }
  const { data } = await apiClient.get('/public/form-options')
  return data
}

export async function submitEmergencyRequest(payload) {
  if (!IS_BACKEND_ENABLED) return submitRequestInStore(payload)
  const { data } = await apiClient.post('/requests', payload, { timeout: 30000 })
  return data
}

export const disasterApi = {
  async fetchOperationalState() {
    if (!IS_BACKEND_ENABLED) return { ...loadOpsState(), backendConnected: false }
    const role = currentSession()?.user?.role
    if (role === 'coordinator') {
      try {
        return await fetchCoordinatorState()
      } catch (error) {
        console.warn('Backend coordinator sync unavailable; using local demo state.', error)
        return { ...loadOpsState(), backendConnected: false }
      }
    }
    if (role === 'responder') {
      try {
        return await fetchResponderState()
      } catch (error) {
        console.warn('Backend responder sync unavailable; using local demo state.', error)
        return { ...loadOpsState(), backendConnected: false }
      }
    }
    throw new Error('Sign in before loading operational data.')
  },

  async trackRequest(code, phone) {
    if (!IS_BACKEND_ENABLED) return trackRequestInStore(code, phone)
    const { data } = await apiClient.post('/requests/track', {
      code: String(code || '').trim(),
      contact_phone: String(phone || '').trim(),
    })
    return {
      code: data.code,
      badgeLabel: data.status,
      request: {
        id: data.code,
        clientRef: data.code,
        disasterType: data.disaster_type || '',
        location: '',
      },
      reason: data.reason,
      steps: (data.steps || []).map((step) => ({
        ...step,
        time: step.at,
      })),
    }
  },

  async fetchAlertsNow() {
    if (!IS_BACKEND_ENABLED) return refreshState()
    const { data } = await apiClient.post('/alerts/fetch', {}, { timeout: 45000 })
    return { state: await refreshState(), result: data }
  },

  async getSuggestedIncidents(requestId) {
    if (!IS_BACKEND_ENABLED) {
      return loadOpsState().incidents.filter((incident) => incident.status === 'open')
    }
    const { data } = await apiClient.get(`/requests/${requestId}/suggested-incidents`)
    return data.map(normalizeIncident)
  },

  async markRequestViewed(requestId) {
    if (!IS_BACKEND_ENABLED) return markRequestViewedInStore(requestId)
    const { data } = await apiClient.get(`/requests/${requestId}`)
    return { request: normalizeRequest(data) }
  },

  async verifyRequest(requestId, payload = {}) {
    if (!IS_BACKEND_ENABLED) {
      return updateRequestVerificationInStore({ requestId, action: 'verify', ...payload })
    }
    if (payload.urgencyOverride) {
      await apiClient.patch(`/requests/${requestId}/urgency`, {
        urgency: payload.urgencyOverride,
        reason: payload.urgencyReason || 'Coordinator urgency review',
      })
    } else {
      await apiClient.get(`/requests/${requestId}`)
    }
    return refreshState()
  },

  async approveRequest(requestId, payload = {}) {
    if (!IS_BACKEND_ENABLED) {
      return updateRequestVerificationInStore({ requestId, action: 'approve', ...payload })
    }
    const { data } = await apiClient.post(`/requests/${requestId}/create-incident`, {})
    const state = await refreshState()
    const createdIncident = normalizeIncident(data)
    return {
      ...state,
      incidents: [
        createdIncident,
        ...state.incidents.filter((incident) => incident.id !== createdIncident.id),
      ],
      createdIncidentId: data.id,
    }
  },

  async rejectRequest(requestId, payload = {}) {
    if (!IS_BACKEND_ENABLED) {
      return updateRequestVerificationInStore({ requestId, action: 'reject', ...payload })
    }
    await apiClient.post(`/requests/${requestId}/reject`, { reason: payload.rejectionReason })
    return refreshState()
  },

  async groupRequestToIncident(payload) {
    if (!IS_BACKEND_ENABLED) return groupRequestToIncidentInStore(payload)
    if (payload.action === 'attach') {
      await apiClient.post(`/requests/${payload.requestId}/attach`, {
        incident_id: payload.incidentId,
      })
    } else {
      const { data } = await apiClient.post(`/requests/${payload.requestId}/create-incident`, {})
      const state = await refreshState()
      const createdIncident = normalizeIncident(data)
      return {
        ...state,
        incidents: [
          createdIncident,
          ...state.incidents.filter((incident) => incident.id !== createdIncident.id),
        ],
      }
    }
    return refreshState()
  },

  async handleAlertAction(payload) {
    if (payload.action === 'attach' && !payload.incidentId) {
      throw new Error('Select an active incident before attaching this alert.')
    }
    if (payload.action === 'discard' && !payload.reason?.trim()) {
      throw new Error('A discard reason is required.')
    }
    if (payload.action === 'create_incident') {
      const lat = Number(payload.lat)
      const lng = Number(payload.lng)
      if (
        !payload.disasterType?.trim() ||
        !payload.area?.trim() ||
        String(payload.lat ?? '').trim() === '' ||
        String(payload.lng ?? '').trim() === '' ||
        !Number.isFinite(lat) ||
        Math.abs(lat) > 90 ||
        !Number.isFinite(lng) ||
        Math.abs(lng) > 180
      ) {
        throw new Error('Enter a disaster type, incident area, and valid latitude/longitude.')
      }
    } else if (!['attach', 'discard'].includes(payload.action)) {
      throw new Error(`Unsupported alert action: ${payload.action}`)
    }
    if (!IS_BACKEND_ENABLED) return handleAlertActionInStore(payload)
    if (payload.action === 'discard') {
      if (!payload.reason?.trim()) throw new Error('A discard reason is required.')
      await apiClient.post(`/alerts/${payload.alertId}/discard`, { reason: payload.reason.trim() })
    } else if (payload.action === 'attach') {
      if (!payload.incidentId) throw new Error('Select an active incident before attaching this alert.')
      await apiClient.post(`/alerts/${payload.alertId}/attach`, { incident_id: payload.incidentId })
    } else {
      const { data } = await apiClient.post(`/alerts/${payload.alertId}/create-incident`, {
        disaster_type: payload.disasterType,
        area: payload.area,
        ...(payload.lat === '' || payload.lng === ''
          ? {}
          : { lat: Number(payload.lat), lng: Number(payload.lng) }),
      })
      const state = await refreshState()
      const createdIncident = normalizeIncident(data)
      return {
        ...state,
        incidents: [
          createdIncident,
          ...state.incidents.filter((incident) => incident.id !== createdIncident.id),
        ],
      }
    }
    return refreshState()
  },

  async updateIncident(payload) {
    if (!IS_BACKEND_ENABLED) return updateIncidentInStore(payload)
    if (payload.detachRequestId || payload.detachAlertId) {
      await apiClient.post(`/incidents/${payload.incidentId}/detach`, payload.detachRequestId
        ? { request_id: payload.detachRequestId }
        : { alert_id: payload.detachAlertId })
    } else if (payload.status === 'resolved') {
      await apiClient.post(`/incidents/${payload.incidentId}/resolve`)
    } else if (payload.estimatedNeeds) {
      const needs = {
        food: payload.estimatedNeeds.foodPackets,
        water: payload.estimatedNeeds.drinkingWaterL,
        medical: payload.estimatedNeeds.medicalKits,
        rescue: payload.estimatedNeeds.rescueTeams,
        medicines: payload.estimatedNeeds.medicines,
        shelter: payload.estimatedNeeds.shelter,
        blankets: payload.estimatedNeeds.blankets,
        transport: payload.estimatedNeeds.transport,
      }
      await apiClient.put(`/incidents/${payload.incidentId}/needs`, { needs })
    } else {
      const body = {}
      if ('showOnPublic' in payload) body.is_public = payload.showOnPublic
      if ('title' in payload) body.title = payload.title
      if ('location' in payload) body.area = payload.location
      if ('disasterType' in payload) body.disaster_type = payload.disasterType
      if ('lat' in payload) body.lat = payload.lat
      if ('lng' in payload) body.lng = payload.lng
      if ('peopleAffected' in payload) body.people_affected = payload.peopleAffected
      if ('injuries' in payload) body.injured = payload.injuries
      if ('trapped' in payload) body.trapped = payload.trapped
      if ('immediateDanger' in payload) body.immediate_danger = payload.immediateDanger
      if ('requiredHelp' in payload) body.required_help = payload.requiredHelp
      if ('urgency' in payload) {
        body.urgency = payload.urgency
        body.reason = payload.reason
      }
      if (payload.urgencySource === 'auto') body.urgency_source = 'auto'
      await apiClient.patch(`/incidents/${payload.incidentId}`, body)
    }
    return refreshState()
  },

  async generateAllocationForIncident(incidentId) {
    if (!IS_BACKEND_ENABLED) return generateAllocationForIncidentInStore(incidentId)
    await apiClient.post(`/allocations/${incidentId}/recommend`)
    return { state: await refreshState(), allocationId: incidentId }
  },

  async updateResourceAllocation(payload) {
    if (!IS_BACKEND_ENABLED) return updateResourceAllocationInStore(payload)
    const path = `/allocations/${payload.allocationId}`
    if (payload.action === 'approve') {
      await apiClient.post(`${path}/approve`, {
        responder_ids: payload.selectedResponderIds || [],
      })
    } else if (payload.action === 'modify') {
      const lines = (payload.lines || [])
        .filter((line) => line.itemId && line.allocated > 0)
        .map((line) => ({ item_id: line.itemId, quantity: line.allocated }))
      await apiClient.put(path, { lines })
    } else if (payload.action === 'discard') {
      await apiClient.delete(path)
    } else {
      throw new Error(`Unsupported allocation action: ${payload.action}`)
    }
    return refreshState()
  },

  async addCentre(payload) {
    if (!IS_BACKEND_ENABLED) return addCentreInStore(payload)
    const hasLat = String(payload.lat ?? '').trim() !== ''
    const hasLng = String(payload.lng ?? '').trim() !== ''
    let coordinates
    if (hasLat || hasLng) {
      const lat = Number(payload.lat)
      const lng = Number(payload.lng)
      if (!hasLat || !hasLng || !Number.isFinite(lat) || Math.abs(lat) > 90 ||
        !Number.isFinite(lng) || Math.abs(lng) > 180) {
        throw new Error('Enter both a valid latitude and longitude.')
      }
      coordinates = { lat, lng }
    } else {
      coordinates = await geocodeLocation(payload.address || payload.locationLabel)
    }
    await apiClient.post('/centres', {
      name: payload.name,
      address: payload.address || payload.locationLabel,
      ...coordinates,
    })
    return refreshState()
  },

  async addInventoryItem(payload) {
    if (!IS_BACKEND_ENABLED) return addInventoryItemInStore(payload)
    await apiClient.post('/inventory', {
      centre_id: payload.centreId || payload.centre_id,
      name: payload.name,
      category: payload.category,
      resource_type: payload.resourceType || payload.resource_type,
      unit: payload.unit || 'units',
      total_quantity: Number(payload.total),
      low_stock_threshold: Number(payload.lowStockThreshold || 0),
    })
    return refreshState()
  },

  async updateInventoryItem(payload) {
    if (!IS_BACKEND_ENABLED) return updateInventoryItemInStore(payload)
    await apiClient.patch(`/inventory/${payload.id}`, {
      total_quantity: Number(payload.total),
    })
    return refreshState()
  },

  async addResponder(payload) {
    if (!IS_BACKEND_ENABLED) return addResponderInStore(payload)
    const hasLat = String(payload.lat ?? '').trim() !== ''
    const hasLng = String(payload.lng ?? '').trim() !== ''
    let coordinates = {}
    if (hasLat || hasLng) {
      const lat = Number(payload.lat)
      const lng = Number(payload.lng)
      if (
        !hasLat ||
        !hasLng ||
        !Number.isFinite(lat) ||
        Math.abs(lat) > 90 ||
        !Number.isFinite(lng) ||
        Math.abs(lng) > 180
      ) {
        throw new Error('Enter both a valid latitude and longitude.')
      }
      coordinates = { lat, lng }
    } else if (String(payload.base_location || payload.base || '').trim()) {
      try {
        coordinates = await geocodeLocation(payload.base_location || payload.base)
      } catch {
        coordinates = {}
      }
    }
    const { data } = await apiClient.post('/responders', {
      name: payload.name,
      email: payload.email,
      phone: payload.phone,
      responder_type: payload.responder_type || payload.type,
      base_location: payload.base_location || payload.base,
      ...coordinates,
    })
    return { ...(await refreshState()), temporaryPassword: data.temporary_password }
  },

  async updateResponder(payload) {
    if (!IS_BACKEND_ENABLED) return updateResponderInStore(payload)
    const responderId = payload.responderId || payload.id
    if (payload.availability === 'Deactivated') {
      if (payload.isActive !== false) {
        await apiClient.post(`/responders/${responderId}/deactivate`)
      }
      return refreshState()
    }
    if (payload.isActive === false) {
      await apiClient.post(`/responders/${responderId}/activate`)
    }
    const body = {}
    if ('phone' in payload) body.phone = payload.phone
    if ('email' in payload) body.email = payload.email
    if ('name' in payload) body.name = payload.name
    if ('type' in payload) body.responder_type = payload.type
    if ('base' in payload) body.base_location = payload.base
    if ('availability' in payload) body.available = payload.availability === 'Available'
    if (Object.keys(body).length > 0) {
      await apiClient.patch(`/responders/${responderId}`, body)
    }
    return refreshState()
  },

  async resetResponderPassword(responderId) {
    if (!IS_BACKEND_ENABLED) {
      const state = resetResponderPasswordInStore(responderId)
      return {
        state,
        temporaryPassword: state.temporaryPassword,
      }
    }
    const { data } = await apiClient.post(`/responders/${responderId}/reset-password`)
    return { state: await refreshState(), temporaryPassword: data.temporary_password }
  },

  async toggleResponderAvailability(_responderId, isAvailable) {
    if (!IS_BACKEND_ENABLED) return toggleResponderAvailabilityInStore(_responderId, isAvailable)
    await apiClient.patch('/me/availability', { available: isAvailable })
    return refreshState()
  },

  async fetchNearestResponders(requestId) {
    if (!IS_BACKEND_ENABLED) return getNearestRespondersFromStore(requestId)
    throw new Error('Direct request dispatch is not supported. Use incident allocations instead.')
  },

  async dispatchToResponder(requestId, responderId, payload = {}) {
    if (!IS_BACKEND_ENABLED) {
      return dispatchRequestToResponderInStore({ requestId, responderId, ...payload })
    }
    throw new Error('Direct request dispatch is not supported. Use incident allocations instead.')
  },

  async respondToAssignment(assignmentId, decision, notes = '') {
    if (!IS_BACKEND_ENABLED) {
      return processResponderDecisionInStore({
        assignmentId,
        decision,
        notes,
        autoReassign: true,
      })
    }
    if (decision === 'Accepted') {
      await apiClient.post(`/me/assignments/${assignmentId}/accept`)
    } else if (decision === 'Declined') {
      if (!notes.trim()) throw new Error('Enter a reason before declining the assignment.')
      await apiClient.post(`/me/assignments/${assignmentId}/decline`, { reason: notes })
    } else {
      throw new Error(`Unsupported assignment response: ${decision}`)
    }
    return refreshState()
  },

  async updateMissionStatus(assignmentId, _responderId, missionStatus, notes = '') {
    if (!IS_BACKEND_ENABLED) {
      return updateMissionStatusInStore({
        assignmentId,
        responderId: _responderId,
        missionStatus,
        notes,
      })
    }
    const status = missionStatus === 'Completed' || missionStatus === 'completed'
      ? 'completed'
      : missionStatus === 'In Progress' || missionStatus === 'in_progress' || missionStatus === 'En Route'
        ? 'in_progress'
        : null
    if (!status) throw new Error(`Unsupported assignment status: ${missionStatus}`)
    await apiClient.patch(`/me/assignments/${assignmentId}/status`, { status, note: notes })
    return refreshState()
  },

  async sendNotification(payload) {
    if (!IS_BACKEND_ENABLED) return sendNotificationInStore(payload)
    throw new Error('Notifications are generated by assignment approvals in the backend.')
  },

  async markNotificationRead(notificationId, targetRole, userId) {
    if (!IS_BACKEND_ENABLED) {
      return markNotificationReadInStore(notificationId, targetRole, userId)
    }
    if (targetRole !== 'responder') {
      throw new Error('Only responder notifications can be marked read.')
    }
    if (notificationId === 'all') {
      const { data } = await apiClient.get('/me/notifications')
      await Promise.all(
        data.notifications
          .filter((notification) => !notification.is_read)
          .map((notification) => apiClient.post(`/me/notifications/${notification.id}/read`))
      )
    } else {
      await apiClient.post(`/me/notifications/${notificationId}/read`)
    }
    return refreshState()
  },

  async exportHistory(params = {}) {
    const response = await apiClient.get('/history/export', {
      params,
      responseType: 'blob',
    })
    const url = URL.createObjectURL(response.data)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'history.csv'
    anchor.click()
    URL.revokeObjectURL(url)
  },

  async resetDemoData() {
    if (IS_BACKEND_ENABLED) throw new Error('Reset demo data using the backend seed script.')
    return resetOpsState()
  },
}
