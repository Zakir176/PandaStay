#!/usr/bin/env node
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  const args = {
    config: './scenes.json',
    manifest: './launch-video-studio/public/clips/manifest.json',
    outDir: './launch-video-studio/public/audio',
    bgm: null,
    studioBgm: false,
    reuseAudio: false,
    voice: 'onyx',
    edgeVoice: 'en-US-AndrewMultilingualNeural',
    edgeRate: '+5%',
  };
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i];
    const v = argv[i + 1];
    if (k === '--config' && v) {
      args.config = v;
      i++;
    } else if (k === '--manifest' && v) {
      args.manifest = v;
      i++;
    } else if (k === '--out-dir' && v) {
      args.outDir = v;
      i++;
    } else if (k === '--bgm' && v) {
      args.bgm = v;
      i++;
    } else if (k === '--ambient-bgm' || k === '--studio-bgm') {
      args.studioBgm = true;
    } else if (k === '--reuse-audio') {
      args.reuseAudio = true;
    } else if (k === '--voice' && v) {
      args.voice = v;
      i++;
    } else if (k === '--edge-voice' && v) {
      args.edgeVoice = v;
      i++;
    } else if (k === '--edge-rate' && v) {
      args.edgeRate = v;
      i++;
    }
  }
  return args;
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

function hasCommand(cmd) {
  const checker = process.platform === 'win32' ? 'where' : 'which';
  return spawnSync(checker, [cmd], { stdio: 'ignore' }).status === 0;
}

function masterVoiceover(rawFile, outMp3) {
  // Broadcast vocal chain: 85Hz highpass, subtle 3.2kHz presence boost, trim trailing silence, normalize to -16 LUFS
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-i',
      rawFile,
      '-af',
      'highpass=f=85,equalizer=f=3200:t=q:w=1.2:g=2.2,silenceremove=start_periods=1:start_threshold=-45dB:stop_periods=-1:stop_duration=0.3:stop_threshold=-45dB,loudnorm=I=-16:TP=-1.5:LRA=9',
      '-codec:a',
      'libmp3lame',
      '-b:a',
      '192k',
      outMp3,
    ],
    { stdio: 'pipe' }
  );
}

async function synthesizeSpeech(text, outMp3, opts) {
  const openaiKey = process.env.OPENAI_API_KEY;
  const elevenKey = process.env.ELEVENLABS_API_KEY;
  const rawTemp = outMp3.replace(/\.mp3$/, '.raw.mp3');

  // 1. OpenAI TTS (tts-1-hd)
  if (openaiKey) {
    const res = await fetch('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${openaiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'tts-1-hd',
        voice: opts.voice,
        input: text,
        response_format: 'mp3',
      }),
    });
    if (!res.ok) {
      throw new Error(`OpenAI TTS failed: ${res.status} ${await res.text()}`);
    }
    fs.writeFileSync(rawTemp, Buffer.from(await res.arrayBuffer()));
    masterVoiceover(rawTemp, outMp3);
    fs.rmSync(rawTemp, { force: true });
    return 'openai (tts-1-hd)';
  }

  // 2. ElevenLabs TTS
  if (elevenKey) {
    const voiceId = process.env.ELEVENLABS_VOICE_ID || '21m00Tcm4TlvDq8ikWAM';
    const res = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`,
      {
        method: 'POST',
        headers: {
          'xi-api-key': elevenKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          text,
          model_id: 'eleven_multilingual_v2',
        }),
      }
    );
    if (!res.ok) {
      throw new Error(`ElevenLabs TTS failed: ${res.status} ${await res.text()}`);
    }
    fs.writeFileSync(rawTemp, Buffer.from(await res.arrayBuffer()));
    masterVoiceover(rawTemp, outMp3);
    fs.rmSync(rawTemp, { force: true });
    return 'elevenlabs';
  }

  // 3. Microsoft Neural edge-tts (studio-grade free neural voices with retry on transient WS drops)
  if (hasCommand('edge-tts')) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      if (attempt > 1) {
        await new Promise((r) => setTimeout(r, attempt * 1200));
      }
      const res = spawnSync(
        'edge-tts',
        [
          '--voice',
          opts.edgeVoice,
          `--rate=${opts.edgeRate}`,
          '--text',
          text,
          '--write-media',
          rawTemp,
        ],
        { stdio: 'pipe', encoding: 'utf8', timeout: 30000 }
      );
      if (
        res.status === 0 &&
        fs.existsSync(rawTemp) &&
        fs.statSync(rawTemp).size > 1024
      ) {
        masterVoiceover(rawTemp, outMp3);
        fs.rmSync(rawTemp, { force: true });
        await new Promise((r) => setTimeout(r, 450));
        return `edge-tts (${opts.edgeVoice})`;
      }
      if (fs.existsSync(rawTemp)) fs.rmSync(rawTemp, { force: true });
    }
  }

  // 4. Local offline OS TTS fallback
  const tmpWav = outMp3.replace(/\.mp3$/, '.wav');
  try {
    if (process.platform === 'darwin') {
      execFileSync('say', ['-o', tmpWav, '--data-format=LEI16@22050', text]);
    } else if (process.platform === 'win32') {
      const safeText = text.replace(/'/g, "''");
      const safeWav = tmpWav.replace(/'/g, "''");
      const psScript = `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.Rate = 1; $s.SetOutputToWaveFile('${safeWav}'); $s.Speak('${safeText}'); $s.Dispose()`;
      execFileSync('powershell', ['-NoProfile', '-Command', psScript], {
        stdio: 'pipe',
      });
    } else if (hasCommand('espeak-ng')) {
      execFileSync('espeak-ng', ['-w', tmpWav, text]);
    }
  } catch {
    // fall through to silent track if OS TTS unavailable
  }

  if (fs.existsSync(tmpWav) && fs.statSync(tmpWav).size > 256) {
    masterVoiceover(tmpWav, outMp3);
    fs.rmSync(tmpWav, { force: true });
    return `os-tts (${process.platform})`;
  }

  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'anullsrc=r=44100:cl=stereo',
      '-t',
      '1',
      '-q:a',
      '9',
      outMp3,
    ],
    { stdio: 'pipe' }
  );
  return 'silent-fallback';
}

/**
 * Pure Node.js Procedural Studio Tech-Launch Soundtrack Synthesizer
 * 112 BPM upbeat modern SaaS groove:
 * - Warm stereo Rhodes electric piano chord progression (Cmaj9 -> Am9 -> Fmaj9 -> G13)
 * - Punchy sidechained sub-bass following root progression
 * - Soft lo-fi kick, crisp rimshot/snare on 2 & 4, swung 16th hi-hats
 * - Bright pentatonic marimba/bell arpeggio accents
 */
function generateStudioBgm(outMp3, durationSec = 96) {
  const sampleRate = 44100;
  const numSamples = Math.floor(sampleRate * durationSec);
  const left = new Float32Array(numSamples);
  const right = new Float32Array(numSamples);

  const bpm = 112;
  const beatSec = 60 / bpm;
  const stepSec = beatSec / 4; // 16th note
  const barSec = beatSec * 4;

  // MIDI note to Hz
  const m2f = (m) => 440 * Math.pow(2, (m - 69) / 12);

  // Uplifting modern tech progression (4 bars looping):
  // Bar 0: Cmaj9 (C3, E3, G3, B3, D4)
  // Bar 1: Am9   (A2, E3, G3, B3, C4)
  // Bar 2: Fmaj9 (F2, C3, E3, G3, A3)
  // Bar 3: G6/9  (G2, D3, E3, A3, B3)
  const chords = [
    { root: 36, notes: [48, 52, 55, 59, 62], arp: [72, 76, 79, 83, 79, 76, 74, 79] },
    { root: 33, notes: [45, 52, 55, 59, 60], arp: [72, 76, 79, 81, 79, 76, 72, 76] },
    { root: 29, notes: [41, 48, 52, 55, 57], arp: [69, 72, 76, 79, 76, 72, 69, 74] },
    { root: 31, notes: [43, 50, 52, 57, 59], arp: [71, 74, 79, 83, 79, 74, 76, 79] },
  ];

  // Deterministic PRNG for crisp hi-hat/snare noise
  let seed = 133742;
  const noise = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  // Helper to add a stereo Rhodes EP chord strike
  const addRhodes = (startSec, midiNotes, durSec, vel = 0.14) => {
    const startIdx = Math.floor(startSec * sampleRate);
    const len = Math.min(Math.floor(durSec * sampleRate), numSamples - startIdx);
    if (len <= 0) return;

    for (let nIdx = 0; nIdx < midiNotes.length; nIdx++) {
      const f = m2f(midiNotes[nIdx]);
      const pan = -0.35 + (nIdx / Math.max(1, midiNotes.length - 1)) * 0.7;
      const lGain = vel * (0.5 - pan * 0.35);
      const rGain = vel * (0.5 + pan * 0.35);
      const detune = 1 + (nIdx % 2 === 0 ? 0.0012 : -0.0012);

      for (let i = 0; i < len; i++) {
        const t = i / sampleRate;
        const attack = Math.min(1, t / 0.012);
        const decay = Math.exp(-t * 1.45);
        const tine = Math.exp(-t * 14) * 0.32 * Math.sin(2 * Math.PI * f * 3 * t);
        const body =
          Math.sin(2 * Math.PI * f * t) +
          0.22 * Math.sin(2 * Math.PI * f * 2 * detune * t);
        const sample = (body + tine) * attack * decay;
        left[startIdx + i] += sample * lGain;
        right[startIdx + i] += sample * rGain;
      }
    }
  };

  // Helper for warm sub-bass note
  const addBass = (startSec, midi, durSec, vel = 0.24) => {
    const startIdx = Math.floor(startSec * sampleRate);
    const len = Math.min(Math.floor(durSec * sampleRate), numSamples - startIdx);
    if (len <= 0) return;
    const f = m2f(midi);
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const attack = Math.min(1, t / 0.018);
      const env = attack * Math.exp(-t * 1.2) * Math.min(1, (durSec - t) / 0.04);
      const s =
        (Math.sin(2 * Math.PI * f * t) * 0.85 +
          Math.sin(2 * Math.PI * f * 2 * t) * 0.22) *
        env *
        vel;
      left[startIdx + i] += s;
      right[startIdx + i] += s;
    }
  };

  // Helper for bright marimba / bell pluck accent
  const addPluck = (startSec, midi, pan = 0, vel = 0.095) => {
    const startIdx = Math.floor(startSec * sampleRate);
    const durSec = 0.55;
    const len = Math.min(Math.floor(durSec * sampleRate), numSamples - startIdx);
    if (len <= 0) return;
    const f = m2f(midi);
    const lGain = vel * (0.55 - pan * 0.35);
    const rGain = vel * (0.55 + pan * 0.35);
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const attack = Math.min(1, t / 0.005);
      const env = attack * Math.exp(-t * 7.5);
      const s =
        (Math.sin(2 * Math.PI * f * t) +
          0.35 * Math.sin(2 * Math.PI * f * 2 * t) * Math.exp(-t * 16)) *
        env;
      left[startIdx + i] += s * lGain;
      right[startIdx + i] += s * rGain;
    }
  };

  // Helper for soft punchy lo-fi kick drum
  const addKick = (startSec, vel = 0.42) => {
    const startIdx = Math.floor(startSec * sampleRate);
    const len = Math.min(Math.floor(0.24 * sampleRate), numSamples - startIdx);
    if (len <= 0) return;
    let phase = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const freq = 46 + 115 * Math.exp(-t * 28);
      phase += (2 * Math.PI * freq) / sampleRate;
      const env = Math.exp(-t * 12.5);
      const click = Math.exp(-t * 95) * 0.18;
      const s = (Math.sin(phase) * env + click) * vel;
      left[startIdx + i] += s;
      right[startIdx + i] += s;
    }
  };

  // Helper for crisp lo-fi rim/clap snare
  const addSnare = (startSec, vel = 0.2) => {
    const startIdx = Math.floor(startSec * sampleRate);
    const len = Math.min(Math.floor(0.16 * sampleRate), numSamples - startIdx);
    if (len <= 0) return;
    let prev = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const raw = noise();
      // Simple high-pass character
      const hp = raw - 0.55 * prev;
      prev = raw;
      const tone = Math.sin(2 * Math.PI * 210 * t) * Math.exp(-t * 28) * 0.45;
      const snap = hp * Math.exp(-t * 22) * 0.75;
      const s = (tone + snap) * vel;
      left[startIdx + i] += s * 0.96;
      right[startIdx + i] += s * 1.04;
    }
  };

  // Helper for tight swung hi-hat
  const addHat = (startSec, vel = 0.065, open = false) => {
    const startIdx = Math.floor(startSec * sampleRate);
    const dur = open ? 0.14 : 0.045;
    const len = Math.min(Math.floor(dur * sampleRate), numSamples - startIdx);
    if (len <= 0) return;
    let prev = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const raw = noise();
      const hp = raw - 0.85 * prev;
      prev = raw;
      const s = hp * Math.exp(-t * (open ? 18 : 65)) * vel;
      left[startIdx + i] += s * 1.05;
      right[startIdx + i] += s * 0.95;
    }
  };

  const totalBars = Math.ceil(durationSec / barSec);
  for (let bar = 0; bar < totalBars; bar++) {
    const chord = chords[bar % chords.length];
    const barStart = bar * barSec;

    // Rhodes syncopated warm comping (beat 1 & upbeat of beat 2.5)
    addRhodes(barStart, chord.notes, beatSec * 2.4, 0.145);
    addRhodes(barStart + beatSec * 2.5, chord.notes, beatSec * 1.6, 0.11);

    // Sub-bass groove
    addBass(barStart, chord.root, beatSec * 1.8, 0.25);
    addBass(barStart + beatSec * 2.5, chord.root + 7, beatSec * 0.9, 0.17);
    addBass(barStart + beatSec * 3.5, chord.root, beatSec * 0.55, 0.18);

    // Modern crisp tech-lofi drum pattern (builds smoothly from bar 1)
    addKick(barStart, 0.4);
    addKick(barStart + beatSec * 1.75, 0.28);
    addKick(barStart + beatSec * 2.5, 0.36);

    if (bar >= 1) {
      addSnare(barStart + beatSec * 1.0, 0.19);
      addSnare(barStart + beatSec * 3.0, 0.21);
    }

    // 8th/16th shuffled hi-hats
    for (let s = 0; s < 16; s++) {
      const swing = s % 2 === 1 ? stepSec * 0.12 : 0;
      const t = barStart + s * stepSec + swing;
      if (s % 2 === 0) {
        addHat(t, s % 4 === 0 ? 0.07 : 0.048, s === 14);
      } else if (s === 7 || s === 15) {
        addHat(t, 0.035, false);
      }
    }

    // Sparkling pentatonic arpeggio accents (subtle hook)
    if (bar >= 1) {
      for (let a = 0; a < 8; a++) {
        if (a === 1 || a === 4 || a === 6) continue;
        const t = barStart + a * (beatSec / 2);
        const note = chord.arp[a % chord.arp.length];
        const pan = a % 2 === 0 ? -0.35 : 0.35;
        addPluck(t, note, pan, 0.08);
      }
    }
  }

  // Soft-clip saturation + gentle stereo fade-in/out & write 16-bit PCM WAV
  const wavPath = outMp3.replace(/\.mp3$/, '.raw.wav');
  const dataBytes = numSamples * 4; // 2 channels * 2 bytes
  const buf = Buffer.alloc(44 + dataBytes);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(2, 22); // Stereo
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const fadeIn = Math.min(1, t / 1.2);
    const fadeOut = Math.min(1, (durationSec - t) / 2.0);
    const env = fadeIn * fadeOut;

    const l = Math.tanh(left[i] * 1.35) * 0.88 * env;
    const r = Math.tanh(right[i] * 1.35) * 0.88 * env;

    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(l * 32767))), offset);
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(r * 32767))), offset + 2);
    offset += 4;
  }

  fs.writeFileSync(wavPath, buf);

  // Master with warm polish & normalize to -16 LUFS so it sits cleanly behind narration
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-i',
      wavPath,
      '-af',
      'lowpass=f=12000,loudnorm=I=-16:TP=-1.5:LRA=8',
      '-codec:a',
      'libmp3lame',
      '-b:a',
      '192k',
      outMp3,
    ],
    { stdio: 'pipe' }
  );
  fs.rmSync(wavPath, { force: true });
}

/**
 * Synthesizes a subtle, studio-quality soft tactile UI click tap (~75ms)
 * synced to tab/button clicks inside Remotion.
 */
function generateClickSfx(outMp3) {
  const sampleRate = 44100;
  const numSamples = Math.floor(sampleRate * 0.08);
  const wavPath = outMp3.replace(/\.mp3$/, '.raw.wav');
  const dataBytes = numSamples * 4;
  const buf = Buffer.alloc(44 + dataBytes);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);

  let seed = 90210;
  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const n = (seed / 0xffffffff) * 2 - 1;
    // Warm woody pop (1100Hz -> 420Hz pitch drop) + tiny crisp transient
    const freq = 420 + 780 * Math.exp(-t * 160);
    const body = Math.sin(2 * Math.PI * freq * t) * Math.exp(-t * 95);
    const snap = n * Math.exp(-t * 320) * 0.28;
    const attack = Math.min(1, t / 0.0015);
    const s = Math.tanh((body + snap) * attack * 1.1) * 0.72;
    const v = Math.max(-32767, Math.min(32767, Math.round(s * 32767)));
    buf.writeInt16LE(v, offset);
    buf.writeInt16LE(v, offset + 2);
    offset += 4;
  }

  fs.writeFileSync(wavPath, buf);
  execFileSync(
    'ffmpeg',
    ['-y', '-i', wavPath, '-codec:a', 'libmp3lame', '-b:a', '160k', outMp3],
    { stdio: 'pipe' }
  );
  fs.rmSync(wavPath, { force: true });
}

async function main() {
  const opts = parseArgs(process.argv);
  const outDir = path.resolve(opts.outDir);
  fs.mkdirSync(outDir, { recursive: true });

  const cfg = fs.existsSync(opts.config)
    ? JSON.parse(fs.readFileSync(opts.config, 'utf8'))
    : {};
  const manifest = fs.existsSync(opts.manifest)
    ? JSON.parse(fs.readFileSync(opts.manifest, 'utf8'))
    : {
        title: cfg.title || 'Product Demo',
        tagline: cfg.tagline || '',
        cta: cfg.cta || '',
        clips: [],
      };

  let engineUsed = 'none';

  // 1. Intro narration
  const introText =
    cfg.introNarration ||
    (manifest.title ? `${manifest.title}. ${manifest.tagline}` : '');
  if (introText.trim()) {
    const introFile = path.join(outDir, 'intro.mp3');
    if (opts.reuseAudio && fs.existsSync(introFile) && fs.statSync(introFile).size > 1024) {
      engineUsed = 'cached';
    } else {
      engineUsed = await synthesizeSpeech(introText, introFile, opts);
    }
    const dur = getDurationSec(introFile);
    manifest.introAudio = { src: 'audio/intro.mp3', durationSec: dur };
    console.log(`[Audio] intro.mp3 (${dur}s via ${engineUsed})`);
  }

  // 2. Per-scene narration
  const scenes = cfg.scenes || [];
  for (let i = 0; i < manifest.clips.length; i++) {
    const clip = manifest.clips[i];
    const sceneCfg = scenes[i] || {};
    const text = sceneCfg.narration || clip.headline || '';
    if (text.trim()) {
      const voFile = path.join(outDir, `scene-${i}.mp3`);
      if (opts.reuseAudio && fs.existsSync(voFile) && fs.statSync(voFile).size > 1024) {
        engineUsed = 'cached';
      } else {
        engineUsed = await synthesizeSpeech(text, voFile, opts);
      }
      const voDur = getDurationSec(voFile);
      clip.audioSrc = `audio/scene-${i}.mp3`;
      clip.audioDurationSec = voDur;
      if (voDur + 0.55 > clip.durationSec) {
        clip.durationSec = Number((voDur + 0.55).toFixed(2));
      }
      console.log(
        `[Audio] scene-${i}.mp3 (${voDur}s via ${engineUsed}) -> scene duration ${clip.durationSec}s`
      );
    }
  }

  // 3. Outro narration
  const outroText = cfg.outroNarration || manifest.cta || '';
  if (outroText.trim()) {
    const outroFile = path.join(outDir, 'outro.mp3');
    if (opts.reuseAudio && fs.existsSync(outroFile) && fs.statSync(outroFile).size > 1024) {
      engineUsed = 'cached';
    } else {
      engineUsed = await synthesizeSpeech(outroText, outroFile, opts);
    }
    const dur = getDurationSec(outroFile);
    manifest.outroAudio = { src: 'audio/outro.mp3', durationSec: dur };
    console.log(`[Audio] outro.mp3 (${dur}s via ${engineUsed})`);
  }

  // 4. Background Music
  const bgmDest = path.join(outDir, 'bgm.mp3');
  if (opts.reuseAudio && fs.existsSync(bgmDest) && fs.statSync(bgmDest).size > 1024) {
    manifest.bgmSrc = 'audio/bgm.mp3';
    console.log(`[Audio] Reused existing BGM -> ${bgmDest}`);
  } else if (opts.bgm && fs.existsSync(opts.bgm)) {
    fs.copyFileSync(opts.bgm, bgmDest);
    manifest.bgmSrc = 'audio/bgm.mp3';
    console.log(`[Audio] Copied custom BGM to ${bgmDest}`);
  } else if (opts.studioBgm) {
    const totalNeeded = Math.ceil(
      (manifest.introAudio?.durationSec || 3) +
        (manifest.outroAudio?.durationSec || 3) +
        manifest.clips.reduce((s, c) => s + (c.durationSec || 5), 0) +
        12
    );
    generateStudioBgm(bgmDest, Math.max(45, totalNeeded));
    manifest.bgmSrc = 'audio/bgm.mp3';
    console.log(`[Audio] Synthesized 112 BPM Studio Launch Beat (${totalNeeded}s) -> ${bgmDest}`);
  }

  // 5. Tactile UI Click Sound Effect
  const clickSfxDest = path.join(outDir, 'click.mp3');
  if (!fs.existsSync(clickSfxDest) || !opts.reuseAudio) {
    generateClickSfx(clickSfxDest);
  }
  manifest.clickSfxSrc = 'audio/click.mp3';

  fs.writeFileSync(opts.manifest, JSON.stringify(manifest, null, 2));
  console.log(`Audio tracks generated and manifest updated: ${opts.manifest}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
