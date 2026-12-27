export function resolveApiBaseUrl(isProduction, configuredBaseUrl) {
  if (isProduction) return '/api'
  return configuredBaseUrl?.trim().replace(/\/+$/, '') || ''
}
