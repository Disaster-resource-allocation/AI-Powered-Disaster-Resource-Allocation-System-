
import { useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  Ambulance,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Droplets,
  Eye,
  EyeOff,
  Flame,
  HeartPulse,
  HelpCircle,
  Home,
  Inbox,
  LifeBuoy,
  Loader2,
  MapPin,
  Pill,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Stethoscope,
  Truck,
  Users,
  Utensils,
  X,
} from 'lucide-react'
import {
  fetchFormOptions,
  submitEmergencyRequest,
} from './services/disasterApi.js'
import './App.css'

const HELP_ICONS = {
  rescue: LifeBuoy,
  medical: Stethoscope,
  food: Utensils,
  water: Droplets,
  shelter: Home,
  medicines: Pill,
  transport: Truck,
  other: HelpCircle,
}

const PHOTON_API_URL = 'https://photon.komoot.io/api/'
const AUTOCOMPLETE_DEBOUNCE_MS = 300

const INITIAL_FORM_STATE = {
  contactName: '',
  contactPhone: '',
  emergencyType: '',
  location: '',
  otherAssistance: '',
  peopleAffected: '',
  injuredPeople: '0',
  immediateDanger: '',
  medicalResponseRequired: '',
  trappedPeople: '0',
  helpNeeded: [],
}

const PEOPLE_COUNT_FIELDS = [
  { key: 'peopleAffected', label: 'number of people affected' },
  { key: 'injuredPeople', label: 'number of injured people' },
  { key: 'trappedPeople', label: 'number of trapped people' },
]

function parseWholeNumber(raw) {
  if (raw === '' || raw === null || raw === undefined) return null
  const normalized = String(raw).trim()
  if (!/^\d+$/.test(normalized)) return NaN
  const parsed = Number(normalized)
  if (!Number.isSafeInteger(parsed) || parsed < 0) return NaN
  return parsed
}

function getPeopleCountErrors(values, { requireAll = false, badInputField = null } = {}) {
  const countErrors = {}
  const parsedValues = {}

  for (const { key, label } of PEOPLE_COUNT_FIELDS) {
    if (badInputField === key) {
      countErrors[key] = 'Please enter a valid non-negative whole number (0 or greater).'
      continue
    }

    const parsed = parseWholeNumber(values[key])
    parsedValues[key] = parsed

    if (parsed === null) {
      if (requireAll) {
        countErrors[key] = `Please enter the ${label}.`
      }
    } else if (Number.isNaN(parsed)) {
      countErrors[key] = 'Please enter a valid non-negative whole number (0 or greater).'
    }
  }

  const affected = parsedValues.peopleAffected
  if (typeof affected === 'number' && !Number.isNaN(affected)) {
    const injured = parsedValues.injuredPeople
    if (typeof injured === 'number' && !Number.isNaN(injured) && injured > affected) {
      countErrors.injuredPeople = `Number of injured people cannot exceed the number of people affected (${affected}).`
    }

    const trapped = parsedValues.trappedPeople
    if (typeof trapped === 'number' && !Number.isNaN(trapped) && trapped > affected) {
      countErrors.trappedPeople = `Number of trapped people cannot exceed the number of people affected (${affected}).`
    }
  }

  return countErrors
}

function validateForm(values) {
  const errors = {}

  if (!values.contactName.trim()) {
    errors.contactName = 'Please enter your name.'
  }

  const phoneDigits = values.contactPhone.replace(/[\s\-()]/g, '').replace(/^\+/, '')
  if (!/^\d{10,15}$/.test(phoneDigits)) {
    errors.contactPhone = 'Please enter a phone number with 10 to 15 digits.'
  }

  if (!values.emergencyType) {
    errors.emergencyType = 'Please select an emergency type.'
  }

  if (!values.location.trim()) {
    errors.location = 'Please enter the emergency location.'
  }

  Object.assign(errors, getPeopleCountErrors(values, { requireAll: true }))

  if (values.immediateDanger !== 'Yes' && values.immediateDanger !== 'No') {
    errors.immediateDanger = 'Please indicate whether there is immediate danger.'
  }

  if (
    values.medicalResponseRequired !== 'Yes' &&
    values.medicalResponseRequired !== 'No'
  ) {
    errors.medicalResponseRequired =
      'Please indicate whether immediate medical response is required.'
  }

  if (!Array.isArray(values.helpNeeded) || values.helpNeeded.length === 0) {
    errors.helpNeeded = 'Please select at least one type of help needed.'
  }

  if (values.helpNeeded.includes('Other') && !values.otherAssistance.trim()) {
    errors.otherAssistance = 'Please describe the other assistance needed.'
  }

  return errors
}

function formatPhotonSuggestion(feature, index) {
  const props = feature?.properties || {}
  const streetLine = [props.housenumber, props.street].filter(Boolean).join(' ').trim()
  const area = props.district || props.locality || props.suburb || ''
  const nameLower = typeof props.name === 'string' ? props.name.trim().toLowerCase() : ''
  const countyLower =
    typeof props.county === 'string' ? props.county.trim().toLowerCase() : ''
  const useCountyFallback =
    props.county &&
    props.type !== 'city' &&
    (!nameLower || !countyLower.startsWith(`${nameLower} `))
  const city =
    props.city ||
    props.town ||
    props.village ||
    (useCountyFallback ? props.county : '') ||
    ''
  const rawParts = [props.name, streetLine, area, city, props.state, props.country]

  const uniqueParts = []
  const seenParts = new Set()
  for (const part of rawParts) {
    if (!part || typeof part !== 'string') continue
    const cleaned = part.trim()
    if (!cleaned) continue
    const key = cleaned.toLowerCase()
    if (!seenParts.has(key)) {
      seenParts.add(key)
      uniqueParts.push(cleaned)
    }
  }

  if (uniqueParts.length === 0) return null

  const fullAddress = uniqueParts.join(', ')
  const [primaryText, ...restParts] = uniqueParts

  return {
    id: `${props.osm_type || 'osm'}-${props.osm_id || index}-${fullAddress}`,
    fullAddress,
    primaryText,
    secondaryText: restParts.join(', '),
    coordinates: Array.isArray(feature?.geometry?.coordinates)
      ? feature.geometry.coordinates
      : null,
  }
}

function renderHighlightedText(text, query) {
  const trimmed = query.trim()
  if (!trimmed) return text

  const tokens = Array.from(
    new Set(
      trimmed
        .split(/[\s,]+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 2)
    )
  ).sort((a, b) => b.length - a.length)

  if (tokens.length === 0) return text

  const escaped = tokens.map((token) =>
    token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  )
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi')
  const parts = text.split(regex)

  return parts.map((part, idx) => {
    const isMatch = tokens.some((t) => t.toLowerCase() === part.toLowerCase())
    return isMatch ? (
      <mark key={`${part}-${idx}`} className="autocomplete-highlight">
        {part}
      </mark>
    ) : (
      <span key={`${part}-${idx}`}>{part}</span>
    )
  })
}

function formatSubmissionTimestamp(date) {
  const submittedDate = new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date)

  const submittedTime = new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZoneName: 'short',
  }).format(date)

  return {
    submittedDate,
    submittedTime,
    submittedAtIso: date.toISOString(),
  }
}

export default function App() {
  const [formData, setFormData] = useState(INITIAL_FORM_STATE)
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [formOptions, setFormOptions] = useState({ disaster_types: [], assistance: [] })
  const [formOptionsError, setFormOptionsError] = useState('')
  const [selectedCoordinates, setSelectedCoordinates] = useState(null)
  const [errors, setErrors] = useState({})
  const [submissionError, setSubmissionError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submittedReport, setSubmittedReport] = useState(null)
  const [showNotification, setShowNotification] = useState(false)
  const [savedLocally, setSavedLocally] = useState(false)
  const [coordinatorTracking, setCoordinatorTracking] = useState({
    received: false,
    viewed: false,
  })

  // Live location autocomplete state (OpenStreetMap Photon)
  const [locationSuggestions, setLocationSuggestions] = useState([])
  const [isLoadingLocations, setIsLoadingLocations] = useState(false)
  const [isLocationDropdownOpen, setIsLocationDropdownOpen] = useState(false)
  const [hasSearchedLocation, setHasSearchedLocation] = useState(false)
  const [locationFetchError, setLocationFetchError] = useState('')
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(-1)

  const locationContainerRef = useRef(null)
  const suppressLocationFetchRef = useRef(false)

  useEffect(() => {
    let active = true
    fetchFormOptions()
      .then((options) => {
        if (active) {
          setFormOptions(options)
          setFormOptionsError('')
        }
      })
      .catch((error) => {
        if (active) setFormOptionsError(error.message || 'Unable to load request options.')
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (
        locationContainerRef.current &&
        !locationContainerRef.current.contains(event.target)
      ) {
        setIsLocationDropdownOpen(false)
        setActiveSuggestionIndex(-1)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  useEffect(() => {
    if (suppressLocationFetchRef.current) {
      return
    }

    const query = formData.location.trim()
    if (query.length < 2) {
      return
    }

    const controller = new AbortController()
    const debounceTimer = window.setTimeout(async () => {
      setIsLoadingLocations(true)
      setIsLocationDropdownOpen(true)
      setLocationFetchError('')

      try {
        const url = `${PHOTON_API_URL}?q=${encodeURIComponent(query)}&limit=8&lang=en`
        const response = await fetch(url, { signal: controller.signal })
        if (!response.ok) {
          throw new Error(`Geocoding service error (${response.status})`)
        }

        const data = await response.json()
        const features = Array.isArray(data?.features) ? data.features : []

        const uniqueSuggestions = []
        const seenLabels = new Set()
        for (let i = 0; i < features.length; i += 1) {
          const formatted = formatPhotonSuggestion(features[i], i)
          if (!formatted) continue
          const dedupeKey = formatted.fullAddress.toLowerCase()
          if (!seenLabels.has(dedupeKey)) {
            seenLabels.add(dedupeKey)
            uniqueSuggestions.push(formatted)
          }
        }

        setLocationSuggestions(uniqueSuggestions)
        setHasSearchedLocation(true)
        setActiveSuggestionIndex(-1)
      } catch (err) {
        if (err.name === 'AbortError') return
        setLocationSuggestions([])
        setHasSearchedLocation(true)
        setLocationFetchError(
          'Unable to fetch address suggestions right now. You can continue typing manually.'
        )
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingLocations(false)
        }
      }
    }, AUTOCOMPLETE_DEBOUNCE_MS)

    return () => {
      window.clearTimeout(debounceTimer)
      controller.abort()
    }
  }, [formData.location])

  const clearFieldError = (field) => {
    setErrors((prev) => {
      if (!prev[field]) return prev
      const next = { ...prev }
      delete next[field]
      return next
    })
  }

  const handleTextOrSelectChange = (field) => (event) => {
    const { value } = event.target
    setFormData((prev) => ({ ...prev, [field]: value }))
    clearFieldError(field)
  }

  const resetLocationAutocomplete = () => {
    setLocationSuggestions([])
    setIsLoadingLocations(false)
    setIsLocationDropdownOpen(false)
    setHasSearchedLocation(false)
    setLocationFetchError('')
    setActiveSuggestionIndex(-1)
  }

  const handleLocationChange = (event) => {
    const { value } = event.target
    suppressLocationFetchRef.current = false
    setSelectedCoordinates(null)
    setFormData((prev) => ({ ...prev, location: value }))
    if (value.trim().length < 2) {
      resetLocationAutocomplete()
    }
    clearFieldError('location')
  }

  const handleSelectLocationSuggestion = (suggestion) => {
    suppressLocationFetchRef.current = true
    const [lng, lat] = suggestion.coordinates || []
    setSelectedCoordinates(
      Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))
        ? { lat: Number(lat), lng: Number(lng) }
        : null
    )
    setFormData((prev) => ({ ...prev, location: suggestion.fullAddress }))
    setIsLocationDropdownOpen(false)
    setActiveSuggestionIndex(-1)
    setLocationFetchError('')
    clearFieldError('location')
  }

  const handleLocationKeyDown = (event) => {
    if (!isLocationDropdownOpen) {
      if (event.key === 'ArrowDown' && locationSuggestions.length > 0) {
        event.preventDefault()
        setIsLocationDropdownOpen(true)
        setActiveSuggestionIndex(0)
      }
      return
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (locationSuggestions.length === 0) return
      setActiveSuggestionIndex((prev) => (prev + 1) % locationSuggestions.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (locationSuggestions.length === 0) return
      setActiveSuggestionIndex((prev) =>
        prev <= 0 ? locationSuggestions.length - 1 : prev - 1
      )
    } else if (event.key === 'Enter') {
      if (
        activeSuggestionIndex >= 0 &&
        locationSuggestions[activeSuggestionIndex]
      ) {
        event.preventDefault()
        handleSelectLocationSuggestion(locationSuggestions[activeSuggestionIndex])
      }
    } else if (event.key === 'Escape') {
      event.preventDefault()
      setIsLocationDropdownOpen(false)
      setActiveSuggestionIndex(-1)
    } else if (event.key === 'Tab') {
      setIsLocationDropdownOpen(false)
      setActiveSuggestionIndex(-1)
    }
  }

  const handleNumberChange = (field) => (event) => {
    const { value, validity } = event.target
    const isBadInput = Boolean(validity?.badInput)
    const sanitized = value === '' ? '' : value.replace(/[^0-9]/g, '')

    const nextFormData = {
      ...formData,
      [field]: sanitized,
    }
    setFormData(nextFormData)

    const countErrors = getPeopleCountErrors(nextFormData, {
      requireAll: false,
      badInputField: isBadInput ? field : null,
    })

    setErrors((prev) => {
      const next = { ...prev }
      for (const { key } of PEOPLE_COUNT_FIELDS) {
        delete next[key]
      }
      return { ...next, ...countErrors }
    })
  }

  const handleNumberKeyDown = (event) => {
    if (['-', '+', 'e', 'E', '.', ','].includes(event.key)) {
      event.preventDefault()
    }
  }

  const handleDangerChange = (value) => {
    setFormData((prev) => ({ ...prev, immediateDanger: value }))
    clearFieldError('immediateDanger')
  }

  const handleMedicalResponseChange = (value) => {
    const medicalOption = formOptions.assistance.find((item) => item.code === 'medical')
    setFormData((prev) => ({
      ...prev,
      medicalResponseRequired: value,
      helpNeeded: value === 'Yes' && medicalOption && !prev.helpNeeded.includes(medicalOption.label)
        ? [...prev.helpNeeded, medicalOption.label]
        : prev.helpNeeded,
    }))
    clearFieldError('medicalResponseRequired')
  }

  const handleHelpToggle = (option) => {
    setFormData((prev) => {
      const exists = prev.helpNeeded.includes(option)
      const helpNeeded = exists
        ? prev.helpNeeded.filter((item) => item !== option)
        : [...prev.helpNeeded, option]
      return { ...prev, helpNeeded }
    })
    clearFieldError('helpNeeded')
  }

  const handleClearForm = () => {
    suppressLocationFetchRef.current = false
    setFormData(INITIAL_FORM_STATE)
    setSelectedCoordinates(null)
    setErrors({})
    setSubmissionError('')
    resetLocationAutocomplete()
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    const validationErrors = validateForm(formData)

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors)
      return
    }

    setSubmissionError('')
    setIsSubmitting(true)
    try {
      const assistance = formData.helpNeeded.map((label) =>
        formOptions.assistance.find((item) => item.label === label)?.code || label
      )
      const response = await submitEmergencyRequest({
        contact_name: formData.contactName.trim(),
        contact_phone: formData.contactPhone.trim(),
        disaster_type: formData.emergencyType,
        address: formData.location.trim(),
        ...(selectedCoordinates || {}),
        people_affected: Number(formData.peopleAffected),
        injured: Number(formData.injuredPeople),
        trapped: Number(formData.trappedPeople),
        immediate_danger: formData.immediateDanger === 'Yes',
        urgent_medical_need: formData.medicalResponseRequired === 'Yes',
        assistance,
        other_assistance: formData.otherAssistance.trim(),
      })
      const submittedAtMoment = new Date()
      const { submittedDate, submittedTime, submittedAtIso } =
        formatSubmissionTimestamp(submittedAtMoment)
      const reportRecord = {
        id: response.code,
        backendId: response.id,
        code: response.code,
        contactName: formData.contactName,
        contactPhone: formData.contactPhone,
        emergencyType: formData.emergencyType,
        location: formData.location.trim(),
        peopleAffected: Number(formData.peopleAffected),
        injuredPeople: Number(formData.injuredPeople),
        immediateDanger: formData.immediateDanger,
        medicalResponseRequired: formData.medicalResponseRequired,
        trappedPeople: Number(formData.trappedPeople),
        helpNeeded: [...formData.helpNeeded],
        submittedAt: submittedAtMoment.toLocaleString(),
        submittedDate,
        submittedTime,
        submittedAtIso,
        coordinatorReceived: true,
        coordinatorViewed: false,
      }

      setSubmittedReport(reportRecord)
      setCoordinatorTracking({ received: true, viewed: false })
      setSavedLocally(false)
      setShowNotification(true)
      setIsFormOpen(false)
      suppressLocationFetchRef.current = false
      setFormData(INITIAL_FORM_STATE)
      setSelectedCoordinates(null)
      setErrors({})
      resetLocationAutocomplete()
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (error) {
      setSubmissionError(
        error.status === 429
          ? `${error.message} Please call 112 for urgent help.`
          : error.message || 'Unable to submit your emergency request.'
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="page-shell">
      <div className="report-container">
        <div className="system-bar">
          <div className="system-brand">
            <span className="system-brand-icon" aria-hidden="true">
              <ShieldAlert size={16} />
            </span>
            <span>AI-Powered Disaster Resource Allocation System</span>
          </div>
          <span className="emergency-status-pill">
            <span className="pulse-dot" aria-hidden="true" />
            Emergency Dispatch Intake
          </span>
        </div>

        <section className="report-card" aria-labelledby="report-heading">
          <div className="card-accent-strip" aria-hidden="true" />

          <header className="card-header">
            <div className="header-title-row">
              <div className="emergency-icon-badge" aria-hidden="true">
                <Siren size={24} strokeWidth={2.2} />
              </div>
              <div>
                <h1 id="report-heading" className="card-title">
                  Emergency Incident Report
                </h1>
                <p className="card-subtitle">
                  Provide emergency details to help response teams coordinate assistance quickly.
                </p>
              </div>
            </div>
          </header>

          {(showNotification || submittedReport) && (
            <div className="feedback-region" aria-live="polite">
              {showNotification && (
                <div className="success-notification" role="status">
                  <div className="success-notification-main">
                    <span className="success-icon-wrap" aria-hidden="true">
                      <CheckCircle2 size={20} />
                    </span>
                    <div>
                      <p className="success-title">
                        Emergency report submitted successfully.
                      </p>
                      <p className="success-sub">
                        Incident details have been recorded for emergency response coordination.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="dismiss-btn"
                    onClick={() => setShowNotification(false)}
                    aria-label="Dismiss notification"
                  >
                    <X size={18} />
                  </button>
                </div>
              )}

              {submittedReport && (
                <div className="confirmation-card" aria-label="Submitted report confirmation">
                  <div className="confirmation-header">
                    <div className="confirmation-heading-group">
                      <h2 className="confirmation-heading">
                        <CheckCircle2 size={18} color="#16a34a" aria-hidden="true" />
                        Submitted Incident Confirmation
                      </h2>
                      <div className="confirmation-ref-block">
                        <span className="meta-badge meta-badge--ref">
                          Ref: {submittedReport.id}
                        </span>
                        <div className="confirmation-timestamp">
                          <span className="timestamp-item">
                            <Calendar size={13} aria-hidden="true" />
                            <span>
                              <strong>Date:</strong> {submittedReport.submittedDate}
                            </span>
                          </span>
                          <span className="timestamp-sep" aria-hidden="true">
                            •
                          </span>
                          <span className="timestamp-item">
                            <Clock size={13} aria-hidden="true" />
                            <span>
                              <strong>Time:</strong> {submittedReport.submittedTime}
                            </span>
                          </span>
                        </div>
                      </div>
                    </div>
                    {savedLocally && (
                      <div className="confirmation-meta">
                        <span className="meta-badge">Saved locally</span>
                      </div>
                    )}
                  </div>

                  <div className="confirmation-grid">
                    <div className="confirmation-item">
                      <span className="confirmation-label">Emergency Type</span>
                      <span className="confirmation-value">
                        {submittedReport.emergencyType}
                      </span>
                    </div>

                    <div className="confirmation-item">
                      <span className="confirmation-label">Location</span>
                      <span className="confirmation-value">
                        {submittedReport.location}
                      </span>
                    </div>

                    <div className="confirmation-item">
                      <span className="confirmation-label">People Affected</span>
                      <span className="confirmation-value">
                        {submittedReport.peopleAffected}
                      </span>
                    </div>

                    <div className="confirmation-item">
                      <span className="confirmation-label">Injured People</span>
                      <span className="confirmation-value">
                        {submittedReport.injuredPeople}
                      </span>
                    </div>

                    <div className="confirmation-item">
                      <span className="confirmation-label">Immediate Danger</span>
                      <span
                        className={
                          submittedReport.immediateDanger === 'Yes'
                            ? 'danger-pill-yes'
                            : 'danger-pill-no'
                        }
                      >
                        {submittedReport.immediateDanger === 'Yes' ? (
                          <AlertTriangle size={13} aria-hidden="true" />
                        ) : (
                          <ShieldCheck size={13} aria-hidden="true" />
                        )}
                        {submittedReport.immediateDanger}
                      </span>
                    </div>

                    <div className="confirmation-item">
                      <span className="confirmation-label">Medical Response Required</span>
                      <span
                        className={
                          submittedReport.medicalResponseRequired === 'Yes'
                            ? 'danger-pill-yes'
                            : 'medical-pill-no'
                        }
                      >
                        {submittedReport.medicalResponseRequired === 'Yes' ? (
                          <Ambulance size={13} aria-hidden="true" />
                        ) : (
                          <ShieldCheck size={13} aria-hidden="true" />
                        )}
                        {submittedReport.medicalResponseRequired}
                      </span>
                    </div>

                    <div className="confirmation-item">
                      <span className="confirmation-label">Trapped People</span>
                      <span className="confirmation-value">
                        {submittedReport.trappedPeople}
                      </span>
                    </div>

                    <div className="confirmation-item confirmation-item--full">
                      <span className="confirmation-label">Type of Help Needed</span>
                      <div className="help-tag-list">
                        {submittedReport.helpNeeded.map((item) => (
                          <span key={item} className="help-tag">
                            {item}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div
                    className="coordinator-tracking-section"
                    aria-label="Coordinator Delivery Status"
                  >
                    <div className="coordinator-tracking-header">
                      <h3 className="coordinator-tracking-title">
                        Coordinator Delivery Status
                      </h3>
                    </div>

                    <div className="coordinator-status-list">
                      <div className="coordinator-status-card">
                        <div className="coordinator-status-info">
                          <span className="coordinator-status-icon" aria-hidden="true">
                            <Inbox size={16} />
                          </span>
                          <div>
                            <p className="coordinator-status-name">
                              Coordinator Received Report
                            </p>
                            <p className="coordinator-status-desc">
                              {coordinatorTracking.received
                                ? "The coordinator's system has successfully received the report."
                                : 'The report has not yet been confirmed as received.'}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`status-badge ${
                            coordinatorTracking.received
                              ? 'status-badge--green'
                              : 'status-badge--yellow'
                          }`}
                        >
                          {coordinatorTracking.received ? (
                            <CheckCircle2 size={13} aria-hidden="true" />
                          ) : (
                            <Clock size={13} aria-hidden="true" />
                          )}
                          {coordinatorTracking.received ? 'Received' : 'Waiting'}
                        </span>
                      </div>

                      <div className="coordinator-status-card">
                        <div className="coordinator-status-info">
                          <span className="coordinator-status-icon" aria-hidden="true">
                            {coordinatorTracking.viewed ? (
                              <Eye size={16} />
                            ) : (
                              <EyeOff size={16} />
                            )}
                          </span>
                          <div>
                            <p className="coordinator-status-name">
                              Coordinator Viewed Report
                            </p>
                            <p className="coordinator-status-desc">
                              {coordinatorTracking.viewed
                                ? 'The coordinator has opened and viewed the report.'
                                : 'The coordinator has not opened the report.'}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`status-badge ${
                            coordinatorTracking.viewed
                              ? 'status-badge--blue'
                              : 'status-badge--grey'
                          }`}
                        >
                          {coordinatorTracking.viewed ? (
                            <Eye size={13} aria-hidden="true" />
                          ) : (
                            <EyeOff size={13} aria-hidden="true" />
                          )}
                          {coordinatorTracking.viewed ? 'Seen' : 'Not Seen'}
                        </span>
                      </div>
                    </div>

                    {!submittedReport.backendId && (
                      <p className="coordinator-tracking-note">
                        Live coordinator delivery and read acknowledgements require backend
                        tracking support.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {!isFormOpen && (
            <div className="report-form" style={{ alignItems: 'center' }}>
              <button
                type="button"
                className="btn btn-emergency"
                onClick={() => setIsFormOpen(true)}
              >
                <Siren size={17} aria-hidden="true" />
                {submittedReport ? 'Submit Another Report' : 'File an Emergency Report'}
              </button>
            </div>
          )}

          {isFormOpen && (
            <>
              {formOptionsError && (
                <div className="error-text" role="alert">
                  <AlertCircle size={14} aria-hidden="true" />
                  {formOptionsError}
                </div>
              )}

          <form className="report-form" onSubmit={handleSubmit} noValidate>
            {/* Section 1: Incident Details */}
            <div className="form-section">
              <div className="section-header">
                <Flame size={16} color="#dc2626" aria-hidden="true" />
                <h2 className="section-title">Incident Overview</h2>
              </div>

              <div className="field-grid-2">
                <div className="field-group">
                  <label htmlFor="contact-name" className="field-label">
                    Contact Name <span className="required-mark" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="contact-name"
                    name="contactName"
                    type="text"
                    className={`form-control ${errors.contactName ? 'form-control--error' : ''}`}
                    value={formData.contactName}
                    onChange={handleTextOrSelectChange('contactName')}
                    autoComplete="name"
                    required
                  />
                  {errors.contactName && (
                    <span className="error-text" role="alert">{errors.contactName}</span>
                  )}
                </div>
                <div className="field-group">
                  <label htmlFor="contact-phone" className="field-label">
                    Contact Phone <span className="required-mark" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="contact-phone"
                    name="contactPhone"
                    type="tel"
                    className={`form-control ${errors.contactPhone ? 'form-control--error' : ''}`}
                    value={formData.contactPhone}
                    onChange={handleTextOrSelectChange('contactPhone')}
                    autoComplete="tel"
                    required
                  />
                  {errors.contactPhone && (
                    <span className="error-text" role="alert">{errors.contactPhone}</span>
                  )}
                </div>
              </div>

              <div className="field-grid-2">
                <div className="field-group">
                  <label htmlFor="emergency-type" className="field-label">
                    Emergency Type
                    <span className="required-mark" aria-hidden="true">
                      *
                    </span>
                  </label>
                  <div className="input-wrapper">
                    <span className="input-icon" aria-hidden="true">
                      <AlertTriangle size={18} />
                    </span>
                    <select
                      id="emergency-type"
                      name="emergencyType"
                      value={formData.emergencyType}
                      onChange={handleTextOrSelectChange('emergencyType')}
                      className={`form-control form-control--select ${
                        !formData.emergencyType ? 'form-control--placeholder' : ''
                      } ${errors.emergencyType ? 'form-control--error' : ''}`}
                      aria-invalid={Boolean(errors.emergencyType)}
                      aria-describedby={
                        errors.emergencyType ? 'emergency-type-error' : undefined
                      }
                      required
                    >
                      <option value="">Select emergency type...</option>
                      {formOptions.disaster_types.map((type) => (
                        <option key={type} value={type}>
                          {type}
                        </option>
                      ))}
                    </select>
                    <span className="select-chevron" aria-hidden="true">
                      <ChevronDown size={18} />
                    </span>
                  </div>
                  {errors.emergencyType && (
                    <span id="emergency-type-error" className="error-text" role="alert">
                      <AlertCircle size={14} aria-hidden="true" />
                      {errors.emergencyType}
                    </span>
                  )}
                </div>

                <div className="field-group" ref={locationContainerRef}>
                  <label htmlFor="location" className="field-label">
                    Location
                    <span className="required-mark" aria-hidden="true">
                      *
                    </span>
                  </label>
                  <div className="location-autocomplete">
                    <div className="input-wrapper">
                      <span className="input-icon" aria-hidden="true">
                        <MapPin size={18} />
                      </span>
                      <input
                        id="location"
                        name="location"
                        type="text"
                        role="combobox"
                        autoComplete="off"
                        value={formData.location}
                        onChange={handleLocationChange}
                        onKeyDown={handleLocationKeyDown}
                        onFocus={() => {
                          if (
                            formData.location.trim().length >= 2 &&
                            (locationSuggestions.length > 0 || hasSearchedLocation)
                          ) {
                            setIsLocationDropdownOpen(true)
                          }
                        }}
                        placeholder="e.g., Sector 4, Riverside Colony, District 2"
                        className={`form-control ${
                          isLoadingLocations ? 'form-control--with-loader' : ''
                        } ${errors.location ? 'form-control--error' : ''}`}
                        aria-invalid={Boolean(errors.location)}
                        aria-describedby={errors.location ? 'location-error' : undefined}
                        aria-autocomplete="list"
                        aria-expanded={isLocationDropdownOpen}
                        aria-controls="location-suggestions-listbox"
                        aria-activedescendant={
                          isLocationDropdownOpen && activeSuggestionIndex >= 0
                            ? `location-suggestion-${activeSuggestionIndex}`
                            : undefined
                        }
                        required
                      />
                      {isLoadingLocations && (
                        <span
                          className="input-loader"
                          aria-label="Searching addresses"
                        >
                          <Loader2 size={16} className="spin-icon" aria-hidden="true" />
                        </span>
                      )}
                    </div>

                    {isLocationDropdownOpen && (
                      <div
                        className="autocomplete-dropdown"
                        id="location-suggestions-listbox"
                        role="listbox"
                        aria-label="Address suggestions"
                      >
                        {isLoadingLocations && (
                          <div className="autocomplete-status">
                            <Loader2 size={15} className="spin-icon" aria-hidden="true" />
                            <span>Searching matching addresses...</span>
                          </div>
                        )}

                        {!isLoadingLocations && locationFetchError && (
                          <div className="autocomplete-status autocomplete-status--error">
                            <AlertCircle size={15} aria-hidden="true" />
                            <span>{locationFetchError}</span>
                          </div>
                        )}

                        {!isLoadingLocations &&
                          !locationFetchError &&
                          hasSearchedLocation &&
                          locationSuggestions.length === 0 && (
                            <div className="autocomplete-status">
                              <MapPin size={15} aria-hidden="true" />
                              <span>
                                No matching addresses found. Try a more specific street, area,
                                or city.
                              </span>
                            </div>
                          )}

                        {!isLoadingLocations &&
                          locationSuggestions.length > 0 && (
                            <ul className="autocomplete-list">
                              {locationSuggestions.map((item, idx) => {
                                const isActive = idx === activeSuggestionIndex
                                return (
                                  <li
                                    key={item.id}
                                    id={`location-suggestion-${idx}`}
                                    role="option"
                                    aria-selected={isActive}
                                    className={`autocomplete-item ${
                                      isActive ? 'autocomplete-item--active' : ''
                                    }`}
                                    onMouseDown={(e) => {
                                      e.preventDefault()
                                      handleSelectLocationSuggestion(item)
                                    }}
                                    onMouseEnter={() => setActiveSuggestionIndex(idx)}
                                  >
                                    <span
                                      className="autocomplete-item-icon"
                                      aria-hidden="true"
                                    >
                                      <MapPin size={15} />
                                    </span>
                                    <span className="autocomplete-item-text">
                                      <span className="autocomplete-item-primary">
                                        {renderHighlightedText(
                                          item.primaryText,
                                          formData.location
                                        )}
                                      </span>
                                      {item.secondaryText && (
                                        <span className="autocomplete-item-secondary">
                                          {renderHighlightedText(
                                            item.secondaryText,
                                            formData.location
                                          )}
                                        </span>
                                      )}
                                    </span>
                                  </li>
                                )
                              })}
                            </ul>
                          )}

                        <div className="autocomplete-attribution">
                          Address search by{' '}
                          <a
                            href="https://photon.komoot.io/"
                            target="_blank"
                            rel="noreferrer"
                          >
                            Photon
                          </a>{' '}
                          &bull; &copy;{' '}
                          <a
                            href="https://www.openstreetmap.org/copyright"
                            target="_blank"
                            rel="noreferrer"
                          >
                            OpenStreetMap
                          </a>{' '}
                          contributors
                        </div>
                      </div>
                    )}
                  </div>
                  {errors.location && (
                    <span id="location-error" className="error-text" role="alert">
                      <AlertCircle size={14} aria-hidden="true" />
                      {errors.location}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Section 2: Impact & Risk Assessment */}
            <div className="form-section">
              <div className="section-header">
                <Users size={16} color="#0f172a" aria-hidden="true" />
                <h2 className="section-title">Impact &amp; Risk Assessment</h2>
              </div>

              <div className="field-grid-3">
                <div className="field-group">
                  <label htmlFor="people-affected" className="field-label">
                    Number of People Affected
                    <span className="required-mark" aria-hidden="true">
                      *
                    </span>
                  </label>
                  <div className="input-wrapper">
                    <span className="input-icon" aria-hidden="true">
                      <Users size={18} />
                    </span>
                    <input
                      id="people-affected"
                      name="peopleAffected"
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      value={formData.peopleAffected}
                      onChange={handleNumberChange('peopleAffected')}
                      onKeyDown={handleNumberKeyDown}
                      placeholder="e.g., 25"
                      className={`form-control ${
                        errors.peopleAffected ? 'form-control--error' : ''
                      }`}
                      aria-invalid={Boolean(errors.peopleAffected)}
                      aria-describedby={
                        errors.peopleAffected ? 'people-affected-error' : undefined
                      }
                      required
                    />
                  </div>
                  {errors.peopleAffected && (
                    <span id="people-affected-error" className="error-text" role="alert">
                      <AlertCircle size={14} aria-hidden="true" />
                      {errors.peopleAffected}
                    </span>
                  )}
                </div>

                <div className="field-group">
                  <label htmlFor="injured-people" className="field-label">
                    Number of Injured People
                    <span className="required-mark" aria-hidden="true">
                      *
                    </span>
                  </label>
                  <div className="input-wrapper">
                    <span className="input-icon" aria-hidden="true">
                      <HeartPulse size={18} />
                    </span>
                    <input
                      id="injured-people"
                      name="injuredPeople"
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      value={formData.injuredPeople}
                      onChange={handleNumberChange('injuredPeople')}
                      onKeyDown={handleNumberKeyDown}
                      placeholder="e.g., 4"
                      className={`form-control ${
                        errors.injuredPeople ? 'form-control--error' : ''
                      }`}
                      aria-invalid={Boolean(errors.injuredPeople)}
                      aria-describedby={
                        errors.injuredPeople ? 'injured-people-error' : undefined
                      }
                      required
                    />
                  </div>
                  {errors.injuredPeople && (
                    <span id="injured-people-error" className="error-text" role="alert">
                      <AlertCircle size={14} aria-hidden="true" />
                      {errors.injuredPeople}
                    </span>
                  )}
                </div>

                <div className="field-group">
                  <label htmlFor="trapped-people" className="field-label">
                    Number of Trapped People
                    <span className="required-mark" aria-hidden="true">
                      *
                    </span>
                  </label>
                  <div className="input-wrapper">
                    <span className="input-icon" aria-hidden="true">
                      <ShieldAlert size={18} />
                    </span>
                    <input
                      id="trapped-people"
                      name="trappedPeople"
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      value={formData.trappedPeople}
                      onChange={handleNumberChange('trappedPeople')}
                      onKeyDown={handleNumberKeyDown}
                      placeholder="e.g., 2"
                      className={`form-control ${
                        errors.trappedPeople ? 'form-control--error' : ''
                      }`}
                      aria-invalid={Boolean(errors.trappedPeople)}
                      aria-describedby={
                        errors.trappedPeople ? 'trapped-people-error' : undefined
                      }
                      required
                    />
                  </div>
                  {errors.trappedPeople && (
                    <span id="trapped-people-error" className="error-text" role="alert">
                      <AlertCircle size={14} aria-hidden="true" />
                      {errors.trappedPeople}
                    </span>
                  )}
                </div>
              </div>

              <div className="field-group">
                <span id="immediate-danger-label" className="field-label">
                  Immediate Danger
                  <span className="required-mark" aria-hidden="true">
                    *
                  </span>
                </span>
                <p className="field-hint">
                  Are people currently facing an active, life-threatening hazard at this location?
                </p>
                <div
                  className="danger-options"
                  role="radiogroup"
                  aria-labelledby="immediate-danger-label"
                  aria-describedby={
                    errors.immediateDanger ? 'immediate-danger-error' : undefined
                  }
                >
                  <label
                    className={`danger-option ${
                      formData.immediateDanger === 'Yes'
                        ? 'danger-option--yes-selected'
                        : ''
                    }`}
                  >
                    <input
                      type="radio"
                      name="immediateDanger"
                      value="Yes"
                      checked={formData.immediateDanger === 'Yes'}
                      onChange={() => handleDangerChange('Yes')}
                    />
                    <span className="danger-option-icon" aria-hidden="true">
                      <AlertTriangle size={18} />
                    </span>
                    <span className="danger-option-text">
                      <span className="danger-option-title">Yes</span>
                      <span className="danger-option-desc">
                        Urgent threat present; prioritize immediate dispatch
                      </span>
                    </span>
                  </label>

                  <label
                    className={`danger-option ${
                      formData.immediateDanger === 'No'
                        ? 'danger-option--no-selected'
                        : ''
                    }`}
                  >
                    <input
                      type="radio"
                      name="immediateDanger"
                      value="No"
                      checked={formData.immediateDanger === 'No'}
                      onChange={() => handleDangerChange('No')}
                    />
                    <span className="danger-option-icon" aria-hidden="true">
                      <ShieldCheck size={18} />
                    </span>
                    <span className="danger-option-text">
                      <span className="danger-option-title">No</span>
                      <span className="danger-option-desc">
                        Area is stable; relief &amp; support still required
                      </span>
                    </span>
                  </label>
                </div>
                {errors.immediateDanger && (
                  <span id="immediate-danger-error" className="error-text" role="alert">
                    <AlertCircle size={14} aria-hidden="true" />
                    {errors.immediateDanger}
                  </span>
                )}
              </div>
            </div>

            {/* Section 3: Medical Response Requirement */}
            <div className="form-section">
              <div className="section-header">
                <Ambulance size={16} color="#dc2626" aria-hidden="true" />
                <h2 className="section-title">MEDICAL RESPONSE REQUIREMENT</h2>
              </div>

              <div className="field-group">
                <span id="medical-response-label" className="field-label">
                  Is immediate medical response required?
                  <span className="required-mark" aria-hidden="true">
                    *
                  </span>
                </span>
                <div
                  className="danger-options"
                  role="radiogroup"
                  aria-labelledby="medical-response-label"
                  aria-describedby={
                    errors.medicalResponseRequired
                      ? 'medical-response-error'
                      : undefined
                  }
                >
                  <label
                    className={`danger-option ${
                      formData.medicalResponseRequired === 'Yes'
                        ? 'danger-option--yes-selected'
                        : ''
                    }`}
                  >
                    <input
                      type="radio"
                      name="medicalResponseRequired"
                      value="Yes"
                      checked={formData.medicalResponseRequired === 'Yes'}
                      onChange={() => handleMedicalResponseChange('Yes')}
                    />
                    <span className="danger-option-icon" aria-hidden="true">
                      <Ambulance size={18} />
                    </span>
                    <span className="danger-option-text">
                      <span className="danger-option-title">
                        YES – Immediate medical response required.
                      </span>
                    </span>
                  </label>

                  <label
                    className={`danger-option ${
                      formData.medicalResponseRequired === 'No'
                        ? 'medical-option--no-selected'
                        : ''
                    }`}
                  >
                    <input
                      type="radio"
                      name="medicalResponseRequired"
                      value="No"
                      checked={formData.medicalResponseRequired === 'No'}
                      onChange={() => handleMedicalResponseChange('No')}
                    />
                    <span className="danger-option-icon" aria-hidden="true">
                      <ShieldCheck size={18} />
                    </span>
                    <span className="danger-option-text">
                      <span className="danger-option-title">
                        NO – No immediate medical response required.
                      </span>
                    </span>
                  </label>
                </div>
                {errors.medicalResponseRequired && (
                  <span id="medical-response-error" className="error-text" role="alert">
                    <AlertCircle size={14} aria-hidden="true" />
                    {errors.medicalResponseRequired}
                  </span>
                )}
              </div>
            </div>

            {/* Section 4: Type of Help Needed */}
            <div className="form-section">
              <div className="section-header">
                <LifeBuoy size={16} color="#dc2626" aria-hidden="true" />
                <h2 className="section-title">Required Assistance</h2>
              </div>

              <div className="field-group">
                <span id="help-needed-label" className="field-label">
                  Type of Help Needed
                  <span className="required-mark" aria-hidden="true">
                    *
                  </span>
                </span>
                <p className="field-hint">
                  Select all resources and emergency services needed at the scene.
                </p>

                <div
                  className="help-grid"
                  role="group"
                  aria-labelledby="help-needed-label"
                  aria-describedby={errors.helpNeeded ? 'help-needed-error' : undefined}
                >
                  {formOptions.assistance.map(({ code, label }) => {
                    const Icon = HELP_ICONS[code] || HelpCircle
                    const isSelected = formData.helpNeeded.includes(label)
                    return (
                      <label
                        key={label}
                        className={`help-card ${isSelected ? 'help-card--selected' : ''}`}
                      >
                        <input
                          type="checkbox"
                          name="helpNeeded"
                          value={label}
                          checked={isSelected}
                          onChange={() => handleHelpToggle(label)}
                        />
                        <span className="help-checkbox-indicator" aria-hidden="true">
                          {isSelected && <Check size={12} strokeWidth={3} />}
                        </span>
                        <span className="help-card-content">
                          <span className="help-card-icon" aria-hidden="true">
                            <Icon size={16} />
                          </span>
                          <span className="help-card-label">{label}</span>
                        </span>
                      </label>
                    )
                  })}
                </div>
                {errors.helpNeeded && (
                  <span id="help-needed-error" className="error-text" role="alert">
                    <AlertCircle size={14} aria-hidden="true" />
                    {errors.helpNeeded}
                  </span>
                )}
                {formData.helpNeeded.includes('Other') && (
                  <div className="field-group" style={{ marginTop: 12 }}>
                    <label htmlFor="other-assistance" className="field-label">
                      Describe other assistance
                      <span className="required-mark" aria-hidden="true">*</span>
                    </label>
                    <input
                      id="other-assistance"
                      type="text"
                      className={`form-control ${errors.otherAssistance ? 'form-control--error' : ''}`}
                      value={formData.otherAssistance}
                      onChange={handleTextOrSelectChange('otherAssistance')}
                      required
                    />
                    {errors.otherAssistance && (
                      <span className="error-text" role="alert">{errors.otherAssistance}</span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Actions */}
            {submissionError && (
              <div className="error-text" role="alert">
                <AlertCircle size={14} aria-hidden="true" />
                {submissionError}
              </div>
            )}
            <div className="form-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleClearForm}
              >
                <RotateCcw size={17} aria-hidden="true" />
                Clear Form
              </button>

              <button type="submit" className="btn btn-emergency" disabled={isSubmitting || !formOptions.assistance.length}>
                {isSubmitting ? (
                  <Loader2 size={17} className="spin-icon" aria-hidden="true" />
                ) : (
                  <Send size={17} aria-hidden="true" />
                )}
                {isSubmitting ? 'Submitting...' : 'Submit Emergency Report'}
              </button>
            </div>
          </form>
            </>
          )}
        </section>
      </div>
    </main>
  )
}
