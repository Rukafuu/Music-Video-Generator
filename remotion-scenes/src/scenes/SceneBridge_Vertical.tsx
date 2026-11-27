import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { BatteryIcon } from '../components/SvgIcons';
import {
  PALETTE,
  clamp01,
  getActiveLyric,
  getBeatPulse,
  getEnergyAt,
  getSectionById,
  songData,
} from '../utils/timing';

export const SceneBridge_Vertical: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const shortStart = songData.project?.shorts?.start ?? 169.2967;
  const t = shortStart + frame / fps;

  const sec = getSectionById('bridge');
  const localT = Math.max(0, t - sec.start);
  const progress = clamp01(localT / sec.duration);

  const kickPulse = getBeatPulse(t, songData.kicks, 0.28);
  const { bands, rms } = getEnergyAt(t);

  const rechargeCurve = Math.pow(progress, 1.3);
  const batteryLevel = 0.08 + rechargeCurve * 0.92;
  const lowBlink = batteryLevel < 0.25 ? (Math.sin(t * Math.PI * 3.0) > -0.2 ? 0.95 : 0.25) : 1;

  const activeLine = getActiveLyric(t);
  const lineLocalT = activeLine ? Math.max(0, t - activeLine.start) : 0;
  const lineFade = activeLine
    ? Math.min(1, lineLocalT / 0.32) *
      (t > activeLine.end - 0.15 ? clamp01((activeLine.end + 0.15 - t) / 0.32) : 1)
    : 0;

  // Onda ECG vertical-fit (x = 120..960, y = 1260)
  const wavePoints = Array.from({ length: 40 })
    .map((_, idx) => {
      const x = 120 + (idx / 39) * 840;
      const b = bands[idx % bands.length] ?? 0.1;
      const env = Math.sin((idx / 39) * Math.PI);
      const y = 1260 + Math.sin(idx * 0.75 - localT * 4.5) * (14 + b * 68) * env;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(circle at 50% 48%, #22124D 0%, ${PALETTE.nightBlue} 64%, ${PALETTE.deepDark} 100%)`,
        overflow: 'hidden',
      }}
    >
      {/* Aura superior e inferior */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 0,
          height: 360,
          background: `linear-gradient(180deg, rgba(168, 85, 247, ${0.14 + progress * 0.18}), transparent)`,
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: 360,
          background: `linear-gradient(0deg, rgba(255, 79, 163, ${0.12 + progress * 0.18}), transparent)`,
        }}
      />

      {/* Anéis concêntricos, partículas e linhas horizontais de carga */}
      <svg
        width={1080}
        height={1920}
        viewBox="0 0 1080 1920"
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
      >
        <defs>
          <linearGradient id="vBridgeWaveGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={PALETTE.pink} />
            <stop offset="50%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor={PALETTE.cyan} />
          </linearGradient>
        </defs>

        {[190, 290, 390].map((r, i) => (
          <circle
            key={i}
            cx={540}
            cy={880}
            r={r + progress * 45 + kickPulse * (16 - i * 3)}
            fill="none"
            stroke={i % 2 === 0 ? PALETTE.pink : PALETTE.purple}
            strokeWidth={2}
            opacity={0.18 + progress * 0.28}
            strokeDasharray={i === 1 ? '10 14' : undefined}
          />
        ))}

        {Array.from({ length: 34 }).map((_, idx) => {
          const x = 70 + ((idx * 179) % 940);
          const y = 1760 - ((localT * (18 + (idx % 5) * 6) + idx * 113) % 1580);
          const op = (0.22 + progress * 0.55) * (0.6 + 0.4 * Math.sin(t * 2.2 + idx));
          if (idx % 3 === 0) {
            return (
              <circle
                key={idx}
                cx={x}
                cy={y}
                r={2.5 + (idx % 3)}
                fill={idx % 2 === 0 ? PALETTE.cyan : PALETTE.pink}
                opacity={op}
              />
            );
          }
          return (
            <text
              key={idx}
              x={x}
              y={y}
              fill={idx % 2 === 0 ? PALETTE.lavender : PALETTE.pink}
              fontSize={16 + (idx % 3) * 3}
              fontFamily="JetBrains Mono, monospace"
              opacity={op}
            >
              {idx % 2 === 0 ? '0' : '1'}
            </text>
          );
        })}

        {Array.from({ length: 8 }).map((_, idx) => {
          const y = 340 + idx * 175;
          const speed = 320 + idx * 65;
          const xStart = ((localT * speed + idx * 240) % 1560) - 480;
          const len = 180 + progress * 300;
          return (
            <line
              key={idx}
              x1={xStart}
              y1={y}
              x2={xStart + len}
              y2={y}
              stroke={idx % 3 === 0 ? PALETTE.cyan : PALETTE.pink}
              strokeWidth={idx % 2 === 0 ? 2.5 : 1.5}
              opacity={(0.24 + progress * 0.55) * (idx % 2 === 0 ? 1 : 0.72)}
              strokeLinecap="round"
            />
          );
        })}

        <polyline
          points={wavePoints}
          fill="none"
          stroke="url(#vBridgeWaveGrad)"
          strokeWidth="3.5"
          opacity={0.55 + progress * 0.4}
          strokeLinecap="round"
        />
      </svg>

      {/* Cabeçalho na zona segura superior (>=150px) */}
      <div
        style={{
          position: 'absolute',
          top: 155,
          left: 68,
          right: 68,
          display: 'flex',
          flexDirection: 'column',
          gap: 18,
          fontFamily: '"JetBrains Mono", monospace',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span
              style={{
                fontSize: 22,
                fontWeight: 700,
                color: PALETTE.white,
                letterSpacing: '0.1em',
              }}
            >
              {songData.project?.title ?? 'ZERO to ONE'}{' '}
              <span style={{ color: PALETTE.pink }}>
                {songData.project?.subtitleCompact ?? '0と1'}
              </span>
            </span>
            <span
              style={{
                padding: '4px 10px',
                borderRadius: 6,
                border: '1px solid rgba(192, 132, 252, 0.7)',
                backgroundColor: 'rgba(168, 85, 247, 0.25)',
                color: '#E9D5FF',
                fontSize: 14,
                fontWeight: 700,
                letterSpacing: '0.14em',
              }}
            >
              {(songData.project?.artist ?? 'MURASAMI').toUpperCase()}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span
              style={{
                fontSize: 22,
                fontWeight: 700,
                color: batteryLevel < 0.25 ? PALETTE.pink : PALETTE.cyan,
              }}
            >
              {Math.round(batteryLevel * 100)}%
            </span>
            <BatteryIcon level={batteryLevel} blinkOpacity={lowBlink} width={86} />
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span
            style={{
              fontSize: 15,
              fontWeight: 700,
              color: batteryLevel >= 0.99 ? PALETTE.cyan : PALETTE.lavender,
              letterSpacing: '0.16em',
            }}
          >
            POWER RECOVERY // {batteryLevel >= 0.99 ? 'FULL_CHARGE' : 'RECHARGING'}
          </span>
          <div style={{ display: 'flex', gap: 5 }}>
            {Array.from({ length: 10 }).map((_, i) => (
              <div
                key={i}
                style={{
                  width: 18,
                  height: 6,
                  borderRadius: 3,
                  backgroundColor:
                    i / 10 <= batteryLevel
                      ? batteryLevel >= 0.99
                        ? PALETTE.cyan
                        : PALETTE.pink
                      : 'rgba(255,255,255,0.14)',
                }}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Letra centralizada verticalmente acima da zona de legenda do TikTok/Shorts */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 720,
          height: 320,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '0 88px',
          textAlign: 'center',
        }}
      >
        <div
          style={{
            fontFamily: '"M PLUS Rounded 1c", "Noto Sans JP", sans-serif',
            fontSize: 54,
            fontWeight: 700,
            lineHeight: 1.38,
            letterSpacing: '0.10em',
            color: PALETTE.white,
            opacity: lineFade,
            transform: `scale(${1 + rms * 0.03})`,
            textShadow: `0 0 28px rgba(255, 79, 163, ${0.45 + progress * 0.45}), 0 0 14px rgba(168, 85, 247, 0.55)`,
          }}
        >
          {activeLine ? activeLine.text : ''}
        </div>
      </div>
    </AbsoluteFill>
  );
};
