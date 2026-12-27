import { test, expect } from '@playwright/test'

test('published winners render without private fields', async ({ page }) => {
  await page.route('**/api/v1/giveaways/slug/**', async (route) => {
    const url = route.request().url()
    if (url.includes('/winners')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: [{
              prizeId: '507f1f77bcf86cd799439011',
              prizeName: 'Test Prize',
              displayName: 'A***1',
              publicationStatus: 'PUBLISHED',
              selectedAt: '2026-12-20T00:00:00.000Z',
            }],
            publicationStatus: 'PUBLISHED',
            publicationDate: '2026-12-20T00:00:00.000Z',
            giveawayTitle: 'Test Giveaway',
          },
        }),
      })
      return
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          _id: '507f1f77bcf86cd799439012',
          title: 'Test Giveaway',
          slug: 'test-giveaway',
          description: 'A test giveaway',
          status: 'ENDED',
          startAt: '2026-12-01T00:00:00.000Z',
          endAt: '2026-12-20T00:00:00.000Z',
          winnersPublished: true,
          prizes: [{ _id: '507f1f77bcf86cd799439011', name: 'Test Prize', prizeType: 'PHYSICAL', winnerCount: 1 }],
        },
      }),
    })
  })

  await page.goto('/giveaways/test-giveaway')
  await expect(page.getByText('A***1')).toBeVisible()
  await expect(page.getByText('Test Prize').first()).toBeVisible()
  await expect(page.getByText(/email|phone|address/i)).not.toBeVisible()
})
