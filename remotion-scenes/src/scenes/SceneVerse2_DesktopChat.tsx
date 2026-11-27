import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import {
  AudioWaveSvg,
  ChatBubbleIcon,
  HeartIcon,
  MusicNoteIcon,
  RecFrameOverlay,
} from '../components/SvgIcons';
import {
  PALETTE,
  clamp01,
  getActiveLyric,
  getBeatPulse,
  getEnergyAt,
  getSectionById,
  songData,
} from '../utils/timing';

const DEFAULT_CHAT_MESSAGES = [
  { user: 'listener_01', text: 'また来るね！', type: 'heart' as const },
  { user: 'neko_fan', text: '今日もかわいい！', type: 'note' as const },
  { user: 'zero_one', text: '0と1の奇跡✨', type: 'heart' as const },
  { user: 'night_owl', text: '声がすごく好き', type: 'note' as const },
  { user: 'murasami_ch', text: '同じリズムで息を合わせてる', type: 'heart' as const },
  { user: 'pixel_99', text: 'ずっと応援してるよ！', type: 'note' as const },
  { user: 'lumi_jp', text: '最高のテイク！', type: 'heart' as const },
  { user: 'kuro_02', text: '手をふってくれた！', type: 'heart' as const },
];

export const SceneVerse2_DesktopChat: React.FC = () => {
  const CHAT_MESSAGES = songData.project?.remotion?.verse2ChatMessages?.length
    ? songData.project.remotion.verse2ChatMessages
    : DEFAULT_CHAT_MESSAGES;
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;

  const v2 = getSectionById('verse_2');
  const pc2 = songData.sections.find((s) => s.id === 'pre_chorus_2') ?? v2;
  const localT = Math.max(0, t - v2.start);

  const kickPulse = getBeatPulse(t, songData.kicks, 0.24);
  const clapPulse = getBeatPulse(t, songData.claps, 0.22);
  const { bands } = getEnergyAt(t);
  const activeLine = getActiveLyric(t);

  // Quantos beats já passaram nesta seção para sincronizar subida do chat
  const beatStep = Math.floor(localT / 1.15);
  const inPreChorus2 = t >= pc2.start;
  const pc2Progress = inPreChorus2 ? clamp01((t - pc2.start) / Math.max(1, pc2.duration)) : 0;

  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(circle at 50% 45%, #1F1147 0%, ${PALETTE.nightBlue} 72%, ${PALETTE.deepDark} 100%)`,
        padding: '64px 86px',
        fontFamily: '"JetBrains Mono", "M PLUS Rounded 1c", sans-serif',
      }}
    >
      {/* Janela principal de desktop/live translúcida */}
      <div
        style={{
          width: '100%',
          height: '100%',
          borderRadius: 22,
          backgroundColor: 'rgba(18, 11, 41, 0.80)',
          border: `1.5px solid rgba(168, 85, 247, ${0.38 + kickPulse * 0.28})`,
          boxShadow: '0 28px 80px rgba(0, 0, 0, 0.55)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Barra de título */}
        <div
          style={{
            height: 58,
            padding: '0 26px',
            borderBottom: '1px solid rgba(168, 85, 247, 0.28)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: 'rgba(255, 255, 255, 0.03)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ width: 13, height: 13, borderRadius: '50%', backgroundColor: PALETTE.pink }} />
            <span style={{ width: 13, height: 13, borderRadius: '50%', backgroundColor: PALETTE.purple }} />
            <span style={{ width: 13, height: 13, borderRadius: '50%', backgroundColor: PALETTE.cyan }} />
            <span style={{ marginLeft: 14, color: '#E2D4F8', fontSize: 17, letterSpacing: '0.12em' }}>
              {songData.project?.remotion?.verse2WindowTitle ?? 'MURASAMI_LIVE_OS // STREAM_STUDIO'}
            </span>
          </div>
          <div style={{ color: PALETTE.lavender, fontSize: 16, letterSpacing: '0.1em' }}>
            BPM {songData.bpm.toFixed(1)} • LIVE
          </div>
        </div>

        {/* Corpo: Centro (Visualizador + Letra) + Lateral (Chat) */}
        <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1.65fr 0.95fr' }}>
          {/* Painel central */}
          <div
            style={{
              padding: '48px 54px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              borderRight: '1px solid rgba(168, 85, 247, 0.20)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ color: PALETTE.pink, fontSize: 18, fontWeight: 700, letterSpacing: '0.15em' }}>
                AUDIO MONITOR
              </span>
              <span style={{ color: '#A68ED1', fontSize: 16 }}>CH.01 // VOCAL_TAKE</span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '24px 0' }}>
              <AudioWaveSvg bands={bands} width={780} height={260} accent={PALETTE.purple} />
            </div>

            {/* Subtítulo da letra atual */}
            <div
              style={{
                padding: '22px 30px',
                borderRadius: 14,
                backgroundColor: 'rgba(5, 7, 17, 0.72)',
                border: '1px solid rgba(255, 79, 163, 0.42)',
                minHeight: 96,
                display: 'flex',
                alignItems: 'center',
              }}
            >
              <span
                style={{
                  fontFamily: '"M PLUS Rounded 1c", "Noto Sans JP", sans-serif',
                  fontSize: 38,
                  fontWeight: 700,
                  color: PALETTE.white,
                }}
              >
                {activeLine ? activeLine.text : '…'}
              </span>
            </div>
          </div>

          {/* Lateral de chat */}
          <div
            style={{
              padding: '30px 28px',
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
              backgroundColor: 'rgba(5, 7, 17, 0.38)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
              <ChatBubbleIcon size={22} color={PALETTE.cyan} />
              <span style={{ color: '#E8F7FF', fontSize: 17, fontWeight: 700, letterSpacing: '0.12em' }}>
                LIVE CHAT
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, overflow: 'hidden' }}>
              {Array.from({ length: 6 }).map((_, idx) => {
                const msg = CHAT_MESSAGES[(beatStep + idx) % CHAT_MESSAGES.length];
                const isNewest = idx === 5;
                return (
                  <div
                    key={`${beatStep}-${idx}`}
                    style={{
                      padding: '14px 16px',
                      borderRadius: 12,
                      backgroundColor: isNewest
                        ? 'rgba(255, 79, 163, 0.16)'
                        : 'rgba(255, 255, 255, 0.05)',
                      border: isNewest
                        ? '1px solid rgba(255, 79, 163, 0.45)'
                        : '1px solid rgba(255, 255, 255, 0.08)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 13, color: PALETTE.cyan, marginBottom: 4 }}>@{msg.user}</div>
                      <div
                        style={{
                          fontFamily: '"M PLUS Rounded 1c", "Noto Sans JP", sans-serif',
                          fontSize: 22,
                          color: PALETTE.white,
                          fontWeight: 500,
                        }}
                      >
                        {msg.text}
                      </div>
                    </div>
                    {msg.type === 'heart' ? (
                      <HeartIcon size={24} color={PALETTE.pink} pulse={clapPulse} />
                    ) : (
                      <MusicNoteIcon size={24} color={PALETTE.cyan} swing={Math.sin(t * 4 + idx)} />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Em pre_chorus_2 (116.1114s), entra moldura discreta de câmera ● REC */}
      {inPreChorus2 && <RecFrameOverlay t={t} progress={pc2Progress} />}
    </AbsoluteFill>
  );
};
