import app, { getMissingRequiredEnv, paymentsEnabled } from './app.js'
import { startReconciliationJob } from './services/reconciliation.js'

// Fail closed by default outside explicit development mode
const missing = getMissingRequiredEnv()
if (missing.length > 0) {
  console.error(`FATAL: Missing required environment variables in non-development mode: ${missing.join(', ')}`)
  process.exit(1)
}

const PORT = process.env.PORT || 3001

app.listen(PORT, () => {
  console.log(`PandaStays Backend Service running on port ${PORT} (paymentsEnabled=${paymentsEnabled})`)
  if (paymentsEnabled) {
    // Start background payment reconciliation job (every 30 minutes)
    startReconciliationJob(30 * 60 * 1000)
  } else {
    console.log('PAYMENTS_ENABLED=false: MoMo checkout, webhooks, and reconciliation are paused until Lenco activation.')
  }
})

export default app
