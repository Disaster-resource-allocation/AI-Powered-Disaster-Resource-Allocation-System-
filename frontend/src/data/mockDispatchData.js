/**
 * Mock operational data for ReliefNet:
 * - Backend-simulated nearest-responder candidate rankings
 * - Relief centres & item-level inventory (with low-stock detection)
 * - SACHET Alerts & Incidents (with public visibility & editable needs)
 * - Resource allocations with shortage tracking
 * - Responder dispatch attempts & audit history logs
 */

export function getSimulatedBackendNearestResponders(requestId, responders) {
  const backendPresetMetrics = {
    101: {
      2: { distanceKm: 4.0, etaMinutes: 9 },
      3: { distanceKm: 6.0, etaMinutes: 12 },
      4: { distanceKm: 12.4, etaMinutes: 21 },
      5: { distanceKm: 28.5, etaMinutes: 42 },
    },
    102: {
      5: { distanceKm: 2.1, etaMinutes: 6 },
      4: { distanceKm: 14.2, etaMinutes: 24 },
      3: { distanceKm: 21.0, etaMinutes: 34 },
      2: { distanceKm: 29.4, etaMinutes: 46 },
    },
    103: {
      4: { distanceKm: 1.8, etaMinutes: 5 },
      3: { distanceKm: 6.5, etaMinutes: 13 },
      2: { distanceKm: 13.2, etaMinutes: 22 },
      5: { distanceKm: 24.0, etaMinutes: 38 },
    },
    104: {
      2: { distanceKm: 3.1, etaMinutes: 7 },
      3: { distanceKm: 6.0, etaMinutes: 12 },
      4: { distanceKm: 11.5, etaMinutes: 19 },
      5: { distanceKm: 27.8, etaMinutes: 41 },
    },
  }

  const preset = backendPresetMetrics[Number(requestId)] || {
    2: { distanceKm: 4.0, etaMinutes: 9 },
    3: { distanceKm: 6.0, etaMinutes: 12 },
    4: { distanceKm: 8.5, etaMinutes: 16 },
    5: { distanceKm: 11.2, etaMinutes: 22 },
  }

  return responders
    .filter((r) => r.availability !== 'Deactivated')
    .map((resp) => {
      const metrics = preset[resp.id] || {
        distanceKm: resp.distanceKm ?? 5.0,
        etaMinutes: resp.etaMinutes ?? 15,
      }
      return {
        responderId: resp.id,
        responderCode: resp.responderCode,
        name: resp.name,
        teamName: resp.teamName,
        type: resp.type,
        base: resp.base,
        specialty: resp.specialty,
        vehicle: resp.vehicle,
        phone: resp.phone,
        availability: resp.availability,
        lat: resp.lat,
        lng: resp.lng,
        distanceKm: metrics.distanceKm,
        etaMinutes: metrics.etaMinutes,
      }
    })
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .map((item, idx) => ({
      ...item,
      rank: idx + 1,
    }))
}

export function createInitialDispatchData() {
  const now = Date.now()
  const iso = (offsetMinutes) => new Date(now - offsetMinutes * 60_000).toISOString()

  const dispatchAssignments = [
    {
      id: 701,
      requestId: 104,
      incidentId: 1,
      centreId: 1,
      centreName: 'Udupi Relief Centre',
      pickupSummary: '120 food packets, 360 L water from Udupi Relief Centre',
      deliverTo: 'Govt. School Shelter, Kundapura',
      responderId: 3,
      responderCode: 'RESP-002',
      responderName: 'Meena S.',
      teamName: 'MedEvac Rapid Team',
      distanceKm: 6.0,
      etaMinutes: 12,
      rank: 2,
      responseStatus: 'Accepted',
      missionStatus: 'In Progress',
      notes: 'Ambulance convoy cleared Brahmavar checkpost, ETA 12 mins.',
      sentAt: iso(135),
      respondedAt: iso(132),
      updatedAt: iso(12),
    },
    {
      id: 702,
      requestId: 105,
      incidentId: 4,
      centreId: 1,
      centreName: 'Udupi Relief Centre',
      pickupSummary: '40 food packets, 100 L water from Udupi Relief Centre',
      deliverTo: 'Malpe Harbour Ward 2 Shelter',
      responderId: 2,
      responderCode: 'RESP-001',
      responderName: 'Ravi K.',
      teamName: 'Alpha Rescue Unit',
      distanceKm: 4.5,
      etaMinutes: 11,
      rank: 1,
      responseStatus: 'Accepted',
      missionStatus: 'Completed',
      notes: 'All 15 coastal residents safely relocated and supplied.',
      sentAt: iso(230),
      respondedAt: iso(228),
      updatedAt: iso(95),
    },
    {
      id: 703,
      requestId: 103,
      incidentId: 3,
      centreId: 3,
      centreName: 'Brahmavar Fire Station',
      pickupSummary: '60 food packets, 180 L water from Brahmavar Fire Station',
      deliverTo: 'Brahmavar East Community Hall',
      responderId: 3,
      responderCode: 'RESP-002',
      responderName: 'Meena S.',
      teamName: 'MedEvac Rapid Team',
      distanceKm: 6.5,
      etaMinutes: 13,
      rank: 2,
      responseStatus: 'Declined',
      missionStatus: 'Declined',
      notes: 'Unit engaged on Kundapura Flood medical dispatch (#104).',
      sentAt: iso(70),
      respondedAt: iso(68),
      updatedAt: iso(68),
    },
    {
      id: 704,
      requestId: 103,
      incidentId: 3,
      centreId: 3,
      centreName: 'Brahmavar Fire Station',
      pickupSummary: '60 food packets, 180 L water from Brahmavar Fire Station',
      deliverTo: 'Brahmavar East Community Hall',
      responderId: 2,
      responderCode: 'RESP-001',
      responderName: 'Ravi K.',
      teamName: 'Alpha Rescue Unit',
      distanceKm: 4.0,
      etaMinutes: 9,
      rank: 1,
      responseStatus: 'Pending',
      missionStatus: 'Pending',
      notes: 'Pick up 60 food packets and 180 L water from Brahmavar Fire Station. Deliver to Brahmavar shelter.',
      sentAt: iso(15),
      respondedAt: null,
      updatedAt: iso(15),
    },
  ]

  const centres = [
    {
      id: 1,
      name: 'Udupi Relief Centre',
      locationLabel: 'Udupi city',
      distanceLabel: '12 km',
      lat: 13.3409,
      lng: 74.7421,
      items: [
        { id: 11, name: 'Food packets', category: 'Critical supplies', total: 500, available: 200, lowThreshold: 220 },
        { id: 12, name: 'Drinking water (L)', category: 'Critical supplies', total: 2000, available: 1640, lowThreshold: 500 },
        { id: 13, name: 'Rescue boat', category: 'Equipment', total: 2, available: 0, lowThreshold: 1 },
      ],
    },
    {
      id: 2,
      name: 'Kundapura Hospital',
      locationLabel: 'Kundapura',
      distanceLabel: '3 km',
      lat: 13.6288,
      lng: 74.6915,
      items: [
        { id: 21, name: 'Medical kits', category: 'Medical', total: 40, available: 6, lowThreshold: 10 },
        { id: 22, name: 'Trauma stretchers', category: 'Equipment', total: 15, available: 12, lowThreshold: 4 },
      ],
    },
    {
      id: 3,
      name: 'Brahmavar Fire Station',
      locationLabel: 'Brahmavar',
      distanceLabel: '15 km',
      lat: 13.4352,
      lng: 74.7491,
      items: [
        { id: 31, name: 'Rescue team', category: 'Personnel', total: 4, available: 3, lowThreshold: 1 },
        { id: 32, name: 'Food packets', category: 'Critical supplies', total: 300, available: 210, lowThreshold: 80 },
        { id: 33, name: 'Drinking water (L)', category: 'Critical supplies', total: 1200, available: 900, lowThreshold: 300 },
      ],
    },
  ]

  const alerts = [
    {
      id: 12,
      title: 'Heavy rainfall warning – Udupi',
      description:
        'Very heavy rainfall expected over Udupi district in the next 24 hours. Low-lying areas near rivers may flood.',
      location: 'Udupi & Kundapura Basin',
      severity: 'Severe',
      source: 'SACHET',
      status: 'pending',
      linkedIncidentId: null,
      publishedAt: iso(30),
    },
    {
      id: 13,
      title: 'Flood alert – Kundapura taluk',
      description:
        'Water level rising near Halady river bridge; local advisories issued for riverbank wards.',
      location: 'Kundapura taluk',
      severity: 'Possible duplicate',
      source: 'SACHET',
      status: 'pending',
      linkedIncidentId: 1,
      publishedAt: iso(55),
    },
    {
      id: 14,
      title: 'Landslide risk – Agumbe ghat',
      description:
        'Saturated soil along hairpin curves; light vehicles advised caution.',
      location: 'Agumbe ghat',
      severity: 'Moderate',
      source: 'IMD Feed',
      status: 'pending',
      linkedIncidentId: 2,
      publishedAt: iso(110),
    },
    {
      id: 15,
      title: 'Strong winds – coastal Udupi',
      description: 'Wind gusts up to 55 km/h along Malpe shoreline.',
      location: 'Coastal Udupi',
      severity: 'Minor',
      source: 'Coastal Met',
      status: 'verified',
      linkedIncidentId: 4,
      publishedAt: iso(185),
    },
  ]

  const incidents = [
    {
      id: 1,
      title: 'Flood – Kundapura',
      disasterType: 'Flood',
      location: 'Kundapura town',
      lat: 13.6316,
      lng: 74.6897,
      urgency: 'Critical',
      verified: true,
      showOnPublic: true,
      peopleAffected: 120,
      injuries: 9,
      trapped: 6,
      immediateDanger: true,
      status: 'open', // open | resolved
      allocationStatus: 'Not allocated', // Not allocated | Awaiting approval | In progress | Completed
      estimatedNeeds: {
        foodPackets: 120,
        drinkingWaterL: 360,
        medicalKits: 9,
        rescueTeams: 1,
      },
      nearbyCentres: [
        { name: 'Govt. School Shelter', area: 'Main Road, Kundapura', distance: '1.2 km' },
        { name: 'Udupi Relief Centre', area: 'Udupi city', distance: '12 km' },
      ],
      createdAt: iso(20),
    },
    {
      id: 2,
      title: 'Landslide – Agumbe',
      disasterType: 'Landslide',
      location: 'Agumbe ghat',
      lat: 13.5087,
      lng: 75.0956,
      urgency: 'Critical',
      verified: true,
      showOnPublic: true,
      peopleAffected: 40,
      injuries: 3,
      trapped: 2,
      immediateDanger: true,
      status: 'open',
      allocationStatus: 'Awaiting approval',
      estimatedNeeds: {
        foodPackets: 40,
        drinkingWaterL: 120,
        medicalKits: 6,
        rescueTeams: 1,
      },
      nearbyCentres: [
        { name: 'Agumbe Forest Staging', area: 'Agumbe town', distance: '2.4 km' },
      ],
      createdAt: iso(60),
    },
    {
      id: 3,
      title: 'Heavy rain – Brahmavar',
      disasterType: 'Flood',
      location: 'Brahmavar East',
      lat: 13.4314,
      lng: 74.7458,
      urgency: 'High',
      verified: true,
      showOnPublic: true,
      peopleAffected: 60,
      injuries: 2,
      trapped: 0,
      immediateDanger: false,
      status: 'open',
      allocationStatus: 'In progress',
      estimatedNeeds: {
        foodPackets: 60,
        drinkingWaterL: 180,
        medicalKits: 4,
        rescueTeams: 1,
      },
      nearbyCentres: [
        { name: 'Brahmavar Fire Station', area: 'Brahmavar', distance: '1.5 km' },
      ],
      createdAt: iso(120),
    },
    {
      id: 4,
      title: 'Strong winds – Malpe',
      disasterType: 'Cyclone',
      location: 'Malpe Harbour',
      lat: 13.3526,
      lng: 74.7031,
      urgency: 'Medium',
      verified: true,
      showOnPublic: false,
      peopleAffected: 15,
      injuries: 1,
      trapped: 0,
      immediateDanger: false,
      status: 'resolved',
      allocationStatus: 'Completed',
      estimatedNeeds: {
        foodPackets: 20,
        drinkingWaterL: 60,
        medicalKits: 2,
        rescueTeams: 1,
      },
      nearbyCentres: [
        { name: 'Udupi Relief Centre', area: 'Udupi city', distance: '6.2 km' },
      ],
      createdAt: iso(260),
    },
  ]

  const resourceAllocations = [
    {
      id: 501,
      incidentId: 1,
      incidentTitle: 'Flood – Kundapura',
      urgency: 'Critical',
      peopleAffected: 120,
      status: 'Proposed', // Proposed | Approved | Discarded
      lines: [
        { item: 'Food packets', needed: 120, centreId: 1, centreName: 'Udupi Relief Centre', distance: '12 km', allocated: 120, shortage: 0 },
        { item: 'Drinking water (L)', needed: 360, centreId: 1, centreName: 'Udupi Relief Centre', distance: '12 km', allocated: 360, shortage: 0 },
        { item: 'Medical kits', needed: 9, centreId: 2, centreName: 'Kundapura Hospital', distance: '3 km', allocated: 6, shortage: 3 },
        { item: 'Rescue team', needed: 1, centreId: 3, centreName: 'Brahmavar Fire Station', distance: '15 km', allocated: 1, shortage: 0 },
      ],
      selectedResponderIds: [2, 3],
      createdAt: iso(16),
    },
  ]

  const notifications = [
    {
      id: 901,
      targetRole: 'coordinator',
      userId: 1,
      requestId: 101,
      senderName: 'Victim Emergency Intake',
      type: 'new_request',
      title: 'New Critical Flood Request (REQ-1042)',
      message:
        'Ravi Kumar reported 12 people affected and 3 trapped at Kundapura town.',
      isRead: false,
      createdAt: iso(20),
    },
    {
      id: 902,
      targetRole: 'coordinator',
      userId: 1,
      requestId: 103,
      senderName: 'Meena S. (RESP-002)',
      type: 'responder_update',
      title: 'Assignment Declined & Reassigned (REQ-1037)',
      message:
        'RESP-002 declined Request #103 (on Flood – Kundapura). Reassigned to nearest unit Ravi K. (RESP-001).',
      isRead: false,
      createdAt: iso(15),
    },
    {
      id: 903,
      targetRole: 'coordinator',
      userId: 1,
      requestId: 104,
      senderName: 'Meena S. (RESP-002)',
      type: 'responder_update',
      title: 'Responder En Route — Flood Kundapura',
      message:
        'MedEvac Rapid Team (RESP-002) is En Route to Kundapura Market Bridge (ETA 12 min).',
      isRead: true,
      createdAt: iso(12),
    },
    {
      id: 904,
      targetRole: 'responder',
      userId: 2,
      requestId: 103,
      assignmentId: 704,
      senderName: 'Command Coordinator',
      type: 'assignment',
      title: 'New Assignment: Heavy rain – Brahmavar (REQ-1037)',
      message:
        'Pick up 60 food packets and 180 L water from Brahmavar Fire Station. Deliver to Brahmavar shelter.',
      isRead: false,
      createdAt: iso(15),
    },
    {
      id: 905,
      targetRole: 'responder',
      userId: 3,
      requestId: 104,
      assignmentId: 701,
      senderName: 'Command Coordinator',
      type: 'assignment',
      title: 'Active Dispatch — Flood Kundapura (REQ-1034)',
      message:
        'Pick up 120 food packets, 360 L water from Udupi Relief Centre. Deliver to Govt. School Shelter, Kundapura.',
      isRead: true,
      createdAt: iso(135),
    },
  ]

  const logs = [
    {
      id: 1,
      entityType: 'request',
      entityId: 101,
      who: 'Asha',
      action: 'Urgency overridden High → Critical',
      item: 'REQ-1042',
      note: '3 people trapped',
      timestamp: iso(15),
    },
    {
      id: 2,
      entityType: 'allocation',
      entityId: 501,
      who: 'Asha',
      action: 'Allocation drafted for incident',
      item: 'Incident #1',
      note: 'Shortage: 3 medical kits flagged',
      timestamp: iso(16),
    },
    {
      id: 3,
      entityType: 'assignment',
      entityId: 702,
      who: 'Ravi K.',
      action: 'Task completed',
      item: 'Assignment #702',
      note: 'All 15 coastal residents evacuated',
      timestamp: iso(95),
    },
    {
      id: 4,
      entityType: 'alert',
      entityId: 13,
      who: 'System',
      action: 'Alert flagged as possible duplicate',
      item: 'Alert #13',
      note: 'Similar to Flood – Kundapura',
      timestamp: iso(55),
    },
  ]

  return {
    dispatchAssignments,
    centres,
    alerts,
    incidents,
    resourceAllocations,
    notifications,
    logs,
    nextIds: {
      request: 107,
      assignment: 705,
      allocation: 502,
      notification: 906,
      incident: 5,
      centre: 4,
      item: 40,
      responder: 6,
      log: 5,
    },
  }
}
