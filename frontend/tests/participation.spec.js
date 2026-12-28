import { expect, test } from '@playwright/test'

const user = {
  id: 'phase-six-user',
  name: 'Test Participant',
  email: 'participant@example.test',
  roles: ['USER'],
}
const sessionCsrfToken = 'B'.repeat(43)
const activeGiveaway = {
  _id: '507f1f77bcf86cd799439011',
  slug: 'phase-six-active',
  title: 'Active test giveaway',
  description: 'Isolated browser fixture.',
  status: 'ACTIVE',
  startAt: '2026-01-01T00:00:00.000Z',
  endAt: '2027-01-01T00:00:00.000Z',
  prizes: [{
    _id: '507f1f77bcf86cd799439012',
    name: 'Test prize',
    description: 'Isolated prize fixture.',
    prizeType: 'DIGITAL',
    entryCurrency: 'VEs',
    entryAmount: 25,
    winnerCount: 1,
  }],
  winnersPublished: false,
  rules: [],
}

async function mockApi(page, {
  authenticated = true,
  giveaway = activeGiveaway,
  myStatus = { participating: false, status: 'NOT_PARTICIPATING' },
  history = { items: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 0 } },
  submit = async () => ({ status: 201, data: { participationId: 'participation-1', status: 'CONFIRMED' } }),
} = {}) {
  const calls = []

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const origin = request.headers().origin || 'http://127.0.0.1:4173'
    const corsHeaders = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'content-type, x-csrf-token, idempotency-key',
    }

    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: corsHeaders })
      return
    }

    const path = new URL(request.url()).pathname
    if (path.endsWith('/auth/me')) {
      await route.fulfill({
        status: authenticated ? 200 : 401,
        headers: corsHeaders,
        contentType: 'application/json',
        body: JSON.stringify(authenticated
          ? { data: { user, csrfToken: sessionCsrfToken } }
          : { error: { code: 'LOGIN_REQUIRED', message: 'Authentication is required.' } }),
      })
      return
    }
    if (path.endsWith(`/giveaways/slug/${giveaway.slug}`)) {
      await route.fulfill({ status: 200, headers: corsHeaders, contentType: 'application/json', body: JSON.stringify({ data: giveaway }) })
      return
    }
    if (path.endsWith('/my-status')) {
      calls.push('my-status')
      await route.fulfill({ status: 200, headers: corsHeaders, contentType: 'application/json', body: JSON.stringify({ data: myStatus }) })
      return
    }
    if (path.endsWith('/participate') && request.method() === 'POST') {
      calls.push('participate')
      expect(request.headers()['x-csrf-token']).toBe(sessionCsrfToken)
      expect(request.headers()['idempotency-key']).toBeTruthy()
      const result = await submit(request)
      await route.fulfill({
        status: result.status,
        headers: corsHeaders,
        contentType: 'application/json',
        body: JSON.stringify(result.status >= 200 && result.status < 300
          ? { data: result.data }
          : { error: { code: result.code, message: result.message } }),
      })
      return
    }
    if (path.endsWith('/giveaways/participations/me')) {
      calls.push('history')
      await route.fulfill({ status: 200, headers: corsHeaders, contentType: 'application/json', body: JSON.stringify({ data: history }) })
      return
    }

    await route.fulfill({
      status: 404,
      headers: corsHeaders,
      contentType: 'application/json',
      body: JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Not found.' } }),
    })
  })

  return calls
}

test('active giveaway requires sign-in before enabling participation', async ({ page }) => {
  await mockApi(page, { authenticated: false })
  await page.goto('/giveaways/phase-six-active')

  await expect(page.getByRole('link', { name: 'Sign in to participate' })).toBeVisible()
  await expect(page.getByText('Participation is not recorded until the backend confirms it.')).toBeVisible()
})

test('participation submits once, shows loading, and confirms only a successful backend response', async ({ page }) => {
  let submissions = 0
  const calls = await mockApi(page, {
    submit: async () => {
      submissions += 1
      await new Promise((resolve) => setTimeout(resolve, 300))
      return {
        status: 201,
        data: { participationId: 'participation-1', status: 'CONFIRMED' },
      }
    },
  })

  await page.goto('/giveaways/phase-six-active')
  const button = page.getByRole('button', { name: /^Join Giveaway/ })
  await expect(button).toBeVisible()
  await button.click()
  await page.getByRole('button', { name: 'Confirm & Join' }).click()
  await expect(page.getByRole('button', { name: 'Joining Giveaway…' })).toBeVisible()
  await page.getByRole('button', { name: 'Joining Giveaway…' }).evaluate((element) => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })

  await expect(page.getByText(/The backend confirmed your participation/)).toBeVisible()
  expect(submissions).toBe(1)
  expect(calls.filter((call) => call === 'participate')).toHaveLength(1)
})

test('backend wallet rejection is visible and never presented as successful participation', async ({ page }) => {
  await mockApi(page, {
    submit: async () => ({
      status: 503,
      code: 'WALLET_UNAVAILABLE',
      message: 'The VELOOP wallet integration is unavailable.',
    }),
  })
  await page.goto('/giveaways/phase-six-active')
  await page.getByRole('button', { name: /^Join Giveaway/ }).click()
  await page.getByRole('button', { name: 'Confirm & Join' }).click()

  await expect(page.getByRole('alert')).toContainText('No entry or deduction was recorded')
  await expect(page.getByText(/backend confirmed your participation/i)).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Join Giveaway/ })).toBeEnabled()
})

test('existing pending participation prevents another submission', async ({ page }) => {
  const calls = await mockApi(page, {
    myStatus: { participating: false, status: 'PENDING' },
  })
  await page.goto('/giveaways/phase-six-active')

  await expect(page.getByRole('button', { name: 'Already participating' })).toBeDisabled()
  await expect(page.getByText(/existing PENDING participation/)).toBeVisible()
  expect(calls).not.toContain('participate')
})

test('upcoming giveaway does not expose a participation action', async ({ page }) => {
  await mockApi(page, {
    giveaway: { ...activeGiveaway, status: 'UPCOMING' },
  })
  await page.goto('/giveaways/phase-six-active')

  await expect(page.getByRole('button', { name: 'Participation not open yet' })).toBeDisabled()
  await expect(page.getByRole('button', { name: /^Join Giveaway/ })).toHaveCount(0)
})

test('dashboard renders an empty participation history from the API', async ({ page }) => {
  const calls = await mockApi(page)
  await page.goto('/dashboard')

  await expect(page.getByRole('heading', { name: 'No participation records' })).toBeVisible()
  await expect(page.getByText('Participation records', { exact: true })).toBeVisible()
  expect(calls).toContain('history')
})

test('dashboard shows only returned participation, lifecycle, prize, and published winner data', async ({ page }) => {
  const joinedAt = '2026-12-27T10:30:00.000Z'
  await mockApi(page, {
    history: {
      items: [{
        id: 'participation-1',
        status: 'CONFIRMED',
        joinedAt,
        entryRequirement: { amount: 25, currency: 'VEs', illustrative: true },
        giveaway: { title: 'Returned giveaway', slug: 'returned-giveaway', status: 'ENDED' },
        prize: { name: 'Returned prize', prizeType: 'DIGITAL' },
        winnerStatus: 'PUBLISHED',
        winnerDisplayId: 'Winner-17',
      }],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    },
  })
  await page.goto('/dashboard')

  await expect(page.getByRole('heading', { name: 'Returned giveaway' })).toBeVisible()
  await expect(page.getByText('Returned prize')).toBeVisible()
  await expect(page.getByText('CONFIRMED')).toBeVisible()
  await expect(page.getByText('ENDED')).toBeVisible()
  await expect(page.getByText('You are a published winner')).toBeVisible()
  await expect(page.getByText(/25 VEs — illustrative only/)).toBeVisible()
})

test('participation history remains usable on a narrow viewport', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 })
  await mockApi(page, {
    history: {
      items: [{
        id: 'participation-1',
        status: 'CONFIRMED',
        joinedAt: '2026-12-27T10:30:00.000Z',
        giveaway: { title: 'Narrow screen giveaway', slug: 'narrow-screen', status: 'ENDED' },
        prize: { name: 'Narrow screen prize', prizeType: 'DIGITAL' },
        winnerStatus: 'NOT_PUBLISHED',
      }],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    },
  })
  await page.goto('/dashboard')

  await expect(page.getByRole('heading', { name: 'Narrow screen giveaway' })).toBeVisible()
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(1)
})
