export function deriveGiveawayStatus(giveaway, now = new Date()) {
  if (!giveaway || giveaway.status === 'DRAFT' || giveaway.status === 'ARCHIVED') {
    return giveaway?.status || 'DRAFT'
  }

  const startAt = giveaway.startAt instanceof Date
    ? giveaway.startAt
    : new Date(giveaway.startAt)
  const endAt = giveaway.endAt instanceof Date
    ? giveaway.endAt
    : new Date(giveaway.endAt)
  const timestamp = now instanceof Date ? now.getTime() : new Date(now).getTime()

  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) {
    return giveaway.status
  }
  if (timestamp < startAt.getTime()) return 'UPCOMING'
  if (timestamp <= endAt.getTime()) return 'ACTIVE'
  return 'ENDED'
}
