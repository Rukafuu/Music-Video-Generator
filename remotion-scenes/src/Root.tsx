import React from 'react';
import { AbsoluteFill, Composition, useCurrentFrame, useVideoConfig } from 'remotion';
import { loadFont as loadMPlus } from '@remotion/google-fonts/MPlusRounded1c';
import { loadFont as loadJetBrains } from '@remotion/google-fonts/JetBrainsMono';
import { SceneVerse1_BlankStage } from './scenes/SceneVerse1_BlankStage';
import { SceneVerse2_DesktopChat } from './scenes/SceneVerse2_DesktopChat';
import { SceneBridge_LowBattery } from './scenes/SceneBridge_LowBattery';
import { SceneBridge_Vertical } from './scenes/SceneBridge_Vertical';
import { SceneOutro_Shutdown } from './scenes/SceneOutro_Shutdown';
import { PALETTE, findSectionById, songData } from './utils/timing';

loadMPlus('normal', {
  weights: ['700'],
  subsets: ['japanese', 'latin'],
  ignoreTooManyRequestsWarning: true,
});
loadJetBrains('normal', {
  weights: ['500', '700'],
  subsets: ['latin'],
  ignoreTooManyRequestsWarning: true,
});

const PAD = 0.8;

export const ZeroToOneRemotion: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;

  const v1 = findSectionById('verse_1');
  const v2 = findSectionById('verse_2');
  const pc2 = findSectionById('pre_chorus_2');
  const bridge = findSectionById('bridge');
  const outro = findSectionById('outro');

  if (v1 && t >= v1.start - PAD && t < v1.end + PAD) {
    return <SceneVerse1_BlankStage />;
  }
  if (v2 && t >= v2.start - PAD && t < (pc2 ? pc2.end : v2.end) + PAD) {
    return <SceneVerse2_DesktopChat />;
  }
  if (bridge && t >= bridge.start - PAD && t < bridge.end + PAD) {
    return <SceneBridge_LowBattery />;
  }
  if (outro && t >= outro.start - PAD) {
    return <SceneOutro_Shutdown />;
  }

  return <AbsoluteFill style={{ backgroundColor: PALETTE.deepDark }} />;
};

export const RemotionRoot: React.FC = () => {
  const fps = songData.project?.fps ?? 60;
  const durationInFrames = Math.ceil(songData.duration * fps);
  const remCfg = songData.project?.remotion ?? {};
  const shortsCfg = songData.project?.shorts ?? {};
  const bridgeSeg = shortsCfg.segments?.find((s) => s.source === 'remotion_bridge');
  const shortsBridgeFrames = bridgeSeg
    ? Math.max(1, Math.round(bridgeSeg.renderDuration * fps))
    : 450;

  return (
    <>
      <Composition
        id={remCfg.compositionId || 'ZeroToOneRemotion'}
        component={ZeroToOneRemotion}
        durationInFrames={durationInFrames}
        fps={fps}
        width={1920}
        height={1080}
      />
      <Composition
        id={remCfg.shortsBridgeCompositionId || 'ZeroToOneShortsBridge'}
        component={SceneBridge_Vertical}
        durationInFrames={shortsBridgeFrames}
        fps={fps}
        width={shortsCfg.width ?? 1080}
        height={shortsCfg.height ?? 1920}
      />
    </>
  );
};
