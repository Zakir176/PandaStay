import React from 'react';
import { Composition } from 'remotion';
import { LaunchDemo, LaunchDemoProps } from './LaunchDemo';

const defaultProps: LaunchDemoProps = {
  title: 'Your Product',
  tagline: 'Fast, polished, and built for scale.',
  cta: 'Visit yoursite.com',
  ctaHighlights: [],
  accentColor: '#34A864',
  bgGradient: ['#07180F', '#123824'],
  clips: [],
};

export const RemotionRoot: React.FC = () => {
  const calcDuration = (props: LaunchDemoProps) => {
    const fps = 30;
    const introFrames = Math.max(
      75,
      Math.round(((props.introAudio?.durationSec || 0) + 0.7) * fps)
    );
    const outroFrames = Math.max(
      75,
      Math.round(((props.outroAudio?.durationSec || 0) + 0.9) * fps)
    );
    const clipsFrames = (props.clips || []).reduce(
      (sum, c) => sum + Math.max(60, Math.round((c.durationSec || 4) * fps)),
      0
    );
    return introFrames + Math.max(90, clipsFrames) + outroFrames;
  };

  return (
    <>
      <Composition
        id="LaunchDemo"
        component={LaunchDemo}
        width={1920}
        height={1080}
        fps={30}
        defaultProps={defaultProps}
        calculateMetadata={({ props }) => ({
          durationInFrames: calcDuration(props),
        })}
      />
      <Composition
        id="LaunchDemoVertical"
        component={LaunchDemo}
        width={1080}
        height={1920}
        fps={30}
        defaultProps={defaultProps}
        calculateMetadata={({ props }) => ({
          durationInFrames: calcDuration(props),
        })}
      />
    </>
  );
};
