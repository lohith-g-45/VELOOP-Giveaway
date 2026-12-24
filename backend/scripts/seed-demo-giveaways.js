import 'dotenv/config'
import mongoose from 'mongoose'
import { Giveaway } from '../src/models/Giveaway.js'

const nodeEnv = process.env.NODE_ENV ?? 'development'
const mongodbUri = process.env.MONGODB_URI?.trim()

if (nodeEnv === 'production') {
  console.error('Demo seeding is refused in NODE_ENV=production.')
  process.exit(1)
}

if (!mongodbUri) {
  console.error('MONGODB_URI is required for demo seeding.')
  process.exit(1)
}

const demos = [
  ['iphone-15-pro', 'DEMO: iPhone 15 Pro', 'Physical prize demo fixture.', 'ENDED', '2026-12-01T00:00:00+05:30', '2026-12-20T23:59:59+05:30', 'PHYSICAL', 250, 'VEs', 1],
  ['apple-watch', 'DEMO: Apple Watch', 'Physical prize demo fixture.', 'ACTIVE', '2026-12-02T00:00:00+05:30', '2026-12-25T23:59:59+05:30', 'PHYSICAL', 200, 'VEs', 3],
  ['airpods', 'DEMO: AirPods', 'Physical prize demo fixture.', 'ENDED', '2026-12-03T00:00:00+05:30', '2026-12-18T23:59:59+05:30', 'PHYSICAL', 500, 'SVEs', 5],
  ['amazon-2000', 'DEMO: Amazon ₹2,000 voucher', 'Gift-card prize demo fixture.', 'ACTIVE', '2026-12-15T00:00:00+05:30', '2026-12-30T23:59:59+05:30', 'GIFT_CARD', 500, 'VEs', 10],
  ['amazon-500', 'DEMO: Amazon ₹500 voucher', 'Gift-card prize demo fixture.', 'UPCOMING', '2026-12-24T00:00:00+05:30', '2027-01-05T23:59:59+05:30', 'GIFT_CARD', 300, 'VEs', 10],
  ['amazon-20', 'DEMO: Amazon ₹20 voucher', 'Gift-card prize demo fixture.', 'ENDED', '2026-11-10T00:00:00+05:30', '2026-12-01T23:59:59+05:30', 'GIFT_CARD', 2000, 'Tokens', 20],
]

try {
  await mongoose.connect(mongodbUri, { serverSelectionTimeoutMS: 5000 })

  for (const [slug, title, description, status, startAt, endAt, prizeType, entryAmount, entryCurrency, winnerCount] of demos) {
    await Giveaway.updateOne(
      { slug },
      {
        $set: {
          title,
          slug,
          description,
          status,
          startAt: new Date(startAt),
          endAt: new Date(endAt),
          eligibility: 'Demo fixture: eligible VELOOP users only after approved integration.',
          rules: ['Demo data only.', 'No live wallet debit or winner publication is performed by this seed.'],
          prizes: [{
            name: title.replace(/^DEMO:\s*/, ''),
            description,
            prizeType,
            entryCurrency,
            entryAmount,
            winnerCount,
            position: 1,
          }],
          winnersPublished: false,
        },
      },
      { upsert: true, runValidators: true },
    )
  }

  console.info(`Seeded ${demos.length} explicitly labelled demo giveaways.`)
} catch (error) {
  console.error('Demo seed failed:', error instanceof Error ? error.message : 'Unknown error')
  process.exitCode = 1
} finally {
  await mongoose.disconnect()
}
