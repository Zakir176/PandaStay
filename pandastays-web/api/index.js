import app, { getMissingRequiredEnv } from '../server/app.js'

// Keep raw request stream intact so Express captures req.rawBody for Lenco HMAC verification
export const config = {
  api: {
    bodyParser: false
  }
}

export default function handler(req, res) {
  const missing = getMissingRequiredEnv()
  if (missing.length > 0) {
    console.error(`FATAL: Missing required environment variables: ${missing.join(', ')}`)
    return res.status(503).json({ error: 'Backend service is not fully configured yet.' })
  }
  return app(req, res)
}
