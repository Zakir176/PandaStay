import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Easing,
  OffthreadVideo,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

export interface FocalPoint {
  timeSec: number;
  nx: number;
  ny: number;
  zoom?: number;
  holdSec?: number;
}

export interface ClickEvent {
  timeSec: number;
  label?: string;
}

export interface RecordedClip {
  id: string;
  badge: string;
  headline: string;
  caption?: string;
  calloutPill?: string;
  browserUrl?: string;
  src: string;
  durationSec: number;
  audioSrc?: string;
  audioDurationSec?: number;
  focalPoints?: FocalPoint[];
  clickEvents?: ClickEvent[];
}

export interface AudioTrackMeta {
  src: string;
  durationSec: number;
}

export interface LaunchDemoProps {
  title: string;
  tagline: string;
  cta: string;
  ctaUrl?: string;
  ctaHighlights?: string[];
  coldOpenLines?: string[];
  logoSvgPath?: string;
  accentColor: string;
  bgGradient: [string, string];
  introAudio?: AudioTrackMeta;
  outroAudio?: AudioTrackMeta;
  bgmSrc?: string;
  clickSfxSrc?: string;
  whooshSfxSrc?: string;
  impactSfxSrc?: string;
  clips: RecordedClip[];
}

export const COLD_OPEN_FRAMES_PER_LINE = 38; // ~1.27s per kinetic hook flash at 30fps
export const SCENE_OVERLAP_FRAMES = 10; // smooth cross-dissolve overlap between clips

export function computeTimelineFrames(props: LaunchDemoProps, fps = 30) {
  const coldOpenLines = props.coldOpenLines || [];
  const coldOpenFrames = coldOpenLines.length * COLD_OPEN_FRAMES_PER_LINE;
  const introFrames = Math.max(
    75,
    Math.round(((props.introAudio?.durationSec || 0) + 0.7) * fps)
  );
  const outroFrames = Math.max(
    84,
    Math.round(((props.outroAudio?.durationSec || 0) + 1.0) * fps)
  );

  const clips = props.clips || [];
  let cursor = coldOpenFrames + introFrames - (clips.length > 0 ? 6 : 0);
  const clipSchedule = clips.map((clip, idx) => {
    const dur = Math.max(60, Math.round((clip.durationSec || 4) * fps));
    const start = idx === 0 ? cursor : cursor - SCENE_OVERLAP_FRAMES;
    cursor = start + dur;
    return { clip, start, dur };
  });

  const outroStart = clips.length > 0 ? cursor - 6 : coldOpenFrames + introFrames;
  const totalFrames = outroStart + outroFrames;

  return {
    coldOpenFrames,
    introStart: coldOpenFrames,
    introFrames,
    clipSchedule,
    outroStart,
    outroFrames,
    totalFrames,
  };
}

/**
 * Screen-Studio-grade camera zoom solver:
 * - Cubic-bezier dolly-in (0.7s) -> serene hold -> smooth dolly-out (0.8s)
 * - Strictly clamps panX/panY to +/-((scale - 1) * 50)% so edges NEVER expose black bars
 * - Locks focal points inside main content (never dragging left sidebar into center)
 */
function computeCameraTransform(
  frame: number,
  fps: number,
  focalPoints: FocalPoint[] = []
): { scale: number; panXPct: number; panYPct: number } {
  if (!focalPoints || focalPoints.length === 0) {
    return { scale: 1, panXPct: 0, panYPct: 0 };
  }

  const easeIn = Easing.bezier(0.22, 1, 0.36, 1);
  const easeOut = Easing.bezier(0.4, 0, 0.2, 1);

  const inFrames = Math.round(0.7 * fps);
  const outFrames = Math.round(0.8 * fps);

  let bestWeight = 0;
  let activeZoom = 1;
  let targetNx = 0.5;
  let targetNy = 0.5;

  for (const fp of focalPoints) {
    const startFrame = Math.max(0, Math.round((fp.timeSec - 0.15) * fps));
    const holdFrames = Math.round((fp.holdSec ?? 2.0) * fps);
    const holdStart = startFrame + inFrames;
    const holdEnd = holdStart + holdFrames;
    const endFrame = holdEnd + outFrames;

    if (frame < startFrame || frame > endFrame) continue;

    let w = 0;
    if (frame < holdStart) {
      w = easeIn((frame - startFrame) / Math.max(1, inFrames));
    } else if (frame <= holdEnd) {
      w = 1;
    } else {
      w = 1 - easeOut((frame - holdEnd) / Math.max(1, outFrames));
    }

    if (w > bestWeight) {
      bestWeight = w;
      const desiredZoom = Math.min(1.34, Math.max(1.12, fp.zoom ?? 1.24));
      activeZoom = 1 + w * (desiredZoom - 1);
      targetNx = Math.min(0.82, Math.max(0.44, fp.nx));
      targetNy = Math.min(0.76, Math.max(0.24, fp.ny));
    }
  }

  if (activeZoom <= 1.0005) {
    return { scale: 1, panXPct: 0, panYPct: 0 };
  }

  const maxShiftPct = (activeZoom - 1) * 50;
  const rawPanXPct = (0.5 - targetNx) * activeZoom * 100;
  const rawPanYPct = (0.5 - targetNy) * activeZoom * 100;

  return {
    scale: activeZoom,
    panXPct: Math.max(-maxShiftPct, Math.min(maxShiftPct, rawPanXPct)),
    panYPct: Math.max(-maxShiftPct, Math.min(maxShiftPct, rawPanYPct)),
  };
}

/**
 * Act 0: High-energy kinetic problem hook ("Paper notebooks." -> "Lost MoMo screenshots." -> ...)
 */
const ColdOpenHook: React.FC<{
  lines: string[];
  accentColor: string;
}> = ({ lines, accentColor }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const isVertical = height > width;

  const lineIndex = Math.min(
    lines.length - 1,
    Math.floor(frame / COLD_OPEN_FRAMES_PER_LINE)
  );
  const localFrame = frame - lineIndex * COLD_OPEN_FRAMES_PER_LINE;
  const text = lines[lineIndex] || '';

  const inProgress = interpolate(localFrame, [0, 12], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });
  const strikeProgress = interpolate(localFrame, [15, 25], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(0.22, 1, 0.36, 1),
  });
  const outProgress = interpolate(
    localFrame,
    [COLD_OPEN_FRAMES_PER_LINE - 8, COLD_OPEN_FRAMES_PER_LINE],
    [1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const scale = interpolate(inProgress, [0, 1], [0.88, 1]);
  const translateY = interpolate(inProgress, [0, 1], [28, 0]);

  return (
    <AbsoluteFill
      style={{
        justifyContent: 'center',
        alignItems: 'center',
        padding: isVertical ? 60 : 96,
        textAlign: 'center',
      }}
    >
      <div
        style={{
          fontSize: isVertical ? 22 : 18,
          fontWeight: 700,
          letterSpacing: 3,
          textTransform: 'uppercase',
          color: 'rgba(255,255,255,0.45)',
          marginBottom: 22,
          opacity: inProgress * outProgress,
          fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
        }}
      >
        STILL RUNNING HOSTELS ON...
      </div>

      <div
        style={{
          position: 'relative',
          display: 'inline-block',
          transform: `translateY(${translateY}px) scale(${scale})`,
          opacity: inProgress * outProgress,
        }}
      >
        <h2
          style={{
            fontSize: isVertical ? 68 : 88,
            fontWeight: 800,
            color: '#f8fafc',
            margin: 0,
            letterSpacing: -2.4,
            lineHeight: 1.08,
            fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
          }}
        >
          {text}
        </h2>
        {/* Sleek accent strikethrough wiping across each old-way pain point */}
        <div
          style={{
            position: 'absolute',
            left: '-2%',
            top: '54%',
            height: isVertical ? 6 : 7,
            width: `${strikeProgress * 104}%`,
            borderRadius: 999,
            background: `linear-gradient(90deg, #ef4444, ${accentColor})`,
            boxShadow: '0 0 22px rgba(239, 68, 68, 0.55)',
          }}
        />
      </div>
    </AbsoluteFill>
  );
};

const KineticTitleCard: React.FC<{
  title: string;
  subtitle: string;
  accentColor: string;
  logoSvgPath?: string;
  isOutro?: boolean;
  ctaUrl?: string;
  highlights?: string[];
  totalFrames: number;
}> = ({
  title,
  subtitle,
  accentColor,
  logoSvgPath,
  isOutro = false,
  ctaUrl,
  highlights = [],
  totalFrames,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;

  const logoSpring = spring({
    frame,
    fps,
    config: { damping: 14, stiffness: 140 },
  });
  const subEntrance = spring({
    frame: Math.max(0, frame - 12),
    fps,
    config: { damping: 16, stiffness: 110 },
  });
  const pillsEntrance = spring({
    frame: Math.max(0, frame - 20),
    fps,
    config: { damping: 16, stiffness: 105 },
  });

  const fadeOut = interpolate(
    frame,
    [Math.max(1, totalFrames - 10), totalFrames],
    [1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const words = title.split(/\s+/).filter(Boolean);

  return (
    <AbsoluteFill
      style={{
        justifyContent: 'center',
        alignItems: 'center',
        padding: isVertical ? 56 : 80,
        textAlign: 'center',
        opacity: fadeOut,
      }}
    >
      {/* Expanding Emerald Halo Pulse */}
      <div
        style={{
          position: 'absolute',
          width: isVertical ? 600 : 760,
          height: isVertical ? 600 : 760,
          borderRadius: '50%',
          background: `radial-gradient(circle, ${accentColor}38 0%, transparent 66%)`,
          transform: `scale(${0.86 + logoSpring * 0.16 + Math.sin(frame / 18) * 0.04})`,
          pointerEvents: 'none',
        }}
      />

      {/* Real Brand Logo Mark */}
      {logoSvgPath && (
        <div
          style={{
            width: isVertical ? 84 : 88,
            height: isVertical ? 84 : 88,
            borderRadius: 24,
            background: `linear-gradient(145deg, ${accentColor}, #144D2F)`,
            border: '1.5px solid rgba(255,255,255,0.28)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 26,
            boxShadow: `0 22px 54px rgba(0,0,0,0.48), 0 0 36px ${accentColor}66`,
            transform: `scale(${interpolate(logoSpring, [0, 1], [0.65, 1])})`,
            opacity: logoSpring,
          }}
        >
          <svg
            width={isVertical ? 44 : 46}
            height={isVertical ? 44 : 46}
            viewBox="0 0 24 24"
            fill="#ffffff"
          >
            <path d={logoSvgPath} />
          </svg>
        </div>
      )}

      <div
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 10,
          padding: '9px 24px',
          borderRadius: 999,
          background: `${accentColor}26`,
          border: `1.5px solid ${accentColor}99`,
          color: '#ffffff',
          fontSize: isVertical ? 20 : 18,
          fontWeight: 700,
          letterSpacing: 1.8,
          textTransform: 'uppercase',
          marginBottom: 24,
          opacity: logoSpring,
          boxShadow: `0 0 24px ${accentColor}40`,
          fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
        }}
      >
        <span
          style={{
            width: 9,
            height: 9,
            borderRadius: '50%',
            background: accentColor,
            boxShadow: `0 0 12px ${accentColor}`,
          }}
        />
        <span>{isOutro ? 'PIONEER COHORT OPEN' : 'INTRODUCING'}</span>
      </div>

      {/* Word-by-Word Staggered Kinetic Headline */}
      <h1
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          columnGap: isVertical ? 18 : 24,
          rowGap: 8,
          fontSize: isVertical ? (isOutro ? 72 : 88) : isOutro ? 88 : 108,
          fontWeight: 800,
          color: '#ffffff',
          margin: 0,
          letterSpacing: -3,
          lineHeight: 1.04,
          maxWidth: isVertical ? 940 : 1380,
          textShadow: '0 20px 50px rgba(0,0,0,0.48)',
          fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
        }}
      >
        {words.map((word, idx) => {
          const wSpring = spring({
            frame: Math.max(0, frame - idx * 4),
            fps,
            config: { damping: 15, stiffness: 135 },
          });
          return (
            <span
              key={`${word}-${idx}`}
              style={{
                display: 'inline-block',
                transform: `translateY(${interpolate(wSpring, [0, 1], [34, 0])}px)`,
                opacity: wSpring,
              }}
            >
              {word}
            </span>
          );
        })}
      </h1>

      <p
        style={{
          fontSize: isVertical ? 33 : 36,
          fontWeight: 500,
          color: 'rgba(255,255,255,0.85)',
          marginTop: 24,
          maxWidth: isVertical ? 880 : 1060,
          lineHeight: 1.35,
          transform: `translateY(${interpolate(subEntrance, [0, 1], [24, 0])}px)`,
          opacity: subEntrance,
          fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
        }}
      >
        {subtitle}
      </p>

      {isOutro && highlights.length > 0 && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: 14,
            marginTop: 34,
            maxWidth: isVertical ? 900 : 1240,
            transform: `translateY(${interpolate(pillsEntrance, [0, 1], [20, 0])}px)`,
            opacity: pillsEntrance,
            fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
          }}
        >
          {highlights.map((item) => (
            <div
              key={item}
              style={{
                padding: '12px 24px',
                borderRadius: 999,
                background: 'rgba(255,255,255,0.09)',
                border: '1px solid rgba(255,255,255,0.2)',
                color: '#f8fafc',
                fontSize: isVertical ? 22 : 20,
                fontWeight: 600,
                backdropFilter: 'blur(10px)',
              }}
            >
              {item}
            </div>
          ))}
        </div>
      )}

      {isOutro && ctaUrl && (
        <div
          style={{
            marginTop: 34,
            padding: '14px 36px',
            borderRadius: 999,
            background: accentColor,
            color: '#06150d',
            fontSize: isVertical ? 26 : 24,
            fontWeight: 800,
            letterSpacing: 0.3,
            boxShadow: `0 16px 40px ${accentColor}55`,
            transform: `scale(${interpolate(pillsEntrance, [0, 1], [0.9, 1])})`,
            opacity: pillsEntrance,
            fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
          }}
        >
          {ctaUrl} →
        </div>
      )}
    </AbsoluteFill>
  );
};

const BrowserClipScene: React.FC<{
  clip: RecordedClip;
  sceneIndex: number;
  totalScenes: number;
  accentColor: string;
  clickSfxSrc?: string;
  whooshSfxSrc?: string;
  totalFrames: number;
}> = ({
  clip,
  sceneIndex,
  totalScenes,
  accentColor,
  clickSfxSrc,
  whooshSfxSrc,
  totalFrames,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;

  // Silky cross-dissolve + subtle depth-in arrival (rock-solid once settled)
  const enterProgress = interpolate(frame, [0, 16], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(0.22, 1, 0.36, 1),
  });
  const captionProgress = interpolate(frame, [6, 20], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(0.22, 1, 0.36, 1),
  });
  const exitProgress = interpolate(
    frame,
    [Math.max(1, totalFrames - SCENE_OVERLAP_FRAMES), totalFrames],
    [1, 0],
    {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
      easing: Easing.bezier(0.4, 0, 1, 1),
    }
  );

  // Floating corner callout badge pops in gently mid-scene
  const calloutIn = interpolate(frame, [28, 44], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(0.22, 1, 0.36, 1),
  });

  const frameScale =
    interpolate(enterProgress, [0, 1], [0.96, 1]) *
    interpolate(exitProgress, [0, 1], [1.02, 1]);
  const frameTranslateY = interpolate(enterProgress, [0, 1], [18, 0]);
  const frameTiltX = interpolate(enterProgress, [0, 1], [3.5, 0]);

  const { scale: zoomScale, panXPct, panYPct } = computeCameraTransform(
    frame,
    fps,
    clip.focalPoints
  );

  // Subtle specular light sheen gliding once across the top bezel on entry
  const sheenX = interpolate(frame, [6, 54], [-35, 135], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill
      style={{
        justifyContent: 'center',
        alignItems: 'center',
        padding: isVertical ? '220px 34px 250px' : '76px 94px 78px',
        opacity: enterProgress * exitProgress,
      }}
    >
      {/* Top Floating Feature Callout Pill */}
      <div
        style={{
          position: 'absolute',
          top: isVertical ? 108 : 24,
          left: isVertical ? 34 : 94,
          right: isVertical ? 34 : 94,
          display: 'flex',
          flexDirection: isVertical ? 'column' : 'row',
          alignItems: isVertical ? 'flex-start' : 'center',
          justifyContent: 'space-between',
          gap: isVertical ? 14 : 0,
          zIndex: 20,
          transform: `translateY(${interpolate(enterProgress, [0, 1], [-12, 0])}px)`,
          fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 14,
            padding: isVertical ? '12px 22px' : '10px 22px',
            borderRadius: 16,
            background: 'rgba(10, 22, 16, 0.88)',
            backdropFilter: 'blur(16px)',
            border: '1px solid rgba(255,255,255,0.16)',
            boxShadow: '0 14px 34px rgba(0,0,0,0.42)',
            maxWidth: '100%',
          }}
        >
          <span
            style={{
              padding: '5px 12px',
              borderRadius: 8,
              background: accentColor,
              color: '#06150d',
              fontSize: isVertical ? 18 : 15,
              fontWeight: 800,
              letterSpacing: 0.4,
              whiteSpace: 'nowrap',
            }}
          >
            {clip.badge}
          </span>

          {clip.headline && (
            <span
              style={{
                color: '#f8fafc',
                fontSize: isVertical ? 22 : 19,
                fontWeight: 600,
              }}
            >
              {clip.headline}
            </span>
          )}
        </div>

        {/* Step Dots Indicator */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '10px 16px',
            borderRadius: 999,
            background: 'rgba(10, 22, 16, 0.74)',
            border: '1px solid rgba(255,255,255,0.12)',
          }}
        >
          {Array.from({ length: totalScenes }).map((_, idx) => (
            <span
              key={idx}
              style={{
                width: idx === sceneIndex ? 26 : 8,
                height: 8,
                borderRadius: 999,
                background:
                  idx === sceneIndex
                    ? accentColor
                    : idx < sceneIndex
                      ? 'rgba(255,255,255,0.58)'
                      : 'rgba(255,255,255,0.2)',
              }}
            />
          ))}
        </div>
      </div>

      {/* Arc / macOS Sequoia Glass Browser Window Frame */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: isVertical ? 1012 : 1492,
          borderRadius: 22,
          overflow: 'hidden',
          background: '#0b1912',
          border: '1px solid rgba(255,255,255,0.22)',
          boxShadow: `0 44px 120px rgba(0,0,0,0.75), 0 0 0 1px ${accentColor}28`,
          transform: `perspective(1800px) rotateX(${frameTiltX}deg) translateY(${frameTranslateY}px) scale(${frameScale})`,
          marginTop: isVertical ? 24 : 12,
        }}
      >
        {/* Subtle Gliding Top-Edge Light Sheen */}
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: `${sheenX}%`,
            width: '32%',
            height: 2,
            background: `linear-gradient(90deg, transparent, ${accentColor}, #ffffff, transparent)`,
            opacity: 0.75,
            zIndex: 30,
            pointerEvents: 'none',
          }}
        />

        <div
          style={{
            height: 38,
            background: 'rgba(11, 24, 17, 0.98)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 18px',
            borderBottom: '1px solid rgba(255,255,255,0.08)',
            fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ width: 11, height: 11, borderRadius: '50%', background: '#ef4444' }} />
            <span style={{ width: 11, height: 11, borderRadius: '50%', background: '#f59e0b' }} />
            <span style={{ width: 11, height: 11, borderRadius: '50%', background: '#10b981' }} />
          </div>

          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '3px 18px',
              borderRadius: 8,
              background: 'rgba(255,255,255,0.07)',
              color: 'rgba(255,255,255,0.76)',
              fontSize: 13,
              fontWeight: 500,
              letterSpacing: 0.2,
            }}
          >
            <span style={{ color: accentColor, fontSize: 11 }}>●</span>
            <span>{clip.browserUrl || 'app.local'}</span>
          </div>

          <div style={{ width: 48 }} />
        </div>

        <div style={{ overflow: 'hidden', width: '100%', aspectRatio: '16 / 10' }}>
          <OffthreadVideo
            src={staticFile(clip.src)}
            muted
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              transform: `translate(${panXPct}%, ${panYPct}%) scale(${zoomScale})`,
              transformOrigin: 'center center',
            }}
          />
        </div>

        {/* Floating Corner Feature Highlight Badge inside lower-right frame */}
        {clip.calloutPill && (
          <div
            style={{
              position: 'absolute',
              right: 22,
              bottom: 20,
              padding: '9px 18px',
              borderRadius: 999,
              background: 'rgba(7, 24, 15, 0.9)',
              backdropFilter: 'blur(12px)',
              border: `1.5px solid ${accentColor}aa`,
              color: '#ffffff',
              fontSize: isVertical ? 17 : 15,
              fontWeight: 700,
              letterSpacing: 0.2,
              boxShadow: `0 12px 30px rgba(0,0,0,0.45), 0 0 18px ${accentColor}33`,
              transform: `translateY(${interpolate(calloutIn, [0, 1], [16, 0])}px) scale(${interpolate(calloutIn, [0, 1], [0.92, 1])})`,
              opacity: calloutIn,
              zIndex: 25,
              fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
            }}
          >
            {clip.calloutPill}
          </div>
        )}
      </div>

      {/* Bottom Editorial Caption Pill */}
      {clip.caption && (
        <div
          style={{
            position: 'absolute',
            bottom: isVertical ? 132 : 20,
            left: '50%',
            transform: `translateX(-50%) translateY(${interpolate(captionProgress, [0, 1], [14, 0])}px)`,
            opacity: captionProgress,
            maxWidth: isVertical ? 960 : 1240,
            padding: isVertical ? '16px 28px' : '10px 24px',
            borderRadius: 14,
            background: 'rgba(7, 20, 13, 0.9)',
            backdropFilter: 'blur(14px)',
            border: `1px solid ${accentColor}44`,
            boxShadow: '0 10px 28px rgba(0,0,0,0.45)',
            color: 'rgba(248, 250, 252, 0.96)',
            fontSize: isVertical ? 26 : 18,
            fontWeight: 500,
            textAlign: 'center',
            lineHeight: 1.38,
            zIndex: 25,
            fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
          }}
        >
          {clip.caption}
        </div>
      )}

      {/* Scene Transition Whoosh SFX */}
      {whooshSfxSrc && (
        <Sequence from={0} durationInFrames={16}>
          <Audio src={staticFile(whooshSfxSrc)} volume={0.24} />
        </Sequence>
      )}

      {/* Scene Voiceover */}
      {clip.audioSrc && (
        <Sequence from={6}>
          <Audio src={staticFile(clip.audioSrc)} volume={1.0} />
        </Sequence>
      )}

      {/* Subtle Tactile UI Click Sound Effects */}
      {clickSfxSrc &&
        (clip.clickEvents || []).map((ev, idx) => {
          const clickFrame = Math.max(0, Math.round(ev.timeSec * fps));
          if (clickFrame >= totalFrames - 4) return null;
          return (
            <Sequence key={`sfx-${idx}`} from={clickFrame} durationInFrames={12}>
              <Audio src={staticFile(clickSfxSrc)} volume={0.34} />
            </Sequence>
          );
        })}
    </AbsoluteFill>
  );
};

export const LaunchDemo: React.FC<LaunchDemoProps> = (props) => {
  const {
    title,
    tagline,
    cta,
    ctaUrl,
    ctaHighlights = [],
    coldOpenLines = [],
    logoSvgPath,
    accentColor,
    bgGradient,
    introAudio,
    outroAudio,
    bgmSrc,
    clickSfxSrc,
    whooshSfxSrc,
    impactSfxSrc,
    clips,
  } = props;

  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const timeline = computeTimelineFrames(props, fps);
  const glowShift = Math.sin(frame / 48) * 30;

  const voiceSpans: Array<[number, number]> = [];
  if (introAudio?.src && introAudio.durationSec) {
    voiceSpans.push([
      timeline.introStart + 6,
      timeline.introStart + 6 + Math.round(introAudio.durationSec * fps),
    ]);
  }
  for (const { clip, start } of timeline.clipSchedule) {
    if (clip.audioSrc && clip.audioDurationSec) {
      voiceSpans.push([start + 6, start + 6 + Math.round(clip.audioDurationSec * fps)]);
    }
  }
  if (outroAudio?.src && outroAudio.durationSec) {
    voiceSpans.push([
      timeline.outroStart + 6,
      timeline.outroStart + 6 + Math.round(outroAudio.durationSec * fps),
    ]);
  }

  // Dynamic ducking: 0.52 during cold open/transitions/cards, 0.24 during narration
  const isSpeaking = voiceSpans.some(([s, e]) => frame >= s - 4 && frame <= e + 6);
  const targetBgm = isSpeaking ? 0.24 : 0.52;
  const masterFade = interpolate(
    frame,
    [0, 12, Math.max(13, durationInFrames - 36), durationInFrames],
    [0, 1, 1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );
  const bgmVolume = targetBgm * masterFade;

  const progressPct = Math.min(100, (frame / Math.max(1, durationInFrames - 1)) * 100);

  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(circle at ${50 + glowShift * 0.22}% 20%, ${accentColor}38 0%, transparent 55%), radial-gradient(circle at ${50 - glowShift * 0.18}% 85%, ${accentColor}22 0%, transparent 50%), linear-gradient(135deg, ${bgGradient[0]} 0%, ${bgGradient[1]} 100%)`,
      }}
    >
      {/* Architectural Subtle Dot-Grid Texture */}
      <AbsoluteFill
        style={{
          backgroundImage:
            'radial-gradient(rgba(255,255,255,0.08) 1px, transparent 1px)',
          backgroundSize: '36px 36px',
          opacity: 0.45,
          pointerEvents: 'none',
        }}
      />

      {/* 3-Act Arranged Studio Launch Soundtrack */}
      {bgmSrc && <Audio src={staticFile(bgmSrc)} volume={bgmVolume} loop />}

      {/* Act 0: Cold-Open Problem Hook */}
      {timeline.coldOpenFrames > 0 && (
        <Sequence from={0} durationInFrames={timeline.coldOpenFrames}>
          <ColdOpenHook lines={coldOpenLines} accentColor={accentColor} />
        </Sequence>
      )}

      {/* Act 1: Beat-Drop Brand Reveal + Voiceover */}
      <Sequence from={timeline.introStart} durationInFrames={timeline.introFrames}>
        <KineticTitleCard
          title={title}
          subtitle={tagline}
          accentColor={accentColor}
          logoSvgPath={logoSvgPath}
          totalFrames={timeline.introFrames}
        />
        {impactSfxSrc && (
          <Sequence from={0} durationInFrames={36}>
            <Audio src={staticFile(impactSfxSrc)} volume={0.48} />
          </Sequence>
        )}
        {introAudio?.src && (
          <Sequence from={6}>
            <Audio src={staticFile(introAudio.src)} volume={1.0} />
          </Sequence>
        )}
      </Sequence>

      {/* Act 2..N: Captured Full-App Interactive Scenes */}
      {timeline.clipSchedule.map(({ clip, start, dur }, idx) => (
        <Sequence key={clip.id} from={start} durationInFrames={dur}>
          <BrowserClipScene
            clip={clip}
            sceneIndex={idx}
            totalScenes={clips.length}
            accentColor={accentColor}
            clickSfxSrc={clickSfxSrc}
            whooshSfxSrc={whooshSfxSrc}
            totalFrames={dur}
          />
        </Sequence>
      ))}

      {/* Grand Finale Outro CTA Card + Impact + Voiceover */}
      <Sequence from={timeline.outroStart} durationInFrames={timeline.outroFrames}>
        <KineticTitleCard
          title={cta}
          subtitle={title}
          accentColor={accentColor}
          logoSvgPath={logoSvgPath}
          ctaUrl={ctaUrl}
          isOutro
          highlights={ctaHighlights}
          totalFrames={timeline.outroFrames}
        />
        {impactSfxSrc && (
          <Sequence from={0} durationInFrames={36}>
            <Audio src={staticFile(impactSfxSrc)} volume={0.42} />
          </Sequence>
        )}
        {outroAudio?.src && (
          <Sequence from={6}>
            <Audio src={staticFile(outroAudio.src)} volume={1.0} />
          </Sequence>
        )}
      </Sequence>

      {/* Global Bottom Progress Bar */}
      <div
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          height: 5,
          background: 'rgba(255,255,255,0.1)',
          zIndex: 50,
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${progressPct}%`,
            background: `linear-gradient(90deg, ${accentColor}, #6ee7b7)`,
            boxShadow: `0 0 14px ${accentColor}`,
          }}
        />
      </div>
    </AbsoluteFill>
  );
};
