import { asyncHandler } from '../utils/asyncHandler.js'
import { verifyAuthentication } from '../integrations/auth/velooppAuth.adapter.js'

export const authenticate = asyncHandler(async (req, res, next) => {
  req.auth = await verifyAuthentication(req)
  next()
})
