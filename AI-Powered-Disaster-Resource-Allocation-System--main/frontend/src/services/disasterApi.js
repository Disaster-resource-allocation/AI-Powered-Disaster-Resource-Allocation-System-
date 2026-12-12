import apiClient, { IS_BACKEND_ENABLED } from './apiClient.js'
import { classifyRequestUrgency, predictResourceDemand } from './aiClassifier.js'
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
  sendNotificationInStore,
  toggleResponderAvailabilityInStore,
  trackRequestInStore,
  updateIncidentInStore,
  updateInventoryItemInStore,
  updateMissionStatusInStore,
  updateRequestVerificationInStore,
  updateResourceAllocationInStore,
  updateResponderInStore,
} from './disasterStore.js'

/**
 * Normalize Flask backend `GET /api/requests` snake_case rows into frontend shape.
 */
function normalizeBackendRequestRow(row) {
  const helpList = row.resource_needed
    ? String(row.resource_needed)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : []
  const ai = classifyRequestUrgency({
    disasterType: row.disaster_type,
    peopleAffected: row.people_affected,
    injuries: row.injuries,
    helpNeeded: helpList,
  })
  const urgency = row.urgency || ai.urgency
  return {
    id: row.id,
    clientRef: `REQ-${row.id}`,
    victimName: row.victim_name || 'Emergency Reporter',
    victimContact: row.victim_contact || 'Registered User',
    disasterType: row.disaster_type,
    description: row.description || ai.reason,
    location: row.address || `${row.lat}, ${row.lng}`,
    lat: row.lat ?? 13.3409,
    lng: row.lng ?? 74.7421,
    peopleAffected: row.people_affected || 1,
    injuredPeople: row.injuries || 0,
    trappedPeople: row.trapped_people || 0,
    immediateDanger: urgency === 'Critical' || urgency === 'High',
    medicalResponseRequired: (row.injuries || 0) > 0,
    helpNeeded: helpList,
    status: row.status || 'pending',
    verified: row.status !== 'pending',
    viewedByCoordinator: row.status !== 'pending',
    urgency,
    urgencyScore: ai.score,
    urgencyReason: row.description || ai.reason,
    urgencySource: row.urgency_source || 'model',
    predictedDemand: predictResourceDemand({
      disasterType: row.disaster_type,
      peopleAffected: row.people_affected,
      injuries: row.injuries,
      helpNeeded: helpList,
      urgency,
    }),
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.created_at || new Date().toISOString(),
  }
}

/**
 * Centralized Axios API service for the Disaster Response Management System.
 */
export const disasterApi = {
  async fetchOperationalState() {
    const localState = loadOpsState()
    if (IS_BACKEND_ENABLED) {
      try {
        const { data: reqRows } = await apiClient.get('/requests')
        const normalized = Array.isArray(reqRows)
          ? reqRows.map(normalizeBackendRequestRow)
          : localState.requests
        return {
          ...localState,
          requests: normalized.length > 0 ? normalized : localState.requests,
          backendConnected: true,
        }
      } catch {
        return { ...localState, backendConnected: false }
      }
    }
    return { ...localState, backendConnected: false }
  },

  async trackRequest(requestIdOrRef, phone) {
    if (IS_BACKEND_ENABLED) {
      try {
        const { data } = await apiClient.get(`/requests/track`, {
          params: { id: requestIdOrRef, phone },
        })
        if (data) return data
      } catch {
        // fallback to local store tracking
      }
    }
    return trackRequestInStore(requestIdOrRef, phone)
  },

  async markRequestViewed(requestId) {
    if (IS_BACKEND_ENABLED) {
      await apiClient.post(`/requests/${requestId}/view`).catch(() => {})
    }
    return markRequestViewedInStore(requestId)
  },

  async verifyRequest(requestId, payload) {
    if (IS_BACKEND_ENABLED) {
      await apiClient.post(`/requests/${requestId}/verify`, payload).catch(() => {})
    }
    return updateRequestVerificationInStore({ requestId, action: 'verify', ...payload })
  },

  async approveRequest(requestId, payload) {
    if (IS_BACKEND_ENABLED) {
      await apiClient.post(`/requests/${requestId}/approve`, payload).catch(() => {})
    }
    return updateRequestVerificationInStore({ requestId, action: 'approve', ...payload })
  },

  async rejectRequest(requestId, payload) {
    if (IS_BACKEND_ENABLED) {
      await apiClient.post(`/requests/${requestId}/reject`, payload).catch(() => {})
    }
    return updateRequestVerificationInStore({ requestId, action: 'reject', ...payload })
  },

  async groupRequestToIncident(payload) {
    if (IS_BACKEND_ENABLED) {
      await apiClient.post(`/requests/${payload.requestId}/incident`, payload).catch(() => {})
    }
    return groupRequestToIncidentInStore(payload)
  },

  async handleAlertAction(payload) {
    if (IS_BACKEND_ENABLED) {
      await apiClient.post(`/alerts/${payload.alertId}/action`, payload).catch(() => {})
    }
    return handleAlertActionInStore(payload)
  },

  async updateIncident(payload) {
    if (IS_BACKEND_ENABLED) {
      await apiClient.patch(`/incidents/${payload.incidentId}`, payload).catch(() => {})
    }
    return updateIncidentInStore(payload)
  },

  async generateAllocationForIncident(incidentId, actorName) {
    if (IS_BACKEND_ENABLED) {
      await apiClient.post(`/incidents/${incidentId}/allocation-recommendation`).catch(() => {})
    }
    return generateAllocationForIncidentInStore(incidentId, actorName)
  },

  async updateResourceAllocation(payload) {
    if (IS_BACKEND_ENABLED) {
      await apiClient.post(`/allocations/${payload.allocationId}/${payload.action}`, payload).catch(() => {})
    }
    return updateResourceAllocationInStore(payload)
  },

  async addCentre(payload) {
    return addCentreInStore(payload)
  },

  async addInventoryItem(payload) {
    return addInventoryItemInStore(payload)
  },

  async updateInventoryItem(payload) {
    return updateInventoryItemInStore(payload)
  },

  async addResponder(payload) {
    return addResponderInStore(payload)
  },

  async updateResponder(payload) {
    return updateResponderInStore(payload)
  },

  async toggleResponderAvailability(responderId, isAvailable) {
    if (IS_BACKEND_ENABLED) {
      await apiClient.patch(`/responders/${responderId}/availability`, { isAvailable }).catch(() => {})
    }
    return toggleResponderAvailabilityInStore(responderId, isAvailable)
  },

  async fetchNearestResponders(requestId) {
    if (IS_BACKEND_ENABLED) {
      try {
        const { data } = await apiClient.get(`/requests/${requestId}/nearest-responders`)
        return data
      } catch {
        // fallback to mock backend response
      }
    }
    return getNearestRespondersFromStore(requestId)
  },

  async dispatchToResponder(requestId, responderId, payload = {}) {
    if (IS_BACKEND_ENABLED) {
      await apiClient.post(`/requests/${requestId}/assign`, { responderId, ...payload }).catch(() => {})
    }
    return dispatchRequestToResponderInStore({ requestId, responderId, ...payload })
  },

  async respondToAssignment(assignmentId, decision, notes = '') {
    if (IS_BACKEND_ENABLED) {
      await apiClient.post(`/assignments/${assignmentId}/respond`, { decision, notes }).catch(() => {})
    }
    return processResponderDecisionInStore({
      assignmentId,
      decision,
      notes,
      autoReassign: true,
    })
  },

  async updateMissionStatus(assignmentId, responderId, missionStatus, notes = '') {
    if (IS_BACKEND_ENABLED) {
      await apiClient.patch(`/assignments/${assignmentId}/status`, { missionStatus, notes }).catch(() => {})
    }
    return updateMissionStatusInStore({
      assignmentId,
      responderId,
      missionStatus,
      notes,
    })
  },

  async sendNotification(payload) {
    if (IS_BACKEND_ENABLED) {
      await apiClient.post('/notifications', payload).catch(() => {})
    }
    return sendNotificationInStore(payload)
  },

  async markNotificationRead(notificationId, targetRole, userId) {
    if (IS_BACKEND_ENABLED) {
      await apiClient.patch(`/notifications/${notificationId}/read`).catch(() => {})
    }
    return markNotificationReadInStore(notificationId, targetRole, userId)
  },

  async resetDemoData() {
    return resetOpsState()
  },
}
