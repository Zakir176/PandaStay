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
  ctaHighlights?: string[];
  accentColor: string;
  bgGradient: [string, string];
  introAudio?: AudioTrackMeta;
  outroAudio?: AudioTrackMeta;
  bgmSrc?: string;
  clickSfxSrc?: string;
  clips: RecordedClip[];
}

/**
 * Screen-Studio-grade camera zoom solver:
 * - Uses smooth cubic-bezier dolly-in (0.7s) -> serene hold (2.0s) -> smooth dolly-out (0.8s)
 * - Strictly clamps panX/panY to +/-((scale - 1) * 50)% so edges NEVER expose black bars or clip the frame
 * - Guarantees zero spring-subtraction bounce or discontinuous scale jumps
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
      const desiredZoom = Math.min(1.36, Math.max(1.12, fp.zoom ?? 1.24));
      activeZoom = 1 + w * (desiredZoom - 1);
      // Keep focal point focused squarely on main content (never pulling left sidebar into center)
      targetNx = Math.min(0.82, Math.max(0.44, fp.nx));
      targetNy = Math.min(0.76, Math.max(0.24, fp.ny));
    }
  }

  if (activeZoom <= 1.0005) {
    return { scale: 1, panXPct: 0, panYPct: 0 };
  }

  // Exact edge-bounded camera pan: max safe shift is +/-((scale - 1) * 50)%
  const maxShiftPct = (activeZoom - 1) * 50;
  const rawPanXPct = (0.5 - targetNx) * activeZoom * 100;
  const rawPanYPct = (0.5 - targetNy) * activeZoom * 100;

  const panXPct = Math.max(-maxShiftPct, Math.min(maxShiftPct, rawPanXPct));
  const panYPct = Math.max(-maxShiftPct, Math.min(maxShiftPct, rawPanYPct));

  return { scale: activeZoom, panXPct, panYPct };
}

const KineticTitleCard: React.FC<{
  title: string;
  subtitle: string;
  accentColor: string;
  isOutro?: boolean;
  highlights?: string[];
  totalFrames: number;
}> = ({
  title,
  subtitle,
  accentColor,
  isOutro = false,
  highlights = [],
  totalFrames,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;

  const entrance = spring({
    frame,
    fps,
    config: { damping: 16, stiffness: 120 },
  });
  const subEntrance = spring({
    frame: Math.max(0, frame - 9),
    fps,
    config: { damping: 17, stiffness: 110 },
  });
  const pillsEntrance = spring({
    frame: Math.max(0, frame - 18),
    fps,
    config: { damping: 17, stiffness: 105 },
  });

  const fadeOut = interpolate(
    frame,
    [Math.max(1, totalFrames - 12), totalFrames],
    [1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const translateY = interpolate(entrance, [0, 1], [38, 0]);
  const scale = interpolate(entrance, [0, 1], [0.96, 1]);
  const opacity = interpolate(entrance, [0, 1], [0, 1]) * fadeOut;

  return (
    <AbsoluteFill
      style={{
        justifyContent: 'center',
        alignItems: 'center',
        padding: isVertical ? 64 : 80,
        textAlign: 'center',
        opacity: fadeOut,
      }}
    >
      <div
        style={{
          position: 'absolute',
          width: isVertical ? 540 : 640,
          height: isVertical ? 540 : 640,
          borderRadius: '50%',
          background: `radial-gradient(circle, ${accentColor}30 0%, transparent 68%)`,
          transform: `scale(${0.94 + Math.sin(frame / 20) * 0.06})`,
          pointerEvents: 'none',
        }}
      />

      <div
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 10,
          padding: '10px 26px',
          borderRadius: 999,
          background: `${accentColor}28`,
          border: `1.5px solid ${accentColor}99`,
          color: '#ffffff',
          fontSize: isVertical ? 22 : 19,
          fontWeight: 700,
          letterSpacing: 1.8,
          textTransform: 'uppercase',
          marginBottom: 28,
          opacity,
          boxShadow: `0 0 28px ${accentColor}44`,
          fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
        }}
      >
        <span
          style={{
            width: 10,
            height: 10,
            borderRadius: '50%',
            background: accentColor,
            boxShadow: `0 0 12px ${accentColor}`,
          }}
        />
        <span>{isOutro ? 'PIONEER COHORT OPEN' : 'INTRODUCING'}</span>
      </div>

      <h1
        style={{
          fontSize: isVertical ? (isOutro ? 74 : 86) : isOutro ? 88 : 104,
          fontWeight: 800,
          color: '#ffffff',
          margin: 0,
          letterSpacing: -2.8,
          lineHeight: 1.05,
          maxWidth: isVertical ? 940 : 1360,
          transform: `translateY(${translateY}px) scale(${scale})`,
          opacity,
          textShadow: '0 18px 48px rgba(0,0,0,0.45)',
          fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
        }}
      >
        {title}
      </h1>

      <p
        style={{
          fontSize: isVertical ? 34 : 36,
          fontWeight: 500,
          color: 'rgba(255,255,255,0.84)',
          marginTop: 26,
          maxWidth: isVertical ? 880 : 1060,
          lineHeight: 1.35,
          transform: `translateY(${interpolate(subEntrance, [0, 1], [24, 0])}px)`,
          opacity: interpolate(subEntrance, [0, 1], [0, 1]) * fadeOut,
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
            marginTop: 40,
            maxWidth: isVertical ? 900 : 1200,
            transform: `translateY(${interpolate(pillsEntrance, [0, 1], [20, 0])}px)`,
            opacity: interpolate(pillsEntrance, [0, 1], [0, 1]) * fadeOut,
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
    </AbsoluteFill>
  );
};

const BrowserClipScene: React.FC<{
  clip: RecordedClip;
  sceneIndex: number;
  totalScenes: number;
  accentColor: string;
  clickSfxSrc?: string;
  totalFrames: number;
}> = ({ clip, sceneIndex, totalScenes, accentColor, clickSfxSrc, totalFrames }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const isVertical = height > width;

  // Crisp, rock-solid Screen-Studio frame entrance (zero ongoing wobble!)
  const enterProgress = interpolate(frame, [0, 18], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(0.22, 1, 0.36, 1),
  });
  const captionProgress = interpolate(frame, [6, 22], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(0.22, 1, 0.36, 1),
  });
  const exitProgress = interpolate(
    frame,
    [Math.max(1, totalFrames - 10), totalFrames],
    [1, 0],
    {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
      easing: Easing.bezier(0.4, 0, 1, 1),
    }
  );

  const frameScale = interpolate(enterProgress, [0, 1], [0.955, 1]);
  const frameTranslateY = interpolate(enterProgress, [0, 1], [22, 0]);
  const frameTiltX = interpolate(enterProgress, [0, 1], [4.5, 0]);

  const { scale: zoomScale, panXPct, panYPct } = computeCameraTransform(
    frame,
    fps,
    clip.focalPoints
  );

  return (
    <AbsoluteFill
      style={{
        justifyContent: 'center',
        alignItems: 'center',
        padding: isVertical ? '220px 36px 260px' : '76px 96px 78px',
        opacity: enterProgress * exitProgress,
      }}
    >
      {/* Top Floating Feature Callout Pill */}
      <div
        style={{
          position: 'absolute',
          top: isVertical ? 112 : 24,
          left: isVertical ? 36 : 96,
          right: isVertical ? 36 : 96,
          display: 'flex',
          flexDirection: isVertical ? 'column' : 'row',
          alignItems: isVertical ? 'flex-start' : 'center',
          justifyContent: 'space-between',
          gap: isVertical ? 14 : 0,
          zIndex: 20,
          transform: `translateY(${interpolate(enterProgress, [0, 1], [-14, 0])}px)`,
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
            background: 'rgba(10, 22, 16, 0.86)',
            backdropFilter: 'blur(16px)',
            border: '1px solid rgba(255,255,255,0.16)',
            boxShadow: '0 14px 34px rgba(0,0,0,0.4)',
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
            background: 'rgba(10, 22, 16, 0.72)',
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
                      ? 'rgba(255,255,255,0.55)'
                      : 'rgba(255,255,255,0.2)',
              }}
            />
          ))}
        </div>
      </div>

      {/* Crisp Browser Window Frame (Settles Rock-Solid) */}
      <div
        style={{
          width: '100%',
          maxWidth: isVertical ? 1008 : 1490,
          borderRadius: 22,
          overflow: 'hidden',
          background: '#0b1912',
          border: '1px solid rgba(255,255,255,0.2)',
          boxShadow: `0 42px 110px rgba(0,0,0,0.72), 0 0 0 1px ${accentColor}26`,
          transform: `perspective(1800px) rotateX(${frameTiltX}deg) translateY(${frameTranslateY}px) scale(${frameScale})`,
          marginTop: isVertical ? 24 : 12,
        }}
      >
        <div
          style={{
            height: 38,
            background: 'rgba(12, 26, 18, 0.98)',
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
              color: 'rgba(255,255,255,0.74)',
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
      </div>

      {/* Bottom Editorial Caption Pill */}
      {clip.caption && (
        <div
          style={{
            position: 'absolute',
            bottom: isVertical ? 140 : 20,
            left: '50%',
            transform: `translateX(-50%) translateY(${interpolate(captionProgress, [0, 1], [14, 0])}px)`,
            opacity: captionProgress,
            maxWidth: isVertical ? 960 : 1240,
            padding: isVertical ? '16px 28px' : '10px 24px',
            borderRadius: 14,
            background: 'rgba(7, 20, 13, 0.88)',
            backdropFilter: 'blur(14px)',
            border: '1px solid rgba(255,255,255,0.14)',
            boxShadow: '0 10px 28px rgba(0,0,0,0.42)',
            color: 'rgba(248, 250, 252, 0.95)',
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
              <Audio src={staticFile(clickSfxSrc)} volume={0.32} />
            </Sequence>
          );
        })}
    </AbsoluteFill>
  );
};

export const LaunchDemo: React.FC<LaunchDemoProps> = ({
  title,
  tagline,
  cta,
  ctaHighlights = [],
  accentColor,
  bgGradient,
  introAudio,
  outroAudio,
  bgmSrc,
  clickSfxSrc,
  clips,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const introFrames = Math.max(
    75,
    Math.round(((introAudio?.durationSec || 0) + 0.7) * fps)
  );
  const outroFrames = Math.max(
    75,
    Math.round(((outroAudio?.durationSec || 0) + 0.9) * fps)
  );
  const glowShift = Math.sin(frame / 50) * 30;

  const voiceSpans: Array<[number, number]> = [];
  if (introAudio?.src && introAudio.durationSec) {
    voiceSpans.push([6, 6 + Math.round(introAudio.durationSec * fps)]);
  }

  let cursorFrame = introFrames;
  const clipSchedule = clips.map((clip) => {
    const dur = Math.max(60, Math.round((clip.durationSec || 4) * fps));
    const start = cursorFrame;
    if (clip.audioSrc && clip.audioDurationSec) {
      voiceSpans.push([start + 6, start + 6 + Math.round(clip.audioDurationSec * fps)]);
    }
    cursorFrame += dur;
    return { clip, start, dur };
  });

  const outroStart = cursorFrame;
  if (outroAudio?.src && outroAudio.durationSec) {
    voiceSpans.push([
      outroStart + 6,
      outroStart + 6 + Math.round(outroAudio.durationSec * fps),
    ]);
  }

  // Dynamic ducking: 0.48 during transitions/cards, 0.24 during narration
  const isSpeaking = voiceSpans.some(([s, e]) => frame >= s - 4 && frame <= e + 6);
  const targetBgm = isSpeaking ? 0.24 : 0.48;
  const masterFade = interpolate(
    frame,
    [0, 18, Math.max(19, durationInFrames - 36), durationInFrames],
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
      {/* Subtle Dot-Grid Texture */}
      <AbsoluteFill
        style={{
          backgroundImage:
            'radial-gradient(rgba(255,255,255,0.08) 1px, transparent 1px)',
          backgroundSize: '36px 36px',
          opacity: 0.45,
          pointerEvents: 'none',
        }}
      />

      {/* Continuous Studio Launch Beat Track */}
      {bgmSrc && <Audio src={staticFile(bgmSrc)} volume={bgmVolume} loop />}

      {/* Intro Kinetic Title + Voiceover */}
      <Sequence from={0} durationInFrames={introFrames}>
        <KineticTitleCard
          title={title}
          subtitle={tagline}
          accentColor={accentColor}
          totalFrames={introFrames}
        />
        {introAudio?.src && (
          <Sequence from={6}>
            <Audio src={staticFile(introAudio.src)} volume={1.0} />
          </Sequence>
        )}
      </Sequence>

      {/* Captured Website & Portal Scenes + Voiceovers + Click SFX */}
      {clipSchedule.map(({ clip, start, dur }, idx) => (
        <Sequence key={clip.id} from={start} durationInFrames={dur}>
          <BrowserClipScene
            clip={clip}
            sceneIndex={idx}
            totalScenes={clips.length}
            accentColor={accentColor}
            clickSfxSrc={clickSfxSrc}
            totalFrames={dur}
          />
        </Sequence>
      ))}

      {/* Outro CTA Card + Voiceover */}
      <Sequence from={outroStart} durationInFrames={outroFrames}>
        <KineticTitleCard
          title={cta}
          subtitle={title}
          accentColor={accentColor}
          isOutro
          highlights={ctaHighlights}
          totalFrames={outroFrames}
        />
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
