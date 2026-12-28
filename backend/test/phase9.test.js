import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

test('OpenAPI contract includes application session auth and public winner privacy behavior', async () => {
  const openapi = JSON.parse(await readFile(new URL('../../docs/openapi.json', import.meta.url), 'utf8'))

  assert.ok(openapi.paths['/v1/auth/csrf'].post)
  assert.equal(openapi.paths['/v1/auth/csrf'].get, undefined)
  assert.ok(openapi.paths['/v1/auth/forgot-password'])
  assert.ok(openapi.paths['/v1/admin/giveaways'])
  assert.ok(openapi.paths['/v1/admin/giveaways'].post.security[0].sessionCookie)
  assert.match(
    openapi.paths['/v1/giveaways/{giveawayId}/winners'].get.responses['200'].description,
    /public/i,
  )
})

test('frontend and backend package manifests declare the supported Node baseline', async () => {
  const backend = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  const frontend = JSON.parse(await readFile(new URL('../../frontend/package.json', import.meta.url), 'utf8'))

  assert.equal(backend.engines.node, '>=20.19')
  assert.equal(frontend.engines.node, '>=20.19')
})
