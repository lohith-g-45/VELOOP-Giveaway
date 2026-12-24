import assert from 'node:assert/strict'
import express from 'express'
import { after, before, test } from 'node:test'
import { createApp } from '../src/app.js'
import { getDatabaseStatus } from '../src/config/database.js'
import { errorHandler } from '../src/middleware/errorHandler.js'
import { requestContext } from '../src/middleware/requestContext.js'

let server
let baseUrl

before(async () => {
  server = createApp().listen(0)
  await new Promise((resolve, reject) => {
    server.once('listening', resolve)
    server.once('error', reject)
  })
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  if (server?.listening) {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve())
    })
  }
})

test('health reports a running API and a disconnected database honestly', async () => {
  const response = await fetch(`${baseUrl}/api/health`)
  const body = await response.json()

  assert.equal(response.status, 503)
  assert.equal(body.data.status, 'degraded')
  assert.deepEqual(body.data.api, {
    name: 'VELOOP Giveaway API',
    status: 'running',
  })
  assert.equal(body.data.database.status, 'disconnected')
  assert.ok(Number.isFinite(Date.parse(body.data.timestamp)))
  assert.equal(body.meta.requestId, response.headers.get('x-request-id'))
})

test('database ready states map to explicit health values', () => {
  assert.equal(getDatabaseStatus(0), 'disconnected')
  assert.equal(getDatabaseStatus(1), 'connected')
  assert.equal(getDatabaseStatus(2), 'connecting')
  assert.equal(getDatabaseStatus(3), 'disconnecting')
  assert.equal(getDatabaseStatus(99), 'unknown')
})

test('unknown routes return the standard not-found response', async () => {
  const response = await fetch(`${baseUrl}/api/not-implemented`)
  const body = await response.json()

  assert.equal(response.status, 404)
  assert.equal(body.error.code, 'NOT_FOUND')
  assert.ok(body.meta.requestId)
})

test('malformed JSON returns a safe client error', async () => {
  const response = await fetch(`${baseUrl}/api/not-implemented`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"invalid"',
  })
  const body = await response.json()

  assert.equal(response.status, 400)
  assert.equal(body.error.code, 'INVALID_JSON')
})

test('unexpected errors return a generic response without internal details', async () => {
  const errorApp = express()
  errorApp.use(requestContext)
  errorApp.get('/test-error', (req, res, next) => {
    next(new Error('private database connection detail'))
  })
  errorApp.use(errorHandler)

  const errorServer = errorApp.listen(0)
  await new Promise((resolve, reject) => {
    errorServer.once('listening', resolve)
    errorServer.once('error', reject)
  })

  try {
    const response = await fetch(`http://127.0.0.1:${errorServer.address().port}/test-error`)
    const body = await response.json()

    assert.equal(response.status, 500)
    assert.equal(body.error.code, 'INTERNAL_SERVER_ERROR')
    assert.equal(body.error.message, 'An unexpected error occurred.')
    assert.equal(JSON.stringify(body).includes('private database connection detail'), false)
  } finally {
    await new Promise((resolve, reject) => {
      errorServer.close((error) => error ? reject(error) : resolve())
    })
  }
})

test('CORS allows the configured frontend origin and omits unapproved origins', async () => {
  const allowed = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: 'http://localhost:5173' },
  })
  const denied = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: 'https://unapproved.example' },
  })

  assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://localhost:5173')
  assert.equal(denied.headers.get('access-control-allow-origin'), null)
})

test('Helmet security headers are enabled', async () => {
  const response = await fetch(`${baseUrl}/api/health`)

  assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(response.headers.get('x-frame-options'), 'SAMEORIGIN')
  assert.equal(response.headers.get('x-powered-by'), null)
})

test('API rate limiting returns the standard rate-limit error', async () => {
  const limitedServer = createApp().listen(0)
  await new Promise((resolve, reject) => {
    limitedServer.once('listening', resolve)
    limitedServer.once('error', reject)
  })

  try {
    const url = `http://127.0.0.1:${limitedServer.address().port}/api/not-implemented`
    let response
    for (let request = 0; request < 101; request += 1) {
      response = await fetch(url)
    }

    const body = await response.json()
    assert.equal(response.status, 429)
    assert.equal(body.error.code, 'RATE_LIMITED')
    assert.ok(body.meta.requestId)
  } finally {
    await new Promise((resolve, reject) => {
      limitedServer.close((error) => error ? reject(error) : resolve())
    })
  }
})
