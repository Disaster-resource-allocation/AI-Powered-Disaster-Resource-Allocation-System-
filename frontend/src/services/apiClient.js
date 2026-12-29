import axios from 'axios'

const SESSION_STORAGE_KEY = 'disaster_auth_session'

export const IS_BACKEND_ENABLED = import.meta.env.VITE_USE_BACKEND !== 'false'

const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  timeout: 20000,
  headers: {
    'Content-Type': 'application/json',
  },
})

const hasWindow = typeof window !== 'undefined'

export function extractApiErrorMessage(error) {
  if (error?.code === 'ECONNABORTED' || error?.message?.toLowerCase().includes('timeout')) {
    return 'The server took too long to respond. Please try again or use the local demo mode.'
  }
  const rawData = error?.response?.data
  if (rawData && typeof rawData === 'object') {
    return rawData.error || rawData.message || error?.message || 'Request failed.'
  }
  if (typeof rawData === 'string') {
    const trimmed = rawData.trim()
    if (trimmed.startsWith('<')) {
      const titleMatch = trimmed.match(/<title>([^<]+)<\/title>/i)
      return titleMatch ? titleMatch[1].trim() : `Server error (${error?.response?.status ?? 500})`
    }
    if (trimmed) return trimmed
  }
  return error?.message || 'Request failed.'
}

export function shouldClearSessionOn401(url, status, message = '') {
  if (status !== 401) return false
  const normalizedUrl = String(url || '')
  if (normalizedUrl.endsWith('/auth/login')) return false
  const isWrongCurrentPassword =
    normalizedUrl.endsWith('/auth/change-password') &&
    String(message).toLowerCase().includes('current password')
  return !isWrongCurrentPassword
}

apiClient.interceptors.request.use(
  (config) => {
    if (!hasWindow) return config
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY)
    const session = raw ? JSON.parse(raw) : null
    if (session?.token) {
      config.headers.Authorization = `Bearer ${session.token}`
    }
    return config
  },
  (error) => Promise.reject(error)
)

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status ?? null
    const serverMessage = extractApiErrorMessage(error)
    if (hasWindow && shouldClearSessionOn401(error?.config?.url, status, serverMessage)) {
      window.localStorage.removeItem(SESSION_STORAGE_KEY)
      const currentPath = window.location.pathname
      if (!currentPath.includes('/login')) {
        window.location.assign('/login')
      }
    }

    const normalizedError = new Error(serverMessage)
    normalizedError.status = status
    normalizedError.original = error
    return Promise.reject(normalizedError)
  }
)

export default apiClient
