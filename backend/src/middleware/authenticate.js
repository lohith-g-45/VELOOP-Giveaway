import { asyncHandler } from '../utils/asyncHandler.js'
import { verifySessionToken } from '../services/sessionAuth.js'

export const authenticate = asyncHandler(async (req, res, next) => {
  req.auth = await verifySessionToken(req)
  next()
})
