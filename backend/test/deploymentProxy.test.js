import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { resolveApiBaseUrl } from '../../frontend/src/services/apiBaseUrl.js'

const frontendDirectory = fileURLToPath(new URL('../../frontend/', import.meta.url))
const vercelConfig = JSON.parse(await readFile(`${frontendDirectory}vercel.json`, 'utf8'))

test('production API requests use the same-origin proxy even with an absolute backend setting', () => {
  const baseUrl = resolveApiBaseUrl(true, 'https://veloop-giveaway-bmgf.onrender.com/api')

  assert.equal(baseUrl, '/api')
  assert.equal(`${baseUrl}/v1/auth/csrf`, '/api/v1/auth/csrf')
  assert.equal(`${baseUrl}/v1/auth/login`, '/api/v1/auth/login')
  assert.equal(`${baseUrl}/health`, '/api/health')
})

test('development API requests retain the configured backend URL', () => {
  assert.equal(
    resolveApiBaseUrl(false, '  http://localhost:3000/api/  '),
    'http://localhost:3000/api',
  )
})

test('Vercel proxies API paths before routing remaining paths to the SPA', () => {
  assert.deepEqual(vercelConfig.rewrites, [
    {
      source: '/api/:path*',
      destination: 'https://veloop-giveaway-bmgf.onrender.com/api/:path*',
    },
    {
      source: '/(.*)',
      destination: '/index.html',
    },
  ])
})
