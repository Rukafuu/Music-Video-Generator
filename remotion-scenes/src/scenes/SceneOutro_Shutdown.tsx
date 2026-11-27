import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { HeartIcon } from '../components/SvgIcons';
import { PALETTE, clamp01, getSectionById, songData } from '../utils/timing';

interface CreditEntry {
  role: string;
  value: string;
}

interface CreditSection {
  heading: string;
  entries: CreditEntry[];
}

const DEFAULT_CREDIT_SECTIONS: CreditSection[] = [
  {
    heading: 'PRODUCTION',
    entries: [
      { role: 'VOCAL', value: 'Murasami (Usami Counterpart)' },
      { role: 'MUSIC, ARRANGEMENT & MIXING', value: 'Reskyume' },
    ],
  },
  {
    heading: 'AUDIO PRODUCTION & PLUGINS',
    entries: [
      { role: 'DAW', value: 'FL Studio 26' },
      { role: 'SYNTHESIZERS', value: 'Serum 2   •   Vital' },
      { role: 'MIXING & MASTERING', value: 'iZotope Ozone 13   •   FabFilter Pro-Q 4   •   FabFilter Pro-C 2' },
      {
        role: 'EFFECTS & DYNAMICS',
        value: 'Valhalla Supermassive   •   Slate Digital Fresh Air   •   OTT   •   Bitcrusher   •   Kickstart 2',
      },
    ],
  },
  {
    heading: 'VISUAL PIPELINE & TECHNOLOGIES',
    entries: [
      { role: '3D STAGE & VRM AVATAR', value: 'Three.js   •   @pixiv/three-vrm   •   @pixiv/three-vrm-animation' },
      { role: '3D RIGGING & CHOREOGRAPHY', value: 'Blender   •   VRM Add-on   •   Mixamo' },
      { role: 'MOTION DESIGN & KINETIC LYRICS', value: 'Remotion (React / TypeScript)   •   PixiJS   •   HTML5 Canvas 2D' },
      { role: 'AUDIO SYNC & RENDERING', value: 'Python   •   Demucs   •   stable-ts   •   librosa   •   Playwright   •   FFmpeg' },
    ],
  },
  {
    heading: '3D MODELS & ASSETS CREDITS',
    entries: [
      {
        role: 'CHARACTER MODEL',
        value: '"Neko school girl | by KUROKOOOOO" by KUROKOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOO (skfb.ly/pnEww • CC-BY 4.0)',
      },
      { role: 'ISLAND STAGE', value: '"Tropical Island" by Elin (skfb.ly/6THzW • CC-BY 4.0)' },
      { role: 'SKYBOX', value: '"Milky Way Skybox HDRI panorama" by Aliaksandr.melas (CC-BY 4.0)' },
      { role: '3D MICROPHONE', value: 'Handheld Dynamic Microphone PBR Model' },
    ],
  },
];

// Altura total aproximada da coluna rolante (verificada nos stills)
const START_Y = 980;
const END_Y = -1560;

export const SceneOutro_Shutdown: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;

  const creditSections = songData.project?.credits?.outroSections?.length
    ? songData.project.credits.outroSections
    : DEFAULT_CREDIT_SECTIONS;
  const editionLabel = songData.project?.edition ?? 'MURASAMI EDITION';
  const mainTitle = songData.project?.title ?? 'ZERO to ONE';
  const subTitle = songData.project?.subtitle ?? '0 と 1';
  const outroMsg = songData.project?.remotion?.outroMessage ?? 'ありがとう、またね。';
  const outroSub = songData.project?.remotion?.outroSubtext ?? 'Thank you for watching';

  const sec = getSectionById('outro');
  const localT = Math.max(0, t - sec.start);
  const progress = clamp01(localT / sec.duration);

  // Rolagem cinematográfica contínua de 0.00 -> 0.85, pausa no selo final 0.85 -> 0.93, fade-out 0.93 -> 1.00
  const scrollY = interpolate(progress, [0, 0.85, 1.0], [START_Y, END_Y, END_Y], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const masterAlpha =
    progress < 0.04
      ? clamp01(progress / 0.04)
      : progress > 0.93
        ? clamp01(1 - (progress - 0.93) / 0.07)
        : 1;

  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(circle at 50% 45%, #140B2E 0%, ${PALETTE.deepDark} 68%, #030208 100%)`,
        overflow: 'hidden',
      }}
    >
      {/* Partículas estelares e dígitos 0/1 sutis ao fundo */}
      <svg
        width={1920}
        height={1080}
        viewBox="0 0 1920 1080"
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: masterAlpha }}
      >
        {Array.from({ length: 42 }).map((_, idx) => {
          const x = 90 + ((idx * 251) % 1740);
          const y = 1040 - ((localT * (10 + (idx % 4) * 4) + idx * 97) % 1000);
          const twinkle = 0.14 + 0.24 * (0.5 + 0.5 * Math.sin(t * 1.8 + idx * 1.3));
          if (idx % 4 === 0) {
            return (
              <text
                key={idx}
                x={x}
                y={y}
                fill={idx % 8 === 0 ? PALETTE.lavender : PALETTE.cyan}
                fontSize={14 + (idx % 3) * 2}
                fontFamily="JetBrains Mono, monospace"
                opacity={twinkle}
              >
                {idx % 8 === 0 ? '0' : '1'}
              </text>
            );
          }
          return (
            <circle
              key={idx}
              cx={x}
              cy={y}
              r={1.6 + (idx % 3) * 0.8}
              fill={idx % 2 === 0 ? PALETTE.white : PALETTE.pink}
              opacity={twinkle}
            />
          );
        })}
      </svg>

      {/* Coluna central rolante estilo créditos finais de filme */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          opacity: masterAlpha,
          transform: `translateY(${scrollY}px)`,
        }}
      >
        <div
          style={{
            width: 1360,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: 54,
          }}
        >
          {/* Lockup inicial */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
            <div
              style={{
                fontFamily: '"JetBrains Mono", monospace',
                fontSize: 18,
                fontWeight: 700,
                letterSpacing: '0.32em',
                color: PALETTE.lavender,
              }}
            >
              {editionLabel}
            </div>
            <div
              style={{
                fontFamily: '"M PLUS Rounded 1c", "Noto Sans JP", sans-serif',
                fontSize: 66,
                fontWeight: 700,
                color: PALETTE.white,
                letterSpacing: '0.08em',
                textShadow: '0 0 28px rgba(168, 85, 247, 0.55)',
              }}
            >
              {mainTitle}{' '}
              {subTitle ? <span style={{ color: PALETTE.pink, fontSize: 44 }}>— {subTitle}</span> : null}
            </div>
            <div
              style={{
                width: 680,
                height: 2,
                marginTop: 6,
                background: `linear-gradient(90deg, transparent, ${PALETTE.purple}, ${PALETTE.pink}, ${PALETTE.cyan}, transparent)`,
              }}
            />
          </div>

          {/* Seções de créditos */}
          {creditSections.map((section) => (
            <div
              key={section.heading}
              style={{
                width: '100%',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 20,
              }}
            >
              <div
                style={{
                  fontFamily: '"JetBrains Mono", monospace',
                  fontSize: 20,
                  fontWeight: 700,
                  letterSpacing: '0.26em',
                  color: PALETTE.pink,
                }}
              >
                {section.heading}
              </div>
              <div
                style={{
                  width: 320,
                  height: 1,
                  background: `linear-gradient(90deg, transparent, rgba(192, 132, 252, 0.55), transparent)`,
                }}
              />
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 16,
                  width: '100%',
                }}
              >
                {section.entries.map((entry) => (
                  <div
                    key={entry.role}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    <div
                      style={{
                        fontFamily: '"JetBrains Mono", monospace',
                        fontSize: 15,
                        fontWeight: 700,
                        letterSpacing: '0.18em',
                        color: PALETTE.lavender,
                        opacity: 0.9,
                      }}
                    >
                      {entry.role}
                    </div>
                    <div
                      style={{
                        fontFamily: '"M PLUS Rounded 1c", "JetBrains Mono", sans-serif',
                        fontSize: 25,
                        fontWeight: 700,
                        color: PALETTE.white,
                        lineHeight: 1.35,
                      }}
                    >
                      {entry.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {/* Selo final que assenta no centro */}
          <div
            style={{
              marginTop: 150,
              paddingTop: 60,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 18,
            }}
          >
            <div
              style={{
                width: 440,
                height: 2,
                background: `linear-gradient(90deg, transparent, ${PALETTE.purple}, ${PALETTE.pink}, transparent)`,
              }}
            />
            <div
              style={{
                fontFamily: '"M PLUS Rounded 1c", "Noto Sans JP", sans-serif',
                fontSize: 44,
                fontWeight: 700,
                color: PALETTE.white,
                letterSpacing: '0.10em',
                textShadow: '0 0 22px rgba(255, 79, 163, 0.45)',
              }}
            >
              {outroMsg}
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                fontFamily: '"JetBrains Mono", monospace',
                fontSize: 22,
                color: PALETTE.pink,
                letterSpacing: '0.16em',
              }}
            >
              <span>{outroSub}</span>
              <HeartIcon size={24} color={PALETTE.pink} />
            </div>
          </div>
        </div>
      </div>

      {/* Vinhetas suaves no topo e base para entrada/saída cinematográfica */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 0,
          height: 150,
          background: 'linear-gradient(180deg, #04020B 0%, rgba(4, 2, 11, 0) 100%)',
          pointerEvents: 'none',
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: 150,
          background: 'linear-gradient(0deg, #04020B 0%, rgba(4, 2, 11, 0) 100%)',
          pointerEvents: 'none',
        }}
      />
    </AbsoluteFill>
  );
};
