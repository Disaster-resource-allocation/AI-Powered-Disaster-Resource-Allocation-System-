import axios from 'axios'

const SESSION_STORAGE_KEY = 'disaster_auth_session'

export const IS_BACKEND_ENABLED = import.meta.env.VITE_USE_BACKEND !== 'false'

const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
})

apiClient.interceptors.request.use(
  (config) => {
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
    if (status === 401 && !String(error?.config?.url || '').endsWith('/auth/login')) {
      window.localStorage.removeItem(SESSION_STORAGE_KEY)
      const currentPath = window.location.pathname
      if (!currentPath.includes('/login')) {
        window.location.assign('/login')
      }
    }

    const serverMessage =
      error?.response?.data?.error ||
      error?.response?.data?.message ||
      error?.message ||
      'Request failed.'
    const normalizedError = new Error(serverMessage)
    normalizedError.status = status
    normalizedError.original = error
    return Promise.reject(normalizedError)
  }
)

export default apiClient
