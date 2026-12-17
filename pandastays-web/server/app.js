import crypto from 'crypto'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import dotenv from 'dotenv'

import paymentsRouter from './routes/payments.js'
import webhooksRouter from './routes/webhooks.js'
import receiptsRouter from './routes/receipts.js'
import adminRouter from './routes/admin.js'
import staysRouter from './routes/stays.js'
import { reconcilePayments } from './services/reconciliation.js'

dotenv.config()

export const isDev = process.env.NODE_ENV === 'development'
export const paymentsEnabled = process.env.PAYMENTS_ENABLED !== 'false'

/**
 * Returns required environment variable names that are missing outside explicit development mode.
 */
export function getMissingRequiredEnv() {
  if (isDev) return []
  const missing = []
  if (paymentsEnabled && !process.env.LENCO_SECRET_KEY) missing.push('LENCO_SECRET_KEY')
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) missing.push('SUPABASE_SERVICE_ROLE_KEY')
  return missing
}

const app = express()

// Trust upstream proxy (Vercel, Railway, Render, AWS ALB)
// Ensures express-rate-limit identifies client IP instead of sharing one proxy IP
app.set('trust proxy', 1)

// Security headers
app.use(helmet())

// Allowed origins: explicit ALLOWED_ORIGINS + automatic Vercel host / same-origin support
const configuredOrigins = new Set(
  (process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean)
    : ['http://localhost:5173', 'http://127.0.0.1:5173'])
)

if (process.env.VERCEL_URL) {
  configuredOrigins.add(`https://${process.env.VERCEL_URL}`)
}
if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
  configuredOrigins.add(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`)
}

app.use(
  cors((req, callback) => {
    const origin = req.headers.origin
    const host = req.headers['x-forwarded-host'] || req.headers.host

    // Allow requests with no Origin (webhooks, server-to-server, curl, mobile apps)
    if (!origin) {
      return callback(null, { origin: true, credentials: true })
    }

    // Allow explicitly configured origins or exact same-origin requests on Vercel / custom domains
    const isSameOrigin = host && (origin === `https://${host}` || origin === `http://${host}`)
    if (configuredOrigins.has(origin) || isSameOrigin) {
      return callback(null, { origin: true, credentials: true })
    }

    return callback(new Error(`Origin ${origin} not allowed by CORS`))
  })
)

// Body parser with raw body buffer for HMAC signature verification
app.use(
  express.json({
    verify: (req, res, buf) => {
      req.rawBody = buf
    }
  })
)

// Global API rate limiter (100 requests per 15 minutes)
const globalApiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' }
})

// Stricter rate limiter for MoMo payment initiation (5 requests per minute per IP)
const momoLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many payment attempts, please wait a minute.' }
})

// Stricter rate limiter for receipt verification (30 requests per minute per IP)
const verifyLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many verification requests, please try again shortly.' }
})

// Health Check Endpoint (served at both /health and /api/health)
const healthHandler = (req, res) => {
  res.json({
    status: 'healthy',
    paymentsEnabled,
    runtime: process.env.VERCEL ? 'vercel-serverless' : 'node-server',
    timestamp: new Date().toISOString(),
    service: 'PandaStays API Gateway'
  })
}
app.get('/health', healthHandler)
app.get('/api/health', healthHandler)

// Secret-guarded reconciliation trigger for serverless cron (Vercel Cron / cron-job.org)
const reconcileHandler = async (req, res) => {
  const secret = process.env.CRON_SECRET || ''
  if (!secret) {
    return res.status(503).json({ error: 'Reconciliation trigger is not configured' })
  }

  const authHeader = String(req.headers.authorization || '')
  const expected = `Bearer ${secret}`
  const a = Buffer.from(authHeader, 'utf8')
  const b = Buffer.from(expected, 'utf8')

  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  try {
    const result = await reconcilePayments()
    return res.json({ success: true, ...result })
  } catch (err) {
    console.error('[Cron Reconcile] error:', err)
    return res.status(500).json({ error: 'Reconciliation failed' })
  }
}
app.get('/api/internal/reconcile', reconcileHandler)
app.post('/api/internal/reconcile', reconcileHandler)

// Domain Routers
app.use('/api', globalApiLimiter)
app.use('/api/payments/momo', momoLimiter)
app.use('/api/payments', paymentsRouter)
app.use('/api/webhooks', webhooksRouter)
app.use('/api/receipts/verify', verifyLimiter)
app.use('/api/receipts', receiptsRouter)
app.use('/api/stays', staysRouter)
app.use('/api/admin', adminRouter)

// Global 404 Handler
app.use((req, res) => {
  res.status(404).json({ error: 'Endpoint not found' })
})

// Global Error Handler (never leaks err.message to client)
app.use((err, req, res, next) => {
  console.error('Unhandled server error:', err)
  res.status(500).json({ error: 'Internal server error' })
})

export default app
