const apiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '')

async function request(path, options = {}) {
  if (!apiBaseUrl) {
    const error = new Error('The backend URL is not configured.')
    error.code = 'API_NOT_CONFIGURED'
    error.status = 0
    throw error
  }

  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...options,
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
