import React from 'react';
import { Composition } from 'remotion';
import { LaunchDemo, LaunchDemoProps, computeTimelineFrames } from './LaunchDemo';

const defaultProps: LaunchDemoProps = {
  title: 'Your Product',
  tagline: 'Fast, polished, and built for scale.',
  cta: 'Visit yoursite.com',
  ctaUrl: 'yoursite.com',
  ctaHighlights: [],
  coldOpenLines: [],
  accentColor: '#34A864',
  bgGradient: ['#07180F', '#123824'],
  clips: [],
};

export const RemotionRoot: React.FC = () => {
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
          durationInFrames: computeTimelineFrames(props, 30).totalFrames,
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
          durationInFrames: computeTimelineFrames(props, 30).totalFrames,
        })}
      />
    </>
  );
};
