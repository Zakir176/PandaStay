/**
 * Round 6 / Go-Live Readiness regression tests.
 * Verifies:
 *  - Clean removal of hardcoded demo strings across app views
 *  - Property onboarding modal + multi-property actions
 *  - package.json start script
 *  - PAYMENTS_ENABLED=false production startup & fail-closed Supabase key guard
 *  - Public /privacy, /terms, /contact routes and footer links
 */
import fs from 'fs'
import path from 'path'
import { spawn } from 'child_process'
import { fileURLToPath } from 'url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8')

let passed = 0
let failed = 0
function assert(ok, name, detail = '') {
  if (ok) {
    console.log(`  ✅ PASS: ${name}`)
    passed++
  } else {
    console.error(`  ❌ FAIL: ${name}${detail ? ` — ${detail}` : ''}`)
    failed++
  }
}

console.log('🧪 Round 6 / Go-Live readiness regression suite\n')

// 1. Demo strings removed from operational app views
console.log('--- R6-1: Demo data cleanup ---')
const srcFiles = []
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name)
    if (e.isDirectory()) walk(full)
    else if (/\.(js|vue)$/.test(e.name)) srcFiles.push(full)
  }
}
walk(path.join(root, 'src'))

const appFiles = srcFiles.filter(f => {
  const rel = path.relative(root, f).replace(/\\/g, '/')
  return !rel.includes('src/constants/') && !rel.endsWith('LandingPage.vue')
})

const bannedStrings = ['Mukuba House', 'Plot 402', 'Mwamba Kaunda', 'Lusaka Northmead', 'Mukuba Accommodations']
for (const banned of bannedStrings) {
  const hits = appFiles
    .filter(f => fs.readFileSync(f, 'utf8').includes(banned))
    .map(f => path.relative(root, f))
  assert(hits.length === 0, `"${banned}" absent from app views & store`, hits.join(', '))
}

// 2. Onboarding & multi-property support
console.log('\n--- R6-2: Property onboarding & multi-property ---')
assert(fs.existsSync(path.join(root, 'src/components/CreatePropertyModal.vue')), 'CreatePropertyModal.vue exists')
const storeSrc = read('src/lib/store.js')
assert(storeSrc.includes('const createProperty ='), 'store.js exports createProperty action')
assert(storeSrc.includes('const switchProperty ='), 'store.js exports switchProperty action')
assert(storeSrc.includes('properties: []'), 'store.js tracks properties array')
const layoutSrc = read('src/layouts/AppLayout.vue')
assert(layoutSrc.includes('CreatePropertyModal'), 'AppLayout mounts CreatePropertyModal')
assert(layoutSrc.includes('needsFirstProperty'), 'AppLayout gates brand-new landlords into property creation')

// 3. Legal & contact pages
console.log('\n--- R6-3: Legal & contact pages ---')
const routerSrc = read('src/router/index.js')
const landingSrc = read('src/views/LandingPage.vue')
for (const route of ['/privacy', '/terms', '/contact']) {
  assert(routerSrc.includes(`path: '${route}'`), `router registers ${route}`)
  assert(landingSrc.includes(`to="${route}"`), `LandingPage links to ${route}`)
}

// 4. Production server scripts & PAYMENTS_ENABLED=false mode
console.log('\n--- R6-4: Production start & PAYMENTS_ENABLED mode ---')
const pkg = JSON.parse(read('package.json'))
assert(pkg.scripts?.start === 'node server/index.js', 'package.json has "start": "node server/index.js"')

// Fail-closed test: PAYMENTS_ENABLED=false STILL requires SUPABASE_SERVICE_ROLE_KEY in production
const failProc = spawn('node', ['server/index.js'], {
  cwd: root,
  env: {
    ...process.env,
    DOTENV_CONFIG_PATH: '.env.nonexistent',
    NODE_ENV: 'production',
    PAYMENTS_ENABLED: 'false',
    LENCO_SECRET_KEY: '',
    SUPABASE_SERVICE_ROLE_KEY: ''
  }
})
let failOutput = ''
failProc.stderr.on('data', d => (failOutput += d.toString()))
failProc.stdout.on('data', d => (failOutput += d.toString()))
const failCode = await new Promise(r => failProc.on('close', r))
assert(failCode === 1 && failOutput.includes('SUPABASE_SERVICE_ROLE_KEY'), 'PAYMENTS_ENABLED=false still fails closed without SUPABASE_SERVICE_ROLE_KEY')

// Boot test: PAYMENTS_ENABLED=false boots cleanly in production without LENCO_SECRET_KEY when SUPABASE_SERVICE_ROLE_KEY is set
const testPort = 39000 + Math.floor(Math.random() * 1000)
const bootProc = spawn('node', ['server/index.js'], {
  cwd: root,
  env: {
    ...process.env,
    DOTENV_CONFIG_PATH: '.env.nonexistent',
    NODE_ENV: 'production',
    PORT: String(testPort),
    PAYMENTS_ENABLED: 'false',
    LENCO_SECRET_KEY: '',
    SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key-for-boot-check',
    VITE_SUPABASE_URL: 'https://example.supabase.co'
  }
})

let bootReady = false
let bootLogs = ''
await new Promise((resolve) => {
  const timeout = setTimeout(resolve, 4000)
  bootProc.stdout.on('data', (d) => {
    const text = d.toString()
    bootLogs += text
    if (text.includes('running on port')) {
      bootReady = true
      clearTimeout(timeout)
      resolve()
    }
  })
  bootProc.stderr.on('data', (d) => {
    bootLogs += d.toString()
  })
  bootProc.on('close', () => {
    clearTimeout(timeout)
    resolve()
  })
})

assert(bootReady, 'Server boots in production with PAYMENTS_ENABLED=false and no LENCO_SECRET_KEY', bootLogs.trim())

if (bootReady) {
  try {
    const healthRes = await fetch(`http://127.0.0.1:${testPort}/health`)
    const healthJson = await healthRes.json()
    assert(healthRes.status === 200 && healthJson.paymentsEnabled === false, '/health reports paymentsEnabled: false')

    const statusRes = await fetch(`http://127.0.0.1:${testPort}/api/payments/status`)
    const statusJson = await statusRes.json()
    assert(statusRes.status === 200 && statusJson.paymentsEnabled === false, '/api/payments/status reports paymentsEnabled: false')

    const webhookRes = await fetch(`http://127.0.0.1:${testPort}/api/webhooks/lenco`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'collection.successful' })
    })
    assert(webhookRes.status === 503, '/api/webhooks/lenco returns 503 when PAYMENTS_ENABLED=false', `got ${webhookRes.status}`)

    const apiHealthRes = await fetch(`http://127.0.0.1:${testPort}/api/health`)
    const apiHealthJson = await apiHealthRes.json()
    assert(apiHealthRes.status === 200 && apiHealthJson.status === 'healthy', '/api/health returns healthy')

    const reconcileRes = await fetch(`http://127.0.0.1:${testPort}/api/internal/reconcile`)
    assert(reconcileRes.status === 503, '/api/internal/reconcile fails closed (503) when CRON_SECRET is unset', `got ${reconcileRes.status}`)
  } finally {
    bootProc.kill()
  }
}

console.log(`\nSummary: ${passed} Passed, ${failed} Failed`)
process.exit(failed > 0 ? 1 : 0)
