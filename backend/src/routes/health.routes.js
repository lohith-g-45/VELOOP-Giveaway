import { Router } from 'express'
import { getDatabaseStatus } from '../config/database.js'
import { sendSuccess } from '../utils/apiResponse.js'

const router = Router()

router.get('/', (req, res) => {
  const databaseStatus = getDatabaseStatus()
  const isDatabaseConnected = databaseStatus === 'connected'

  return sendSuccess(
    res,
    {
      status: isDatabaseConnected ? 'ok' : 'degraded',
      api: {
        name: 'VELOOP Giveaway API',
        status: 'running',
      },
      timestamp: new Date().toISOString(),
      database: {
        status: databaseStatus,
      },
    },
    isDatabaseConnected ? 200 : 503,
  )
})

export default router
