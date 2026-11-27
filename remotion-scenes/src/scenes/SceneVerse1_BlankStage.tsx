import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { AudioWaveSvg } from '../components/SvgIcons';
import {
  PALETTE,
  clamp01,
  getActiveLyric,
  getBeatPulse,
  getEnergyAt,
  getSectionById,
  songData,
} from '../utils/timing';

const BOOT_LOGS = [
  { at: 0.2, line: '> SYS.BOOT [OK]' },
  { at: 2.0, line: '> AUDIO_DSP // 105.5 BPM [LOCKED]' },
  { at: 5.5, line: '> VOICE_SYNC [ACTIVE]' },
  { at: 10.0, line: '> HEARTBEAT [DETECTED]' },
  { at: 16.0, line: '> LINKING_0_AND_1...' },
  { at: 24.0, line: '> STAGE_READY [99.9%]' },
];

export const SceneVerse1_BlankStage: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;

  const sec = getSectionById('verse_1');
  const localT = Math.max(0, t - sec.start);
  const progress = clamp01(localT / sec.duration);

  const kickPulse = getBeatPulse(t, songData.kicks, 0.22);
  const { rms, bands } = getEnergyAt(t);
  const dotEnter = spring({
    frame: Math.max(0, Math.round(localT * fps)),
    fps,
    config: { damping: 14, stiffness: 120 },
  });
  const uiDraw = clamp01(localT / 1.4);

  const activeLine = getActiveLyric(t);
  const lineLocalT = activeLine ? Math.max(0, t - activeLine.start) : 0;
  const lineFade = activeLine
    ? Math.min(1, lineLocalT / 0.28) *
      (t > activeLine.end - 0.15 ? clamp01((activeLine.end + 0.15 - t) / 0.3) : 1)
    : 0;
  const lineSlide = activeLine ? interpolate(clamp01(lineLocalT / 0.3), [0, 1], [14, 0]) : 0;

  const edgeOffset = (localT * 95) % 240;
  const ringRotA = localT * 18;
  const ringRotB = -localT * 26;

  // Orbes pastel em movimento lento
  const orb1X = 360 + Math.sin(localT * 0.25) * 90;
  const orb1Y = 300 + Math.cos(localT * 0.2) * 60;
  const orb2X = 1520 + Math.cos(localT * 0.22) * 100;
  const orb2Y = 420 + Math.sin(localT * 0.18) * 70;

  return (
    <AbsoluteFill
      style={{
        background: 'linear-gradient(155deg, #EFEAF8 0%, #F4EFFB 50%, #F8EDF6 100%)',
        overflow: 'hidden',
      }}
    >
      {/* Orbes suaves roxo Murasami e rosa atrás da grade */}
      <div
        style={{
          position: 'absolute',
          left: orb1X - 260,
          top: orb1Y - 260,
          width: 520,
          height: 520,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(168, 85, 247, 0.22) 0%, rgba(168, 85, 247, 0) 70%)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: orb2X - 280,
          top: orb2Y - 280,
          width: 560,
          height: 560,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(255, 79, 163, 0.18) 0%, rgba(255, 79, 163, 0) 70%)',
        }}
      />

      {/* Vinheta suave nas bordas */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: 'radial-gradient(circle at 50% 45%, rgba(255,255,255,0) 52%, rgba(18,11,41,0.09) 100%)',
          pointerEvents: 'none',
        }}
      />

      {/* Grade geométrica roxa suave */}
      <svg
        width={1920}
        height={1080}
        viewBox="0 0 1920 1080"
        style={{ position: 'absolute', inset: 0, opacity: 0.25 }}
      >
        <defs>
          <pattern id="blankGrid" width="80" height="80" patternUnits="userSpaceOnUse">
            <path d="M 80 0 L 0 0 0 80" fill="none" stroke="#9333EA" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="1920" height="1080" fill="url(#blankGrid)" />
      </svg>

      {/* Partículas 0 e 1 sutis flutuando ao fundo */}
      <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
        {Array.from({ length: 18 }).map((_, idx) => {
          const x = 140 + ((idx * 197) % 1640);
          const y = 920 - ((localT * (28 + (idx % 5) * 9) + idx * 73) % 820);
          const isZero = idx % 2 === 0;
          return (
            <span
              key={idx}
              style={{
                position: 'absolute',
                left: x,
                top: y,
                fontFamily: '"JetBrains Mono", monospace',
                fontSize: 18 + (idx % 3) * 4,
                fontWeight: 700,
                color: isZero ? 'rgba(124, 58, 237, 0.28)' : 'rgba(255, 79, 163, 0.24)',
              }}
            >
              {isZero ? '0' : '1'}
            </span>
          );
        })}
      </div>

      {/* Linhas finas de interface de boot + Emblema HUD circular central */}
      <svg
        width={1920}
        height={1080}
        viewBox="0 0 1920 1080"
        style={{ position: 'absolute', inset: 0 }}
      >
        <line
          x1={960 - 820 * uiDraw}
          y1={72}
          x2={960 + 820 * uiDraw}
          y2={72}
          stroke="#9333EA"
          strokeWidth="2"
          opacity={0.7}
        />
        <line
          x1={960 - 820 * uiDraw}
          y1={1008}
          x2={960 + 820 * uiDraw}
          y2={1008}
          stroke="#9333EA"
          strokeWidth="2"
          opacity={0.7}
        />

        {/* Emblema HUD circular ao redor do ponto central (960, 410) */}
        <g transform="translate(960, 410)" opacity={uiDraw}>
          <circle
            r={165 + kickPulse * 8}
            fill="rgba(255,255,255,0.34)"
            stroke="rgba(168, 85, 247, 0.48)"
            strokeWidth="2"
            strokeDasharray="14 10"
            transform={`rotate(${ringRotA})`}
          />
          <circle
            r={124}
            fill="none"
            stroke="rgba(255, 79, 163, 0.48)"
            strokeWidth="2.5"
            strokeDasharray="64 26"
            transform={`rotate(${ringRotB})`}
          />
          {/* Ticks radiais reativos ao áudio */}
          {Array.from({ length: 24 }).map((_, idx) => {
            const ang = (idx / 24) * Math.PI * 2;
            const b = bands[idx % bands.length] ?? 0.1;
            const r1 = 178;
            const r2 = 186 + b * 36;
            return (
              <line
                key={idx}
                x1={Math.cos(ang) * r1}
                y1={Math.sin(ang) * r1}
                x2={Math.cos(ang) * r2}
                y2={Math.sin(ang) * r2}
                stroke={idx % 2 === 0 ? PALETTE.purple : PALETTE.pink}
                strokeWidth="2.5"
                strokeLinecap="round"
                opacity={0.75}
              />
            );
          })}
        </g>
      </svg>

      {/* Cabeçalho HUD */}
      <div
        style={{
          position: 'absolute',
          top: 34,
          left: 140,
          right: 140,
          display: 'flex',
          justifyContent: 'space-between',
          fontFamily: '"JetBrains Mono", monospace',
          fontSize: 18,
          letterSpacing: '0.26em',
          color: '#4C3575',
          opacity: 0.85,
          overflow: 'hidden',
          whiteSpace: 'nowrap',
        }}
      >
        <span style={{ transform: `translateX(${-edgeOffset}px)` }}>
          0 1 0 1 0 1 0 1 0 1 0 1 0 1 0 1 0 1 0 1 0 1
        </span>
        <span>BOOT://STAGE_01 // {(progress * 100).toFixed(0)}%</span>
      </div>

      {/* Cartão Lateral Esquerdo: Boot Log */}
      <div
        style={{
          position: 'absolute',
          left: 140,
          top: 230,
          width: 400,
          padding: '22px 26px',
          borderRadius: 16,
          backgroundColor: 'rgba(255, 255, 255, 0.62)',
          border: '1.5px solid rgba(168, 85, 247, 0.38)',
          boxShadow: '0 12px 32px rgba(18, 11, 41, 0.08)',
          fontFamily: '"JetBrains Mono", monospace',
        }}
      >
        <div style={{ fontSize: 13, fontWeight: 700, color: PALETTE.pink, letterSpacing: '0.16em', marginBottom: 12 }}>
          SYSTEM TELEMETRY
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          {BOOT_LOGS.map((item, i) => {
            const visible = localT >= item.at;
            return (
              <div
                key={i}
                style={{
                  fontSize: 14,
                  color: '#2A1B4E',
                  opacity: visible ? 0.92 : 0.14,
                }}
              >
                {item.line}
              </div>
            );
          })}
        </div>
      </div>

      {/* Cartão Lateral Direito: Visualizador Compacto + BPM */}
      <div
        style={{
          position: 'absolute',
          right: 140,
          top: 230,
          width: 390,
          padding: '22px 26px',
          borderRadius: 16,
          backgroundColor: 'rgba(255, 255, 255, 0.62)',
          border: '1.5px solid rgba(255, 79, 163, 0.35)',
          boxShadow: '0 12px 32px rgba(18, 11, 41, 0.08)',
          fontFamily: '"JetBrains Mono", monospace',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 14 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: PALETTE.violet, letterSpacing: '0.14em' }}>
            WAVEFORM MONITOR
          </span>
          <span style={{ fontSize: 13, color: '#4C3575' }}>{songData.bpm.toFixed(1)} BPM</span>
        </div>
        <AudioWaveSvg bands={bands} width={336} height={110} accent={PALETTE.purple} />
        <div style={{ marginTop: 10, fontSize: 12, color: '#61488C', display: 'flex', justifyContent: 'space-between' }}>
          <span>LEVEL: {(rms * 100).toFixed(0)}%</span>
          <span>SYNC: LOCKED</span>
        </div>
      </div>

      {/* Ponto rosa (#FF4FA3) central + Barra de progresso */}
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: 410,
          transform: `translate(-50%, -50%) scale(${dotEnter * (1 + kickPulse * 0.16)})`,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 18,
        }}
      >
        <div
          style={{
            width: 34,
            height: 34,
            borderRadius: '50%',
            backgroundColor: PALETTE.pink,
            boxShadow: `0 0 ${24 + kickPulse * 20}px rgba(168, 85, 247, 0.78)`,
          }}
        />
      </div>

      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: 636,
          transform: 'translateX(-50%)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <div
          style={{
            fontFamily: '"JetBrains Mono", monospace',
            fontSize: 15,
            fontWeight: 700,
            letterSpacing: '0.18em',
            color: '#3B2563',
          }}
        >
          {songData.project?.remotion?.verse1Title ?? 'INITIALIZING MURASAMI // 0 → 1'}
        </div>
        <div
          style={{
            width: 420,
            height: 7,
            borderRadius: 999,
            backgroundColor: 'rgba(18, 11, 41, 0.12)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${progress * 100}%`,
              height: '100%',
              background: `linear-gradient(90deg, ${PALETTE.purple}, ${PALETTE.pink})`,
            }}
          />
        </div>
      </div>

      {/* Caixa de diálogo estilo Visual Novel na parte inferior */}
      <div
        style={{
          position: 'absolute',
          left: 180,
          right: 180,
          bottom: 104,
          padding: '26px 44px 32px',
          borderRadius: 18,
          backgroundColor: 'rgba(255, 255, 255, 0.90)',
          border: '2px solid rgba(168, 85, 247, 0.55)',
          boxShadow: '0 18px 48px rgba(18, 11, 41, 0.12)',
        }}
      >
        <div
          style={{
            display: 'inline-block',
            padding: '4px 14px',
            borderRadius: 999,
            backgroundColor: PALETTE.nightBlue,
            color: PALETTE.white,
            fontFamily: '"JetBrains Mono", monospace',
            fontSize: 16,
            fontWeight: 700,
            letterSpacing: '0.14em',
            marginBottom: 14,
          }}
        >
          {songData.project?.remotion?.verse1Badge ?? 'MURASAMI // 0と1'}
        </div>

        <div
          style={{
            minHeight: 62,
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            fontFamily: '"M PLUS Rounded 1c", "Noto Sans JP", sans-serif',
            fontSize: 42,
            fontWeight: 700,
            color: PALETTE.nightBlue,
            opacity: lineFade,
            transform: `translateY(${lineSlide}px)`,
          }}
        >
          {activeLine && activeLine.words.length > 0
            ? activeLine.words.map((w, i) => {
                const spoken = t >= w.start;
                return (
                  <span
                    key={i}
                    style={{
                      color: spoken ? PALETTE.nightBlue : '#6A839E',
                      textShadow: spoken ? '0 0 10px rgba(255, 79, 163, 0.25)' : 'none',
                    }}
                  >
                    {w.text}
                  </span>
                );
              })
            : activeLine
            ? activeLine.text
            : '…'}
        </div>
      </div>
    </AbsoluteFill>
  );
};
