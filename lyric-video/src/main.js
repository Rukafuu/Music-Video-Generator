import { parseKaraokeAss } from './assParser.js';
import {
  W,
  H,
  setCanvasSize,
  applyProjectConfig,
  PALETTE,
  FONT_JP,
  FONT_EN,
  clamp,
  lerp,
  easeOutExpo,
  easeOutBack,
  hashInt,
  getSectionAt,
  getRecentEvent,
  drawTextWithEffects,
  drawGridBackground,
  drawLasers,
  drawBinaryRain,
  drawPinkLamp,
  drawHeartBurst,
  drawBridgeLines,
  computeFitFontSize,
  drawCenterKineticText,
  drawCenterSynthOnomatopoeia,
  drawPercussionHud,
  drawOpening,
  drawVerse2Chat,
} from './effects.js';

const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d', { alpha: false });

let state = {
  timeline: null,
  beats: null,
  dialogues: [],
  starryBg: null,
  project: {},
  fps: 60,
  dt: 1 / 60,
  totalFrames: 0,
};

function findActiveDialogueIndex(t, dialogues) {
  for (let i = 0; i < dialogues.length; i++) {
    if (t >= dialogues[i].start && t <= dialogues[i].end) return i;
  }
  return -1;
}

function findActiveWord(t, dialogue) {
  if (!dialogue || !dialogue.words.length) return null;
  for (let i = dialogue.words.length - 1; i >= 0; i--) {
    if (t >= dialogue.words[i].start) return dialogue.words[i];
  }
  return dialogue.words[0];
}

function checkGagProgress(t, dialogue, needle) {
  if (!dialogue) return -1;
  for (const w of dialogue.words) {
    if (w.text.includes(needle) && t >= w.start - 0.05 && t <= w.end + 0.55) {
      return clamp((t - (w.start - 0.05)) / (w.end - w.start + 0.6), 0, 1);
    }
  }
  return -1;
}

function renderFrame(frameIndex) {
  const t = frameIndex * state.dt;
  const { timeline, beats, dialogues } = state;
  const sec = getSectionAt(t, timeline.sections);
  const secId = sec.id;

  const isBridge = secId === 'bridge';
  const isHighEnergy =
    secId === 'dance_break' ||
    secId === 'chorus_1' ||
    secId === 'chorus_2' ||
    secId === 'final_chorus';

  const kickEv = getRecentEvent(beats.kicks, t, 0.16);
  const clapEv = getRecentEvent(beats.claps, t, 0.16);
  const tomEv = getRecentEvent(beats.toms, t, 0.16);
  const rollEv = getRecentEvent(beats.rolls, t, 0.28);
  const dropEv = isHighEnergy ? getRecentEvent(beats.drops, t, 0.28) : null;

  // Inversão rápida de fundo para branco puro (#FFFFFF) limitada a 2–4 frames (33ms–66ms)
  const inverted = !isBridge && dropEv !== null && dropEv.age < 0.055;

  // Corte por laser no centro durante 4–6 frames (~0.085s) nos picos de energia
  let sliceOffset = 0;
  if (isHighEnergy && dropEv && dropEv.age < 0.09) {
    const dir = dropEv.index % 2 === 0 ? 1 : -1;
    sliceOffset = dir * 38 * (1 - dropEv.age / 0.09);
  }

  // Screen shake no kick (desligado no bridge)
  let shakeX = 0;
  let shakeY = 0;
  if (!isBridge && kickEv) {
    const mag = 16 * kickEv.norm * kickEv.strength;
    shakeX = (hashInt(frameIndex * 13 + 1) * 2 - 1) * mag;
    shakeY = (hashInt(frameIndex * 29 + 7) * 2 - 1) * mag;
  }

  // Aberração cromática RGB nos picos do dance_break e refrões
  let aberration = 0;
  if (isHighEnergy) {
    aberration = (kickEv ? kickEv.norm * 8 : 0) + (dropEv ? dropEv.norm * 14 : 0);
  } else if (kickEv && secId !== 'bridge') {
    aberration = kickEv.norm * 3;
  }

  ctx.save();
  ctx.clearRect(0, 0, W, H);
  ctx.translate(shakeX, shakeY);

  // 1. Fundo (com Via Láctea nos refrões e bridge)
  drawGridBackground(ctx, t, secId, kickEv, dropEv, inverted, state.starryBg);

  // 2. Abertura (intro_credits)
  const introSec = timeline.sections?.find((s) => s.id === 'intro_credits');
  const introEnd = introSec ? introSec.end : 6.0952;
  if (t < introEnd) {
    drawOpening(ctx, t, kickEv, clapEv);
    drawPercussionHud(ctx, kickEv, clapEv, null, false);
    ctx.restore();
    return;
  }

  // Flash seco na entrada exata do verse_1 (limitado a ~3 frames = 50ms)
  if (t >= introEnd && t < introEnd + 0.05) {
    const flash = 1 - (t - introEnd) / 0.05;
    ctx.fillStyle = `rgba(255, 255, 255, ${clamp(flash, 0, 1)})`;
    ctx.fillRect(0, 0, W, H);
  }

  // 3. Efeitos de fundo específicos de seção
  if (isBridge) {
    drawBridgeLines(ctx, t, sec);
  } else if (isHighEnergy) {
    const laserIntensity =
      secId === 'dance_break'
        ? 0.55 + (kickEv ? kickEv.norm * 0.45 : 0)
        : (dropEv ? dropEv.norm * 0.85 : 0.25);
    drawLasers(ctx, t, laserIntensity, inverted);
  }

  // 4. Letra ativa & Gags visuais literais
  const activeIdx = findActiveDialogueIndex(t, dialogues);
  const activeLine = activeIdx >= 0 ? dialogues[activeIdx] : null;
  const gags = state.project?.lyricVideo?.wordGags || {
    binary: '0と1',
    lamp: 'ピンクのランプ',
    heart: 'すき',
  };

  // Gag: chuva binária
  const binaryProg = gags.binary ? checkGagProgress(t, activeLine, gags.binary) : -1;
  if (binaryProg >= 0) {
    drawBinaryRain(ctx, t, binaryProg);
  }

  // Gag: ponto rosa gigante acendendo
  const lampProg = gags.lamp ? checkGagProgress(t, activeLine, gags.lamp) : -1;
  if (lampProg >= 0) {
    drawPinkLamp(ctx, t, lampProg);
  }

  // Gag: explosão geométrica de coração/like
  const sukiProg = gags.heart ? checkGagProgress(t, activeLine, gags.heart) : -1;
  if (sukiProg >= 0) {
    drawHeartBurst(ctx, sukiProg);
  }

  // 5. Renderização da letra (vocal sempre no centro quando ativo; sem vocal no drop -> onomatopeia animada do synth)
  if (secId === 'verse_2' && activeLine) {
    drawVerse2Chat(ctx, t, dialogues, activeIdx, kickEv, aberration);
  } else if (activeLine) {
    const activeWord = findActiveWord(t, activeLine);
    if (isBridge) {
      // Bridge: texto suave e limpo, sem shake
      const age = Math.max(0, t - activeLine.start);
      const fade = clamp(age / 0.25, 0, 1);
      const floatY = Math.sin(t * 2.2) * 6;
      drawTextWithEffects(ctx, activeLine.text, W / 2, H / 2 + floatY, {
        font: `800 72px ${FONT_JP}`,
        color: PALETTE.white,
        strokeColor: PALETTE.pink,
        strokeWidth: 3,
        alpha: fade,
        glowColor: PALETTE.pink,
        glowBlur: 24,
      });
    } else if (activeWord) {
      // Estilo EDMLyrics: palavra atual gigante (~70%-80% da largura), overshoot 1.35x->1.0x em 4 frames, rotação -8°/+8° e corte seco
      const wordAge = Math.max(0, t - activeWord.start);
      const enterP = clamp(wordAge / (4 / 60), 0, 1);
      const scale = lerp(1.35, 1.0, easeOutExpo(enterP));
      const blurDx = enterP < 1 ? (1 - enterP) * 32 : 0;

      const wordIdx = activeLine.words.indexOf(activeWord);
      const globalWordSeed = activeIdx * 31 + wordIdx;
      const rotDeg = (globalWordSeed % 2 === 0 ? 1 : -1) * (2.5 + (globalWordSeed % 3) * 2.2);
      const rotation = (rotDeg * Math.PI) / 180;
      const dx = (hashInt(globalWordSeed * 17 + 3) * 2 - 1) * 55;
      const dy = (hashInt(globalWordSeed * 29 + 7) * 2 - 1) * 30;

      let mainColor = PALETTE.white;
      let strokeCol = PALETTE.bgDark;
      if (inverted) {
        mainColor = PALETTE.bgDark;
        strokeCol = PALETTE.pink;
      } else if (activeWord.text.includes('すき')) {
        mainColor = PALETTE.pink;
        strokeCol = PALETTE.white;
      } else if (wordIdx % 3 === 1) {
        mainColor = PALETTE.lavender;
      } else if (wordIdx % 3 === 2) {
        mainColor = PALETTE.pink;
      } else if (wordIdx % 4 === 3) {
        mainColor = PALETTE.cyan;
      }

      const isVertical = H > W;
      const fontSize = computeFitFontSize(
        ctx,
        activeWord.text,
        FONT_JP,
        isVertical ? 0.84 : isHighEnergy ? 0.74 : 0.62,
        isVertical ? 68 : 108,
        isVertical ? 185 : 250
      );

      const centerY = isVertical ? H * 0.45 : H / 2 - 25;
      const safeDx = isVertical ? dx * 0.45 : dx;
      const safeDy = isVertical ? dy * 0.65 : dy;

      drawCenterKineticText(ctx, activeWord.text, W / 2 + safeDx, centerY + safeDy, {
        rotation,
        scale,
        sliceOffset,
        sliceY: centerY + safeDy,
        font: `900 ${fontSize}px ${FONT_JP}`,
        color: mainColor,
        strokeColor: strokeCol,
        strokeWidth: isVertical ? 11 : 14,
        aberration,
        blurDx,
        glowColor: mainColor === PALETTE.pink ? PALETTE.pink : PALETTE.cyan,
        glowBlur: isHighEnergy ? 18 : 8,
      });

      // Sub-linha de contexto da frase completa acima do rodapé de percussão/synth
      const subFont = isVertical
        ? computeFitFontSize(ctx, activeLine.text, FONT_JP, 0.84, 22, 30)
        : 32;
      drawTextWithEffects(ctx, activeLine.text, W / 2, isVertical ? H - 445 : H - 122, {
        font: `800 ${subFont}px ${FONT_JP}`,
        color: inverted ? PALETTE.bgDark : 'rgba(255, 255, 255, 0.78)',
        strokeColor: inverted ? PALETTE.white : PALETTE.bgDark,
        strokeWidth: 5,
      });
    }
  } else if (secId === 'dance_break' || isHighEnergy) {
    drawCenterSynthOnomatopoeia(ctx, t, beats, kickEv, dropEv, inverted, aberration, sliceOffset);
  }

  // 6. Camada de Percussão Simultânea (KICK / SNARE / TOM / ROLL / drop no rodapé quando há vocal)
  drawPercussionHud(ctx, kickEv, clapEv, dropEv, inverted, Boolean(activeLine), tomEv, rollEv);

  // Badge discreto de créditos CC-BY no fechamento do Short vertical
  const badgeStart = state.project?.shorts?.badgeStart ?? 223.8;
  const badgeEnd = state.project?.shorts?.badgeEnd ?? 228.5;
  const shortsCredits = state.project?.credits || {};
  const badgeLine1 = shortsCredits.shortsBadgeLine1 ?? 'ZERO to ONE (0と1)  •  Vocal: Murasami  •  Music: Reskyume';
  const badgeLine2 = shortsCredits.shortsBadgeLine2 ?? '3D: KUROKOOOOO  •  Island: Elin  •  Sky: Aliaksandr.melas (CC-BY 4.0)';

  if (H > W && t >= badgeStart && t <= badgeEnd) {
    const badgeAlpha = clamp((t - badgeStart) / 0.35, 0, 1);
    ctx.save();
    ctx.globalAlpha = badgeAlpha;
    const boxW = 920;
    const boxH = 88;
    const bx = (W - boxW) / 2;
    const by = H - 315;
    ctx.fillStyle = 'rgba(12, 6, 30, 0.76)';
    ctx.strokeStyle = 'rgba(192, 132, 252, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.fillRect(bx, by, boxW, boxH);
    ctx.strokeRect(bx, by, boxW, boxH);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 22px ${FONT_JP}`;
    ctx.fillText(badgeLine1, W / 2, by + 29);
    ctx.fillStyle = '#D8C8F5';
    ctx.font = `700 16px ${FONT_JP}`;
    ctx.fillText(badgeLine2, W / 2, by + 61);
    ctx.restore();
  }

  ctx.restore();
}

function toWebUrl(relPath) {
  return '/' + String(relPath).replace(/^\/+/, '');
}

window.__LYRIC_RENDERER__ = {
  async init(opts = {}) {
    const width = opts.width ?? 1920;
    const height = opts.height ?? 1080;
    let project = opts.project;
    if (!project) {
      try {
        const res = await fetch('/__project.json');
        if (res.ok) project = await res.json();
      } catch {
        project = {};
      }
    }
    project = project || {};
    state.project = project;
    applyProjectConfig(project);

    const outputs = project.outputs || {};
    const lv = project.lyricVideo || {};
    const starryUrl = lv.starryBgImage === null ? null : toWebUrl(lv.starryBgImage || 'assets/milky_way_sky.jpg');

    setCanvasSize(width, height);
    document.documentElement.style.width = `${width}px`;
    document.documentElement.style.height = `${height}px`;
    document.body.style.width = `${width}px`;
    document.body.style.height = `${height}px`;
    canvas.width = width;
    canvas.height = height;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    await Promise.race([
      document.fonts.ready,
      new Promise((resolve) => setTimeout(resolve, 4000)),
    ]);

    const [timelineRes, beatsRes, assRes, starryBg] = await Promise.all([
      fetch(toWebUrl(outputs.timeline || 'config/timeline.json')),
      fetch(toWebUrl(outputs.beats || 'build/beats.json')),
      fetch(toWebUrl(outputs.karaokeAss || 'build/karaoke.ass')),
      starryUrl
        ? new Promise((resolve) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => resolve(null);
            img.src = starryUrl;
          })
        : Promise.resolve(null),
    ]);

    state.timeline = await timelineRes.json();
    state.beats = await beatsRes.json();
    state.dialogues = parseKaraokeAss(await assRes.text());
    state.starryBg = starryBg;
    state.fps = project.fps || 60;
    state.dt = 1 / state.fps;
    state.totalFrames = Math.ceil(state.timeline.duration * state.fps);

    return {
      totalFrames: state.totalFrames,
      duration: state.timeline.duration,
      dialogueCount: state.dialogues.length,
      kicks: state.beats.counts.kicks,
      claps: state.beats.counts.claps,
      drops: state.beats.counts.drops,
    };
  },
  renderFrame,
  async renderAndSendFrame(frameIndex) {
    renderFrame(frameIndex);
    const imgData = ctx.getImageData(0, 0, W, H);
    const res = await fetch('/__frame', {
      method: 'POST',
      body: imgData.data,
    });
    if (!res.ok) throw new Error(`Frame upload failed: ${res.status}`);
  },
};
