import rawSongData from '../data/songData.json';

export interface LyricWord {
  text: string;
  start: number;
  end: number;
}

export interface LyricLine {
  start: number;
  end: number;
  text: string;
  words: LyricWord[];
}

export interface TimelineSection {
  id: string;
  type: 'instrumental' | 'vocal';
  start: number;
  end: number;
  duration: number;
}

export interface ChatMessageMeta {
  user: string;
  text: string;
  type: 'heart' | 'note';
}

export interface CreditEntryMeta {
  role: string;
  value: string;
}

export interface CreditSectionMeta {
  heading: string;
  entries: CreditEntryMeta[];
}

export interface ShortSegmentMeta {
  source: string;
  file: string;
  fileStart: number;
  renderDuration: number;
  start: number;
  end: number;
  transition: string;
  transitionDur: number;
}

export interface ProjectMeta {
  slug?: string;
  title?: string;
  subtitle?: string;
  subtitleCompact?: string;
  edition?: string;
  artist?: string;
  artistRole?: string;
  producer?: string;
  fps?: number;
  palette?: Record<string, string>;
  remotion?: {
    compositionId?: string;
    shortsBridgeCompositionId?: string;
    verse1Title?: string;
    verse1Badge?: string;
    verse2WindowTitle?: string;
    verse2ChatMessages?: ChatMessageMeta[];
    outroMessage?: string;
    outroSubtext?: string;
  };
  credits?: {
    outroSections?: CreditSectionMeta[];
  };
  shorts?: {
    enabled?: boolean;
    width?: number;
    height?: number;
    start?: number;
    end?: number;
    segments?: ShortSegmentMeta[];
  };
}

export interface SongData {
  track: string;
  duration: number;
  bpm: number;
  sections: TimelineSection[];
  kicks: number[];
  claps: number[];
  lyrics: LyricLine[];
  energyFps: number;
  rms: number[];
  bands: number[][];
  project?: ProjectMeta;
}

export const songData = rawSongData as SongData;

const pal = songData.project?.palette ?? {};

export const PALETTE = {
  white: pal.white ?? '#FFFFFF',
  nightBlue: pal.bgNight ?? '#120B29',
  deepDark: pal.deepDark ?? '#080514',
  purple: pal.primary ?? '#A855F7',
  violet: pal.violet ?? '#7C3AED',
  lavender: pal.lavender ?? '#C084FC',
  pink: pal.accent ?? '#FF4FA3',
  cyan: pal.secondary ?? '#00E5FF',
};

export function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function getBeatPulse(t: number, beats: number[], decaySec = 0.24): number {
  if (!beats.length) return 0;
  let lo = 0;
  let hi = beats.length - 1;
  let idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (beats[mid] <= t) {
      idx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (idx < 0) return 0;
  const dt = t - beats[idx];
  if (dt > decaySec) return 0;
  return Math.pow(1 - dt / decaySec, 2.0);
}

export function getEnergyAt(t: number): { rms: number; bands: number[] } {
  const idx = Math.max(
    0,
    Math.min(songData.rms.length - 1, Math.round(t * songData.energyFps))
  );
  return {
    rms: songData.rms[idx] ?? 0,
    bands: songData.bands[idx] ?? [0, 0, 0, 0, 0, 0, 0, 0],
  };
}

export function getActiveLyric(t: number): LyricLine | null {
  for (const line of songData.lyrics) {
    if (t >= line.start - 0.12 && t <= line.end + 0.18) {
      return line;
    }
  }
  return null;
}

export function findSectionById(id: string): TimelineSection | undefined {
  return songData.sections.find((s) => s.id === id);
}

export function getSectionById(id: string): TimelineSection {
  const found = findSectionById(id);
  if (!found) {
    throw new Error(`Seção não encontrada em timeline.json: ${id}`);
  }
  return found;
}
