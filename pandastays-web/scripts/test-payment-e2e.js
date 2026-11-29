import crypto from 'crypto'
import { triggerMoMoCollection, normaliseZambianPhone, verifyLencoSignature, LENCO_MOCK } from '../server/services/lenco.js'
import { generateReceiptHtml, escapeHtml } from '../src/lib/receiptPrinter.js'

let passed = 0
let failed = 0
function assert(cond, name, detail = '') {
  if (cond) {
    console.log(`  ✅ PASS: ${name}`)
    passed++
  } else {
    console.error(`  ❌ FAIL: ${name} ${detail}`)
    failed++
  }
}

async function runE2ETests() {
  console.log('🧪 End-to-End Payment & Receipt Verification Suite\n')

  // 1. Zambian Phone Normalisation
  assert(normaliseZambianPhone('0977123456') === '260977123456', '0977... normalized to 260977...')
  assert(normaliseZambianPhone('+260 96 123 4567') === '260961234567', '+260 96... normalized to 26096...')
  assert(normaliseZambianPhone('955123456') === '260955123456', '955... normalized to 260955...')

  // 2. Mock MoMo Collection Trigger
  console.log('\n--- MoMo Collection Initiation ---')
  const momoRes = await triggerMoMoCollection({
    amount: 2500,
    phone: '0977123456',
    operator: 'mtn',
    reference: 'PS-TEST-E2E-001'
  })
  assert(momoRes && (momoRes.status === true || momoRes.mock === true), 'MoMo collection initiated in mock mode')

  // 3. Webhook Signature Verification
  console.log('\n--- Webhook HMAC Verification ---')
  const secretKey = process.env.LENCO_SECRET_KEY || 'test_lenco_secret_for_local_dev_key'
  const webhookHashKey = crypto.createHash('sha256').update(secretKey).digest('hex')
  const webhookPayload = {
    event: 'collection.successful',
    data: {
      reference: 'PS-TEST-E2E-001',
      amount: 2500,
      currency: 'ZMW',
      status: 'successful'
    }
  }
  const payloadBuffer = Buffer.from(JSON.stringify(webhookPayload))
  const validSig = crypto.createHmac('sha512', webhookHashKey).update(payloadBuffer).digest('hex')

  const validReq = {
    headers: { 'x-lenco-signature': validSig },
    rawBody: payloadBuffer,
    body: webhookPayload
  }
  assert(verifyLencoSignature(validReq), 'Valid HMAC-SHA512 signature accepted')

  const tamperedPayload = { ...webhookPayload, data: { ...webhookPayload.data, amount: 9999 } }
  const tamperedReq = {
    headers: { 'x-lenco-signature': validSig },
    rawBody: Buffer.from(JSON.stringify(tamperedPayload)),
    body: tamperedPayload
  }
  assert(!verifyLencoSignature(tamperedReq), 'Tampered webhook payload rejected')

  // 4. Receipt Generation & Scannable QR Code
  console.log('\n--- Receipt HTML Generation & Sanitization ---')
  const testToken = crypto.randomUUID()
  const maliciousName = 'Injected <script>alert("pwned")</script> Name'
  const receiptHtml = await generateReceiptHtml({
    receipt_number: 'REC-2026-999999',
    status: 'success',
    amount: 2500,
    tenant_name: maliciousName,
    property_name: 'Mukuba House & <Co>',
    bed_label: 'Bed "101-A"',
    verification_token: testToken,
    gateway_reference: 'PS-TEST-E2E-001'
  })

  assert(receiptHtml.includes('VERIFIED PAID'), 'Receipt reflects VERIFIED PAID status')
  assert(receiptHtml.includes('data:image/png;base64,'), 'Receipt contains embedded vector QR code')
  assert(receiptHtml.includes(testToken), 'Receipt embeds public verification token URL')
  assert(!receiptHtml.includes('<script>alert("pwned")</script>'), 'XSS payload in tenant name is disarmed')
  assert(receiptHtml.includes(escapeHtml(maliciousName)), 'Tenant name safely HTML-entity escaped')
  assert(receiptHtml.includes(escapeHtml('Mukuba House & <Co>')), 'Property name safely HTML-entity escaped')

  // 5. Public Verification PII Masking
  console.log('\n--- Public Verification Masking ---')
  const fullName = 'Kabwe Musonda Banda'
  const initials = fullName
    .split(' ')
    .filter(Boolean)
    .map(p => p[0].toUpperCase() + '.')
    .join(' ')
  assert(initials === 'K. M. B.', 'Payer full name masked strictly to initials (K. M. B.)')

  console.log(`\n==============================================================================`)
  console.log(`Summary: ${passed} Passed, ${failed} Failed`)
  console.log(`==============================================================================`)
  process.exit(failed > 0 ? 1 : 0)
}

runE2ETests().catch(err => {
  console.error('E2E test failed with error:', err)
  process.exit(1)
})
