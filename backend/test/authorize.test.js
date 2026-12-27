import assert from 'node:assert/strict'
import express from 'express'
import { after, test } from 'node:test'
import mongoose from 'mongoose'
import { AuditLog } from '../src/models/AuditLog.js'
import { authorizeAdmin } from '../src/middleware/authorize.js'
import { errorHandler } from '../src/middleware/errorHandler.js'
import { requestContext } from '../src/middleware/requestContext.js'

const originalCreate = AuditLog.create
const originalReadyState = mongoose.connection.readyState
let server
let baseUrl
let capturedAudit
let auditMode = 'valid'
let protectedHandlerCalls = 0

function installAuditMock() {
  AuditLog.create = async (entry) => {
    capturedAudit = entry
    if (auditMode === 'fail') throw new Error('test audit failure')
    await new AuditLog(entry).validate()
    return entry
  }
}

function makeTestApp() {
  const app = express()
  app.use(requestContext)
  app.post('/admin', (req, res, next) => {
    req.auth = req.get('X-Test-Identity') === 'admin'
      ? { userId: 'test-admin', roles: ['USER', 'ADMIN'] }
      : { userId: 'test-user', roles: ['USER'] }
    next()
  }, authorizeAdmin, (req, res) => {
    protectedHandlerCalls += 1
    res.status(204).end()
  })
  app.use(errorHandler)
  return app
}

after(async () => {
  if (server?.listening) {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve())
    })
  }
  AuditLog.create = originalCreate
  mongoose.connection.readyState = originalReadyState
})

test('authorization middleware returns 403 and writes schema-valid failure audit', async () => {
  mongoose.connection.readyState = 1
  installAuditMock()
  capturedAudit = null
  protectedHandlerCalls = 0
  auditMode = 'valid'
  server = makeTestApp().listen(0, '127.0.0.1')
  await new Promise((resolve, reject) => {
    server.once('listening', resolve)
    server.once('error', reject)
  })
  baseUrl = `http://127.0.0.1:${server.address().port}`

  const response = await fetch(`${baseUrl}/admin`, { method: 'POST' })
  const body = await response.json()

  assert.equal(response.status, 403)
  assert.equal(body.error.code, 'FORBIDDEN')
  assert.equal(capturedAudit.actorType, 'USER')
  assert.equal(capturedAudit.actorId, 'test-user')
  assert.equal(capturedAudit.action, 'ADMIN_ACCESS_DENIED')
  assert.equal(capturedAudit.result, 'FAILURE')
  assert.equal(capturedAudit.targetType, 'ADMIN_ROUTE')
  assert.equal(capturedAudit.targetId, '/admin')
  assert.equal(capturedAudit.details.method, 'POST')
  assert.equal(protectedHandlerCalls, 0)
})

test('missing or malformed role arrays never grant administrator access', async () => {
  installAuditMock()
  auditMode = 'valid'
  for (const roles of [undefined, 'ADMIN', null, {}]) {
    let forwardedError
    await authorizeAdmin({
      auth: { userId: 'test-user', roles },
      originalUrl: '/admin',
      method: 'POST',
    }, { locals: { requestId: 'role-test' } }, (error) => { forwardedError = error })
    assert.equal(forwardedError?.statusCode, 403)
  }
})

test('administrator role continues to the protected handler', async () => {
  const response = await fetch(`${baseUrl}/admin`, {
    method: 'POST',
    headers: { 'X-Test-Identity': 'admin' },
  })
  assert.equal(response.status, 204)
  assert.equal(protectedHandlerCalls, 1)
})

test('audit persistence failure is reported but does not bypass 403 or continue route', async () => {
  auditMode = 'fail'
  const originalError = console.error
  const loggedErrors = []
  console.error = (message) => loggedErrors.push(message)
  protectedHandlerCalls = 0
  try {
    const response = await fetch(`${baseUrl}/admin`, { method: 'POST' })
    assert.equal(response.status, 403)
    assert.equal((await response.json()).error.code, 'FORBIDDEN')
    assert.equal(protectedHandlerCalls, 0)
    assert.equal(loggedErrors.length, 1)
    assert.match(loggedErrors[0], /Authorization denial audit failed/)
  } finally {
    console.error = originalError
    auditMode = 'valid'
  }
})
