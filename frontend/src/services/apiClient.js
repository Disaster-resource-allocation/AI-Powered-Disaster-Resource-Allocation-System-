import axios from 'axios'

const SESSION_STORAGE_KEY = 'disaster_auth_session'

/**
 * Toggle backend API calls via environment variable:
 * VITE_USE_BACKEND=true VITE_API_BASE_URL=http://127.0.0.1:5000/api
 */
export const IS_BACKEND_ENABLED = import.meta.env.VITE_USE_BACKEND === 'true'

const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
})

apiClient.interceptors.request.use(
  (config) => {
    try {
      const raw = window.localStorage.getItem(SESSION_STORAGE_KEY)
      const session = raw ? JSON.parse(raw) : null
      if (session?.token) {
        config.headers.Authorization = `Bearer ${session.token}`
      }
    } catch {
      // Ignore storage read errors
    }
    return config
  },
  (error) => Promise.reject(error)
)

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const serverMessage =
      error?.response?.data?.error ||
      error?.response?.data?.message ||
      error?.message ||
      'Request failed.'
    const normalizedError = new Error(serverMessage)
    normalizedError.status = error?.response?.status ?? null
    normalizedError.original = error
    return Promise.reject(normalizedError)
  }
)

export default apiClient
