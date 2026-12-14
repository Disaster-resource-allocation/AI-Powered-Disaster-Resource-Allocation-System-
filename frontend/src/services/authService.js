import { MOCK_ACCOUNTS } from '../data/mockAccounts.js'
import apiClient, { IS_BACKEND_ENABLED } from './apiClient.js'

const SESSION_STORAGE_KEY = 'disaster_auth_session'

export function getRespondersDirectory() {
  return MOCK_ACCOUNTS.filter((u) => u.role === 'responder').map((u) => ({
    id: u.id,
    name: u.name,
    teamName: u.teamName,
    email: u.email,
    responderCode: u.responderCode,
    phone: u.phone,
    lat: u.lat,
    lng: u.lng,
  }))
}

export function getAuthSession() {
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed?.token || !parsed?.user?.role) return null
    return parsed
  } catch {
    return null
  }
}

export function saveAuthSession(session) {
  window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session))
}

export function clearAuthSession() {
  window.localStorage.removeItem(SESSION_STORAGE_KEY)
}

function findDirectoryAccount(identifier) {
  const normalized = String(identifier || '').trim().toLowerCase()
  if (!normalized) return null
  return (
    MOCK_ACCOUNTS.find(
      (acct) =>
        acct.email.toLowerCase() === normalized ||
        (acct.username && acct.username.toLowerCase() === normalized) ||
        (acct.responderCode && acct.responderCode.toLowerCase() === normalized) ||
        String(acct.id) === normalized
    ) || null
  )
}

/**
 * Authenticate a Coordinator or Responder.
 * Uses Axios `/api/auth/login` when backend integration is enabled,
 * and falls back cleanly to the mock account directory in standalone frontend mode.
 */
export async function loginWithRole({ identifier, password, expectedRole }) {
  const cleanIdentifier = String(identifier || '').trim()
  const cleanPassword = String(password || '')

  if (!cleanIdentifier || !cleanPassword) {
    throw new Error('Please enter both your login ID and password.')
  }

  const matchedAccount = findDirectoryAccount(cleanIdentifier)
  const emailForBackend = matchedAccount ? matchedAccount.email : cleanIdentifier

  if (IS_BACKEND_ENABLED) {
    try {
      const { data } = await apiClient.post('/auth/login', {
        email: emailForBackend,
        password: cleanPassword,
      })

      const backendUser = data.user || {}
      if (expectedRole !== 'staff' && backendUser.role !== expectedRole) {
        const portalLabel =
          expectedRole === 'coordinator'
            ? 'authorized coordinators'
            : 'registered responders'
        throw new Error(
          `Access denied. This login portal is restricted to ${portalLabel} only.`
        )
      }

      const session = {
        token: data.token,
        user: {
          ...backendUser,
          email: backendUser.email || emailForBackend,
          username: matchedAccount?.username || null,
          responderCode: matchedAccount?.responderCode || null,
          teamName: matchedAccount?.teamName || null,
        },
        authMode: 'backend',
      }
      saveAuthSession(session)
      return session
    } catch (err) {
      if (err.status && err.status < 500) {
        throw err
      }
      // If backend server is unavailable (5xx/network), fall through to mock verification
    }
  }

  if (!matchedAccount || matchedAccount.password !== cleanPassword) {
    throw new Error('Invalid credentials. Please check your login ID and password.')
  }

  if (expectedRole !== 'staff' && matchedAccount.role !== expectedRole) {
    const portalLabel =
      expectedRole === 'coordinator'
        ? 'authorized coordinators'
        : 'registered responders'
    throw new Error(
      `Access denied. This login portal is restricted to ${portalLabel} only.`
    )
  }

  const session = {
    token: `mock-jwt.${matchedAccount.role}.${matchedAccount.id}.${Date.now()}`,
    user: {
      id: matchedAccount.id,
      name: matchedAccount.name,
      teamName: matchedAccount.teamName || null,
      email: matchedAccount.email,
      username: matchedAccount.username,
      responderCode: matchedAccount.responderCode,
      role: matchedAccount.role,
      phone: matchedAccount.phone,
    },
    authMode: 'local-sync',
  }
  saveAuthSession(session)
  return session
}

export async function verifySessionWithBackend(session) {
  if (!session?.token || !session?.user) return null
  if (!IS_BACKEND_ENABLED || session.authMode !== 'backend') {
    return session
  }

  try {
    const { data } = await apiClient.get('/auth/me')
    const updated = {
      ...session,
      user: { ...session.user, ...data },
    }
    saveAuthSession(updated)
    return updated
  } catch (err) {
    if (err.status === 401 || err.status === 403 || err.status === 422) {
      clearAuthSession()
      return null
    }
    return session
  }
}
