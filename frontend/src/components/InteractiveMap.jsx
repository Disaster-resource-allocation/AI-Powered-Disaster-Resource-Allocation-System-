import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function getMarkerVisual(marker) {
  if (marker.type === 'centre') {
    return {
      bg: '#0f766e',
      border: '#99f6e4',
      label: marker.shortLabel || 'C',
      pulse: false,
    }
  }

  if (marker.type === 'responder') {
    const isBusy =
      String(marker.status || '').toLowerCase() === 'on mission' ||
      String(marker.status || '').toLowerCase() === 'busy'
    return {
      bg: isBusy ? '#1d4ed8' : '#0f172a',
      border: '#93c5fd',
      label: marker.shortLabel || 'R',
      pulse: false,
    }
  }

  const status = String(marker.status || '').toLowerCase()
  const urgency = String(marker.urgency || '').toLowerCase()

  if (status === 'completed') {
    return { bg: '#16a34a', border: '#bbf7d0', label: '✓', pulse: false }
  }
  if (status === 'rejected') {
    return { bg: '#64748b', border: '#cbd5e1', label: '×', pulse: false }
  }
  if (urgency === 'critical' || status === 'pending') {
    return { bg: '#dc2626', border: '#fecaca', label: '!', pulse: true }
  }
  return { bg: '#2563eb', border: '#bfdbfe', label: '★', pulse: false }
}

function validCoordinatePair(point) {
  return (
    Array.isArray(point) &&
    point.length === 2 &&
    point.every((coordinate) => typeof coordinate === 'number' && Number.isFinite(coordinate))
  )
}

/**
 * Reusable interactive Leaflet map for displaying emergency locations,
 * field responders, and active dispatch routes.
 */
export default function InteractiveMap({
  markers = [],
  routes = [],
  height = 380,
  center = [13.068, 80.258],
  zoom = 12,
  onMarkerClick,
  showLegend = true,
}) {
  const containerRef = useRef(null)
  const mapRef = useRef(null)
  const layerGroupRef = useRef(null)
  const clickHandlerRef = useRef(onMarkerClick)

  useEffect(() => {
    clickHandlerRef.current = onMarkerClick
  }, [onMarkerClick])

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const map = L.map(containerRef.current, {
      center,
      zoom,
      zoomControl: true,
      scrollWheelZoom: true,
    })

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map)

    layerGroupRef.current = L.layerGroup().addTo(map)
    mapRef.current = map

    return () => {
      map.remove()
      mapRef.current = null
      layerGroupRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const map = mapRef.current
    const layerGroup = layerGroupRef.current
    if (!map || !layerGroup) return

    layerGroup.clearLayers()

    const boundsPoints = []

    routes.forEach((route) => {
      if (!validCoordinatePair(route?.from) || !validCoordinatePair(route?.to)) return
      const line = L.polyline([route.from, route.to], {
        color: route.color || '#2563eb',
        weight: 3.5,
        opacity: 0.85,
        dashArray: route.dashed === false ? undefined : '7 7',
      })
      if (route.label) {
        line.bindTooltip(route.label, { sticky: true })
      }
      line.addTo(layerGroup)
      boundsPoints.push(route.from, route.to)
    })

    markers.forEach((marker) => {
      if (
        typeof marker.lat !== 'number' ||
        !Number.isFinite(marker.lat) ||
        typeof marker.lng !== 'number' ||
        !Number.isFinite(marker.lng)
      ) return
      const visual = getMarkerVisual(marker)
      const selectedRing = marker.isSelected
        ? 'box-shadow: 0 0 0 5px rgba(37, 99, 235, 0.35), 0 4px 12px rgba(15,23,42,0.35); transform: scale(1.12);'
        : 'box-shadow: 0 3px 10px rgba(15, 23, 42, 0.3);'

      const icon = L.divIcon({
        className: 'ops-map-div-icon',
        html: `
          <div class="ops-map-pin ${visual.pulse ? 'ops-map-pin--pulse' : ''}"
               style="background:${visual.bg}; border:2.5px solid ${visual.border}; ${selectedRing}">
            <span>${escapeHtml(visual.label)}</span>
          </div>
        `,
        iconSize: [30, 30],
        iconAnchor: [15, 15],
        popupAnchor: [0, -14],
      })

      const leafletMarker = L.marker([marker.lat, marker.lng], { icon })
      const popupHtml = `
        <div style="min-width:190px;font-family:Inter,sans-serif;line-height:1.4;">
          <div style="font-weight:700;color:#0f172a;font-size:13px;margin-bottom:3px;">
            ${escapeHtml(marker.title)}
          </div>
          ${
            marker.subtitle
              ? `<div style="font-size:12px;color:#475569;margin-bottom:4px;">${escapeHtml(marker.subtitle)}</div>`
              : ''
          }
          <div style="font-size:11px;color:#64748b;">
            GPS: ${marker.lat.toFixed(4)}, ${marker.lng.toFixed(4)}
          </div>
          ${
            marker.meta
              ? `<div style="font-size:11px;font-weight:600;color:#1e40af;margin-top:4px;">${escapeHtml(marker.meta)}</div>`
              : ''
          }
        </div>
      `
      leafletMarker.bindPopup(popupHtml)
      leafletMarker.on('click', () => {
        if (clickHandlerRef.current) {
          clickHandlerRef.current(marker)
        }
      })
      leafletMarker.addTo(layerGroup)
      boundsPoints.push([marker.lat, marker.lng])
    })

    if (boundsPoints.length === 1) {
      map.setView(boundsPoints[0], Math.max(zoom, 13))
    } else if (boundsPoints.length > 1) {
      const bounds = L.latLngBounds(boundsPoints)
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 14 })
    }
  }, [markers, routes, zoom])

  return (
    <div className="ops-map-wrapper" style={{ height }}>
      <div ref={containerRef} className="ops-map-canvas" />
      {showLegend && (
        <div className="ops-map-legend" aria-label="Map Legend">
          <span className="ops-legend-item">
            <span className="ops-legend-dot ops-legend-dot--red" />
            Critical / Pending
          </span>
          <span className="ops-legend-item">
            <span className="ops-legend-dot ops-legend-dot--blue" />
            Approved / Active
          </span>
          <span className="ops-legend-item">
            <span className="ops-legend-dot ops-legend-dot--green" />
            Completed
          </span>
          <span className="ops-legend-item">
            <span className="ops-legend-dot ops-legend-dot--navy" />
            Responder Unit
          </span>
        </div>
      )}
    </div>
  )
}
