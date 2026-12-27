import { test, expect } from '@playwright/test'

test('homepage renders demo giveaway catalogue and accessible navigation', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Find something worth entering.' })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'ALL' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('article')).toHaveCount(6)
  await expect(page.getByRole('link', { name: 'Winners' }).first()).toBeVisible()
})

test('status filters and FAQ navigation work', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('tab', { name: 'UPCOMING' }).click()
  await expect(page.getByRole('tab', { name: 'UPCOMING' })).toHaveAttribute('aria-selected', 'true')
  await page.getByRole('link', { name: 'FAQ' }).first().click()
  await expect(page.locator('#faq-title')).toBeAttached()
})

test('detail route shows an honest unavailable participation state', async ({ page }) => {
  await page.goto('/giveaways/iphone-15-pro')
  await expect(page.getByRole('heading', { name: 'iPhone 15 Pro' })).toBeVisible()
  await expect(page.getByText(/No authentication, wallet deduction, participation record/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Demo only — account unavailable' })).toBeDisabled()
})

test('unknown route provides a useful return action', async ({ page }) => {
  await page.goto('/not-a-real-route')
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Return to Giveaway Home' })).toBeVisible()
})

test('login and registration screens validate honestly', async ({ page }) => {
  await page.goto('/login')
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByText('Enter a valid email address.')).toBeVisible()

  await page.goto('/register')
  await expect(page.getByRole('heading', { name: 'Create account' })).toBeVisible()
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByText('Enter your full name.')).toBeVisible()
})

test('dashboard redirects unauthenticated users to login', async ({ page }) => {
  await page.goto('/dashboard')
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
})

test('claim screen provides physical and digital forms without submission', async ({ page }) => {
  await page.goto('/giveaways/demo-giveaway/claim')
  await expect(page.getByRole('heading', { name: 'Claim information' })).toBeVisible()
  await expect(page.getByText('Eligibility not verified')).toBeVisible()
  await page.getByRole('tab', { name: 'Digital prize' }).click()
  await expect(page.getByRole('textbox', { name: 'Recipient email', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Review claim' }).click()
  await expect(page.getByText('Enter a valid recipient email.')).toBeVisible()
})

test('mobile navigation opens and closes accessibly', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const menu = page.getByRole('button', { name: 'Open navigation menu' })
  await menu.click()
  await expect(page.getByRole('button', { name: 'Close navigation menu' })).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Open navigation menu' })).toHaveAttribute('aria-expanded', 'false')
})

for (const width of [320, 360, 390, 430, 768, 1024, 1280, 1365, 1440, 1920]) {
  test(`homepage has no horizontal overflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/')
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(1)
  })
}

for (const width of [320, 360, 390, 430, 768, 1024, 1280, 1365, 1440, 1920]) {
  test(`new user pages have no horizontal overflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    for (const path of ['/login', '/register', '/dashboard', '/giveaways/demo-giveaway/claim']) {
      await page.goto(path)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow, `${path} overflowed at ${width}px`).toBeLessThanOrEqual(1)
    }
  })
}

test('admin route redirects unauthenticated users to login', async ({ page }) => {
  await page.route('**/api/v1/auth/me', (route) => route.fulfill({
    status: 401,
    contentType: 'application/json',
    body: JSON.stringify({ error: { code: 'LOGIN_REQUIRED', message: 'Authentication is required.' } }),
  }))
  await page.goto('/admin')
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
})

test('admin route rejects authenticated USER accounts', async ({ page }) => {
  await page.route('**/api/v1/auth/me', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ data: { user: { name: 'Test User', email: 'user@example.com', roles: ['USER'] }, csrfToken: 'test-token' } }),
  }))
  await page.goto('/admin')
  await expect(page.getByRole('heading', { name: 'Unauthorized' })).toBeVisible()
})

test('admin route renders overview for ADMIN accounts', async ({ page }) => {
  await page.route('**/api/v1/auth/me', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ data: { user: { name: 'Admin User', email: 'admin@example.com', roles: ['ADMIN'] }, csrfToken: 'test-token' } }),
  }))
  await page.route('**/api/v1/admin/giveaways*', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      data: {
        items: [],
        pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
        statistics: { total: 0, draft: 0, upcoming: 0, active: 0, ended: 0, archived: 0 },
      },
    }),
  }))
  await page.goto('/admin')
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible()
  await expect(page.getByText('Total giveaways')).toBeVisible()
})

test('admin create form validates fields and supports prize management', async ({ page }) => {
  await page.route('**/api/v1/auth/me', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ data: { user: { name: 'Admin User', email: 'admin@example.com', roles: ['ADMIN'] }, csrfToken: 'test-token' } }),
  }))
  await page.route('**/api/v1/admin/giveaways*', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ data: { items: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 }, statistics: { total: 0, draft: 0, upcoming: 0, active: 0, ended: 0, archived: 0 } } }),
  }))
  await page.goto('/admin')
  await page.getByRole('button', { name: 'Create giveaway' }).click()
  await page.locator('form').getByRole('button', { name: 'Create giveaway' }).click()
  await expect(page.getByText('Giveaway title is required.')).toBeVisible()
  await page.getByRole('button', { name: 'Add prize' }).click()
  await expect(page.getByRole('heading', { name: 'Prize 2' })).toBeVisible()
  await page.getByRole('button', { name: 'Remove' }).last().click()
  await expect(page.getByRole('heading', { name: 'Prize 2' })).not.toBeVisible()
})

test('admin edit form loads existing data and submits an update', async ({ page }) => {
  let updatePayload
  const giveaway = {
    _id: '507f1f77bcf86cd799439011',
    title: 'Existing giveaway',
    slug: 'existing-giveaway',
    description: 'Existing description',
    status: 'DRAFT',
    startAt: '2030-01-01T10:00:00.000Z',
    endAt: '2030-01-02T10:00:00.000Z',
    prizes: [{
      _id: '507f1f77bcf86cd799439012',
      name: 'Existing prize',
      description: 'Prize-specific details',
      prizeType: 'DIGITAL',
      entryCurrency: 'SVEs',
      entryAmount: 25,
      winnerCount: 2,
      position: 3,
      publicReference: 'catalog-ref',
    }],
  }

  await page.route('**/api/v1/auth/me', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ data: { user: { name: 'Admin User', email: 'admin@example.com', roles: ['ADMIN'] }, csrfToken: 'test-token' } }),
  }))
  await page.route('**/api/v1/admin/giveaways*', (route) => {
    if (route.request().method() === 'GET' && route.request().url().endsWith(giveaway._id)) {
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: giveaway }),
      })
      return
    }
    if (route.request().method() === 'PATCH') {
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: giveaway }),
      })
      return
    }
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: { items: [giveaway], pagination: { page: 1, limit: 20, total: 1, totalPages: 1 }, statistics: { total: 1, draft: 1, upcoming: 0, active: 0, ended: 0, archived: 0 } } }),
    })
  })
  await page.route(`**/api/v1/admin/giveaways/${giveaway._id}`, (route) => {
    if (route.request().method() === 'PATCH') {
      updatePayload = route.request().postDataJSON()
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: giveaway }),
      })
      return
    }
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: giveaway }),
    })
  })

  await page.goto('/admin')
  await page.getByRole('button', { name: 'All giveaways', exact: true }).click()
  await page.getByRole('button', { name: 'Edit' }).click()
  await expect(page.getByLabel('Giveaway title')).toHaveValue('Existing giveaway')
  await page.getByLabel('Giveaway title').fill('Updated giveaway')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Giveaway updated successfully.')).toBeVisible()
  expect(updatePayload.prizes[0]).toMatchObject({
    _id: giveaway.prizes[0]._id,
    description: giveaway.prizes[0].description,
    position: giveaway.prizes[0].position,
    publicReference: giveaway.prizes[0].publicReference,
  })
})

for (const width of [320, 360, 390, 768, 1024, 1365, 1920]) {
  test(`admin dashboard has no horizontal overflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.route('**/api/v1/auth/me', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: { user: { name: 'Admin User', email: 'admin@example.com', roles: ['ADMIN'] }, csrfToken: 'test-token' } }),
    }))
    await page.route('**/api/v1/admin/giveaways*', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: { items: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 }, statistics: { total: 0, draft: 0, upcoming: 0, active: 0, ended: 0, archived: 0 } } }),
    }))
    await page.goto('/admin')
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(1)
  })
}
