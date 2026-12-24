import iphone from '../assets/giveaways/optimized/iphone-15-pro.webp'
import watch from '../assets/giveaways/optimized/apple-watch.webp'
import airpods from '../assets/giveaways/optimized/airpods.webp'
import amazon2000 from '../assets/giveaways/optimized/amazon-2000.webp'
import amazon500 from '../assets/giveaways/optimized/amazon-500.webp'
import amazon20 from '../assets/giveaways/optimized/amazon-20.webp'

const demoRules = [
  'Demo eligibility: an eligible VELOOP account in good standing.',
  'The configured fee and currency must be reviewed before participation.',
  'Winner selection occurs after the event ends through an authoritative service.',
  'The claim process and deadline depend on the verified prize and winner state.',
]

export const giveaways = [
  {
    id: 'iphone-15-pro',
    position: '01',
    name: 'iPhone 15 Pro',
    description: 'A flagship upgrade for your everyday.',
    fee: 250,
    currency: 'VEs',
    image: iphone,
    category: 'Technology',
    participants: '2.3K+',
    winners: 1,
    prizeType: 'PHYSICAL',
    startAt: '2026-12-01T00:00:00+05:30',
    endAt: '2026-12-20T23:59:59+05:30',
    eligibility: 'Demo: eligible VELOOP users in good standing.',
    rules: demoRules,
    winnersPublished: false,
  },
  {
    id: 'apple-watch',
    position: '02',
    name: 'Apple Watch',
    description: 'Stay connected, active and in control.',
    fee: 200,
    currency: 'VEs',
    image: watch,
    category: 'Technology',
    participants: '1.8K+',
    winners: 3,
    prizeType: 'PHYSICAL',
    startAt: '2026-12-02T00:00:00+05:30',
    endAt: '2026-12-25T23:59:59+05:30',
    eligibility: 'Demo: eligible VELOOP users in good standing.',
    rules: demoRules,
    winnersPublished: false,
  },
  {
    id: 'airpods',
    position: '03',
    name: 'AirPods',
    description: 'Immersive sound for every moment.',
    fee: 500,
    currency: 'SVEs',
    image: airpods,
    category: 'Audio',
    participants: '1.2K+',
    winners: 5,
    prizeType: 'PHYSICAL',
    startAt: '2026-12-03T00:00:00+05:30',
    endAt: '2026-12-18T23:59:59+05:30',
    eligibility: 'Demo: eligible VELOOP users in good standing.',
    rules: demoRules,
    winnersPublished: false,
  },
  {
    id: 'amazon-2000',
    position: '04',
    name: 'Amazon ₹2,000 voucher',
    description: 'Choose something you have been wanting.',
    fee: 500,
    currency: 'VEs',
    image: amazon2000,
    category: 'Shopping',
    participants: '840+',
    winners: 10,
    prizeType: 'GIFT_CARD',
    startAt: '2026-12-15T00:00:00+05:30',
    endAt: '2026-12-30T23:59:59+05:30',
    eligibility: 'Demo: eligible VELOOP users in good standing.',
    rules: demoRules,
    winnersPublished: false,
  },
  {
    id: 'amazon-500',
    position: '05',
    name: 'Amazon ₹500 voucher',
    description: 'A little extra for your next order.',
    fee: 300,
    currency: 'VEs',
    image: amazon500,
    category: 'Shopping',
    participants: '3.1K+',
    winners: 10,
    prizeType: 'GIFT_CARD',
    startAt: '2026-12-24T00:00:00+05:30',
    endAt: '2027-01-05T23:59:59+05:30',
    eligibility: 'Demo: eligible VELOOP users in good standing.',
    rules: demoRules,
    winnersPublished: false,
  },
  {
    id: 'amazon-20',
    position: '06',
    name: 'Amazon ₹20 voucher',
    description: 'Small rewards, thoughtfully shared.',
    fee: 2000,
    currency: 'Tokens',
    image: amazon20,
    category: 'Shopping',
    participants: '4.4K+',
    winners: 20,
    prizeType: 'GIFT_CARD',
    startAt: '2026-11-10T00:00:00+05:30',
    endAt: '2026-12-01T23:59:59+05:30',
    eligibility: 'Demo: eligible VELOOP users in good standing.',
    rules: demoRules,
    winnersPublished: true,
    winnerSummary: 'Masked demo winners are available in the event history.',
  },
]

export const previousWinners = [
  { id: 'VE****82', prize: 'iPhone 14', giveaway: 'August Reward Rush', date: '05 Aug 2026', category: 'Technology', status: 'DELIVERED' },
  { id: 'VE****19', prize: 'Amazon ₹500 voucher', giveaway: 'July Everyday Rewards', date: '22 Jul 2026', category: 'Shopping', status: 'DELIVERED' },
  { id: 'VE****64', prize: 'Wireless headphones', giveaway: 'June Sound & Savings', date: '14 Jun 2026', category: 'Audio', status: 'DELIVERED' },
]

export function getGiveawayStatus(giveaway, now = Date.now()) {
  const start = Date.parse(giveaway.startAt)
  const end = Date.parse(giveaway.endAt)
  if (now < start) return 'UPCOMING'
  if (now <= end) return 'ACTIVE'
  return 'ENDED'
}

export function getTimeTarget(giveaway, now = Date.now()) {
  const status = getGiveawayStatus(giveaway, now)
  return status === 'UPCOMING' ? giveaway.startAt : giveaway.endAt
}
