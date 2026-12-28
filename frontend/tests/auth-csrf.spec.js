import { expect, test } from '@playwright/test'

const preAuthToken = 'A'.repeat(43)
const sessionCsrfToken = 'B'.repeat(43)
const user = {
  name: 'Test User',
  email: 'test@example.test',
  roles: ['USER'],
}

async function mockAuthApi(page, {
  bootstrapStatus = 200,
  submitStatus = 200,
  meDelayMs = 0,
  meStatus = 401,
  meUser = user,
} = {}) {
  const calls = []

  await page.route('**/api/v1/auth/**', async (route) => {
    const request = route.request()
    const origin = request.headers().origin
    const corsHeaders = {
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'content-type, x-csrf-token',
    }
    if (origin) corsHeaders['Access-Control-Allow-Origin'] = origin

    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: corsHeaders })
      return
    }

    const path = new URL(request.url()).pathname
    if (path.endsWith('/me')) {
      if (meDelayMs) await new Promise((resolve) => setTimeout(resolve, meDelayMs))
      await route.fulfill({
        status: meStatus,
        headers: corsHeaders,
        contentType: 'application/json',
        body: JSON.stringify(meStatus === 200
          ? { data: { user: meUser, csrfToken: 'C'.repeat(43) } }
          : { error: { code: 'LOGIN_REQUIRED', message: 'Authentication is required.' } }),
      })
      return
    }
    if (path.endsWith('/csrf')) {
      expect(request.method()).toBe('POST')
      expect(request.headers()['content-type']).toBe('application/json')
      expect(origin).toBe('http://127.0.0.1:4173')
      calls.push('csrf')
      await route.fulfill({
        status: bootstrapStatus,
        headers: {
          ...corsHeaders,
          'Set-Cookie': 'app_pre_auth=mock-state; Path=/api/v1/auth; HttpOnly; SameSite=Lax',
        },
        contentType: 'application/json',
        body: JSON.stringify(bootstrapStatus === 200
          ? { data: { csrfToken: preAuthToken } }
          : { error: { code: 'DATABASE_UNAVAILABLE', message: 'Secure authentication is unavailable.' } }),
      })
      return
    }

    calls.push(path.endsWith('/register') ? 'register' : 'login')
    expect(request.headers().cookie || '').toContain('app_pre_auth=mock-state')
    expect(request.headers()['x-csrf-token']).toBe(preAuthToken)
    await route.fulfill({
      status: submitStatus,
      headers: {
        ...corsHeaders,
        'Set-Cookie': 'app_session=mock-session; Path=/; HttpOnly; SameSite=Lax',
      },
      contentType: 'application/json',
      body: JSON.stringify(submitStatus === 200 || submitStatus === 201
        ? { data: { user, csrfToken: sessionCsrfToken } }
        : { error: { code: 'INVALID_CREDENTIALS', message: 'The email or password is invalid.' } }),
    })
  })

  return calls
}

test('login bootstraps CSRF before credentials and coalesces duplicate submits in the StrictMode app', async ({ page }) => {
  const calls = await mockAuthApi(page)
  await page.goto('/login')
  await page.getByLabel('Email').fill(user.email)
  await page.getByRole('textbox', { name: 'Password', exact: true }).fill('TestPass123')

  await page.evaluate(() => {
    const form = document.querySelector('form')
    form.requestSubmit()
    form.requestSubmit()
  })

  await expect(page).toHaveURL(/\/dashboard$/)
  expect(calls).toEqual(['csrf', 'login'])
})

test('registration bootstraps CSRF before submitting account details', async ({ page }) => {
  const calls = await mockAuthApi(page, { submitStatus: 201 })
  await page.goto('/register')
  await page.getByLabel('Full name').fill('Test User')
  await page.getByLabel('Email').fill('new-user@example.test')
  await page.getByRole('textbox', { name: 'Password', exact: true }).fill('TestPass123')
  await page.getByRole('textbox', { name: 'Confirm password', exact: true }).fill('TestPass123')
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Create account' }).click()

  await expect(page).toHaveURL(/\/dashboard$/)
  expect(calls).toEqual(['csrf', 'register'])
})

test('a late initial /me response cannot overwrite the user who just logged in', async ({ page }) => {
  const calls = await mockAuthApi(page, {
    meDelayMs: 500,
    meStatus: 200,
    meUser: { name: 'Previous User', email: 'previous@example.test', roles: ['USER'] },
  })
  await page.goto('/login')
  await page.getByLabel('Email').fill(user.email)
  await page.getByRole('textbox', { name: 'Password', exact: true }).fill('TestPass123')
  await page.getByRole('button', { name: 'Continue' }).click()

  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.getByText('Test User · test@example.test')).toBeVisible()
  expect(calls).toEqual(['csrf', 'login'])
})

test('bootstrap failure is actionable and does not submit credentials', async ({ page }) => {
  const calls = await mockAuthApi(page, { bootstrapStatus: 503 })
  await page.goto('/login')
  await page.getByLabel('Email').fill(user.email)
  await page.getByRole('textbox', { name: 'Password', exact: true }).fill('TestPass123')
  await page.getByRole('button', { name: 'Continue' }).click()

  await expect(page.getByRole('alert')).toContainText('Could not prepare a secure authentication request')
  expect(calls).toEqual(['csrf'])
})
