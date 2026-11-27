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

export const SceneBridge_LowBattery: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;

  const sec = getSectionById('bridge');
  const localT = Math.max(0, t - sec.start);
  const progress = clamp01(localT / sec.duration);

  const kickPulse = getBeatPulse(t, songData.kicks, 0.28);
  const { bands, rms } = getEnergyAt(t);

  // Bateria começa quase vazia (8%) piscando em rosa e recarrega até 100% em 176.0073s
  const rechargeCurve = Math.pow(progress, 1.3);
  const batteryLevel = 0.08 + rechargeCurve * 0.92;
  const lowBlink = batteryLevel < 0.25 ? (Math.sin(t * Math.PI * 3.0) > -0.2 ? 0.95 : 0.25) : 1;

  const activeLine = getActiveLyric(t);
  const lineLocalT = activeLine ? Math.max(0, t - activeLine.start) : 0;
  const lineFade = activeLine
    ? Math.min(1, lineLocalT / 0.4) *
      (t > activeLine.end - 0.2 ? clamp01((activeLine.end + 0.2 - t) / 0.4) : 1)
    : 0;

  // Pontos da onda ECG/áudio na base
  const wavePoints = Array.from({ length: 48 })
    .map((_, idx) => {
      const x = 220 + (idx / 47) * 1480;
      const b = bands[idx % bands.length] ?? 0.1;
      const env = Math.sin((idx / 47) * Math.PI);
      const y = 860 + Math.sin(idx * 0.75 - localT * 4.5) * (12 + b * 68) * env;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(circle at 50% 50%, #1F1147 0%, ${PALETTE.nightBlue} 65%, ${PALETTE.deepDark} 100%)`,
        overflow: 'hidden',
      }}
    >
      {/* Pilares sutis de luz nas bordas crescendo com a carga */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          bottom: 0,
          width: 240,
          background: `linear-gradient(90deg, rgba(255, 79, 163, ${0.06 + progress * 0.14}), transparent)`,
        }}
      />
      <div
        style={{
          position: 'absolute',
          right: 0,
          top: 0,
          bottom: 0,
          width: 240,
          background: `linear-gradient(270deg, rgba(168, 85, 247, ${0.08 + progress * 0.16}), transparent)`,
        }}
      />

      {/* Partículas/estrelas suaves (0, 1 e pontos) + anéis concêntricos + linhas rosa + onda */}
      <svg
        width={1920}
        height={1080}
        viewBox="0 0 1920 1080"
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
      >
        <defs>
          <linearGradient id="bridgeWaveGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={PALETTE.pink} />
            <stop offset="50%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor={PALETTE.cyan} />
          </linearGradient>
        </defs>

        {/* Anéis concêntricos pulsantes atrás da letra */}
        {[180, 270, 360].map((r, i) => (
          <circle
            key={i}
            cx={960}
            cy={520}
            r={r + progress * 45 + kickPulse * (14 - i * 3)}
            fill="none"
            stroke={i % 2 === 0 ? PALETTE.pink : PALETTE.cyan}
            strokeWidth={1.5}
            opacity={0.10 + progress * 0.24}
            strokeDasharray={i === 1 ? '10 14' : undefined}
          />
        ))}

        {/* Campo de 36 partículas/estrelas suaves */}
        {Array.from({ length: 36 }).map((_, idx) => {
          const x = 90 + ((idx * 233) % 1740);
          const y = (960 - ((localT * (14 + (idx % 5) * 6) + idx * 89) % 880));
          const op = (0.18 + progress * 0.55) * (0.6 + 0.4 * Math.sin(t * 2 + idx));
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
              fill={idx % 2 === 0 ? PALETTE.cyan : PALETTE.pink}
              fontSize={16 + (idx % 3) * 3}
              fontFamily="JetBrains Mono, monospace"
              opacity={op}
            >
              {idx % 2 === 0 ? '0' : '1'}
            </text>
          );
        })}

        {/* Linhas finas de luz rosa atravessando a tela */}
        {Array.from({ length: 7 }).map((_, idx) => {
          const y = 160 + idx * 128;
          const speed = 400 + idx * 85;
          const xStart = ((localT * speed + idx * 340) % 2400) - 480;
          const len = 280 + progress * 420;
          const opacity = (0.20 + progress * 0.58) * (idx % 2 === 0 ? 1 : 0.72);
          return (
            <line
              key={idx}
              x1={xStart}
              y1={y}
              x2={xStart + len}
              y2={y}
              stroke={idx % 3 === 0 ? PALETTE.cyan : PALETTE.pink}
              strokeWidth={idx % 2 === 0 ? 2.5 : 1.5}
              opacity={opacity}
              strokeLinecap="round"
            />
          );
        })}

        {/* Linha de onda/batimento na base */}
        <polyline
          points={wavePoints}
          fill="none"
          stroke="url(#bridgeWaveGrad)"
          strokeWidth="3"
          opacity={0.45 + progress * 0.45}
          strokeLinecap="round"
        />
      </svg>

      {/* Painel discreto no canto superior esquerdo */}
      <div
        style={{
          position: 'absolute',
          top: 56,
          left: 76,
          fontFamily: '"JetBrains Mono", monospace',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        <div
          style={{
            fontSize: 18,
            fontWeight: 700,
            color: batteryLevel < 0.25 ? PALETTE.pink : PALETTE.cyan,
            letterSpacing: '0.16em',
          }}
        >
          POWER RECOVERY // {batteryLevel < 0.25 ? 'LOW_POWER' : 'RECHARGING'}
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              style={{
                width: 22,
                height: 6,
                borderRadius: 3,
                backgroundColor:
                  i / 8 <= batteryLevel
                    ? batteryLevel < 0.25
                      ? PALETTE.pink
                      : PALETTE.cyan
                    : 'rgba(255,255,255,0.14)',
              }}
            />
          ))}
        </div>
      </div>

      {/* Indicador de bateria SVG no canto superior direito */}
      <div
        style={{
          position: 'absolute',
          top: 52,
          right: 76,
          display: 'flex',
          alignItems: 'center',
          gap: 18,
        }}
      >
        <div
          style={{
            fontFamily: '"JetBrains Mono", monospace',
            fontSize: 24,
            fontWeight: 700,
            color: batteryLevel < 0.25 ? PALETTE.pink : PALETTE.cyan,
            letterSpacing: '0.12em',
          }}
        >
          {Math.round(batteryLevel * 100)}%
        </div>
        <BatteryIcon level={batteryLevel} blinkOpacity={lowBlink} width={124} />
      </div>

      {/* Letra centralizada, minimalista, com glow equilibrado */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '0 140px',
          textAlign: 'center',
        }}
      >
        <div
          style={{
            fontFamily: '"M PLUS Rounded 1c", "Noto Sans JP", sans-serif',
            fontSize: 58,
            fontWeight: 700,
            letterSpacing: '0.14em',
            color: PALETTE.white,
            opacity: lineFade,
            transform: `scale(${1 + rms * 0.025})`,
            textShadow: `0 0 28px rgba(255, 79, 163, ${0.40 + progress * 0.42}), 0 0 14px rgba(0, 229, 255, 0.42)`,
          }}
        >
          {activeLine ? activeLine.text : ''}
        </div>
      </div>
    </AbsoluteFill>
  );
};
