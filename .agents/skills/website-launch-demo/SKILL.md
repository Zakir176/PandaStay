---
name: website-launch-demo
description: >-
  Creates a high-impact Product Hunt / X launch video combining real Playwright
  screen recordings of a live or local website (including authenticated multi-role
  dashboards and full end-to-end app walkthroughs) with Remotion motion graphics
  (kinetic title cards, 3D perspective browser frames, zoom-on-click transitions,
  floating feature callouts, synchronized captions, chapter progress bar, studio
  neural voiceover narration, procedural launch beat music with dynamic ducking,
  and spring-animated CTAs). Use when asked to generate a launch video, product
  demo trailer, or animated site showcase combining real UI capture with motion
  graphics and audio. Do not use for static screenshots or purely text-based
  documentation.
---

# Website Launch Demo (Hybrid Playwright + Remotion + Studio Audio)

Combine real, interactive full-app browser footage captured via Playwright with a
programmable Remotion motion-graphics composition — complete with kinetic
typography, 3D browser frames, auto-zoom on clicks, floating feature callouts,
chapter progress indicator, editorial captions, studio neural voiceover
narration, and a ducked procedural tech launch soundtrack.

## Use this skill when

- The user wants a launch trailer or full-product showcase video mixing actual
  live website & authenticated portal recordings with motion graphics, titles,
  zooms, neural voiceover narration, and upbeat background music.
- The user wants a repeatable, code-driven video pipeline (`MP4`) for Product
  Hunt, X/Twitter, LinkedIn, WhatsApp, or a landing page hero.

## Do not use this skill when

- The user only wants static screenshots.
- The user wants a raw, unedited screen capture with zero titles, framing, or
  motion graphics.

## Architecture Overview

1. **Stage 1 — Playwright Full-App Capture ([capture_scenes.mjs](./scripts/capture_scenes.mjs)):**
   Records high-DPI (`2x` Retina) raw UI clips of both public and authenticated
   flows into `launch-video-studio/public/clips/` along with a `manifest.json`
   of click/hover focal coordinates and timestamps.
   - Renders a **high-contrast macOS-style SVG pointer cursor** with an accent
     spotlight halo, organic curved cursor glides, double concentric click
     ripples, and a **glassmorphic click-label pill** (placed cleanly below
     sidebar tabs so KPI cards stay unobstructed).
   - **Main-Content Camera Focus Rule:** Sidebar/navbar tab clicks (`x < 20%`
     or `y < 10%`) never steal camera zoom focus (`focus: false` by default on
     clicks). Instead, click the destination tab at the **start** of each scene
     (so URL bar, badge, and page content always stay in sync), and zoom strictly
     onto high-value main-content cards via `focus: true`. Every click also logs
     a `clickEvents` timestamp for synced tactile UI click SFX.
   - Uses **smart container-aware quintic smooth scrolling** (`window` or nested
     `overflow-y-auto` containers, supporting pixel targets, `%`, `"bottom"`,
     `"top"`, or `delta`) with a cursor scroll-ring indicator. Always pace
     scene scroll & click actions to match narration length (~8–10s) so clips
     stay smoothly in motion with zero frozen ending frames.
   - Waits for `document.fonts.ready` so Google Fonts and icon fonts (e.g.,
     Material Symbols) render cleanly with zero glyph fallback text.
   - Supports a pluggable `--setup <module.mjs>` Playwright hook (`setupScene`)
     so authenticated dashboards, student/customer portals, checkout screens,
     and admin consoles can be captured safely with sandboxed route mocks and
     demo sessions — without ever hardcoding real passwords or touching live DBs.
2. **Stage 2 — Studio Neural Voiceover & Procedural Soundtrack ([generate_audio.mjs](./scripts/generate_audio.mjs)):**
   - **Voiceover Priority:** `OPENAI_API_KEY` (`tts-1-hd`) → `ELEVENLABS_API_KEY`
     (`eleven_multilingual_v2`) → **Microsoft Neural `edge-tts`** (free, human-like
     neural narration such as `en-US-AndrewMultilingualNeural`; requires `edge-tts >= 7.4`)
     → local OS TTS fallback (`say` / Windows `System.Speech` / `espeak-ng`).
   - Applies broadcast vocal processing via FFmpeg (85 Hz high-pass, crisp
     vocal presence EQ, silence trimming, and `-16 LUFS` loudness normalization).
   - **Procedural Launch Beat (`--studio-bgm` / `--ambient-bgm`):** Synthesizes
     a vibrant, copyright-free 112 BPM stereo lo-fi/tech launch beat (warm Rhodes
     chord progression, sidechained sub-bass, soft kick, crisp snare, shuffled
     hi-hats, and melodic marimba/bell plucks) mastered to `-16 LUFS` — or accepts
     any custom `--bgm ./track.mp3`.
   - Automatically extends scene durations in `manifest.json` if narration is
     longer than the recorded clip so speech never clips or overlaps.
3. **Stage 3 — Remotion Cinema Motion Composition (`remotion-template/`):**
   - **Act 0 Cold-Open Hook (`coldOpenLines`):** High-energy kinetic pain-point
     flashes with animated accent strikethrough synced to the filtered tension
     intro & rising air sweep of the 3-act soundtrack.
   - **Act 1 Beat-Drop Brand Reveal:** Sub-bass boom + shimmer (`impact.mp3`),
     real brand SVG mark (`logoSvgPath`) in a glowing glass icon, and
     staggered word-by-word kinetic typography.
   - **Acts 2..N Full-App Interactive Walkthrough:** Optional **kinetic chapter
     interstitial slates** (`chapterBreak: { kicker, title, subtitle, narration }`)
     for multi-role or multi-act showcases (e.g., *Part 1: For Landlords* /
     *Part 2: For Residents*), overlapping cross-dissolve transitions
     (`10 frames`) with stereo air-whoosh SFX (`whoosh.mp3`), rock-solid
     Arc/macOS glass browser frame with top-edge light sheen, **Screen-Studio
     cubic-bezier main-content camera zoom** (strictly clamped so sidebars
     never steal focus and borders never clip), synced tactile click SFX
     (`click.mp3`), floating corner feature highlight pills (`calloutPill`),
     editorial captions, and global bottom progress bar.
   - **Grand Finale Outro:** Brand logo lockup, kinetic CTA headline, Bento
     highlight pills, animated CTA URL pill (`ctaUrl`), and impact boom.
   - Supports both `1920x1080` (`LaunchDemo`) and `1080x1920`
     (`LaunchDemoVertical`) formats.
4. **Stage 4 — Final Render:**
   Exports a crisp `1920x1080` (or `1080x1920` vertical) `H.264` + `AAC` MP4
   via Remotion CLI.

## Prerequisites Check

Verify Node.js (`>=18`), FFmpeg (`ffmpeg` + `ffprobe`), and optionally
`edge-tts` (`>=7.4`) are installed:

```bash
node -v
ffmpeg -version
ffprobe -version
edge-tts --version
```

If missing:
- FFmpeg: `winget install Gyan.FFmpeg` (Windows) · `brew install ffmpeg` (macOS) · `sudo apt-get install -y ffmpeg` (Linux)
- Neural TTS (recommended when no OpenAI/ElevenLabs key is set): `pip install --upgrade edge-tts`

## Step-by-Step Workflow

### 1. Plan the Full Product Story & Write `scenes.json`

Do **not** stop at the landing page — plan a 4–6 scene end-to-end walkthrough
covering:
1. Hero / core value proposition
2. Primary authenticated dashboard / workspace
3. Core interactive feature (e.g., floorplan, editor, workflow, ledger)
4. Secondary user portal or checkout/payment experience
5. Verification / analytics / admin scale view

Write `scenes.json` in the workspace:

```json
{
  "title": "Acme App",
  "tagline": "Modern operations built for speed.",
  "cta": "Start Free Today",
  "ctaHighlights": ["Instant Setup", "Automated Billing", "Live Analytics"],
  "introNarration": "Meet Acme App. The fastest way to run your daily operations.",
  "outroNarration": "Ready to upgrade your workflow? Start free today.",
  "accentColor": "#34A864",
  "bgGradient": ["#07180F", "#123824"],
  "browserUrl": "acme.app",
  "viewport": { "width": 1440, "height": 900 },
  "scenes": [
    {
      "id": "dashboard",
      "badge": "01 • Command Center",
      "headline": "Every metric live in one workspace",
      "url": "http://localhost:5173/app",
      "browserUrl": "acme.app/app",
      "role": "landlord",
      "narration": "Open your command center to see live occupancy, revenue, and alerts at a glance.",
      "caption": "Live occupancy, revenue, and alerts in one tactile dashboard.",
      "settleMs": 900,
      "actions": [
        { "type": "wait", "ms": 1400 },
        { "type": "hover", "selector": ".card-bento-hero", "focus": true },
        { "type": "scroll", "y": 420, "duration": 1100 },
        { "type": "wait", "ms": 1400 }
      ]
    }
  ]
}
```

### 2. Optional: Add a Sandboxed `--setup` Hook for Authenticated Portals

When capturing logged-in dashboards, create a small demo hook (e.g.,
`demo-capture-setup.mjs`) exporting `setupScene({ page, context, scene, index, cfg })`
that intercepts API/Supabase routes via `page.route(...)` and seeds mock
`localStorage` auth sessions for each `scene.role` (e.g. `landlord`, `tenant`,
`superadmin`) without ever using real credentials or mutating real data.

### 3. Scaffold `launch-video-studio` & Install Dependencies

- **PowerShell (Windows):**
  ```powershell
  Copy-Item -Recurse -Force .agents/skills/website-launch-demo/remotion-template ./launch-video-studio
  Set-Location ./launch-video-studio; npm install; npx playwright install ffmpeg
  ```
- **Bash (macOS / Linux):**
  ```bash
  mkdir -p ./launch-video-studio
  cp -rn .agents/skills/website-launch-demo/remotion-template/* ./launch-video-studio/
  cd ./launch-video-studio && npm install && npx playwright install ffmpeg
  ```

### 4. Capture Real Website Footage (Playwright)

Run with network access enabled so Google Fonts and icon fonts load cleanly:

```bash
node .agents/skills/website-launch-demo/scripts/capture_scenes.mjs \
  --url "http://localhost:5173" \
  --config "./scenes.json" \
  --setup "./demo-capture-setup.mjs" \
  --out-dir "./launch-video-studio/public/clips"
```

### 5. Generate Studio Neural Voiceover & Procedural Launch Beat

```bash
node .agents/skills/website-launch-demo/scripts/generate_audio.mjs \
  --config "./scenes.json" \
  --manifest "./launch-video-studio/public/clips/manifest.json" \
  --out-dir "./launch-video-studio/public/audio" \
  --edge-voice "en-US-AndrewMultilingualNeural" \
  --studio-bgm
```

*(Pass `--bgm ./path/to/custom-track.mp3` to use your own music instead of the synthesized studio beat, or `--reuse-audio` when re-capturing video clips without changing narration to skip regenerating MP3s.)*

### 6. Render the Remotion Motion Composition

Render the 16:9 `1920x1080` master video (on Windows, pass `--browser-executable`
pointing to Chrome to skip downloading Remotion's headless shell and run outside
sandbox if FFmpeg frame piping hits Windows IPC limits):

```bash
cd ./launch-video-studio
npx remotion render src/index.ts LaunchDemo ../launch-demo-final.mp4 \
  --props=./public/clips/manifest.json \
  --codec=h264 --crf=18
```

For a vertical social cut (`9:16` for X/Reels/TikTok), render composition
`LaunchDemoVertical` instead:

```bash
npx remotion render src/index.ts LaunchDemoVertical ../launch-demo-vertical.mp4 \
  --props=./public/clips/manifest.json \
  --codec=h264 --crf=18
```

### 7. Verify Output (Metadata + Visual Keyframe Spot-Check)

Verify streams, duration, and audio presence with `ffprobe`, and extract 2–3
PNG keyframes (`ffmpeg -ss <sec> -i launch-demo-final.mp4 -frames:v 1 ...`) to
visually confirm webfonts, icons, framing, and captions rendered cleanly before
delivering to the user.

## Safety

- Never use real credentials, secrets, or live billing data during automated
  browser capture; always use sandboxed `page.route()` mocks or mock inputs.
- Never hardcode API keys in `scenes.json` or scripts; read `OPENAI_API_KEY` /
  `ELEVENLABS_API_KEY` solely from environment variables.
- Add `launch-video-studio/`, `scenes.json`, `demo-capture-setup.mjs`, and
  generated `.mp4` files to `.gitignore` if the user does not want build
  artifacts committed to Git.
