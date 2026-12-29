import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Bell,
  Boxes,
  Check,
  CheckCheck,
  CheckCircle2,
  ClipboardList,
  Download,
  Edit3,
  History,
  Navigation,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Truck,
  User,
  Users,
  X,
  XCircle,
} from 'lucide-react'
import DashboardLayout from '../components/DashboardLayout.jsx'
import InteractiveMap from '../components/InteractiveMap.jsx'
import NearestResponderPanel from '../components/NearestResponderPanel.jsx'
import { StatusBadge, UrgencyBadge } from '../components/StatusBadges.jsx'
import { clearAuthSession } from '../services/authService.js'
import { DEFAULT_DISASTER_TYPES, disasterApi } from '../services/disasterApi.js'
import { IS_BACKEND_ENABLED } from '../services/apiClient.js'
import { loadOpsState } from '../services/disasterStore.js'

const URGENCY_RANK = { Critical: 0, High: 1, Medium: 2, Low: 3 }

function formatDateTime(iso) {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return iso
  }
}

function formatTimeOnly(iso) {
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

export default function CoordinatorDashboard({ session }) {
  const navigate = useNavigate()
  const [opsState, setOpsState] = useState(() =>
    IS_BACKEND_ENABLED
      ? {
          requests: [],
          responders: [],
          alerts: [],
          incidents: [],
          centres: [],
          resourceAllocations: [],
          dispatchAssignments: [],
          logs: [],
          notifications: [],
          dashboard: { map: {} },
          backendConnected: false,
        }
      : loadOpsState()
  )
  const [activeTab, setActiveTab] = useState('overview')
  const [toast, setToast] = useState(null)

  // Alerts tab state
  const [alertTab, setAlertTab] = useState('pending')
  const [selectedAlertId, setSelectedAlertId] = useState(12)

  // Requests tab state
  const [requestTab, setRequestTab] = useState('pending')
  const [urgencyFilter, setUrgencyFilter] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedRequestId, setSelectedRequestId] = useState(101)
  const [urgencyOverride, setUrgencyOverride] = useState('Critical')
  const [rejectReason, setRejectReason] = useState('')
  const [overrideOpen, setOverrideOpen] = useState(false)
  const [suggestionState, setSuggestionState] = useState({ requestId: null, incidents: [] })

  // Incidents tab state
  const [incidentTab, setIncidentTab] = useState('active')
  const [selectedIncidentId, setSelectedIncidentId] = useState(null)
  const [needsDraft, setNeedsDraft] = useState(null)
  const [incidentDraft, setIncidentDraft] = useState(null)

  // Allocations sub-mode: 'resources' | 'nearest'
  const [allocViewMode, setAllocViewMode] = useState(IS_BACKEND_ENABLED ? 'resources' : 'nearest')
  const [activeAllocationId, setActiveAllocationId] = useState(501)
  const [generatingAllocationId, setGeneratingAllocationId] = useState(null)
  const [editingAllocation, setEditingAllocation] = useState(false)
  const [allocLinesDraft, setAllocLinesDraft] = useState([])
  const [assignTargetRequestId, setAssignTargetRequestId] = useState(null)

  // Inventory tab state
  const [inventoryView, setInventoryView] = useState('centres')
  const [selectedCentreId, setSelectedCentreId] = useState(1)
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [centreModalOpen, setCentreModalOpen] = useState(false)
  const [newCentre, setNewCentre] = useState({
    name: '',
    locationLabel: '',
    lat: '',
    lng: '',
    distanceLabel: '10 km',
  })
  const [itemModalOpen, setItemModalOpen] = useState(false)
  const [newItem, setNewItem] = useState({
    name: '',
    category: 'Critical supplies',
    resourceType: 'water',
    unit: 'units',
    total: 100,
    available: 100,
    lowStockThreshold: 0,
  })
  const [editItemTarget, setEditItemTarget] = useState(null)

  // Responders tab state
  const [responderTab, setResponderTab] = useState('all')
  const [responderModalOpen, setResponderModalOpen] = useState(false)
  const [newResponder, setNewResponder] = useState({
    name: '',
    email: '',
    phone: '',
    type: 'Rescue',
    base: 'Udupi',
  })
  const [editResponderTarget, setEditResponderTarget] = useState(null)

  // Alert action modal
  const [alertAction, setAlertAction] = useState(null)
  const [alertActionDraft, setAlertActionDraft] = useState({
    incidentId: '',
    disasterType: DEFAULT_DISASTER_TYPES[0],
    area: '',
    lat: '',
    lng: '',
    reason: '',
  })

  // History tab filters
  const [historyActionFilter, setHistoryActionFilter] = useState('all')
  const [historyWhoFilter, setHistoryWhoFilter] = useState('all')
  const [historySearch, setHistorySearch] = useState('')

  // Notification modal
  const [notifyTarget, setNotifyTarget] = useState(null)
  const [notifyTitle, setNotifyTitle] = useState('')
  const [notifyMessage, setNotifyMessage] = useState('')

  const showToast = useCallback((type, text) => {
    setToast({ type, text })
  }, [])

  const loadState = useCallback(async () => {
    try {
      const next = await disasterApi.fetchOperationalState()
      setOpsState(next)
    } catch (err) {
      showToast('error', err.message || 'Unable to sync operational state.')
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
          if (active) showToast('error', error.message || 'Unable to sync operational data.')
        })
    }
    syncState()
    window.addEventListener('storage', syncState)
    const timer = window.setInterval(syncState, 20 * 60 * 1000)
    return () => {
      active = false
      window.removeEventListener('storage', syncState)
      window.clearInterval(timer)
    }
  }, [showToast])

  const requests = useMemo(() => opsState?.requests || [], [opsState])
  const responders = useMemo(() => opsState?.responders || [], [opsState])
  const alerts = useMemo(() => opsState?.alerts || [], [opsState])
  const incidents = useMemo(() => opsState?.incidents || [], [opsState])
  const centres = useMemo(() => opsState?.centres || [], [opsState])
  const resourceAllocations = useMemo(() => opsState?.resourceAllocations || [], [opsState])
  const dispatchAssignments = useMemo(() => opsState?.dispatchAssignments || [], [opsState])
  const logs = useMemo(() => opsState?.logs || [], [opsState])

  const coordinatorNotifications = useMemo(() => {
    return (opsState?.notifications || [])
      .filter((n) => n.targetRole === 'coordinator')
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
  }, [opsState])

  const unreadNotifications = useMemo(
    () => coordinatorNotifications.filter((n) => !n.isRead).length,
    [coordinatorNotifications]
  )

  const metrics = useMemo(() => {
    const lowStockCount = centres.reduce(
      (acc, c) => acc + c.items.filter((it) => it.available <= (it.lowThreshold ?? 10)).length,
      0
    )
    const completedIncidentIds = new Set(
      incidents
        .filter((i) => i.status === 'resolved' || i.allocationStatus === 'Completed')
        .map((i) => i.id)
    )
    return {
      totalRequests: requests.length,
      pendingRequests: opsState.dashboard?.pending_requests ??
        requests.filter((r) => r.status === 'pending').length,
      approvedRequests: requests.filter((r) => r.status === 'approved').length,
      approvedReady: requests.filter((r) => r.status === 'approved').length,
      rejectedRequests: requests.filter((r) => r.status === 'rejected').length,
      completedRequests: new Set([
        ...requests
          .filter((r) => r.status === 'completed' || (r.incidentId && completedIncidentIds.has(r.incidentId)))
          .map((r) => r.id),
        ...dispatchAssignments
          .filter((assignment) => assignment.missionStatus === 'Completed')
          .map((assignment) => assignment.requestId),
      ]).size,
      pendingAlerts: alerts.filter((a) => a.status === 'pending').length,
      activeIncidents: opsState.dashboard?.active_incidents ??
        incidents.filter((i) => i.status === 'open').length,
      criticalIncidents: opsState.dashboard?.critical_incidents ??
        incidents.filter((i) => i.status === 'open' && i.urgency === 'Critical').length,
      lowStockCount: opsState.dashboard?.low_stock_items ?? lowStockCount,
    }
  }, [alerts, centres, dispatchAssignments, incidents, opsState, requests])

  const sortedRequests = useMemo(() => {
    return [...requests].sort((a, b) => {
      const rankDiff = (URGENCY_RANK[a.urgency] ?? 9) - (URGENCY_RANK[b.urgency] ?? 9)
      if (rankDiff !== 0) return rankDiff
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    })
  }, [requests])

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return sortedRequests.filter((r) => {
      if (requestTab === 'pending' && r.status !== 'pending') return false
      if (requestTab === 'approved' && !['approved', 'assigned', 'in_progress', 'completed'].includes(r.status)) return false
      if (requestTab === 'grouped' && !r.incidentId) return false
      if (requestTab === 'rejected' && r.status !== 'rejected') return false
      if (urgencyFilter !== 'all' && r.urgency !== urgencyFilter) return false
      if (q) {
        const hay = `${r.id} ${r.clientRef || ''} ${r.victimName || ''} ${r.disasterType} ${r.location} ${r.description || ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [requestTab, searchQuery, sortedRequests, urgencyFilter])

  const [syncedRequestId, setSyncedRequestId] = useState(null)
  const selectedRequest = useMemo(
    () =>
      filteredRequests.find((r) => r.id === selectedRequestId) ||
      filteredRequests[0] ||
      null,
    [filteredRequests, selectedRequestId]
  )
  const selectedRequestIdForSuggestions = selectedRequest?.id
  const suggestedIncidents = suggestionState.requestId === selectedRequestIdForSuggestions
    ? suggestionState.incidents
    : []

  if (selectedRequest && selectedRequest.id !== syncedRequestId) {
    setSyncedRequestId(selectedRequest.id)
    setUrgencyOverride(selectedRequest.urgency || 'Medium')
    setRejectReason(selectedRequest.rejectionReason || '')
    setOverrideOpen(false)
  }

  useEffect(() => {
    if (IS_BACKEND_ENABLED && !opsState.backendConnected) return
    if (selectedRequestIdForSuggestions == null) return
    let active = true
    disasterApi
      .getSuggestedIncidents(selectedRequestIdForSuggestions)
      .then((suggestions) => {
        if (active) {
          setSuggestionState({ requestId: selectedRequestIdForSuggestions, incidents: suggestions })
        }
      })
      .catch((error) => {
        if (active) showToast('error', error.message || 'Unable to load suggested incidents.')
      })
    return () => {
      active = false
    }
  }, [opsState.backendConnected, selectedRequestIdForSuggestions, showToast])

  const filteredAlerts = useMemo(() => {
    if (alertTab === 'all') return alerts
    return alerts.filter((a) => a.status === alertTab)
  }, [alertTab, alerts])

  const selectedAlert = useMemo(
    () => filteredAlerts.find((a) => a.id === selectedAlertId) || filteredAlerts[0] || null,
    [filteredAlerts, selectedAlertId]
  )

  const filteredIncidents = useMemo(() => {
    if (incidentTab === 'active') return incidents.filter((i) => i.status === 'open')
    if (incidentTab === 'resolved') return incidents.filter((i) => i.status === 'resolved')
    return incidents
  }, [incidentTab, incidents])

  const selectedIncident = useMemo(
    () => incidents.find((i) => i.id === selectedIncidentId) || null,
    [incidents, selectedIncidentId]
  )

  const currentAllocation = useMemo(
    () =>
      resourceAllocations.find((a) => a.id === activeAllocationId) ||
      resourceAllocations[0] ||
      null,
    [activeAllocationId, resourceAllocations]
  )
  const hasProposedAllocation = Boolean(
    currentAllocation &&
      (String(currentAllocation.status).toLowerCase() === 'proposed' ||
        currentAllocation.lines.some(
          (line) => String(line.status).toLowerCase() === 'proposed'
        ))
  )

  const filteredResponders = useMemo(() => {
    if (responderTab === 'available') return responders.filter((r) => r.statusLabel === 'Available')
    if (responderTab === 'assigned') return responders.filter((r) => r.statusLabel === 'On assignment')
    if (responderTab === 'deactivated') return responders.filter((r) => ['Unavailable', 'Deactivated'].includes(r.statusLabel))
    return responders
  }, [responderTab, responders])

  const filteredLogs = useMemo(() => {
    const q = historySearch.trim().toLowerCase()
    return logs.filter((l) => {
      if (historyActionFilter !== 'all' && l.entityType !== historyActionFilter) return false
      if (historyWhoFilter !== 'all' && l.who !== historyWhoFilter) return false
      if (q) {
        const hay = `${l.who} ${l.action} ${l.item} ${l.note}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [historyActionFilter, historySearch, historyWhoFilter, logs])

  const mapMarkers = useMemo(() => {
    const map = opsState.dashboard?.map
    const mapIncidents = map?.incidents || incidents.filter((i) => i.status === 'open')
    const mapCentres = map?.centres || centres
    return [
      ...mapIncidents
        .filter((incident) => Number.isFinite(incident.lat) && Number.isFinite(incident.lng))
        .map((incident) => ({
          ...incident,
          type: 'incident',
          subtitle: incident.urgency || 'Active incident',
        })),
      ...mapCentres
        .filter((centre) => Number.isFinite(centre.lat) && Number.isFinite(centre.lng))
        .map((centre) => ({
          ...centre,
          title: centre.name,
          type: 'centre',
          subtitle: 'Resource centre',
        })),
    ]
  }, [centres, incidents, opsState.dashboard])

  const mapRoutes = []

  const selectRequestAndTrackView = async (req) => {
    setSelectedRequestId(req.id)
    setUrgencyOverride(req.urgency || 'Medium')
    setRejectReason(req.rejectionReason || '')
    setOverrideOpen(false)
    try {
      const next = await disasterApi.markRequestViewed(req.id)
      if (next.request) {
        setOpsState((prev) => ({
          ...prev,
          requests: prev.requests.map((request) =>
            request.id === next.request.id ? next.request : request
          ),
        }))
      } else {
        setOpsState((prev) => ({ ...prev, ...next }))
      }
    } catch (error) {
      showToast('error', error.message || 'Unable to load request details.')
    }
  }

  const handleRequestAction = async (req, action) => {
    try {
      let next
      if (action === 'verify') {
        if (!overrideOpen) {
          throw new Error('Choose an urgency override before saving a review.')
        }
        const urgencyReason = overrideOpen
          ? window.prompt('Reason for changing the request urgency:')
          : undefined
        if (overrideOpen && !urgencyReason?.trim()) {
          throw new Error('A reason is required to change request urgency.')
        }
        next = await disasterApi.verifyRequest(req.id, {
          urgencyOverride: overrideOpen ? urgencyOverride : undefined,
          urgencyReason,
          actorName: session.user.name,
        })
        showToast(
          'success',
          overrideOpen
            ? `Urgency updated for ${req.clientRef || `#${req.id}`}.`
            : 'Group the request into an incident to verify it.'
        )
      } else if (action === 'approve') {
        if (overrideOpen) {
          const urgencyReason = window.prompt('Reason for changing the request urgency:')
          if (!urgencyReason?.trim()) {
            throw new Error('A reason is required to change request urgency.')
          }
          await disasterApi.verifyRequest(req.id, {
            urgencyOverride,
            urgencyReason,
          })
        }
        next = await disasterApi.approveRequest(req.id, {
          actorName: session.user.name,
        })
        showToast('success', `${req.clientRef || `#${req.id}`} grouped into a new incident.`)
      } else {
        next = await disasterApi.rejectRequest(req.id, {
          rejectionReason,
          actorName: session.user.name,
        })
        showToast('success', `Request ${req.clientRef || `#${req.id}`} rejected.`)
      }
      setOpsState((prev) => ({ ...prev, ...next }))
      setOverrideOpen(false)
    } catch (err) {
      showToast('error', err.message)
    }
  }

  const handleGroupToIncident = async (req, action, incidentId = null) => {
    try {
      const next = await disasterApi.groupRequestToIncident({
        requestId: req.id,
        action,
        incidentId,
        actorName: session.user.name,
      })
      setOpsState((prev) => ({ ...prev, ...next }))
      showToast(
        'success',
        action === 'attach'
          ? `Attached ${req.clientRef || `#${req.id}`} to incident.`
          : `Created new incident from ${req.clientRef || `#${req.id}`}.`
      )
    } catch (err) {
      showToast('error', err.message)
    }
  }

  const handleAlertAction = async (alert, action, values = {}) => {
    try {
      const next = await disasterApi.handleAlertAction({
        alertId: alert.id,
        action,
        ...values,
        actorName: session.user.name,
      })
      setOpsState((prev) => ({ ...prev, ...next }))
      showToast('success', `Alert #${alert.id} updated (${action.replace('_', ' ')}).`)
      return true
    } catch (err) {
      showToast('error', err.message)
      return false
    }
  }

  const openAlertAction = (alert, action) => {
    setAlertAction({ alert, action })
    setAlertActionDraft({
      incidentId: '',
      disasterType: alert.disasterType || DEFAULT_DISASTER_TYPES[0],
      area: alert.area || alert.location || '',
      lat: alert.lat ?? '',
      lng: alert.lng ?? '',
      reason: '',
    })
  }

  const buildIncidentDraft = useCallback((inc) => ({
    title: inc.title || '',
    disasterType: inc.disasterType || '',
    location: inc.location || '',
    lat: inc.lat ?? '',
    lng: inc.lng ?? '',
    peopleAffected: inc.baseline?.people_affected ?? inc.peopleAffected ?? 0,
    injuries: inc.baseline?.injured ?? inc.injuries ?? 0,
    trapped: inc.baseline?.trapped ?? inc.trapped ?? 0,
    immediateDanger: Boolean(inc.baseline?.immediate_danger ?? inc.immediateDanger),
  }), [])

  const openIncidentDetail = (inc) => {
    setSelectedIncidentId(inc.id)
    setNeedsDraft({ ...inc.estimatedNeeds })
    setIncidentDraft(buildIncidentDraft(inc))
  }

  const syncSelectedIncidentDrafts = useCallback((nextState, incidentId) => {
    const updated = nextState?.incidents?.find((i) => i.id === incidentId)
    if (!updated) return
    setNeedsDraft({ ...updated.estimatedNeeds })
    setIncidentDraft(buildIncidentDraft(updated))
  }, [buildIncidentDraft])

  const handleSaveIncidentNeeds = async () => {
    if (!selectedIncident || !needsDraft) return
    try {
      const next = await disasterApi.updateIncident({
        incidentId: selectedIncident.id,
        estimatedNeeds: needsDraft,
        actorName: session.user.name,
      })
      setOpsState((prev) => ({ ...prev, ...next }))
      syncSelectedIncidentDrafts(next, selectedIncident.id)
      showToast('success', 'Estimated needs saved.')
    } catch (error) {
      showToast('error', error.message || 'Unable to save estimated needs.')
    }
  }

  const handleGetAllocationRecommendation = async (inc) => {
    const existingAllocation = resourceAllocations.find(
      (allocation) => Number(allocation.incidentId) === Number(inc.id)
    )
    if (
      existingAllocation &&
      (existingAllocation.lines.length > 0 || existingAllocation.status !== 'Not allocated')
    ) {
      setActiveAllocationId(existingAllocation.id)
      setEditingAllocation(false)
      setAllocLinesDraft([])
      setAllocViewMode('resources')
      setActiveTab('allocations')
      return
    }
    setGeneratingAllocationId(inc.id)
    try {
      const res = await disasterApi.generateAllocationForIncident(inc.id, session.user.name)
      setOpsState((prev) => ({ ...prev, ...res.state }))
      setActiveAllocationId(res.allocationId)
      setEditingAllocation(false)
      setAllocLinesDraft([])
      setAllocViewMode('resources')
      setActiveTab('allocations')
      showToast('success', 'Recommendation generated. Opening Allocations.')
    } catch (error) {
      if (error.status === 409) {
        try {
          const refreshed = await disasterApi.fetchOperationalState()
          const allocation = refreshed.resourceAllocations.find(
            (item) => Number(item.incidentId) === Number(inc.id)
          )
          setOpsState(refreshed)
          if (allocation) {
            setActiveAllocationId(allocation.id)
            setEditingAllocation(false)
            setAllocLinesDraft([])
            setAllocViewMode('resources')
            setActiveTab('allocations')
            return
          }
        } catch (refreshError) {
          showToast('error', refreshError.message || 'Unable to load the existing allocation.')
          return
        }
      }
      showToast('error', error.message || 'Unable to generate an allocation recommendation.')
    } finally {
      setGeneratingAllocationId(null)
    }
  }

  const handleIncidentAction = async (payload, successMessage) => {
      try {
        const next = await disasterApi.updateIncident({
          incidentId: selectedIncident.id,
          actorName: session.user.name,
          ...payload,
        })
        setOpsState((prev) => ({ ...prev, ...next }))
        syncSelectedIncidentDrafts(next, selectedIncident.id)
        showToast('success', successMessage)
      } catch (error) {
        showToast('error', error.message || 'Unable to update incident.')
      }
    }

  const handleResetResponderPassword = async (responder) => {
      try {
        const result = await disasterApi.resetResponderPassword(responder.id)
        setOpsState((prev) => ({ ...prev, ...result.state }))
        showToast(
          'success',
          `Temporary password for ${responder.name}: ${result.temporaryPassword}`
        )
      } catch (error) {
        showToast('error', error.message || 'Unable to reset responder password.')
      }
    }

  const handleMarkCoordinatorNotificationRead = async (notificationId) => {
      try {
        const next = await disasterApi.markNotificationRead(
          notificationId,
          'coordinator',
          session.user.id
        )
        setOpsState((prev) => ({ ...prev, ...next }))
      } catch (error) {
        showToast('error', error.message || 'Unable to update notification.')
      }
    }

  const submitAlertAction = async (event) => {
      event.preventDefault()
      if (!alertAction) return
      if (alertAction.action === 'attach' && !alertActionDraft.incidentId) {
        showToast('error', 'Select an active incident before attaching this alert.')
        return
      }
      if (alertAction.action === 'create_incident') {
        const lat = Number(alertActionDraft.lat)
        const lng = Number(alertActionDraft.lng)
        if (
          !alertActionDraft.area.trim() ||
          String(alertActionDraft.lat).trim() === '' ||
          String(alertActionDraft.lng).trim() === '' ||
          !Number.isFinite(lat) ||
          lat < -90 ||
          lat > 90 ||
          !Number.isFinite(lng) ||
          lng < -180 ||
          lng > 180
        ) {
          showToast('error', 'Enter an incident area and valid latitude/longitude.')
          return
        }
      }
      if (alertAction.action === 'discard' && !alertActionDraft.reason.trim()) {
        showToast('error', 'A discard reason is required.')
        return
      }
      try {
        const values =
          alertAction.action === 'attach'
            ? { incidentId: Number(alertActionDraft.incidentId) }
            : alertAction.action === 'discard'
              ? { reason: alertActionDraft.reason }
              : {
                  disasterType: alertActionDraft.disasterType,
                  area: alertActionDraft.area,
                  lat: alertActionDraft.lat,
                  lng: alertActionDraft.lng,
                }
        if (await handleAlertAction(alertAction.alert, alertAction.action, values)) {
          setAlertAction(null)
        }
      } catch (error) {
        showToast('error', error.message || 'Unable to update alert.')
      }
  }

  const handleAllocationAction = async (action) => {
    if (!currentAllocation) return
    try {
      const next = await disasterApi.updateResourceAllocation({
        allocationId: currentAllocation.id,
        action,
        lines: editingAllocation ? allocLinesDraft : undefined,
        selectedResponderIds: currentAllocation.selectedResponderIds,
        actorName: session.user.name,
      })
      setOpsState((prev) => ({ ...prev, ...next }))
      setEditingAllocation(false)
      showToast('success', `Allocation ${action}d successfully.`)
    } catch (error) {
      showToast('error', error.message || `Unable to ${action} allocation.`)
    }
  }

  const handleExportCsv = () => {
    if (IS_BACKEND_ENABLED) {
      disasterApi.exportHistory({
        type: historyActionFilter === 'all' ? undefined : historyActionFilter,
        q: historySearch || undefined,
      }).catch((error) => showToast('error', error.message || 'Unable to export history.'))
      return
    }
    const header = ['Time', 'Who', 'Action', 'Item', 'Note']
    const rows = filteredLogs.map((l) => [
      formatDateTime(l.timestamp),
      l.who,
      l.action,
      l.item,
      l.note,
    ])
    const csv = [header, ...rows]
      .map((row) => row.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'reliefnet-audit-history.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleLogout = () => {
    clearAuthSession()
    navigate('/coordinator/login', { replace: true })
  }

  const navItems = [
    { id: 'overview', label: 'Dashboard', icon: Activity },
    { id: 'alerts', label: 'Alerts', icon: AlertTriangle, count: metrics.pendingAlerts },
    { id: 'requests', label: 'Requests', icon: ClipboardList, count: metrics.pendingRequests },
    { id: 'incidents', label: 'Incidents', icon: ShieldAlert, count: metrics.activeIncidents, countTone: 'blue' },
    { id: 'allocations', label: 'Allocations', icon: Navigation, count: resourceAllocations.length, countTone: 'blue' },
    { id: 'inventory', label: 'Inventory', icon: Boxes, count: metrics.lowStockCount },
    { id: 'responders', label: 'Responders', icon: Users },
    { id: 'history', label: 'History', icon: History },
    { id: 'notifications', label: 'Notifications', icon: Bell, count: unreadNotifications },
  ]

  const activeCentre = centres.find((c) => c.id === selectedCentreId) || centres[0] || null
  const allInventoryRows = useMemo(() => {
    return centres.flatMap((c) =>
      c.items.map((it) => ({ ...it, centreId: c.id, centreName: c.name }))
    )
  }, [centres])

  return (
    <DashboardLayout
      portalTitle="ReliefNet"
      portalRoleLabel={`${session.user.name} (Coordinator)`}
      brandIcon={<ShieldCheck size={20} />}
      brandAccent="coord"
      navItems={navItems}
      activeTab={activeTab}
      onSelectTab={(tab) => {
        setActiveTab(tab)
        if (tab !== 'incidents') setSelectedIncidentId(null)
      }}
      user={session.user}
      onLogout={handleLogout}
      pageTitle={navItems.find((i) => i.id === activeTab)?.label || 'Dashboard'}
      pageSubtitle="Emergency triage, incident grouping, resource allocation & nearest responder dispatch"
      liveLabel={opsState.backendConnected ? 'Flask API Live' : 'Mock Sync Active'}
      onRefresh={loadState}
      headerActions={
        <>
          <button
            type="button"
            className="dash-btn"
            onClick={() => setActiveTab('notifications')}
          >
            <Bell size={15} />
            {unreadNotifications > 0 ? `${unreadNotifications} Alerts` : 'Notifications'}
          </button>
          {!IS_BACKEND_ENABLED && (
            <button
              type="button"
              className="dash-btn"
              onClick={async () => {
                const fresh = await disasterApi.resetDemoData()
                setOpsState(fresh)
                showToast('success', 'Demo data reset.')
              }}
            >
              <RotateCcw size={14} />
              Reset
            </button>
          )}
        </>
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

      {/* 1. DASHBOARD OVERVIEW */}
      {activeTab === 'overview' && (
        <>
          <div className="kpi-grid kpi-grid--five">
            <div className="kpi-card">
              <div>
                <span className="kpi-label">Total requests</span>
                <p className="kpi-value">{metrics.totalRequests}</p>
                <span className="kpi-hint">{metrics.pendingAlerts} pending alerts</span>
              </div>
              <span className="kpi-icon kpi-icon--slate"><ClipboardList size={19} /></span>
            </div>
            <div className="kpi-card">
              <div>
                <span className="kpi-label">Pending requests</span>
                <p className="kpi-value">{metrics.pendingRequests}</p>
                <span className="kpi-hint">Needs verification</span>
              </div>
              <span className="kpi-icon kpi-icon--red"><ShieldAlert size={19} /></span>
            </div>
            <div className="kpi-card">
              <div>
                <span className="kpi-label">Approved</span>
                <p className="kpi-value">{metrics.approvedRequests}</p>
                <span className="kpi-hint">{metrics.approvedReady} ready to assign</span>
              </div>
              <span className="kpi-icon kpi-icon--blue"><ShieldCheck size={19} /></span>
            </div>
            <div className="kpi-card">
              <div>
                <span className="kpi-label">Rejected</span>
                <p className="kpi-value">{metrics.rejectedRequests}</p>
                <span className="kpi-hint">{metrics.lowStockCount} low-stock items</span>
              </div>
              <span className="kpi-icon kpi-icon--amber"><XCircle size={19} /></span>
            </div>
            <div className="kpi-card">
              <div>
                <span className="kpi-label">Completed</span>
                <p className="kpi-value">{metrics.completedRequests}</p>
                <span className="kpi-hint">{metrics.activeIncidents} active incidents</span>
              </div>
              <span className="kpi-icon kpi-icon--green"><CheckCircle2 size={19} /></span>
            </div>
          </div>

          <div className="dash-two-col">
            <section className="dash-panel">
              <div className="dash-panel-header">
                <h2 className="dash-panel-title">Map</h2>
                <span style={{ fontSize: '0.78rem', color: 'var(--slate-500)' }}>
                  Incidents, victim requests &amp; responders
                </span>
              </div>
              <div className="dash-panel-body" style={{ padding: 12 }}>
                <InteractiveMap
                  markers={mapMarkers}
                  routes={mapRoutes}
                  height={320}
                  onMarkerClick={(m) => {
                    if (m.requestId) {
                      const found = requests.find((r) => r.id === m.requestId)
                      if (found) {
                        selectRequestAndTrackView(found)
                        setActiveTab('requests')
                      }
                    }
                  }}
                />
              </div>
            </section>

            <section className="dash-panel">
              <div className="dash-panel-header">
                <h2 className="dash-panel-title">Needs attention</h2>
                <button
                  type="button"
                  className="dash-btn"
                  onClick={() => setActiveTab('incidents')}
                >
                  View incidents
                </button>
              </div>
              <div className="dash-panel-body card-stack">
                {incidents
                  .filter((i) => i.status === 'open')
                  .slice(0, 4)
                  .map((inc) => (
                    <div
                      key={inc.id}
                      className="ops-card"
                      style={{ cursor: 'pointer' }}
                      onClick={() => {
                        openIncidentDetail(inc)
                        setActiveTab('incidents')
                      }}
                    >
                      <div className="ops-card-top">
                        <div>
                          <strong>{inc.title}</strong>
                          <div style={{ fontSize: '0.8rem', color: 'var(--slate-500)' }}>
                            {inc.allocationStatus} · {inc.peopleAffected} affected
                          </div>
                        </div>
                        <UrgencyBadge urgency={inc.urgency} />
                      </div>
                    </div>
                  ))}
                  {incidents.filter((i) => i.status === 'open').length === 0 && (
                    <div className="ops-card" role="status">
                      No active incidents need attention right now.
                    </div>
                  )}
              </div>
            </section>
          </div>

          <section className="dash-panel">
            <div className="dash-panel-header">
              <h2 className="dash-panel-title">Recent activity</h2>
              <button type="button" className="dash-btn" onClick={() => setActiveTab('history')}>
                Full History
              </button>
            </div>
            <div className="dash-panel-body">
              {logs.slice(0, 4).map((l) => (
                <div key={l.id} className="rn-activity-row">
                  <span>
                    <strong>{l.action}</strong> — {l.item} ({l.who})
                  </span>
                  <span style={{ fontSize: '0.78rem', color: 'var(--slate-500)' }}>
                    {formatDateTime(l.timestamp)}
                  </span>
                </div>
              ))}
              {logs.length === 0 && (
                <div className="ops-card" role="status">
                  No recent activity recorded yet.
                </div>
              )}
            </div>
          </section>
        </>
      )}

      {/* 2. ALERTS TAB (Page 8) */}
      {activeTab === 'alerts' && (
        <>
          <div className="rn-filter-row">
            <div className="rn-pill-tabs">
              {[
                { id: 'pending', label: `Pending (${metrics.pendingAlerts})` },
                { id: 'verified', label: 'Verified' },
                { id: 'discarded', label: 'Discarded' },
                { id: 'all', label: 'All' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`rn-pill-tab ${alertTab === t.id ? 'rn-pill-tab--active' : ''}`}
                  onClick={() => setAlertTab(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--slate-500)' }}>
                Last fetched from SACHET:{' '}
                {opsState.lastFetchedAt ? formatDateTime(opsState.lastFetchedAt) : 'not yet'}
              </span>
              <button
                type="button"
                className="dash-btn"
                onClick={async () => {
                  try {
                    const result = await disasterApi.fetchAlertsNow()
                    setOpsState(result.state)
                    showToast('success', `SACHET feed refreshed: ${result.result?.saved || 0} new alerts saved.`)
                  } catch (error) {
                    showToast('error', error.message || 'Unable to refresh SACHET alerts.')
                  }
                }}
              >
                <RefreshCw size={14} />
                Refresh now
              </button>
            </div>
          </div>

          <div className="dash-two-col">
            <div className="card-stack">
              {filteredAlerts.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className={`rn-list-card ${selectedAlert?.id === a.id ? 'rn-list-card--active' : ''}`}
                  onClick={() => setSelectedAlertId(a.id)}
                >
                  <div className="ops-card-top">
                    <div style={{ textAlign: 'left' }}>
                      <strong>{a.title}</strong>
                      <div style={{ fontSize: '0.78rem', color: 'var(--slate-500)' }}>
                        Published {formatTimeOnly(a.publishedAt)}
                      </div>
                    </div>
                    <span
                      className={`badge ${
                        a.severity === 'Severe' || a.severity === 'Extreme'
                          ? 'badge--critical'
                          : a.severity === 'Moderate'
                            ? 'badge--high'
                            : 'badge--low'
                      }`}
                    >
                      {a.severity}
                    </span>
                    {a.possibleDuplicateOf != null && (
                      <span className="badge badge--high">Possible duplicate</span>
                    )}
                  </div>
                </button>
              ))}
              {filteredAlerts.length === 0 && (
                <div className="ops-card" style={{ textAlign: 'center', color: 'var(--slate-500)' }}>
                  No alerts in this filter.
                </div>
              )}
            </div>

            {selectedAlert && (
              <section className="dash-panel">
                <div className="dash-panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div>
                    <h3 style={{ margin: '0 0 4px', fontSize: '1.1rem', color: 'var(--navy-900)' }}>
                      {selectedAlert.title}
                    </h3>
                    <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--slate-500)' }}>
                      Source: {selectedAlert.source} · {selectedAlert.severity} · Published{' '}
                      {formatTimeOnly(selectedAlert.publishedAt)}
                    </p>
                    {selectedAlert.possibleDuplicateOf != null && (
                      <span className="badge badge--high">Possible duplicate</span>
                    )}
                  </div>
                  <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--navy-800)' }}>
                    {selectedAlert.description}
                  </p>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="dash-btn dash-btn--primary"
                      disabled={selectedAlert.status !== 'pending'}
                      onClick={() => openAlertAction(selectedAlert, 'create_incident')}
                    >
                      Create incident
                    </button>
                    <button
                      type="button"
                      className="dash-btn"
                      disabled={selectedAlert.status !== 'pending'}
                      onClick={() => openAlertAction(selectedAlert, 'attach')}
                    >
                      Attach to incident
                    </button>
                    <button
                      type="button"
                      className="dash-btn dash-btn--danger"
                      disabled={selectedAlert.status !== 'pending'}
                      onClick={() => openAlertAction(selectedAlert, 'discard')}
                    >
                      Discard
                    </button>
                  </div>
                </div>
              </section>
            )}
          </div>
        </>
      )}

      {/* 3. REQUESTS TAB (Page 9 + Prompt 1 full fields & approval gate) */}
      {activeTab === 'requests' && (
        <>
          <div className="rn-filter-row">
            <div className="rn-pill-tabs">
              {[
                { id: 'pending', label: `Pending (${metrics.pendingRequests})` },
                { id: 'approved', label: `Approved (${metrics.approvedRequests})` },
                { id: 'grouped', label: 'Grouped' },
                { id: 'rejected', label: 'Rejected' },
                { id: 'all', label: 'All' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`rn-pill-tab ${requestTab === t.id ? 'rn-pill-tab--active' : ''}`}
                  onClick={() => setRequestTab(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="dash-filter-bar">
              <input
                type="search"
                className="dash-input"
                placeholder="Search victim, location, ID..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <select
                className="dash-select"
                value={urgencyFilter}
                onChange={(e) => setUrgencyFilter(e.target.value)}
              >
                <option value="all">Sorted by urgency (All)</option>
                <option value="Critical">Critical</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>
          </div>

          <div className="dash-two-col">
            <div className="card-stack">
              {filteredRequests.map((req) => (
                <button
                  key={req.id}
                  type="button"
                  className={`rn-list-card ${selectedRequest?.id === req.id ? 'rn-list-card--active' : ''}`}
                  onClick={() => selectRequestAndTrackView(req)}
                >
                  <div className="ops-card-top">
                    <div style={{ textAlign: 'left' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                        <strong>
                          {req.clientRef || `#${req.id}`} · {req.disasterType}
                        </strong>
                        {req.immediateDanger && (
                          <span className="badge badge--critical">Immediate danger</span>
                        )}
                      </div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--slate-500)', marginTop: 3 }}>
                        {req.location} · {req.peopleAffected} affected · {req.injuredPeople} injured ·{' '}
                        {req.trappedPeople} trapped
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                      <UrgencyBadge urgency={req.urgency} />
                      <StatusBadge status={req.status} />
                    </div>
                  </div>
                </button>
              ))}
              {filteredRequests.length === 0 && (
                <div className="ops-card" style={{ textAlign: 'center', color: 'var(--slate-500)' }}>
                  No requests match your current filter.
                </div>
              )}
            </div>

            {selectedRequest && (
              <section className="dash-panel">
                <div className="dash-panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div className="ops-card-top">
                    <div>
                      <h3 style={{ margin: 0, fontSize: '1.12rem', color: 'var(--navy-900)' }}>
                        {selectedRequest.clientRef || `#${selectedRequest.id}`} ·{' '}
                        {selectedRequest.disasterType}, {selectedRequest.location}
                      </h3>
                      <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--slate-600)' }}>
                        <User size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                        {selectedRequest.victimName} ·{' '}
                        <Phone size={13} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                        {selectedRequest.victimContact} · {formatTimeOnly(selectedRequest.createdAt)}
                      </p>
                    </div>
                    <StatusBadge status={selectedRequest.status} />
                  </div>

                  <div style={{ fontSize: '0.86rem', color: 'var(--navy-800)', lineHeight: 1.5 }}>
                    <div>
                      <strong>{selectedRequest.peopleAffected}</strong> affected ·{' '}
                      <strong>{selectedRequest.injuredPeople}</strong> injured ·{' '}
                      <strong>{selectedRequest.trappedPeople}</strong> trapped · Medical help:{' '}
                      <strong>{selectedRequest.medicalResponseRequired ? 'Yes' : 'No'}</strong>
                    </div>
                    <div style={{ marginTop: 4 }}>
                      <strong>Needs:</strong>{' '}
                      {(selectedRequest.helpNeeded || []).join(', ') || 'General Relief'}
                    </div>
                    <div style={{ marginTop: 6 }}>{selectedRequest.description}</div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>Urgency:</span>
                    <UrgencyBadge urgency={selectedRequest.urgency} />
                    <span style={{ fontSize: '0.76rem', color: 'var(--slate-500)' }}>
                      {selectedRequest.urgencySource === 'coordinator'
                        ? '(edited by coordinator)'
                        : selectedRequest.urgencySource === 'manual_review'
                          ? '(manual review required)'
                          : '(ML)'}
                    </span>
                    <button
                      type="button"
                      className="auth-link-btn"
                      style={{ fontSize: '0.82rem' }}
                      onClick={() => setOverrideOpen((v) => !v)}
                    >
                      Override
                    </button>
                  </div>

                  {overrideOpen && (
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <select
                        className="dash-select"
                        value={urgencyOverride}
                        onChange={(e) => setUrgencyOverride(e.target.value)}
                      >
                        <option value="Critical">Critical</option>
                        <option value="High">High</option>
                        <option value="Medium">Medium</option>
                        <option value="Low">Low</option>
                      </select>
                      <span style={{ fontSize: '0.78rem', color: 'var(--slate-500)' }}>
                        Applied on Verify / Approve
                      </span>
                    </div>
                  )}

                  {Number.isFinite(selectedRequest.lat) && Number.isFinite(selectedRequest.lng) && (
                  <div>
                    <span className="ops-meta-label" style={{ marginBottom: 6 }}>
                      GPS Location: {selectedRequest.lat?.toFixed(4)}, {selectedRequest.lng?.toFixed(4)}
                    </span>
                    <InteractiveMap
                      markers={[
                        {
                          id: `req-det-${selectedRequest.id}`,
                          lat: selectedRequest.lat,
                          lng: selectedRequest.lng,
                          type: 'victim',
                          title: selectedRequest.clientRef || `#${selectedRequest.id}`,
                          subtitle: selectedRequest.location,
                          status: selectedRequest.status,
                          urgency: selectedRequest.urgency,
                          isSelected: true,
                        },
                      ]}
                      height={170}
                      zoom={13}
                      showLegend={false}
                    />
                  </div>
                  )}

                  {/* Suggested incidents */}
                  <div className="ops-card" style={{ background: '#f8fafc', padding: 12 }}>
                    <span className="ops-meta-label">Suggested incidents</span>
                    {suggestedIncidents.length === 0 ? (
                      <p style={{ margin: '6px 0 0', fontSize: '0.82rem', color: 'var(--slate-500)' }}>
                        No nearby active incidents of this type. Create a new incident below.
                      </p>
                    ) : (
                      suggestedIncidents.map((inc) => (
                        <div
                          key={inc.id}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 10,
                          }}
                        >
                          <span style={{ fontSize: '0.86rem', fontWeight: 600 }}>
                            {inc.title} · {inc.distance_km ?? '—'} km
                          </span>
                          <button
                            type="button"
                            className="dash-btn"
                            disabled={Boolean(selectedRequest.incidentId) || selectedRequest.status !== 'pending'}
                            onClick={() => handleGroupToIncident(selectedRequest, 'attach', inc.id)}
                          >
                            Attach
                          </button>
                        </div>
                      ))
                    )}
                  </div>

                  <div>
                    <input
                      type="text"
                      className="dash-input"
                      style={{ width: '100%' }}
                      placeholder="Rejection reason (required if rejecting)"
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                    />
                  </div>

                  {/* Approval Gate */}
                  {selectedRequest.status === 'pending' && (
                    <div className="assign-policy-bar">
                      <Truck size={15} />
                      <span>
                        Group this request into an incident before allocating resources.
                      </span>
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="dash-btn"
                      disabled={selectedRequest.status !== 'pending' || !overrideOpen}
                      onClick={() => handleRequestAction(selectedRequest, 'verify')}
                    >
                      <Check size={14} />
                      Save urgency
                    </button>
                    <button
                      type="button"
                      className="dash-btn dash-btn--green"
                      disabled={selectedRequest.status !== 'pending'}
                      onClick={() => handleRequestAction(selectedRequest, 'approve')}
                    >
                      <CheckCircle2 size={14} />
                      Create incident &amp; approve
                    </button>
                    <button
                      type="button"
                      className="dash-btn dash-btn--blue"
                      disabled={!selectedRequest.incidentId}
                      onClick={() => {
                        const incident = incidents.find((item) => item.id === selectedRequest.incidentId)
                        if (!incident) {
                          showToast('error', 'The linked incident is not available.')
                          return
                        }
                        handleGetAllocationRecommendation(incident)
                      }}
                    >
                      <Navigation size={14} />
                      Open allocation
                    </button>
                    <button
                      type="button"
                      className="dash-btn dash-btn--danger"
                      disabled={selectedRequest.status !== 'pending'}
                      onClick={() => handleRequestAction(selectedRequest, 'reject')}
                    >
                      Reject
                    </button>
                  </div>
                </div>
              </section>
            )}
          </div>
        </>
      )}

      {/* 4. INCIDENTS TAB (Pages 10 & 11) */}
      {activeTab === 'incidents' && !selectedIncident && (
        <>
          <div className="rn-filter-row">
            <div className="rn-pill-tabs">
              {[
                { id: 'active', label: `Active (${incidents.filter((i) => i.status === 'open').length})` },
                { id: 'resolved', label: 'Resolved' },
                { id: 'all', label: 'All' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`rn-pill-tab ${incidentTab === t.id ? 'rn-pill-tab--active' : ''}`}
                  onClick={() => setIncidentTab(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <section className="dash-panel">
            <div className="dash-table-wrap">
              <table className="dash-table">
                <thead>
                  <tr>
                    <th>Incident</th>
                    <th>Urgency</th>
                    <th>Linked</th>
                    <th>Affected</th>
                    <th>Allocation</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredIncidents.map((inc) => {
                    const linkedReqCount = requests.filter((r) => r.incidentId === inc.id).length
                    const linkedAlertCount = alerts.filter((a) => a.linkedIncidentId === inc.id).length
                    return (
                      <tr
                        key={inc.id}
                        style={{ cursor: 'pointer' }}
                        onClick={() => openIncidentDetail(inc)}
                      >
                        <td>
                          <strong>{inc.title}</strong>
                          <div style={{ fontSize: '0.76rem', color: 'var(--slate-500)' }}>
                            {inc.disasterType} · created {formatTimeOnly(inc.createdAt)}
                          </div>
                        </td>
                        <td>
                          <UrgencyBadge urgency={inc.urgency} />
                        </td>
                        <td>
                          {linkedReqCount} requests, {linkedAlertCount} alerts
                        </td>
                        <td>{inc.peopleAffected}</td>
                        <td>
                          <StatusBadge
                            status={
                              inc.allocationStatus === 'Not allocated'
                                ? 'delayed'
                                : inc.allocationStatus === 'Awaiting approval'
                                  ? 'pending'
                                  : inc.allocationStatus === 'Completed'
                                    ? 'completed'
                                    : 'verified'
                            }
                          />
                        </td>
                      </tr>
                    )
                  })}
                  {filteredIncidents.length === 0 && (
                    <tr>
                      <td colSpan={5} style={{ textAlign: 'center', color: 'var(--slate-500)', padding: 24 }}>
                        No incidents in this filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {/* INCIDENT DETAIL VIEW (Page 11) */}
      {activeTab === 'incidents' && selectedIncident && (
        <div className="card-stack">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <button
                type="button"
                className="auth-link-btn"
                style={{ marginBottom: 6 }}
                onClick={() => setSelectedIncidentId(null)}
              >
                <ArrowLeft size={14} />
                All incidents
              </button>
              <h2 style={{ margin: 0, fontSize: '1.3rem', color: 'var(--navy-900)' }}>
                {selectedIncident.title}
              </h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4, fontSize: '0.84rem', color: 'var(--slate-600)' }}>
                <UrgencyBadge urgency={selectedIncident.urgency} />
                <span>{selectedIncident.location} · Verified</span>
              </div>
            </div>

            <label className="map-toggle-chip">
              <input
                type="checkbox"
                checked={selectedIncident.showOnPublic !== false}
                onChange={(e) =>
                  handleIncidentAction(
                    { showOnPublic: e.target.checked },
                    e.target.checked
                      ? 'Incident shown on the public page.'
                      : 'Incident hidden from the public page.'
                  )
                }
              />
              Show on public page
            </label>
          </div>

          {incidentDraft && (
            <form
              className="dash-panel"
              onSubmit={(event) => {
                event.preventDefault()
                handleIncidentAction(
                  {
                    ...incidentDraft,
                    lat: Number(incidentDraft.lat),
                    lng: Number(incidentDraft.lng),
                    peopleAffected: Number(incidentDraft.peopleAffected),
                    injuries: Number(incidentDraft.injuries),
                    trapped: Number(incidentDraft.trapped),
                  },
                  'Incident details saved.'
                )
              }}
            >
              <div className="dash-panel-header">
                <h3 className="dash-panel-title">Incident details &amp; location</h3>
                <button type="submit" className="dash-btn dash-btn--primary">
                  Save incident
                </button>
              </div>
              <div className="dash-panel-body card-stack">
                <input
                  className="dash-input"
                  aria-label="Incident title"
                  placeholder="Incident title"
                  value={incidentDraft.title}
                  onChange={(event) =>
                    setIncidentDraft((draft) => ({ ...draft, title: event.target.value }))
                  }
                  required
                />
                <div className="dash-two-col">
                  <input
                    className="dash-input"
                    aria-label="Disaster type"
                    placeholder="Disaster type"
                    value={incidentDraft.disasterType}
                    onChange={(event) =>
                      setIncidentDraft((draft) => ({
                        ...draft,
                        disasterType: event.target.value,
                      }))
                    }
                    required
                  />
                  <input
                    className="dash-input"
                    aria-label="Incident location"
                    placeholder="Area / address"
                    value={incidentDraft.location}
                    onChange={(event) =>
                      setIncidentDraft((draft) => ({ ...draft, location: event.target.value }))
                    }
                    required
                  />
                </div>
                <div className="dash-two-col">
                  <input
                    type="number"
                    step="any"
                    min="-90"
                    max="90"
                    className="dash-input"
                    aria-label="Latitude"
                    placeholder="Latitude"
                    value={incidentDraft.lat}
                    onChange={(event) =>
                      setIncidentDraft((draft) => ({ ...draft, lat: event.target.value }))
                    }
                    required
                  />
                  <input
                    type="number"
                    step="any"
                    min="-180"
                    max="180"
                    className="dash-input"
                    aria-label="Longitude"
                    placeholder="Longitude"
                    value={incidentDraft.lng}
                    onChange={(event) =>
                      setIncidentDraft((draft) => ({ ...draft, lng: event.target.value }))
                    }
                    required
                  />
                </div>
                <div className="dash-two-col">
                  {[
                    ['peopleAffected', 'People affected'],
                    ['injuries', 'Injured'],
                    ['trapped', 'Trapped'],
                  ].map(([field, label]) => (
                    <label className="auth-label" key={field}>
                      {label}
                      <input
                        type="number"
                        min={0}
                        className="dash-input"
                        value={incidentDraft[field]}
                        onChange={(event) =>
                          setIncidentDraft((draft) => ({
                            ...draft,
                            [field]: event.target.value,
                          }))
                        }
                      />
                    </label>
                  ))}
                </div>
                <label className="map-toggle-chip">
                  <input
                    type="checkbox"
                    checked={incidentDraft.immediateDanger}
                    onChange={(event) =>
                      setIncidentDraft((draft) => ({
                        ...draft,
                        immediateDanger: event.target.checked,
                      }))
                    }
                  />
                  Immediate danger
                </label>
              </div>
            </form>
          )}

          <div className="kpi-grid">
            <div className="kpi-card">
              <div>
                <span className="kpi-label">People affected</span>
                <p className="kpi-value">{selectedIncident.peopleAffected}</p>
              </div>
            </div>
            <div className="kpi-card">
              <div>
                <span className="kpi-label">Injured</span>
                <p className="kpi-value">{selectedIncident.injuries}</p>
              </div>
            </div>
            <div className="kpi-card">
              <div>
                <span className="kpi-label">Trapped</span>
                <p className="kpi-value">{selectedIncident.trapped}</p>
              </div>
            </div>
            <div className="kpi-card">
              <div>
                <span className="kpi-label">Immediate danger</span>
                <p className="kpi-value" style={{ color: selectedIncident.immediateDanger ? 'var(--red-600)' : 'var(--navy-900)' }}>
                  {selectedIncident.immediateDanger ? 'Yes' : 'No'}
                </p>
              </div>
            </div>
          </div>

          <div className="dash-two-col">
            <section className="dash-panel">
              <div className="dash-panel-header">
                <h3 className="dash-panel-title">Estimated needs (editable)</h3>
                <button type="button" className="dash-btn" onClick={handleSaveIncidentNeeds}>
                  Save Needs
                </button>
              </div>
              <div className="dash-panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {needsDraft &&
                  [
                    { key: 'foodPackets', label: 'Food packets' },
                    { key: 'drinkingWaterL', label: 'Drinking water (L)' },
                    { key: 'medicalKits', label: 'Medical kits' },
                    { key: 'rescueTeams', label: 'Rescue team' },
                    { key: 'medicines', label: 'Medicines' },
                    { key: 'shelter', label: 'Shelter' },
                    { key: 'blankets', label: 'Blankets' },
                    { key: 'transport', label: 'Transport' },
                  ].map((field) => (
                    <div
                      key={field.key}
                      style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                    >
                      <span style={{ fontSize: '0.88rem', fontWeight: 600 }}>{field.label}</span>
                      <input
                        type="number"
                        min={0}
                        className="dash-input"
                        style={{ width: 110, textAlign: 'right' }}
                        value={needsDraft[field.key] ?? 0}
                        onChange={(e) =>
                          setNeedsDraft((prev) => ({
                            ...prev,
                            [field.key]: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                      />
                    </div>
                  ))}
              </div>
            </section>

            <section className="dash-panel">
              <div className="dash-panel-header">
                <h3 className="dash-panel-title">Linked requests and alerts</h3>
              </div>
              <div className="dash-panel-body card-stack">
                {requests
                  .filter((r) => r.incidentId === selectedIncident.id)
                  .map((r) => (
                    <div
                      key={r.id}
                      style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.86rem' }}
                    >
                      <span>
                        <strong>{r.clientRef || `#${r.id}`}</strong> · {r.peopleAffected} affected
                      </span>
                      <button
                        type="button"
                        className="auth-link-btn"
                        onClick={() =>
                          handleIncidentAction(
                            { detachRequestId: r.id },
                            `${r.clientRef || `Request #${r.id}`} detached.`
                          )
                        }
                      >
                        Detach
                      </button>
                    </div>
                  ))}
                {alerts
                  .filter((a) => a.linkedIncidentId === selectedIncident.id)
                  .map((a) => (
                    <div key={a.id} style={{ fontSize: '0.86rem' }}>
                      <strong>Alert #{a.id}</strong> · {a.title}
                    </div>
                  ))}
              </div>
            </section>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="dash-btn dash-btn--primary"
              disabled={generatingAllocationId === selectedIncident.id}
              onClick={() => handleGetAllocationRecommendation(selectedIncident)}
            >
              {generatingAllocationId === selectedIncident.id
                ? 'Generating recommendation...'
                : 'Get allocation recommendation'}
            </button>
            <button
              type="button"
              className="dash-btn dash-btn--green"
              onClick={() => handleIncidentAction({ status: 'resolved' }, 'Incident marked resolved.')}
            >
              Mark resolved
            </button>
          </div>
        </div>
      )}

      {/* 5. ALLOCATIONS & NEAREST RESPONDER ASSIGNMENT TAB (Page 12 + Req 4) */}
      {activeTab === 'allocations' && (
        <div className="card-stack">
          <div className="rn-filter-row">
            <div className="rn-pill-tabs">
              {!IS_BACKEND_ENABLED && (
                <button
                  type="button"
                  className={`rn-pill-tab ${allocViewMode === 'nearest' ? 'rn-pill-tab--active' : ''}`}
                  onClick={() => setAllocViewMode('nearest')}
                >
                  Nearest Responder Assignment
                </button>
              )}
              <button
                type="button"
                className={`rn-pill-tab ${allocViewMode === 'resources' ? 'rn-pill-tab--active' : ''}`}
                onClick={() => setAllocViewMode('resources')}
              >
                Resource Allocation &amp; Shortages ({resourceAllocations.length})
              </button>
            </div>
            {allocViewMode === 'resources' && resourceAllocations.length > 0 && (
              <select
                className="dash-select"
                aria-label="Select incident allocation"
                value={currentAllocation?.id ?? ''}
                onChange={(event) => {
                  setActiveAllocationId(Number(event.target.value))
                  setEditingAllocation(false)
                  setAllocLinesDraft([])
                }}
              >
                {resourceAllocations.map((allocation) => (
                  <option key={allocation.id} value={allocation.id}>
                    {allocation.incidentTitle || `Incident #${allocation.incidentId}`} ({allocation.status})
                  </option>
                ))}
              </select>
            )}
          </div>

          {allocViewMode === 'nearest' ? (
            <NearestResponderPanel
              requests={requests}
              dispatchAssignments={dispatchAssignments}
              selectedRequestId={assignTargetRequestId}
              onSelectRequestId={setAssignTargetRequestId}
              onStateUpdated={(next) => setOpsState((prev) => ({ ...prev, ...next }))}
              onToast={showToast}
              actorName={session.user.name}
            />
          ) : currentAllocation ? (
              <div className="card-stack">
                <section className="dash-panel">
                  <div className="dash-panel-header">
                    <div>
                      <h2 className="dash-panel-title">
                        Allocation – {currentAllocation.incidentTitle}
                      </h2>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4, fontSize: '0.82rem', color: 'var(--slate-500)' }}>
                        <UrgencyBadge urgency={currentAllocation.urgency} />
                        <span>
                          {currentAllocation.peopleAffected} people affected · Recommended by weighted score (urgency, distance, stock)
                        </span>
                      </div>
                    </div>
                    <StatusBadge status={currentAllocation.status} />
                  </div>

                  <div className="dash-table-wrap">
                    <table className="dash-table">
                      <thead>
                        <tr>
                          <th>Item</th>
                          <th>Needed</th>
                          <th>From centre</th>
                          <th>Distance</th>
                          <th>Allocated</th>
                          <th>Shortage</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(editingAllocation ? allocLinesDraft : currentAllocation.lines).map(
                          (line, idx) => (
                            <tr key={line.id ?? `${line.centreId || line.centreName}-${line.itemId || line.item}`}>
                              <td><strong>{line.item}</strong></td>
                              <td>{line.needed}</td>
                              <td>{line.centreName}</td>
                              <td>{line.distance}</td>
                              <td>
                                {editingAllocation ? (
                                  <input
                                    type="number"
                                    min={0}
                                    className="dash-input"
                                    style={{ width: 84 }}
                                    value={line.allocated}
                                    onChange={(e) => {
                                      const val = Math.max(0, Number(e.target.value) || 0)
                                      setAllocLinesDraft((prev) =>
                                        prev.map((row, i) =>
                                          i === idx
                                            ? {
                                                ...row,
                                                allocated: val,
                                                shortage: Math.max(0, row.needed - val),
                                              }
                                            : row
                                        )
                                      )
                                    }}
                                  />
                                ) : (
                                  line.allocated
                                )}
                              </td>
                              <td style={{ color: line.shortage > 0 ? 'var(--red-600)' : 'var(--slate-500)', fontWeight: line.shortage > 0 ? 700 : 400 }}>
                                {line.shortage > 0 ? line.shortage : '–'}
                              </td>
                            </tr>
                          )
                        )}
                        {(editingAllocation ? allocLinesDraft : currentAllocation.lines).length === 0 && (
                          <tr>
                            <td colSpan={6} style={{ textAlign: 'center', color: 'var(--slate-500)', padding: 20 }}>
                              No allocation lines yet. Click &ldquo;Generate recommendation&rdquo; below or check shortages.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>

                <div className="dash-two-col">
                  {(currentAllocation.shortages || []).length > 0 && (
                    <div className="assign-reassigned-callout">
                      <AlertTriangle size={18} />
                      <div>
                        <strong>Shortage:</strong>{' '}
                        {currentAllocation.shortages
                          .map((shortage) => `${shortage.shortfall} ${shortage.resource_type}`)
                          .join(', ')}
                        . No centre in range has enough stock.
                      </div>
                    </div>
                  )}

                  <section className="dash-panel">
                    <div className="dash-panel-header">
                      <h3 className="dash-panel-title">
                        {IS_BACKEND_ENABLED && !hasProposedAllocation
                          ? 'Assigned responders'
                          : 'Responders to assign'}
                      </h3>
                    </div>
                    <div className="dash-panel-body card-stack">
                      {IS_BACKEND_ENABLED && !hasProposedAllocation ? (
                        (currentAllocation.assignments || []).length > 0
                          ? currentAllocation.assignments.map((assignment) => (
                              <div
                                key={assignment.id}
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  fontSize: '0.88rem',
                                }}
                              >
                                <strong>{assignment.responder_name}</strong>
                                <StatusBadge status={assignment.status} />
                              </div>
                            ))
                          : <p style={{ margin: 0, color: 'var(--slate-500)' }}>No responders have been assigned.</p>
                      ) : (currentAllocation.suggestedResponders || responders).length === 0 ? (
                        <p style={{ margin: 0, color: 'var(--slate-500)' }}>
                          No available responders right now.
                        </p>
                      ) : (
                        (currentAllocation.suggestedResponders || responders).map((r) => {
                          const checked = (currentAllocation.selectedResponderIds || []).includes(r.id)
                          return (
                            <label
                              key={r.id}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                cursor: 'pointer',
                                fontSize: '0.88rem',
                              }}
                            >
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => {
                                    const nextIds = checked
                                      ? currentAllocation.selectedResponderIds.filter((id) => id !== r.id)
                                      : [...(currentAllocation.selectedResponderIds || []), r.id]
                                    setOpsState((prev) => ({
                                      ...prev,
                                      resourceAllocations: prev.resourceAllocations.map((a) =>
                                        a.id === currentAllocation.id
                                          ? { ...a, selectedResponderIds: nextIds }
                                          : a
                                      ),
                                    }))
                                  }}
                                />
                                <span>
                                  <strong>{r.name}</strong> · {r.type} ·{' '}
                                  {Number.isFinite(r.distanceKm) ? `${r.distanceKm} km` : 'Distance unavailable'}
                                </span>
                              </span>
                              <StatusBadge status={r.availability} />
                            </label>
                          )
                        })
                      )}
                    </div>
                  </section>
                </div>

                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  {IS_BACKEND_ENABLED &&
                    !hasProposedAllocation &&
                    currentAllocation.status !== 'Completed' &&
                    currentAllocation.incident?.backendStatus !== 'resolved' && (
                      <button
                        type="button"
                        className="dash-btn dash-btn--primary"
                        disabled={generatingAllocationId === currentAllocation.incidentId}
                        onClick={async () => {
                          const targetIncident =
                            incidents.find((item) => item.id === currentAllocation.incidentId) ||
                            currentAllocation.incident || { id: currentAllocation.incidentId }
                          setGeneratingAllocationId(targetIncident.id)
                          try {
                            const res = await disasterApi.generateAllocationForIncident(
                              targetIncident.id,
                              session.user.name
                            )
                            setOpsState((prev) => ({ ...prev, ...res.state }))
                            setActiveAllocationId(res.allocationId)
                            setEditingAllocation(false)
                            showToast('success', 'Recommendation generated.')
                          } catch (error) {
                            showToast('error', error.message || 'Unable to generate recommendation.')
                          } finally {
                            setGeneratingAllocationId(null)
                          }
                        }}
                      >
                        {generatingAllocationId === currentAllocation.incidentId
                          ? 'Generating...'
                          : 'Generate recommendation'}
                      </button>
                    )}
                  <button
                    type="button"
                    className="dash-btn dash-btn--primary"
                    disabled={IS_BACKEND_ENABLED && !hasProposedAllocation}
                    onClick={() => handleAllocationAction('approve')}
                  >
                    Approve allocation
                  </button>
                  <button
                    type="button"
                    className="dash-btn"
                    disabled={!hasProposedAllocation}
                    onClick={() => {
                      if (!editingAllocation) {
                        setAllocLinesDraft(
                          structuredClone(
                            currentAllocation.lines.filter((line) =>
                              IS_BACKEND_ENABLED ? line.status === 'proposed' : true
                            )
                          )
                        )
                        setEditingAllocation(true)
                      } else {
                        handleAllocationAction('modify')
                      }
                    }}
                  >
                    {editingAllocation ? 'Save Modified Quantities' : 'Modify'}
                  </button>
                  {editingAllocation && (
                    <button
                      type="button"
                      className="dash-btn"
                      onClick={() => {
                        setEditingAllocation(false)
                        setAllocLinesDraft([])
                      }}
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="button"
                    className="dash-btn dash-btn--danger"
                    disabled={IS_BACKEND_ENABLED && !hasProposedAllocation}
                    title={
                      IS_BACKEND_ENABLED && !hasProposedAllocation
                        ? 'Only pending recommendations can be discarded.'
                        : undefined
                    }
                    onClick={() => handleAllocationAction('discard')}
                  >
                    Discard
                  </button>
                </div>
              </div>
          ) : (
            <section className="dash-panel">
              <div className="dash-panel-body" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <p>No active incidents are available for allocation.</p>
                <button
                  type="button"
                  className="dash-btn dash-btn--primary"
                  onClick={() => setActiveTab('incidents')}
                >
                  Go to Incidents
                </button>
              </div>
            </section>
          )}
        </div>
      )}

      {/* 6. INVENTORY TAB (Page 13) */}
      {activeTab === 'inventory' && (
        <div className="card-stack">
          <div className="rn-filter-row">
            <div className="rn-pill-tabs">
              <button
                type="button"
                className={`rn-pill-tab ${inventoryView === 'centres' ? 'rn-pill-tab--active' : ''}`}
                onClick={() => setInventoryView('centres')}
              >
                Centres
              </button>
              <button
                type="button"
                className={`rn-pill-tab ${inventoryView === 'all' ? 'rn-pill-tab--active' : ''}`}
                onClick={() => setInventoryView('all')}
              >
                All items
              </button>
            </div>

            <div className="dash-filter-bar">
              <select
                className="dash-select"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
              >
                <option value="all">All categories</option>
                <option value="Critical supplies">Critical supplies</option>
                <option value="Equipment">Equipment</option>
                <option value="Human resources">Human resources</option>
              </select>
              <button
                type="button"
                className="dash-btn dash-btn--primary"
                onClick={() => setCentreModalOpen(true)}
              >
                <Plus size={14} />
                Add centre
              </button>
            </div>
          </div>

          {inventoryView === 'centres' && (
            <>
              <div className="kpi-grid">
                {centres.map((c) => {
                  const lowCount = c.items.filter((it) => it.available <= (it.lowThreshold ?? 10)).length
                  const isSel = activeCentre?.id === c.id
                  return (
                    <button
                      key={c.id}
                      type="button"
                      className={`rn-list-card ${isSel ? 'rn-list-card--active' : ''}`}
                      style={{ textAlign: 'left' }}
                      onClick={() => setSelectedCentreId(c.id)}
                    >
                      <strong style={{ display: 'block', fontSize: '0.96rem' }}>{c.name}</strong>
                      <div style={{ fontSize: '0.78rem', color: 'var(--slate-500)', margin: '3px 0 8px' }}>
                        {c.locationLabel} · {c.items.length} items
                      </div>
                      <span className={`badge ${lowCount > 0 ? 'badge--high' : 'badge--completed'}`}>
                        {lowCount > 0 ? `${lowCount} item${lowCount > 1 ? 's' : ''} low` : 'Stock OK'}
                      </span>
                    </button>
                  )
                })}
              </div>

              {activeCentre && (
                <section className="dash-panel">
                  <div className="dash-panel-header">
                    <h2 className="dash-panel-title">{activeCentre.name}</h2>
                    <button
                      type="button"
                      className="dash-btn"
                      onClick={() => setItemModalOpen(true)}
                    >
                      Add item
                    </button>
                  </div>
                  <div className="dash-table-wrap">
                    <table className="dash-table">
                      <thead>
                        <tr>
                          <th>Item</th>
                          <th>Category</th>
                          <th>Total</th>
                          <th>Available</th>
                          <th>Status</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeCentre.items
                          .filter((it) => categoryFilter === 'all' || it.category === categoryFilter)
                          .map((it) => {
                            const isLow = it.available <= (it.lowThreshold ?? 10)
                            return (
                              <tr key={it.id}>
                                <td><strong>{it.name}</strong></td>
                                <td>{it.category}</td>
                                <td>{it.total}</td>
                                <td>{it.available}</td>
                                <td>
                                  <span className={`badge ${isLow ? 'badge--high' : 'badge--completed'}`}>
                                    {isLow ? 'Low' : 'OK'}
                                  </span>
                                </td>
                                <td>
                                  <button
                                    type="button"
                                    className="auth-link-btn"
                                    onClick={() =>
                                      setEditItemTarget({
                                        centreId: activeCentre.id,
                                        ...it,
                                      })
                                    }
                                  >
                                    Edit
                                  </button>
                                </td>
                              </tr>
                            )
                          })}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </>
          )}

          {inventoryView === 'all' && (
            <section className="dash-panel">
              <div className="dash-table-wrap">
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th>Centre</th>
                      <th>Item</th>
                      <th>Category</th>
                      <th>Total</th>
                      <th>Available</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allInventoryRows
                      .filter((it) => categoryFilter === 'all' || it.category === categoryFilter)
                      .map((it) => {
                        const isLow = it.available <= (it.lowThreshold ?? 10)
                        return (
                          <tr key={`${it.centreId}-${it.id}`}>
                            <td>{it.centreName}</td>
                            <td><strong>{it.name}</strong></td>
                            <td>{it.category}</td>
                            <td>{it.total}</td>
                            <td>{it.available}</td>
                            <td>
                              <span className={`badge ${isLow ? 'badge--high' : 'badge--completed'}`}>
                                {isLow ? 'Low' : 'OK'}
                              </span>
                            </td>
                          </tr>
                        )
                      })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* 7. RESPONDERS TAB (Page 14 + Monitoring) */}
      {activeTab === 'responders' && (
        <div className="card-stack">
          <div className="rn-filter-row">
            <div className="rn-pill-tabs">
              {[
                { id: 'all', label: 'All' },
                { id: 'available', label: 'Available' },
                { id: 'assigned', label: 'On assignment' },
                { id: 'deactivated', label: 'Unavailable' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`rn-pill-tab ${responderTab === t.id ? 'rn-pill-tab--active' : ''}`}
                  onClick={() => setResponderTab(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="dash-btn dash-btn--primary"
              onClick={() => setResponderModalOpen(true)}
            >
              <Plus size={14} />
              Add responder
            </button>
          </div>

          <section className="dash-panel">
            <div className="dash-table-wrap">
              <table className="dash-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Type</th>
                    <th>Base</th>
                    <th>Status</th>
                    <th>Current assignment</th>
                    <th>Distance &amp; ETA</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredResponders.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <strong>{r.name}</strong>
                        <div style={{ fontSize: '0.76rem', color: 'var(--slate-500)' }}>
                          {r.phone} · {r.responderCode}
                        </div>
                      </td>
                      <td>{r.type}</td>
                      <td>{r.base}</td>
                      <td>
                        <StatusBadge status={r.is_active === false ? 'Deactivated' : r.statusLabel || 'neutral'} />
                      </td>
                      <td>{r.currentAssignmentLabel || '—'}</td>
                      <td>
                        {Number.isFinite(r.distanceKm) ? `${r.distanceKm} km` : '—'} · ETA{' '}
                        {Number.isFinite(r.etaMinutes) ? `${r.etaMinutes} min` : '—'}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 10 }}>
                          <button
                            type="button"
                            className="auth-link-btn"
                            onClick={() =>
                              setEditResponderTarget({
                                ...r,
                                availability:
                                  r.is_active === false ? 'Deactivated' : r.availability,
                              })
                            }
                          >
                            <Edit3 size={13} />
                            Edit
                          </button>
                          <button
                            type="button"
                            className="auth-link-btn"
                            onClick={() => handleResetResponderPassword(r)}
                          >
                            Reset password
                          </button>
                          {!IS_BACKEND_ENABLED && (
                            <button
                              type="button"
                              className="auth-link-btn"
                              onClick={() => {
                                setNotifyTarget({
                                  responderId: r.id,
                                  responderName: `${r.name} (${r.responderCode})`,
                                })
                                setNotifyTitle('Dispatch Instruction')
                                setNotifyMessage('')
                              }}
                            >
                              <Bell size={13} />
                              Notify
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* 8. HISTORY TAB (Page 15) */}
      {activeTab === 'history' && (
        <div className="card-stack">
          <div className="rn-filter-row">
            <div className="dash-filter-bar">
              <select
                className="dash-select"
                value={historyActionFilter}
                onChange={(e) => setHistoryActionFilter(e.target.value)}
              >
                <option value="all">Action: All</option>
                <option value="request">Requests</option>
                <option value="incident">Incidents</option>
                <option value="allocation">Allocations</option>
                <option value="assignment">Assignments</option>
                <option value="alert">Alerts</option>
                <option value="responder">Responders</option>
                <option value="centre">Centres</option>
                <option value="inventory">Inventory</option>
                <option value="user">Users</option>
              </select>
              <select
                className="dash-select"
                value={historyWhoFilter}
                onChange={(e) => setHistoryWhoFilter(e.target.value)}
              >
                <option value="all">Who: Anyone</option>
                {Array.from(new Set(logs.map((l) => l.who))).map((who) => (
                  <option key={who} value={who}>
                    {who}
                  </option>
                ))}
              </select>
              <input
                type="search"
                className="dash-input"
                placeholder="Search REQ-1042..."
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
              />
            </div>

            <button type="button" className="dash-btn" onClick={handleExportCsv}>
              <Download size={14} />
              Export CSV
            </button>
          </div>

          <section className="dash-panel">
            <div className="dash-table-wrap">
              <table className="dash-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Who</th>
                    <th>Action</th>
                    <th>Item</th>
                    <th>Note</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLogs.map((l) => (
                    <tr key={l.id}>
                      <td>{formatDateTime(l.timestamp)}</td>
                      <td>{l.who}</td>
                      <td>{l.action}</td>
                      <td>
                        <span style={{ color: '#2563eb', fontWeight: 600 }}>{l.item}</span>
                      </td>
                      <td style={{ color: 'var(--slate-600)' }}>{l.note}</td>
                    </tr>
                  ))}
                  {filteredLogs.length === 0 && (
                    <tr>
                      <td colSpan={5} style={{ textAlign: 'center', color: 'var(--slate-500)', padding: 24 }}>
                        No history entries match your filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* 9. NOTIFICATIONS TAB */}
      {activeTab === 'notifications' && (
        <section className="dash-panel">
          <div className="dash-panel-header">
            <h2 className="dash-panel-title">
              <Bell size={18} color="#2563eb" />
              Notifications ({unreadNotifications} unread)
            </h2>
            {unreadNotifications > 0 && (
              <button
                type="button"
                className="dash-btn"
                onClick={() => handleMarkCoordinatorNotificationRead('all')}
              >
                <CheckCheck size={14} />
                Mark All Read
              </button>
            )}
          </div>
          <div className="dash-panel-body card-stack">
            {coordinatorNotifications.map((n) => (
              <div key={n.id} className={`ops-card ${!n.isRead ? 'ops-card--unread' : ''}`}>
                <div className="ops-card-top">
                  <div>
                    <strong>{n.title}</strong>
                    <div style={{ fontSize: '0.76rem', color: 'var(--slate-500)' }}>
                      {n.senderName} · {formatDateTime(n.createdAt)}
                    </div>
                  </div>
                  {!n.isRead ? (
                    <button
                      type="button"
                      className="dash-btn dash-btn--blue"
                      onClick={() => handleMarkCoordinatorNotificationRead(n.id)}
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
            {coordinatorNotifications.length === 0 && (
              <div className="ops-card" role="status">
                No coordinator notifications are available yet.
              </div>
            )}
          </div>
        </section>
      )}

      {/* MODALS: Add Centre / Add Item / Edit Item / Add Responder / Edit Responder / Notify */}
      {centreModalOpen && (
        <div className="dash-modal-backdrop" role="dialog" aria-modal="true">
          <div className="dash-modal" style={{ maxWidth: 440 }}>
            <div className="dash-panel-header">
              <h3 className="dash-panel-title">Add Relief Centre</h3>
              <button type="button" className="dash-btn" onClick={() => setCentreModalOpen(false)}>
                <X size={15} />
              </button>
            </div>
            <form
              className="dash-panel-body card-stack"
              onSubmit={async (e) => {
                e.preventDefault()
                try {
                  const next = await disasterApi.addCentre(newCentre)
                  setOpsState(next)
                  setCentreModalOpen(false)
                  setNewCentre({
                    name: '',
                    locationLabel: '',
                    lat: '',
                    lng: '',
                    distanceLabel: '10 km',
                  })
                } catch (error) {
                  showToast('error', error.message || 'Unable to add centre.')
                }
              }}
            >
              <input
                type="text"
                className="dash-input"
                placeholder="Centre name"
                value={newCentre.name}
                onChange={(e) => setNewCentre((p) => ({ ...p, name: e.target.value }))}
                required
              />
              <div className="dash-two-col">
                <input
                  type="number"
                  step="any"
                  min="-90"
                  max="90"
                  className="dash-input"
                  placeholder="Latitude (optional)"
                  value={newCentre.lat}
                  onChange={(e) => setNewCentre((p) => ({ ...p, lat: e.target.value }))}
                />
                <input
                  type="number"
                  step="any"
                  min="-180"
                  max="180"
                  className="dash-input"
                  placeholder="Longitude (optional)"
                  value={newCentre.lng}
                  onChange={(e) => setNewCentre((p) => ({ ...p, lng: e.target.value }))}
                />
              </div>
              <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--slate-500)' }}>
                Coordinates are optional; if geocoding is unavailable, enter them here.
              </p>
              <input
                type="text"
                className="dash-input"
                placeholder="City / area"
                value={newCentre.locationLabel}
                onChange={(e) => setNewCentre((p) => ({ ...p, locationLabel: e.target.value }))}
                required
              />
              <button type="submit" className="dash-btn dash-btn--primary">
                Save Centre
              </button>
            </form>
          </div>
        </div>
      )}

      {itemModalOpen && activeCentre && (
        <div className="dash-modal-backdrop" role="dialog" aria-modal="true">
          <div className="dash-modal" style={{ maxWidth: 440 }}>
            <div className="dash-panel-header">
              <h3 className="dash-panel-title">Add Item to {activeCentre.name}</h3>
              <button type="button" className="dash-btn" onClick={() => setItemModalOpen(false)}>
                <X size={15} />
              </button>
            </div>
            <form
              className="dash-panel-body card-stack"
              onSubmit={async (e) => {
                e.preventDefault()
                try {
                  const next = await disasterApi.addInventoryItem({
                    centreId: activeCentre.id,
                    ...newItem,
                  })
                  setOpsState(next)
                  setItemModalOpen(false)
                  setNewItem({
                    name: '',
                    category: 'Critical supplies',
                    resourceType: 'water',
                    unit: 'units',
                    total: 100,
                    available: 100,
                    lowStockThreshold: 0,
                  })
                } catch (error) {
                  showToast('error', error.message || 'Unable to add inventory item.')
                }
              }}
            >
              <input
                type="text"
                className="dash-input"
                placeholder="Item name (e.g. Blankets)"
                value={newItem.name}
                onChange={(e) => setNewItem((p) => ({ ...p, name: e.target.value }))}
                required
              />
              <select
                className="dash-select"
                value={newItem.category}
                onChange={(e) => setNewItem((p) => ({ ...p, category: e.target.value }))}
              >
                <option value="Critical supplies">Critical supplies</option>
                <option value="Equipment">Equipment</option>
                <option value="Human resources">Human resources</option>
              </select>
              <select
                className="dash-select"
                value={newItem.resourceType}
                onChange={(e) => setNewItem((p) => ({ ...p, resourceType: e.target.value }))}
              >
                <option value="water">Water</option>
                <option value="food">Food</option>
                <option value="medical">Medical</option>
                <option value="medicines">Medicines</option>
                <option value="shelter">Shelter</option>
                <option value="blankets">Blankets</option>
                <option value="rescue">Rescue</option>
                <option value="transport">Transport</option>
              </select>
              <div className="dash-two-col">
                <input
                  type="text"
                  className="dash-input"
                  placeholder="Unit (e.g. litres, kits)"
                  value={newItem.unit}
                  onChange={(e) => setNewItem((p) => ({ ...p, unit: e.target.value }))}
                  required
                />
                <input
                  type="number"
                  min={0}
                  className="dash-input"
                  placeholder="Low-stock threshold"
                  value={newItem.lowStockThreshold}
                  onChange={(e) => setNewItem((p) => ({ ...p, lowStockThreshold: e.target.value }))}
                />
              </div>
              <div className="dash-two-col">
                <input
                  type="number"
                  min={0}
                  className="dash-input"
                  placeholder="Total"
                  value={newItem.total}
                  onChange={(e) => setNewItem((p) => ({
                    ...p,
                    total: e.target.value,
                    available: e.target.value,
                  }))}
                />
                <input
                  type="number"
                  min={0}
                  className="dash-input"
                  placeholder="Available"
                  value={newItem.available}
                  onChange={(e) => setNewItem((p) => ({ ...p, available: e.target.value }))}
                  readOnly
                />
              </div>
              <button type="submit" className="dash-btn dash-btn--primary">
                Add Item
              </button>
            </form>
          </div>
        </div>
      )}

      {editItemTarget && (
        <div className="dash-modal-backdrop" role="dialog" aria-modal="true">
          <div className="dash-modal" style={{ maxWidth: 420 }}>
            <div className="dash-panel-header">
              <h3 className="dash-panel-title">Edit {editItemTarget.name}</h3>
              <button type="button" className="dash-btn" onClick={() => setEditItemTarget(null)}>
                <X size={15} />
              </button>
            </div>
            <form
              className="dash-panel-body card-stack"
              onSubmit={async (e) => {
                e.preventDefault()
                try {
                  const next = await disasterApi.updateInventoryItem({
                    id: editItemTarget.id,
                    centreId: editItemTarget.centreId,
                    total: editItemTarget.total,
                  })
                  setOpsState(next)
                  setEditItemTarget(null)
                } catch (error) {
                  showToast('error', error.message || 'Unable to update inventory.')
                }
              }}
            >
              <label className="auth-label">Total Stock</label>
              <input
                type="number"
                min={0}
                className="dash-input"
                value={editItemTarget.total}
                onChange={(e) =>
                  setEditItemTarget((p) => ({ ...p, total: Number(e.target.value) }))
                }
              />
              <label className="auth-label">Available Stock</label>
              <input
                type="number"
                min={0}
                className="dash-input"
                value={editItemTarget.available}
                readOnly
              />
              <button type="submit" className="dash-btn dash-btn--primary">
                Update Stock
              </button>
            </form>
          </div>
        </div>
      )}

      {responderModalOpen && (
        <div className="dash-modal-backdrop" role="dialog" aria-modal="true">
          <div className="dash-modal" style={{ maxWidth: 440 }}>
            <div className="dash-panel-header">
              <h3 className="dash-panel-title">Add Responder</h3>
              <button type="button" className="dash-btn" onClick={() => setResponderModalOpen(false)}>
                <X size={15} />
              </button>
            </div>
            <form
              className="dash-panel-body card-stack"
              onSubmit={async (e) => {
                e.preventDefault()
                try {
                  const next = await disasterApi.addResponder(newResponder)
                  setOpsState(next)
                  setResponderModalOpen(false)
                  setNewResponder({ name: '', email: '', phone: '', type: 'Rescue', base: 'Udupi', lat: '', lng: '' })
                  if (next.temporaryPassword) {
                    showToast('success', `Responder created. Temporary password: ${next.temporaryPassword}`)
                  }
                } catch (error) {
                  showToast('error', error.message || 'Unable to add responder.')
                }
              }}
            >
              <input
                type="text"
                className="dash-input"
                placeholder="Responder name"
                value={newResponder.name}
                onChange={(e) => setNewResponder((p) => ({ ...p, name: e.target.value }))}
                required
              />
              <input
                type="email"
                className="dash-input"
                placeholder="Responder email"
                value={newResponder.email}
                onChange={(e) => setNewResponder((p) => ({ ...p, email: e.target.value }))}
                required
              />
              <input
                type="text"
                className="dash-input"
                placeholder="Phone"
                value={newResponder.phone}
                onChange={(e) => setNewResponder((p) => ({ ...p, phone: e.target.value }))}
                required
              />
              <div className="dash-two-col">
                <select
                  className="dash-select"
                  value={newResponder.type}
                  onChange={(e) => setNewResponder((p) => ({ ...p, type: e.target.value }))}
                >
                  <option value="Rescue">Rescue</option>
                  <option value="Medical">Medical</option>
                  <option value="Fire">Fire</option>
                  <option value="Logistics">Logistics</option>
                  <option value="Volunteer">Volunteer</option>
                </select>
                <input
                  type="text"
                  className="dash-input"
                  placeholder="Base town"
                  value={newResponder.base}
                  onChange={(e) => setNewResponder((p) => ({ ...p, base: e.target.value }))}
                />
              </div>
              <div className="dash-two-col">
                <input
                  type="number"
                  step="any"
                  min="-90"
                  max="90"
                  className="dash-input"
                  placeholder="Latitude (optional)"
                  value={newResponder.lat ?? ''}
                  onChange={(e) => setNewResponder((p) => ({ ...p, lat: e.target.value }))}
                />
                <input
                  type="number"
                  step="any"
                  min="-180"
                  max="180"
                  className="dash-input"
                  placeholder="Longitude (optional)"
                  value={newResponder.lng ?? ''}
                  onChange={(e) => setNewResponder((p) => ({ ...p, lng: e.target.value }))}
                />
              </div>
              <button type="submit" className="dash-btn dash-btn--primary">
                Add Responder
              </button>
            </form>
          </div>
        </div>
      )}

      {editResponderTarget && (
        <div className="dash-modal-backdrop" role="dialog" aria-modal="true">
          <div className="dash-modal" style={{ maxWidth: 420 }}>
            <div className="dash-panel-header">
              <h3 className="dash-panel-title">Edit {editResponderTarget.name}</h3>
              <button type="button" className="dash-btn" onClick={() => setEditResponderTarget(null)}>
                <X size={15} />
              </button>
            </div>
            <form
              className="dash-panel-body card-stack"
              onSubmit={async (e) => {
                e.preventDefault()
                try {
                  const next = await disasterApi.updateResponder({
                    responderId: editResponderTarget.id,
                    ...(editResponderTarget.statusLabel !== 'On assignment'
                      ? { availability: editResponderTarget.availability }
                      : {}),
                    isActive: editResponderTarget.is_active,
                    base: editResponderTarget.base,
                    type: editResponderTarget.type,
                    phone: editResponderTarget.phone,
                  })
                  setOpsState(next)
                  setEditResponderTarget(null)
                } catch (error) {
                  showToast('error', error.message || 'Unable to update responder.')
                }
              }}
            >
              <label className="auth-label">Status</label>
              <select
                className="dash-select"
                value={
                  editResponderTarget.statusLabel === 'On assignment'
                    ? 'On assignment'
                    : editResponderTarget.availability
                }
                disabled={editResponderTarget.statusLabel === 'On assignment'}
                onChange={(e) =>
                  setEditResponderTarget((p) => ({ ...p, availability: e.target.value }))
                }
              >
                {editResponderTarget.statusLabel === 'On assignment' && (
                  <option value="On assignment">On assignment</option>
                )}
                <option value="Available">Available</option>
                <option value="Unavailable">Unavailable</option>
                <option value="Deactivated">Deactivated</option>
              </select>
              <label className="auth-label">Base</label>
              <input
                type="text"
                className="dash-input"
                value={editResponderTarget.base}
                onChange={(e) =>
                  setEditResponderTarget((p) => ({ ...p, base: e.target.value }))
                }
              />
              <button type="submit" className="dash-btn dash-btn--primary">
                Save Changes
              </button>
            </form>
          </div>
        </div>
      )}

      {notifyTarget && (
        <div className="dash-modal-backdrop" role="dialog" aria-modal="true">
          <div className="dash-modal" style={{ maxWidth: 460 }}>
            <div className="dash-panel-header">
              <h3 className="dash-panel-title">Notify {notifyTarget.responderName}</h3>
              <button type="button" className="dash-btn" onClick={() => setNotifyTarget(null)}>
                <X size={15} />
              </button>
            </div>
            <form
              className="dash-panel-body card-stack"
              onSubmit={async (e) => {
                e.preventDefault()
                const next = await disasterApi.sendNotification({
                  targetRole: 'responder',
                  userId: notifyTarget.responderId,
                  title: notifyTitle,
                  message: notifyMessage,
                  senderName: session.user.name,
                })
                setOpsState(next)
                setNotifyTarget(null)
                showToast('success', 'Notification sent.')
              }}
            >
              <input
                type="text"
                className="dash-input"
                value={notifyTitle}
                onChange={(e) => setNotifyTitle(e.target.value)}
                required
              />
              <textarea
                className="dash-textarea"
                placeholder="Enter dispatch message..."
                value={notifyMessage}
                onChange={(e) => setNotifyMessage(e.target.value)}
                required
              />
              <button type="submit" className="dash-btn dash-btn--blue">
                <Send size={14} />
                Send Notification
              </button>
            </form>
          </div>
        </div>
      )}

      {alertAction && (
        <div className="dash-modal-backdrop" role="dialog" aria-modal="true">
          <div className="dash-modal" style={{ maxWidth: 480 }}>
            <div className="dash-panel-header">
              <h3 className="dash-panel-title">
                {alertAction.action === 'attach'
                  ? 'Attach alert to incident'
                  : alertAction.action === 'discard'
                    ? 'Discard alert'
                    : 'Create incident from alert'}
              </h3>
              <button type="button" className="dash-btn" onClick={() => setAlertAction(null)}>
                <X size={15} />
              </button>
            </div>
            <form className="dash-panel-body card-stack" onSubmit={submitAlertAction}>
              {alertAction.action === 'attach' && (
                <select
                  className="dash-select"
                  value={alertActionDraft.incidentId}
                  onChange={(event) =>
                    setAlertActionDraft((draft) => ({
                      ...draft,
                      incidentId: event.target.value,
                    }))
                  }
                  required
                >
                  <option value="">Choose an active incident...</option>
                  {incidents
                    .filter((incident) => incident.status === 'open')
                    .map((incident) => (
                      <option key={incident.id} value={incident.id}>
                        {incident.title}
                      </option>
                    ))}
                </select>
              )}
              {alertAction.action === 'create_incident' && (
                <>
                  <select
                    className="dash-select"
                    value={alertActionDraft.disasterType}
                    onChange={(event) =>
                      setAlertActionDraft((draft) => ({
                        ...draft,
                        disasterType: event.target.value,
                      }))
                    }
                    required
                  >
                    {DEFAULT_DISASTER_TYPES.map((type) => (
                      <option key={type} value={type}>{type}</option>
                    ))}
                  </select>
                  <input
                    className="dash-input"
                    placeholder="Incident area"
                    value={alertActionDraft.area}
                    onChange={(event) =>
                      setAlertActionDraft((draft) => ({ ...draft, area: event.target.value }))
                    }
                    required
                  />
                  <div className="dash-two-col">
                    <input
                      type="number"
                      step="any"
                      min="-90"
                      max="90"
                      className="dash-input"
                      placeholder="Latitude"
                      value={alertActionDraft.lat}
                      onChange={(event) =>
                        setAlertActionDraft((draft) => ({ ...draft, lat: event.target.value }))
                      }
                      required
                    />
                    <input
                      type="number"
                      step="any"
                      min="-180"
                      max="180"
                      className="dash-input"
                      placeholder="Longitude"
                      value={alertActionDraft.lng}
                      onChange={(event) =>
                        setAlertActionDraft((draft) => ({ ...draft, lng: event.target.value }))
                      }
                      required
                    />
                  </div>
                </>
              )}
              {alertAction.action === 'discard' && (
                <textarea
                  className="dash-textarea"
                  placeholder="Reason for discarding this alert"
                  value={alertActionDraft.reason}
                  onChange={(event) =>
                    setAlertActionDraft((draft) => ({ ...draft, reason: event.target.value }))
                  }
                  required
                />
              )}
              <button type="submit" className="dash-btn dash-btn--primary">
                Continue
              </button>
            </form>
          </div>
        </div>
      )}
    </DashboardLayout>
  )
}
