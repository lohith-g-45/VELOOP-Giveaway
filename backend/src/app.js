import cors from 'cors'
import express from 'express'
import rateLimit from 'express-rate-limit'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'
import { config } from './config/env.js'
import { errorHandler } from './middleware/errorHandler.js'
import { notFound } from './middleware/notFound.js'
import { requestContext } from './middleware/requestContext.js'
import healthRoutes from './routes/health.routes.js'
import giveawayRoutes from './routes/giveaway.routes.js'
import adminGiveawayRoutes from './routes/admin.giveaway.routes.js'
import adminClaimRoutes from './routes/admin.claim.routes.js'
import participationRoutes from './routes/participation.routes.js'
import claimRoutes from './routes/claim.routes.js'
import authRoutes from './routes/auth.routes.js'

export function createApp() {
  const app = express()

  app.disable('x-powered-by')
  app.use(helmet())
  app.use(cors({
    origin: (origin, callback) => {
      if (!origin || origin === config.frontendUrl) {
        callback(null, true)
        return
      }

      callback(null, false)
    },
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'Idempotency-Key', 'X-CSRF-Token'],
    maxAge: 86400,
  }))
  app.use(requestContext)

  const apiRateLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 100,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => req.path === '/health',
    handler: (req, res) => res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many requests. Please try again later.',
      },
      meta: {
        requestId: res.locals.requestId,
      },
    }),
  })

  app.use('/api', apiRateLimit)
  const sensitiveActionRateLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many requests. Please try again later.',
      },
      meta: {
        requestId: res.locals.requestId,
      },
    }),
  })

  const adminMutationRateLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => req.method === 'GET',
    handler: (req, res) => res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many administrative requests. Please try again later.',
      },
      meta: { requestId: res.locals.requestId },
    }),
  })

  app.use(express.json({ limit: '32kb' }))
  app.use(express.urlencoded({ extended: false, limit: '32kb' }))
  app.use(cookieParser())

  app.use(['/api/v1/admin', '/api/v1/giveaways/participations/me'], (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })

  app.use('/api/health', healthRoutes)
  app.use('/api/v1/auth', authRoutes)
  app.use('/api/v1/giveaways', giveawayRoutes)
  app.use('/api/v1/giveaways/:giveawayId/participate', sensitiveActionRateLimit)
  app.use('/api/v1/giveaways/:giveawayId/claim', sensitiveActionRateLimit)
  app.use('/api/v1/admin', adminMutationRateLimit)
  app.use('/api/v1/admin/giveaways', adminGiveawayRoutes)
  app.use('/api/v1/admin/claims', adminClaimRoutes)
  app.use('/api/v1/giveaways', participationRoutes)
  app.use('/api/v1/giveaways', claimRoutes)
  app.use(notFound)
  app.use(errorHandler)

  return app
}
