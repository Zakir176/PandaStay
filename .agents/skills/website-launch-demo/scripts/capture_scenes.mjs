#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

function loadPlaywright() {
  const candidates = [
    path.resolve(process.cwd(), 'launch-video-studio', 'package.json'),
    path.resolve(process.cwd(), 'package.json'),
    import.meta.url,
  ];
  for (const candidate of candidates) {
    try {
      if (candidate !== import.meta.url && !fs.existsSync(candidate)) continue;
      const req = createRequire(candidate);
      return req('playwright');
    } catch {
      // try next resolution root
    }
  }
  throw new Error(
    'Playwright not found. Run `npm install` in `./launch-video-studio` first.'
  );
}

function parseArgs(argv) {
  const args = {
    url: 'http://localhost:5173',
    config: null,
    setup: null,
    outDir: './launch-video-studio/public/clips',
  };
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i];
    const v = argv[i + 1];
    if (k === '--url' && v) {
      args.url = v;
      i++;
    } else if (k === '--config' && v) {
      args.config = v;
      i++;
    } else if (k === '--setup' && v) {
      args.setup = v;
      i++;
    } else if (k === '--out-dir' && v) {
      args.outDir = v;
      i++;
    }
  }
  return args;
}

/**
 * Injects a high-contrast macOS-style SVG pointer cursor with:
 * - Crisp dark fill + white 2px outline + drop shadow so it stands out on both light & dark UIs
 * - Subtle accent spotlight halo around the tip
 * - Double concentric expanding click ripples
 * - Optional floating pill badge ("Clicked: Rooms & Beds") to highlight tab/button clicks clearly
 * - Scroll-wheel pulse ring whenever smooth scrolling is active
 */
async function injectCursor(page, accent = '#34A864', startPos = { x: 720, y: 420 }) {
  await page.evaluate(
    ({ color, sx, sy }) => {
      if (document.getElementById('__demo_cursor_root')) return;

      const root = document.createElement('div');
      root.id = '__demo_cursor_root';
      Object.assign(root.style, {
        position: 'fixed',
        top: '0',
        left: '0',
        width: '0',
        height: '0',
        pointerEvents: 'none',
        zIndex: '2147483647',
      });
      document.body.appendChild(root);

      // Soft ambient spotlight halo
      const halo = document.createElement('div');
      halo.id = '__demo_cursor_halo';
      Object.assign(halo.style, {
        position: 'fixed',
        left: `${sx}px`,
        top: `${sy}px`,
        width: '44px',
        height: '44px',
        borderRadius: '50%',
        background: `radial-gradient(circle, ${color}44 0%, ${color}12 55%, transparent 75%)`,
        border: `1.5px solid ${color}66`,
        pointerEvents: 'none',
        transform: 'translate(-50%, -50%) scale(1)',
        transition: 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease',
      });
      root.appendChild(halo);

      // High-contrast crisp SVG pointer arrow
      const pointer = document.createElement('div');
      pointer.id = '__demo_cursor_arrow';
      Object.assign(pointer.style, {
        position: 'fixed',
        left: `${sx}px`,
        top: `${sy}px`,
        width: '32px',
        height: '32px',
        pointerEvents: 'none',
        transform: 'translate(-4px, -3px) scale(1)',
        transformOrigin: '4px 3px',
        filter: 'drop-shadow(0 5px 10px rgba(0,0,0,0.42))',
        transition: 'transform 120ms cubic-bezier(0.22, 1, 0.36, 1)',
      });
      pointer.innerHTML = `
        <svg width="32" height="32" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M5.5 3.5L22.5 14.2L14.4 15.8L10.8 23.5L5.5 3.5Z" fill="#0B1912" stroke="#FFFFFF" stroke-width="2.2" stroke-linejoin="round"/>
          <circle cx="6.2" cy="4.4" r="1.8" fill="${color}"/>
        </svg>
      `;
      root.appendChild(pointer);

      window.__demoCursorPos = { x: sx, y: sy };

      window.__demoMoveCursor = (x, y) => {
        window.__demoCursorPos = { x, y };
        halo.style.left = `${x}px`;
        halo.style.top = `${y}px`;
        pointer.style.left = `${x}px`;
        pointer.style.top = `${y}px`;
      };

      window.__demoSetScrolling = (active) => {
        if (active) {
          halo.style.transform = 'translate(-50%, -50%) scale(1.45)';
          halo.style.border = `2px dashed ${color}`;
        } else {
          halo.style.transform = 'translate(-50%, -50%) scale(1)';
          halo.style.border = `1.5px solid ${color}66`;
        }
      };

      window.__demoShowClickLabel = (x, y, label) => {
        if (!label) return;
        const tag = document.createElement('div');
        tag.textContent = label;
        const inLeftSidebar = x < 260;
        const placeLeft = !inLeftSidebar && x > window.innerWidth - 260;
        const placeTop = y > window.innerHeight - 90;
        const leftPx = inLeftSidebar
          ? Math.max(14, x - 24)
          : placeLeft
            ? x - 16
            : x + 20;
        const topPx = placeTop ? y - 42 : y + 24;
        Object.assign(tag.style, {
          position: 'fixed',
          left: `${leftPx}px`,
          top: `${topPx}px`,
          transform: placeLeft ? 'translateX(-100%) translateY(5px) scale(0.94)' : 'translateY(5px) scale(0.94)',
          padding: '5px 12px',
          borderRadius: '999px',
          background: 'rgba(11, 36, 22, 0.88)',
          backdropFilter: 'blur(10px)',
          color: '#FFFFFF',
          border: `1px solid ${color}cc`,
          boxShadow: '0 8px 20px rgba(0,0,0,0.32)',
          fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
          fontSize: '12px',
          fontWeight: '600',
          letterSpacing: '0.15px',
          whiteSpace: 'nowrap',
          pointerEvents: 'none',
          opacity: '0',
          zIndex: '2147483647',
          transition: 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease',
        });
        root.appendChild(tag);
        requestAnimationFrame(() => {
          tag.style.opacity = '1';
          tag.style.transform = placeLeft ? 'translateX(-100%) translateY(0px) scale(1)' : 'translateY(0px) scale(1)';
        });
        setTimeout(() => {
          tag.style.opacity = '0';
          tag.style.transform = placeLeft ? 'translateX(-100%) translateY(-4px) scale(0.96)' : 'translateY(-4px) scale(0.96)';
          setTimeout(() => tag.remove(), 220);
        }, 950);
      };

      window.addEventListener(
        'mousemove',
        (e) => {
          window.__demoMoveCursor(e.clientX, e.clientY);
        },
        { passive: true }
      );

      window.addEventListener(
        'mousedown',
        (e) => {
          window.__demoMoveCursor(e.clientX, e.clientY);
          pointer.style.transform = 'translate(-4px, -3px) scale(0.82)';
          halo.style.transform = 'translate(-50%, -50%) scale(0.75)';

          // Double concentric click ripple
          [0, 95].forEach((delay, idx) => {
            setTimeout(() => {
              const ripple = document.createElement('div');
              Object.assign(ripple.style, {
                position: 'fixed',
                left: `${e.clientX}px`,
                top: `${e.clientY}px`,
                width: '18px',
                height: '18px',
                borderRadius: '50%',
                border: `${idx === 0 ? '3px' : '2px'} solid ${color}`,
                background: idx === 0 ? `${color}30` : 'transparent',
                pointerEvents: 'none',
                zIndex: '2147483646',
                transform: 'translate(-50%, -50%) scale(0.9)',
                opacity: '0.95',
                transition: 'transform 560ms cubic-bezier(0.16, 1, 0.3, 1), opacity 560ms ease-out',
              });
              root.appendChild(ripple);
              requestAnimationFrame(() => {
                ripple.style.transform = `translate(-50%, -50%) scale(${idx === 0 ? 3.8 : 2.8})`;
                ripple.style.opacity = '0';
              });
              setTimeout(() => ripple.remove(), 600);
            }, delay);
          });
        },
        { passive: true }
      );

      window.addEventListener(
        'mouseup',
        () => {
          pointer.style.transform = 'translate(-4px, -3px) scale(1)';
          halo.style.transform = 'translate(-50%, -50%) scale(1)';
        },
        { passive: true }
      );
    },
    { color: accent, sx: startPos.x, sy: startPos.y }
  );
  await page.mouse.move(startPos.x, startPos.y);
}

/**
 * Smooth curved cubic-bezier cursor glide so pointer movement feels human & cinematic.
 */
async function moveCursorSmooth(page, targetX, targetY, durationMs = 520) {
  const start = await page.evaluate(() => window.__demoCursorPos || { x: 720, y: 420 });
  const dx = targetX - start.x;
  const dy = targetY - start.y;
  const dist = Math.hypot(dx, dy);
  const steps = Math.max(8, Math.min(16, Math.round(durationMs / 40)));
  // Subtle perpendicular curve offset for organic motion
  const curve = Math.min(48, dist * 0.12) * (dy >= 0 ? 1 : -1);
  const midX = (start.x + targetX) / 2 + (dx >= 0 ? -curve * 0.35 : curve * 0.35);
  const midY = (start.y + targetY) / 2 + curve * 0.25;

  const easeInOut = (t) =>
    t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

  const t0 = Date.now();
  for (let i = 1; i <= steps; i++) {
    const t = easeInOut(i / steps);
    const inv = 1 - t;
    const x = inv * inv * start.x + 2 * inv * t * midX + t * t * targetX;
    const y = inv * inv * start.y + 2 * inv * t * midY + t * t * targetY;
    await page.mouse.move(x, y);
    const targetElapsed = (i / steps) * durationMs;
    const remaining = targetElapsed - (Date.now() - t0);
    if (remaining > 5) {
      await page.waitForTimeout(Math.round(remaining));
    }
  }
}

async function waitForFonts(page) {
  try {
    await page.evaluate(async () => {
      if (document.fonts && document.fonts.ready) {
        await Promise.race([
          document.fonts.ready,
          new Promise((r) => setTimeout(r, 4000)),
        ]);
      }
    });
  } catch {
    // ignore if page navigated
  }
}

/**
 * Smart smooth scrolling:
 * - Automatically finds whether `window` or a nested scrollable container (`main`, `.overflow-y-auto`) scrolls
 * - Supports absolute px (`y: 620`), percentage (`y: "55%"`), `"bottom"`, `"top"`, or relative `delta`
 * - Uses silky quintic ease-in-out and highlights the cursor's scroll ring during motion
 */
async function smoothScroll(page, targetY, duration = 1200, delta = null) {
  await page.evaluate(
    async ({ y, dur, deltaPx }) => {
      if (typeof window.__demoSetScrolling === 'function') {
        window.__demoSetScrolling(true);
      }

      // Pick the scrollable container with the largest vertical overflow
      let scroller = null;
      const docMax = Math.max(
        document.documentElement.scrollHeight - window.innerHeight,
        document.body.scrollHeight - window.innerHeight
      );
      let bestOverflow = docMax;

      for (const el of document.querySelectorAll('main, [class*="overflow-y-auto"], [class*="overflow-auto"]')) {
        const overflow = el.scrollHeight - el.clientHeight;
        if (overflow > bestOverflow + 40) {
          bestOverflow = overflow;
          scroller = el;
        }
      }

      const getTop = () => (scroller ? scroller.scrollTop : window.scrollY);
      const setTop = (val) => {
        if (scroller) scroller.scrollTop = val;
        else window.scrollTo(0, val);
      };
      const maxScroll = Math.max(0, bestOverflow);

      const startY = getTop();
      let destY = startY;
      if (typeof deltaPx === 'number') {
        destY = startY + deltaPx;
      } else if (y === 'bottom') {
        destY = maxScroll;
      } else if (y === 'top') {
        destY = 0;
      } else if (typeof y === 'string' && y.endsWith('%')) {
        destY = (parseFloat(y) / 100) * maxScroll;
      } else if (typeof y === 'number') {
        destY = y;
      }
      destY = Math.max(0, Math.min(maxScroll, destY));

      const diff = destY - startY;
      const t0 = performance.now();
      const easeInOutQuint = (t) =>
        t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2;

      await new Promise((resolve) => {
        function frame(now) {
          const p = Math.min((now - t0) / dur, 1);
          setTop(startY + diff * easeInOutQuint(p));
          if (p < 1) requestAnimationFrame(frame);
          else resolve();
        }
        requestAnimationFrame(frame);
      });

      if (typeof window.__demoSetScrolling === 'function') {
        window.__demoSetScrolling(false);
      }
    },
    { y: targetY, dur: duration, deltaPx: delta }
  );
}

async function runSceneActions(
  page,
  actions,
  viewport,
  focalPoints,
  clickEvents,
  sceneStartMs,
  accentColor
) {
  const pushFocalPoint = (cx, cy, act) => {
    const nx = Number((cx / viewport.width).toFixed(3));
    const ny = Number((cy / viewport.height).toFixed(3));
    // Never zoom camera into sidebar (<20% width) or top navbar (<10% height) unless explicitly forced
    if (!act.forceFocus && (nx < 0.2 || ny < 0.1)) return;
    focalPoints.push({
      timeSec: Number(((Date.now() - sceneStartMs) / 1000).toFixed(2)),
      nx,
      ny,
      zoom: act.zoom ?? 1.24,
      holdSec: act.holdSec ?? 2.0,
    });
  };

  for (const act of actions) {
    if (act.type === 'wait') {
      await page.waitForTimeout(act.ms ?? 1000);
    } else if (act.type === 'scroll') {
      await smoothScroll(page, act.y ?? 0, act.duration ?? 1200, act.delta ?? null);
    } else if (act.type === 'scrollTo') {
      const loc = page.locator(act.selector).first();
      await loc.waitFor({ state: 'visible', timeout: 8000 });
      const targetY = await loc.evaluate((el) => {
        const rect = el.getBoundingClientRect();
        return Math.max(0, window.scrollY + rect.top - 120);
      });
      await smoothScroll(page, targetY, act.duration ?? 1100);
    } else if (act.type === 'hover') {
      const loc = page.locator(act.selector).first();
      await loc.waitFor({ state: 'visible', timeout: 8000 });
      const box = await loc.boundingBox();
      if (box) {
        const cx = box.x + box.width / 2;
        const cy = box.y + box.height / 2;
        await moveCursorSmooth(page, cx, cy, act.moveMs ?? 560);
        if (act.focus) {
          pushFocalPoint(cx, cy, act);
        }
      }
    } else if (act.type === 'click') {
      const loc = page.locator(act.selector).first();
      await loc.waitFor({ state: 'visible', timeout: 8000 });
      const box = await loc.boundingBox();
      if (box) {
        const cx = box.x + box.width / 2;
        const cy = box.y + box.height / 2;
        await moveCursorSmooth(page, cx, cy, act.moveMs ?? 580);
        // Only zoom on click when explicitly opted in AND targeting main page content
        if (act.focus === true) {
          pushFocalPoint(cx, cy, act);
        }
        const label =
          act.label !== undefined
            ? act.label
            : await loc.evaluate((el) => {
                const raw = (el.innerText || el.getAttribute('title') || '').trim();
                const clean = raw.replace(/\s+/g, ' ').slice(0, 28);
                return clean ? `Clicked: ${clean}` : '';
              });

        await page.waitForTimeout(140);
        const clickTimeSec = Number(((Date.now() - sceneStartMs) / 1000).toFixed(2));
        clickEvents.push({ timeSec: clickTimeSec, label: label || '' });
        if (label) {
          await page.evaluate(
            ({ x, y, text }) => {
              if (typeof window.__demoShowClickLabel === 'function') {
                window.__demoShowClickLabel(x, y, text);
              }
            },
            { x: cx, y: cy, text: label }
          );
        }
        await page.mouse.down();
        await page.waitForTimeout(110);
        await page.mouse.up();
        await page.waitForTimeout(act.afterMs ?? 250);
        await injectCursor(page, accentColor, { x: cx, y: cy });
      }
    } else if (act.type === 'type') {
      const loc = page.locator(act.selector).first();
      await loc.waitFor({ state: 'visible', timeout: 8000 });
      const box = await loc.boundingBox();
      if (box) {
        const cx = box.x + box.width / 2;
        const cy = box.y + box.height / 2;
        await moveCursorSmooth(page, cx, cy, 480);
        await page.mouse.click(cx, cy);
      }
      if (act.clear) {
        await loc.fill('');
      }
      await page.keyboard.type(act.text ?? '', { delay: act.delay ?? 50 });
    } else if (act.type === 'press') {
      await page.keyboard.press(act.key || 'Escape');
    } else if (act.type === 'goto') {
      await page.goto(act.url, { waitUntil: 'networkidle', timeout: 30000 });
      await waitForFonts(page);
      await page.waitForTimeout(act.settleMs ?? 500);
      await injectCursor(page, accentColor);
    }
  }
}

function getDurationSec(filePath) {
  const out = execFileSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      filePath,
    ],
    { encoding: 'utf8' }
  );
  return Number(parseFloat(out.trim()).toFixed(2));
}

async function launchBrowser(chromium) {
  try {
    return await chromium.launch({ headless: true });
  } catch {
    return await chromium.launch({ headless: true, channel: 'chrome' });
  }
}

async function main() {
  const { chromium } = loadPlaywright();
  const opts = parseArgs(process.argv);
  const outDir = path.resolve(opts.outDir);
  fs.mkdirSync(outDir, { recursive: true });

  let setupMod = null;
  if (opts.setup && fs.existsSync(opts.setup)) {
    setupMod = await import(pathToFileURL(path.resolve(opts.setup)).href);
  }

  const cfg =
    opts.config && fs.existsSync(opts.config)
      ? JSON.parse(fs.readFileSync(opts.config, 'utf8'))
      : {
          title: 'Product Launch',
          tagline: 'Built for modern teams.',
          cta: 'Get started today',
          accentColor: '#34A864',
          bgGradient: ['#07180F', '#123824'],
          viewport: { width: 1440, height: 900 },
          scenes: [
            {
              id: 'overview',
              badge: '01 • Product Tour',
              headline: 'Everything in one clean workspace',
              actions: [
                { type: 'wait', ms: 1600 },
                { type: 'scroll', y: 600, duration: 1400 },
                { type: 'wait', ms: 1400 },
              ],
            },
          ],
        };

  const vp = cfg.viewport || { width: 1440, height: 900 };
  const accentColor = cfg.accentColor || '#34A864';
  const recordedClips = [];

  for (let i = 0; i < cfg.scenes.length; i++) {
    const scene = cfg.scenes[i];
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'remotion-clip-'));
    const browser = await launchBrowser(chromium);
    const context = await browser.newContext({
      viewport: vp,
      deviceScaleFactor: 2,
      recordVideo: { dir: tmpDir, size: vp },
    });

    const page = await context.newPage();

    if (setupMod && typeof setupMod.setupScene === 'function') {
      await setupMod.setupScene({ page, context, scene, index: i, cfg });
    }

    const targetUrl = scene.url || opts.url;
    console.log(
      `[Capture ${i + 1}/${cfg.scenes.length}] ${scene.id || `scene-${i}`} -> ${targetUrl}`
    );

    const navStartMs = Date.now();
    await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 30000 });
    await waitForFonts(page);
    await page.waitForTimeout(scene.settleMs ?? 800);
    await injectCursor(page, accentColor, scene.cursorStart || { x: Math.round(vp.width * 0.55), y: Math.round(vp.height * 0.42) });

    const settledSec = (Date.now() - navStartMs) / 1000;
    const trimStartSec =
      scene.trimStartSec !== undefined
        ? scene.trimStartSec
        : Number(Math.max(0.4, settledSec - 0.15).toFixed(2));

    const focalPoints = [];
    const clickEvents = [];
    const actionStartMs = Date.now();
    await runSceneActions(
      page,
      scene.actions || [],
      vp,
      focalPoints,
      clickEvents,
      actionStartMs,
      accentColor
    );

    const video = page.video();
    await context.close();
    await browser.close();

    const rawWebm = await video.path();
    const fileName = `clip-${i}.mp4`;
    const finalClipPath = path.join(outDir, fileName);

    execFileSync(
      'ffmpeg',
      [
        '-y',
        '-ss',
        String(trimStartSec),
        '-i',
        rawWebm,
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-crf',
        '17',
        '-preset',
        'fast',
        finalClipPath,
      ],
      { stdio: 'pipe' }
    );

    fs.rmSync(tmpDir, { recursive: true, force: true });

    const clipDur = getDurationSec(finalClipPath);
    console.log(
      `  -> saved ${fileName} (${clipDur}s, trimmed ${trimStartSec}s settle, ${focalPoints.length} focal point(s), ${clickEvents.length} click(s))`
    );

    recordedClips.push({
      id: scene.id || `scene-${i}`,
      badge: scene.badge || `Feature 0${i + 1}`,
      headline: scene.headline || '',
      caption: scene.caption || scene.narration || '',
      calloutPill: scene.calloutPill || '',
      chapterBreak: scene.chapterBreak || null,
      browserUrl:
        scene.browserUrl ||
        cfg.browserUrl ||
        targetUrl.replace(/^https?:\/\//, ''),
      src: `clips/${fileName}`,
      durationSec: clipDur,
      focalPoints,
      clickEvents,
    });
  }

  const manifest = {
    title: cfg.title || 'Product Demo',
    tagline: cfg.tagline || '',
    cta: cfg.cta || 'Try it now',
    ctaUrl: cfg.ctaUrl || cfg.browserUrl || '',
    ctaHighlights: cfg.ctaHighlights || [],
    coldOpenKicker: cfg.coldOpenKicker || '',
    coldOpenLines: cfg.coldOpenLines || [],
    introBadge: cfg.introBadge || '',
    outroBadge: cfg.outroBadge || '',
    logoSvgPath: cfg.logoSvgPath || '',
    accentColor,
    bgGradient: cfg.bgGradient || ['#07180F', '#123824'],
    clips: recordedClips,
  };

  const manifestPath = path.join(outDir, 'manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  console.log(
    `Captured ${recordedClips.length} clips. Manifest written to: ${manifestPath}`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
