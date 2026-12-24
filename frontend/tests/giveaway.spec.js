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
