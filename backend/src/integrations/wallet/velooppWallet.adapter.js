import { createHash } from 'node:crypto'
import { ApiError } from '../../utils/apiError.js'

export function assertWalletAvailable() {
  const testMode = process.env.NODE_ENV === 'test'
    && ['success', 'failure'].includes(process.env.TEST_WALLET_MODE)

  if (!testMode) {
    throw new ApiError(503, 'WALLET_UNAVAILABLE', 'The VELOOP wallet integration is unavailable.')
  }
}

export async function debitEntryFee({ userId, giveawayId, currency, amount, idempotencyKey }) {
  if (process.env.NODE_ENV === 'test') {
    const mode = process.env.TEST_WALLET_MODE || 'unavailable'
    if (mode === 'success') {
      return {
        confirmed: true,
        providerReference: `test-wallet-${createHash('sha256').update(idempotencyKey).digest('hex')}`,
      }
    }
    if (mode === 'failure') {
      throw new ApiError(402, 'WALLET_DEBIT_FAILED', 'The wallet could not confirm the entry fee.')
    }
  }

  throw new ApiError(503, 'WALLET_UNAVAILABLE', 'The VELOOP wallet integration is unavailable.')
}
