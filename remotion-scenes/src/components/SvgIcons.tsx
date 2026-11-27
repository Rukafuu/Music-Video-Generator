import React from 'react';

export const HeartIcon: React.FC<{
  size?: number;
  color?: string;
  pulse?: number;
}> = ({ size = 28, color = '#FF4FA3', pulse = 0 }) => {
  const scale = 1 + pulse * 0.22;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      style={{ transform: `scale(${scale})`, display: 'block' }}
    >
      <path
        d="M16 28.2C15.5 28.2 4 20.4 4 11.4C4 7.3 7.2 4 11.1 4C13.4 4 15.1 5.1 16 6.7C16.9 5.1 18.6 4 20.9 4C24.8 4 28 7.3 28 11.4C28 20.4 16.5 28.2 16 28.2Z"
        fill={color}
      />
    </svg>
  );
};

export const MusicNoteIcon: React.FC<{
  size?: number;
  color?: string;
  swing?: number;
}> = ({ size = 26, color = '#00E5FF', swing = 0 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 32 32"
    style={{ transform: `rotate(${swing * 10}deg)`, display: 'block' }}
  >
    <path
      d="M12 24.5C12 26.4 10.2 28 8 28C5.8 28 4 26.4 4 24.5C4 22.6 5.8 21 8 21C9.1 21 10.1 21.4 10.8 22V8.2L26 5V19.5C26 21.4 24.2 23 22 23C19.8 23 18 21.4 18 19.5C18 17.6 19.8 16 22 16C23.1 16 24.1 16.4 24.8 17V9.4L12 12.1V24.5Z"
      fill={color}
    />
  </svg>
);

export const ChatBubbleIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 22,
  color = '#00E5FF',
}) => (
  <svg width={size} height={size} viewBox="0 0 28 28" style={{ display: 'block' }}>
    <path
      d="M4 6C4 4.3 5.3 3 7 3H21C22.7 3 24 4.3 24 6V17C24 18.7 22.7 20 21 20H11L5.5 24.5V20H7C5.3 20 4 18.7 4 17V6Z"
      fill="none"
      stroke={color}
      strokeWidth="2.2"
      strokeLinejoin="round"
    />
    <circle cx="10" cy="11.5" r="1.4" fill={color} />
    <circle cx="14" cy="11.5" r="1.4" fill={color} />
    <circle cx="18" cy="11.5" r="1.4" fill={color} />
  </svg>
);

export const BatteryIcon: React.FC<{
  level: number; // 0..1
  blinkOpacity?: number;
  width?: number;
}> = ({ level, blinkOpacity = 1, width = 128 }) => {
  const clamped = Math.max(0.04, Math.min(1, level));
  const isLow = clamped < 0.25;
  const fillColor = isLow ? '#FF4FA3' : clamped > 0.75 ? '#A855F7' : '#C084FC';
  const height = Math.round(width * 0.48);

  return (
    <svg width={width} height={height} viewBox="0 0 128 62" style={{ display: 'block' }}>
      <rect
        x="3"
        y="6"
        width="110"
        height="50"
        rx="10"
        fill="rgba(18, 11, 41, 0.75)"
        stroke={isLow ? '#FF4FA3' : '#A855F7'}
        strokeWidth="3"
      />
      <rect
        x="116"
        y="20"
        width="8"
        height="22"
        rx="3"
        fill={isLow ? '#FF4FA3' : '#A855F7'}
      />
      <rect
        x="11"
        y="14"
        width={94 * clamped}
        height="34"
        rx="5"
        fill={fillColor}
        opacity={isLow ? blinkOpacity : 0.92}
      />
    </svg>
  );
};

export const AudioWaveSvg: React.FC<{
  bands: number[];
  width?: number;
  height?: number;
  accent?: string;
}> = ({ bands, width = 620, height = 180, accent = '#A855F7' }) => {
  const barCount = bands.length * 2;
  const gap = 10;
  const barW = (width - gap * (barCount - 1)) / barCount;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ display: 'block' }}>
      {Array.from({ length: barCount }).map((_, idx) => {
        const bandIdx = idx < bands.length ? bands.length - 1 - idx : idx - bands.length;
        const val = Math.max(0.08, bands[bandIdx] ?? 0.1);
        const h = val * (height - 20);
        const y = (height - h) / 2;
        const x = idx * (barW + gap);
        const fill = idx % 2 === 0 ? accent : '#FF4FA3';
        return (
          <rect
            key={idx}
            x={x}
            y={y}
            width={barW}
            height={h}
            rx={barW / 2}
            fill={fill}
            opacity={0.88}
          />
        );
      })}
    </svg>
  );
};

export const RecFrameOverlay: React.FC<{
  t: number;
  progress: number; // 0..1 entrada do pre_chorus_2
}> = ({ t, progress }) => {
  const blink = Math.sin(t * Math.PI * 2.5) > -0.2 ? 1 : 0.25;
  const open = Math.min(1, progress * 2.5);
  const spread = 40 + open * 160;

  return (
    <svg
      width={1920}
      height={1080}
      viewBox="0 0 1920 1080"
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        opacity: open,
      }}
    >
      {/* Cantos de moldura REC */}
      <path d="M80 140 V80 H140" fill="none" stroke="#00E5FF" strokeWidth="3" />
      <path d="M1780 80 H1840 V140" fill="none" stroke="#00E5FF" strokeWidth="3" />
      <path d="M80 940 V1000 H140" fill="none" stroke="#00E5FF" strokeWidth="3" />
      <path d="M1780 1000 H1840 V940" fill="none" stroke="#00E5FF" strokeWidth="3" />

      {/* Indicador ● REC */}
      <circle cx="132" cy="118" r="10" fill="#FF4FA3" opacity={blink} />
      <text
        x="154"
        y="126"
        fill="#FFFFFF"
        fontSize="24"
        fontFamily="JetBrains Mono, monospace"
        fontWeight="700"
        letterSpacing="3"
      >
        REC
      </text>

      {/* Foco central abrindo suavemente */}
      <g transform={`translate(960, 540)`} opacity={0.75}>
        <path
          d={`M ${-spread} ${-spread * 0.6 + 26} V ${-spread * 0.6} H ${-spread + 26}`}
          fill="none"
          stroke="#FF4FA3"
          strokeWidth="2.5"
        />
        <path
          d={`M ${spread - 26} ${-spread * 0.6} H ${spread} V ${-spread * 0.6 + 26}`}
          fill="none"
          stroke="#FF4FA3"
          strokeWidth="2.5"
        />
        <path
          d={`M ${-spread} ${spread * 0.6 - 26} V ${spread * 0.6} H ${-spread + 26}`}
          fill="none"
          stroke="#FF4FA3"
          strokeWidth="2.5"
        />
        <path
          d={`M ${spread - 26} ${spread * 0.6} H ${spread} V ${spread * 0.6 - 26}`}
          fill="none"
          stroke="#FF4FA3"
          strokeWidth="2.5"
        />
      </g>
    </svg>
  );
};
