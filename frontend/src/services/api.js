import { resolveApiBaseUrl } from './apiBaseUrl.js'

const apiBaseUrl = import.meta.env.PROD
  ? resolveApiBaseUrl(true)
  : resolveApiBaseUrl(false, import.meta.env.VITE_API_BASE_URL)

async function request(path, options = {}) {
  if (!apiBaseUrl) {
    const error = new Error('The backend URL is not configured.')
    error.code = 'API_NOT_CONFIGURED'
    error.status = 0
    throw error
  }

  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  })
  let body
  try {
    body = await response.json()
  } catch {
    throw new Error('The server returned an unreadable response.')
  }
  if (!response.ok) {
    const error = new Error(body?.error?.message || 'The request could not be completed.')
    error.code = body?.error?.code
    error.status = response.status
    throw error
  }
  return body.data
}

export const giveawayApi = {
  list: (status) => request(`/v1/giveaways${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  details: (identifier) => request(`/v1/giveaways/slug/${encodeURIComponent(identifier)}`),
  winners: (identifier) => request(`/v1/giveaways/slug/${encodeURIComponent(identifier)}/winners`),
  health: () => request('/health'),
}

export const accountApi = {
  participationStatus: (giveawayId, accessToken) => request(`/v1/giveaways/${encodeURIComponent(giveawayId)}/my-status`, {
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
  }),
  participate: (giveawayId, accessToken, prizeId, idempotencyKey, csrfToken) => request(`/v1/giveaways/${encodeURIComponent(giveawayId)}/participate`, {
    method: 'POST',
    headers: {
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
    },
    body: JSON.stringify(prizeId ? { prizeId } : {}),
  }),
  claimStatus: (giveawayId, accessToken) => request(`/v1/giveaways/${encodeURIComponent(giveawayId)}/my-claim`, {
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
  }),
  submitClaim: (giveawayId, accessToken, claim, csrfToken) => request(`/v1/giveaways/${encodeURIComponent(giveawayId)}/claim`, {
    method: 'POST',
    headers: {
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
    },
    body: JSON.stringify(claim),
  }),
  participationHistory: (accessToken, { page = 1, limit = 20 } = {}) => request(
    `/v1/giveaways/participations/me?page=${encodeURIComponent(page)}&limit=${encodeURIComponent(limit)}`,
    {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
    },
  ),
}

export const authApi = {
  preAuthCsrf: async () => {
    try {
      return await request('/v1/auth/csrf', { method: 'POST' })
    } catch (error) {
      const bootstrapError = new Error(
        'Could not prepare a secure authentication request. Check your connection and try again.',
      )
      bootstrapError.code = 'CSRF_BOOTSTRAP_FAILED'
      bootstrapError.status = error.status
      throw bootstrapError
    }
  },
  register: (payload, csrfToken) => request('/v1/auth/register', {
    method: 'POST',
    headers: csrfToken ? { 'X-CSRF-Token': csrfToken } : {},
    body: JSON.stringify(payload),
  }),
  login: (payload, csrfToken) => request('/v1/auth/login', {
    method: 'POST',
    headers: csrfToken ? { 'X-CSRF-Token': csrfToken } : {},
    body: JSON.stringify(payload),
  }),
  logout: (csrfToken) => request('/v1/auth/logout', {
    method: 'POST',
    headers: csrfToken ? { 'X-CSRF-Token': csrfToken } : {},
    body: '{}',
  }),
  me: () => request('/v1/auth/me'),
  forgotPassword: async (email) => {
    const { csrfToken } = await authApi.preAuthCsrf()
    return request('/v1/auth/forgot-password', {
      method: 'POST',
      headers: { 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ email }),
    })
  },
}

export const adminGiveawayApi = {
  list: ({ page = 1, limit = 20, search = '', status = '' } = {}, csrfToken) => {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) })
    if (search) params.set('search', search)
    if (status) params.set('status', status)
    return request(`/v1/admin/giveaways?${params}`, {
      headers: csrfToken ? { 'X-CSRF-Token': csrfToken } : {},
    })
  },
  details: (giveawayId, csrfToken) => request(`/v1/admin/giveaways/${encodeURIComponent(giveawayId)}`, {
    headers: csrfToken ? { 'X-CSRF-Token': csrfToken } : {},
  }),
  create: (payload, csrfToken) => request('/v1/admin/giveaways', {
    method: 'POST',
    headers: csrfToken ? { 'X-CSRF-Token': csrfToken } : {},
    body: JSON.stringify(payload),
  }),
  update: (giveawayId, payload, csrfToken) => request(`/v1/admin/giveaways/${encodeURIComponent(giveawayId)}`, {
    method: 'PATCH',
    headers: csrfToken ? { 'X-CSRF-Token': csrfToken } : {},
    body: JSON.stringify(payload),
  }),
  winners: (giveawayId, csrfToken) => request(`/v1/admin/giveaways/${encodeURIComponent(giveawayId)}/winners`, {
    headers: csrfToken ? { 'X-CSRF-Token': csrfToken } : {},
  }),
  createWinners: (giveawayId, payload, csrfToken) => request(`/v1/admin/giveaways/${encodeURIComponent(giveawayId)}/winners/draft`, {
    method: 'POST',
    headers: csrfToken ? { 'X-CSRF-Token': csrfToken } : {},
    body: JSON.stringify(payload),
  }),
  publishWinners: (giveawayId, csrfToken) => request(`/v1/admin/giveaways/${encodeURIComponent(giveawayId)}/winners/publish`, {
    method: 'PATCH',
    headers: csrfToken ? { 'X-CSRF-Token': csrfToken } : {},
    body: '{}',
  }),
}

export const adminClaimApi = {
  list: ({ page = 1, limit = 20, status = '' } = {}, csrfToken) => {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) })
    if (status) params.set('status', status)
    return request(`/v1/admin/claims?${params}`, {
      headers: csrfToken ? { 'X-CSRF-Token': csrfToken } : {},
    })
  },
  details: (claimId, csrfToken) => request(`/v1/admin/claims/${encodeURIComponent(claimId)}`, {
    headers: csrfToken ? { 'X-CSRF-Token': csrfToken } : {},
  }),
  updateStatus: (claimId, status, csrfToken) => request(`/v1/admin/claims/${encodeURIComponent(claimId)}`, {
    method: 'PATCH',
    headers: csrfToken ? { 'X-CSRF-Token': csrfToken } : {},
    body: JSON.stringify({ status }),
  }),
}
