/**
 * Efeitos visuais determinísticos estilo EDMLyrics + Cyber-Pop para Canvas 2D.
 * Todas as animações dependem estritamente do tempo `t` (sem estado mutável entre frames).
 */

export let W = 1920;
export let H = 1080;

export function setCanvasSize(w, h) {
  W = w;
  H = h;
}

export const PALETTE = {
  bgDark: '#090614',
  bgNight: '#120A29',
  white: '#FFFFFF',
  purple: '#A855F7',
  lavender: '#C084FC',
  pink: '#FF4FA3',
  cyan: '#00E5FF',
  redShift: '#FF2A6D',
};

export let PROJECT_CFG = {
  title: 'ZERO to ONE',
  subtitleCompact: '0と1',
  chatHeader: 'MURASAMI_STREAM // LIVE CHAT',
  chatHandle: '@murasami_01',
  listenerHandle: '@listener_jp',
  openingCredits: [
    { label: 'VOCAL', value: 'Murasami', colorKey: 'lavender' },
    { label: 'PRODUTOR', value: 'Reskyume', colorKey: 'accent' },
    { label: 'MODELO 3D', value: 'KUROKOOOOO', colorKey: 'secondary' },
  ],
};

export function applyProjectConfig(project = {}) {
  const pal = project.palette || {};
  if (pal.bgDark) PALETTE.bgDark = pal.bgDark;
  if (pal.bgNight) PALETTE.bgNight = pal.bgNight;
  if (pal.white) PALETTE.white = pal.white;
  if (pal.primary) PALETTE.purple = pal.primary;
  if (pal.lavender) PALETTE.lavender = pal.lavender;
  if (pal.accent) PALETTE.pink = pal.accent;
  if (pal.secondary) PALETTE.cyan = pal.secondary;
  if (pal.redShift) PALETTE.redShift = pal.redShift;

  const lv = project.lyricVideo || {};
  PROJECT_CFG = {
    title: project.title || 'ZERO to ONE',
    subtitleCompact: project.subtitleCompact ?? project.subtitle ?? '0と1',
    chatHeader: lv.chatHeader || 'MURASAMI_STREAM // LIVE CHAT',
    chatHandle: lv.chatHandle || '@murasami_01',
    listenerHandle: lv.listenerHandle || '@listener_jp',
    openingCredits: Array.isArray(lv.openingCredits) && lv.openingCredits.length
      ? lv.openingCredits
      : PROJECT_CFG.openingCredits,
  };
}

export const FONT_JP = "'M PLUS Rounded 1c', 'Yu Gothic UI', 'Yu Gothic', sans-serif";
export const FONT_EN = "'Anton', 'Impact', 'Arial Black', sans-serif";

export function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function easeOutExpo(x) {
  const t = clamp(x, 0, 1);
  return t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
}

export function easeOutBack(x, s = 1.70158) {
  const t = clamp(x, 0, 1);
  const c3 = s + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2);
}

export function hashInt(n) {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967295;
}

export function getSectionAt(t, sections) {
  for (const s of sections) {
    if (t >= s.start && t < s.end) return s;
  }
  return sections[sections.length - 1] || { id: 'outro', start: 0, end: 242.3 };
}

/**
 * Busca binária pelo evento mais recente <= t dentro de uma janela `windowSec`.
 */
export function getRecentEvent(events, t, windowSec) {
  if (!events || events.length === 0) return null;
  let lo = 0;
  let hi = events.length - 1;
  let best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (events[mid].t <= t) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (best === -1) return null;
  const ev = events[best];
  const age = t - ev.t;
  if (age >= 0 && age <= windowSec) {
    return { ...ev, index: best, age, norm: 1 - age / windowSec };
  }
  return null;
}

export function drawTextWithEffects(ctx, text, x, y, opts = {}) {
  const {
    font = `900 110px ${FONT_JP}`,
    color = PALETTE.white,
    strokeColor = '#070913',
    strokeWidth = 10,
    align = 'center',
    baseline = 'middle',
    aberration = 0,
    blurDx = 0,
    blurDy = 0,
    alpha = 1,
    glowColor = null,
    glowBlur = 0,
  } = opts;

  ctx.save();
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.globalAlpha = clamp(alpha, 0, 1);

  // Motion blur simulado (fantasmas direcionais)
  if (Math.abs(blurDx) > 0.5 || Math.abs(blurDy) > 0.5) {
    const steps = 4;
    for (let i = steps; i >= 1; i--) {
      const f = i / steps;
      ctx.save();
      ctx.globalAlpha = clamp(alpha * (0.14 * (1 - f * 0.6)), 0, 1);
      ctx.fillStyle = color;
      ctx.fillText(text, x - blurDx * f, y - blurDy * f);
      ctx.restore();
    }
  }

  // Aberração cromática RGB (Red/Pink à esquerda, Cyan à direita)
  if (aberration > 0.5) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = clamp(alpha * 0.78, 0, 1);
    ctx.fillStyle = PALETTE.redShift;
    ctx.fillText(text, x - aberration, y);
    ctx.fillStyle = PALETTE.cyan;
    ctx.fillText(text, x + aberration, y);
    ctx.restore();
  }

  if (glowColor && glowBlur > 0) {
    ctx.save();
    ctx.globalAlpha = clamp(alpha * 0.22, 0, 1);
    ctx.lineJoin = 'round';
    ctx.lineWidth = strokeWidth + glowBlur * 0.9;
    ctx.strokeStyle = glowColor;
    ctx.strokeText(text, x, y);
    ctx.restore();
  }

  if (strokeWidth > 0) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = strokeWidth;
    ctx.strokeStyle = strokeColor;
    ctx.strokeText(text, x, y);
  }

  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

const STARRY_SECTIONS = new Set(['chorus_1', 'chorus_2', 'final_chorus', 'bridge']);

export function drawGridBackground(ctx, t, sectionId, kickEv, dropEv, inverted, starryBg = null) {
  const showStarry = !inverted && starryBg && STARRY_SECTIONS.has(sectionId);

  if (inverted) {
    ctx.fillStyle = PALETTE.white;
    ctx.fillRect(0, 0, W, H);
  } else if (showStarry) {
    ctx.fillStyle = PALETTE.bgNight;
    ctx.fillRect(0, 0, W, H);

    // Céu estrelado (Via Láctea) com zoom sutil no kick cobrindo qualquer proporção (16:9 ou 9:16)
    const pulse = kickEv ? kickEv.norm * 0.035 : 0;
    const zoom = 1.08 + pulse;
    const base = Math.max(W, H) * zoom;
    const drawW = base;
    const drawH = base;
    const panX = Math.sin(t * 0.09) * ((drawW - W) * 0.35);
    const panY = (H - drawH) * 0.5 + Math.cos(t * 0.07) * 40;

    ctx.save();
    ctx.globalAlpha = sectionId === 'bridge' ? 0.72 : 0.85;
    ctx.drawImage(starryBg, (W - drawW) / 2 + panX, panY, drawW, drawH);
    ctx.restore();

    // Véu roxo noturno para contraste impecável das letras cinéticas
    ctx.fillStyle = sectionId === 'bridge' ? 'rgba(12, 6, 30, 0.56)' : 'rgba(18, 8, 42, 0.40)';
    ctx.fillRect(0, 0, W, H);
  } else {
    const useNight =
      sectionId === 'bridge' ||
      sectionId === 'pre_chorus_1' ||
      sectionId === 'pre_chorus_2' ||
      sectionId === 'verse_2';
    ctx.fillStyle = useNight ? PALETTE.bgNight : PALETTE.bgDark;
    ctx.fillRect(0, 0, W, H);
  }

  // Vinheta / gradiente radial roxo + rosa Murasami
  if (!inverted && sectionId !== 'bridge') {
    const pulse = kickEv ? kickEv.norm * 0.16 : 0;
    const grad = ctx.createRadialGradient(W / 2, H / 2, 120, W / 2, H / 2, 1100);
    grad.addColorStop(0, `rgba(168, 85, 247, ${0.12 + pulse})`);
    grad.addColorStop(0.55, `rgba(255, 79, 163, ${0.06 + pulse * 0.5})`);
    grad.addColorStop(1, 'rgba(9, 6, 20, 0.82)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  }

  // Grade cibernética sutil no fundo (exceto bridge minimalista)
  if (sectionId !== 'bridge') {
    ctx.save();
    const baseAlpha = showStarry ? 0.045 : 0.07;
    const alpha = inverted ? 0.12 : baseAlpha + (dropEv ? dropEv.norm * 0.07 : 0);
    ctx.strokeStyle = inverted ? '#090614' : showStarry ? PALETTE.lavender : PALETTE.purple;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 1.5;
    const step = 120;
    const scroll = (t * 90) % step;
    for (let x = -step; x <= W + step; x += step) {
      ctx.beginPath();
      ctx.moveTo(x + scroll, 0);
      ctx.lineTo(x + scroll, H);
      ctx.stroke();
    }
    for (let y = 0; y <= H; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    ctx.restore();
  }
}

export function drawLasers(ctx, t, intensity, inverted) {
  if (intensity <= 0.01) return;
  ctx.save();
  ctx.globalCompositeOperation = inverted ? 'source-over' : 'lighter';
  const count = 6;
  for (let i = 0; i < count; i++) {
    const seed = Math.floor(t * 8) * 17 + i * 31;
    const r1 = hashInt(seed);
    const r2 = hashInt(seed + 7);
    const isPink = i % 2 === 0;
    const y0 = r1 * H;
    const y1 = r2 * H;

    ctx.strokeStyle = isPink ? PALETTE.pink : PALETTE.purple;
    ctx.globalAlpha = intensity * (0.35 + 0.45 * hashInt(seed + 3));
    ctx.lineWidth = 3 + hashInt(seed + 11) * 9;
    ctx.beginPath();
    ctx.moveTo(0, y0);
    ctx.lineTo(W, y1);
    ctx.stroke();

    // Núcleo branco fino no laser
    ctx.strokeStyle = PALETTE.white;
    ctx.globalAlpha = intensity * 0.55;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, y0);
    ctx.lineTo(W, y1);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawBinaryRain(ctx, t, progress) {
  ctx.save();
  const cols = 32;
  ctx.font = `900 38px ${FONT_EN}`;
  ctx.textAlign = 'center';
  for (let i = 0; i < cols; i++) {
    const x = (i + 0.5) * (W / cols);
    const speed = 650 + hashInt(i * 19) * 900;
    const offset = hashInt(i * 53) * H;
    const isPink = i % 3 === 0;
    ctx.fillStyle = isPink ? PALETTE.pink : PALETTE.cyan;

    for (let j = 0; j < 7; j++) {
      const y = ((offset + t * speed + j * 155) % (H + 160)) - 80;
      const bit = (i + j + Math.floor(t * 14)) % 2 === 0 ? '0' : '1';
      ctx.globalAlpha = (0.18 + 0.45 * (1 - j / 7)) * Math.sin(clamp(progress, 0, 1) * Math.PI);
      ctx.fillText(bit, x, y);
    }
  }
  ctx.restore();
}

export function drawPinkLamp(ctx, t, progress) {
  ctx.save();
  const env = Math.sin(clamp(progress, 0, 1) * Math.PI);
  // Escurece o fundo ao redor
  ctx.fillStyle = `rgba(4, 5, 12, ${0.78 * env})`;
  ctx.fillRect(0, 0, W, H);

  const cx = W / 2;
  const cy = H / 2 - 40;
  const pulse = 1 + 0.08 * Math.sin(t * 28);
  const radius = (220 + 260 * easeOutExpo(progress * 2)) * pulse;

  const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, radius);
  grad.addColorStop(0, `rgba(255, 255, 255, ${0.98 * env})`);
  grad.addColorStop(0.18, `rgba(255, 79, 163, ${0.95 * env})`);
  grad.addColorStop(0.5, `rgba(255, 79, 163, ${0.38 * env})`);
  grad.addColorStop(1, 'rgba(255, 79, 163, 0)');

  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();

  // Ponto central sólido
  ctx.fillStyle = PALETTE.white;
  ctx.globalAlpha = env;
  ctx.beginPath();
  ctx.arc(cx, cy, 26 * pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawHeartBurst(ctx, progress) {
  const p = clamp(progress, 0, 1);
  const env = 1 - p;
  const scale = 0.5 + easeOutBack(Math.min(1, p * 2.2)) * 1.45;

  ctx.save();
  ctx.translate(W / 2, H / 2);

  // Ondas de choque geométricas
  for (let r = 0; r < 2; r++) {
    const rp = clamp(p * 1.6 - r * 0.25, 0, 1);
    if (rp > 0) {
      ctx.strokeStyle = r === 0 ? PALETTE.pink : PALETTE.cyan;
      ctx.globalAlpha = (1 - rp) * 0.75;
      ctx.lineWidth = 8 * (1 - rp) + 2;
      ctx.beginPath();
      ctx.arc(0, 0, 120 + rp * 480, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Coração geométrico estilizado atrás do texto
  ctx.save();
  ctx.scale(scale, scale);
  ctx.globalAlpha = env * 0.85;
  ctx.fillStyle = PALETTE.pink;
  ctx.strokeStyle = PALETTE.white;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(0, 110);
  ctx.lineTo(-140, -20);
  ctx.lineTo(-90, -110);
  ctx.lineTo(0, -55);
  ctx.lineTo(90, -110);
  ctx.lineTo(140, -20);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Partículas geométricas
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    const dist = 140 + easeOutExpo(p) * 360;
    const px = Math.cos(ang) * dist;
    const py = Math.sin(ang) * dist;
    ctx.fillStyle = i % 2 === 0 ? PALETTE.pink : PALETTE.cyan;
    ctx.globalAlpha = env;
    ctx.fillRect(px - 8, py - 8, 16, 16);
  }
  ctx.restore();
}

export function drawBridgeLines(ctx, t, sec) {
  const dur = Math.max(0.1, sec.end - sec.start);
  const progress = clamp((t - sec.start) / dur, 0, 1);

  ctx.save();
  // Linhas horizontais finas de luz rosa recarregando
  const lineCount = 8;
  for (let i = 0; i < lineCount; i++) {
    const y = 130 + i * 115;
    const localProg = clamp((progress * 1.4 - i * 0.05) % 1, 0, 1);
    const barW = W * easeOutExpo(localProg);

    ctx.strokeStyle = 'rgba(255, 79, 163, 0.16)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();

    ctx.strokeStyle = PALETTE.pink;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(barW, y);
    ctx.stroke();

    // Ponto de carga na ponta
    ctx.fillStyle = PALETTE.white;
    ctx.beginPath();
    ctx.arc(barW, y, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Barra de recarga minimalista no rodapé
  const chargeW = 900;
  const cx = (W - chargeW) / 2;
  const cy = H - 90;
  ctx.globalAlpha = 0.85;
  ctx.strokeStyle = PALETTE.pink;
  ctx.lineWidth = 2;
  ctx.strokeRect(cx, cy, chargeW, 12);
  ctx.fillStyle = PALETTE.pink;
  ctx.fillRect(cx + 3, cy + 3, (chargeW - 6) * progress, 6);

  ctx.font = `800 22px ${FONT_EN}`;
  ctx.fillStyle = PALETTE.pink;
  ctx.textAlign = 'center';
  ctx.fillText(`RECHARGING // ${Math.round(progress * 100)}%`, W / 2, cy - 18);
  ctx.restore();
}

const SYNTH_ONOMATOPOEIA = ['CHOP!', 'PING!', 'SYNTH!', '0→1', 'BASS!', 'WUB!', 'WEEEH!'];

/**
 * Calcula fontSize para que o texto ocupe ~72%–78% da largura do canvas,
 * respeitando limites seguros de altura.
 */
export function computeFitFontSize(ctx, text, fontFamily, targetRatio = 0.74, minSize = 96, maxSize = 310) {
  ctx.save();
  ctx.font = `900 100px ${fontFamily}`;
  const measured = Math.max(10, ctx.measureText(text).width);
  ctx.restore();
  const targetW = W * targetRatio;
  return clamp(Math.round((targetW / measured) * 100), minSize, maxSize);
}

/**
 * Desenha texto no centro com suporte a corte horizontal por laser (fatiado em 2 metades
 * deslocadas em direções opostas por 4–6 frames).
 */
export function drawCenterKineticText(ctx, text, cx, cy, opts = {}) {
  const {
    rotation = 0,
    scale = 1,
    sliceOffset = 0,
    sliceY = H / 2,
    ...textOpts
  } = opts;

  if (Math.abs(sliceOffset) > 1) {
    // Metade superior deslocada para a esquerda
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, sliceY);
    ctx.clip();
    ctx.translate(cx - sliceOffset, cy);
    ctx.rotate(rotation);
    ctx.scale(scale, scale);
    drawTextWithEffects(ctx, text, 0, 0, textOpts);
    ctx.restore();

    // Metade inferior deslocada para a direita
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, sliceY, W, H - sliceY);
    ctx.clip();
    ctx.translate(cx + sliceOffset, cy);
    ctx.rotate(rotation);
    ctx.scale(scale, scale);
    drawTextWithEffects(ctx, text, 0, 0, textOpts);
    ctx.restore();

    // Feixe de laser fino na linha do corte
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = PALETTE.pink;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, sliceY);
    ctx.lineTo(W, sliceY);
    ctx.stroke();
    ctx.strokeStyle = PALETTE.white;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, sliceY);
    ctx.lineTo(W, sliceY);
    ctx.stroke();
    ctx.restore();
    return;
  }

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);
  ctx.scale(scale, scale);
  drawTextWithEffects(ctx, text, 0, 0, textOpts);
  ctx.restore();
}

export function drawCenterSynthOnomatopoeia(ctx, t, beats, kickEv, dropEv, inverted, aberration, sliceOffset) {
  const triggerEvents = beats.drops && beats.drops.length > 0 ? beats.drops : beats.kicks;
  const ev = getRecentEvent(triggerEvents, t, 1.2);

  let idx = Math.floor(t / 0.569) % SYNTH_ONOMATOPOEIA.length;
  let age = t % 0.569;
  if (ev) {
    idx = ev.index % SYNTH_ONOMATOPOEIA.length;
    age = ev.age;
  }

  const label = SYNTH_ONOMATOPOEIA[idx];
  // Overshoot 1.35x -> 1.0x em 4 frames (~0.0667s)
  const enterP = clamp(age / (4 / 60), 0, 1);
  const scale = lerp(1.35, 1.0, easeOutExpo(enterP)) + (kickEv ? 0.08 * kickEv.norm : 0);

  // Rotação alternada leve (-8° a +8°) e corte seco de posição
  const rotDeg = (idx % 2 === 0 ? 1 : -1) * (3 + (idx % 3) * 2.5);
  const rotation = (rotDeg * Math.PI) / 180;
  const dx = (hashInt(idx * 37 + 5) * 2 - 1) * 70;
  const dy = (hashInt(idx * 53 + 11) * 2 - 1) * 40;

  const isPink = idx % 2 === 0;
  const mainColor = inverted ? PALETTE.bgDark : isPink ? PALETTE.pink : PALETTE.cyan;
  const strokeCol = inverted ? PALETTE.pink : PALETTE.white;
  const fontSize = computeFitFontSize(ctx, label, FONT_EN, 0.74, 140, 310);

  drawCenterKineticText(ctx, label, W / 2 + dx, H / 2 + dy, {
    rotation,
    scale,
    sliceOffset,
    sliceY: H / 2 + dy,
    font: `900 ${fontSize}px ${FONT_EN}`,
    color: mainColor,
    strokeColor: strokeCol,
    strokeWidth: 14,
    aberration: Math.max(8, aberration + (dropEv ? dropEv.norm * 8 : 0)),
    blurDx: enterP < 1 ? (1 - enterP) * 38 : 0,
    glowColor: isPink ? PALETTE.pink : PALETTE.cyan,
    glowBlur: 22,
    alpha: 0.96,
  });
}

export function drawPercussionHud(ctx, kickEv, clapEv, dropEv, inverted, hasActiveVocal = false, tomEv = null, rollEv = null) {
  const isVertical = H > W;
  const topY = isVertical ? 175 : 90;
  const leftX = isVertical ? 135 : 150;
  const rightX = isVertical ? W - 150 : W - 170;
  const botY = isVertical ? H - 360 : H - 62;

  // KICK no canto superior esquerdo
  if (kickEv) {
    const s = 1 + 0.25 * kickEv.norm;
    ctx.save();
    ctx.translate(leftX, topY);
    ctx.scale(s, s);
    drawTextWithEffects(ctx, 'KICK', 0, 0, {
      font: `900 ${isVertical ? 48 : 56}px ${FONT_EN}`,
      color: inverted ? PALETTE.bgDark : PALETTE.pink,
      strokeColor: inverted ? PALETTE.white : PALETTE.bgDark,
      strokeWidth: 6,
      alpha: 0.45 + 0.55 * kickEv.norm,
      aberration: kickEv.norm * 5,
    });
    ctx.restore();
  }

  // CLAP / SNARE no canto superior direito
  if (clapEv) {
    const s = 1 + 0.22 * clapEv.norm;
    ctx.save();
    ctx.translate(rightX, topY);
    ctx.scale(s, s);
    drawTextWithEffects(ctx, clapEv.label || 'SNARE', 0, 0, {
      font: `900 ${isVertical ? 48 : 56}px ${FONT_EN}`,
      color: inverted ? PALETTE.bgDark : PALETTE.cyan,
      strokeColor: inverted ? PALETTE.white : PALETTE.bgDark,
      strokeWidth: 6,
      alpha: 0.45 + 0.55 * clapEv.norm,
      aberration: clapEv.norm * 5,
    });
    ctx.restore();
  }

  // TOM / ROLL nos cantos inferiores laterais (zona segura no 9:16)
  if (tomEv) {
    drawTextWithEffects(ctx, 'TOM', leftX, botY, {
      font: `900 ${isVertical ? 38 : 42}px ${FONT_EN}`,
      color: inverted ? PALETTE.bgDark : PALETTE.cyan,
      strokeColor: inverted ? PALETTE.white : PALETTE.bgDark,
      strokeWidth: 5,
      alpha: 0.4 + 0.6 * tomEv.norm,
    });
  }
  if (rollEv) {
    drawTextWithEffects(ctx, 'ROLL!', rightX, botY, {
      font: `900 ${isVertical ? 42 : 46}px ${FONT_EN}`,
      color: inverted ? PALETTE.bgDark : PALETTE.pink,
      strokeColor: inverted ? PALETTE.white : PALETTE.bgDark,
      strokeWidth: 5,
      alpha: 0.5 + 0.5 * rollEv.norm,
      aberration: rollEv.norm * 6,
    });
  }

  // Onomatopeia de DROP: restrita ao rodapé quando há vocal ativo, para nunca sobrepor a letra
  if (dropEv && hasActiveVocal) {
    const p = 1 - dropEv.norm;
    const s = lerp(1.25, 0.95, easeOutExpo(p));
    ctx.save();
    ctx.translate(W / 2, isVertical ? H - 360 : H - 56);
    ctx.scale(s, s);
    drawTextWithEffects(ctx, dropEv.label || 'SYNTH!', 0, 0, {
      font: `900 ${isVertical ? 46 : 54}px ${FONT_EN}`,
      color: inverted ? PALETTE.pink : PALETTE.cyan,
      strokeColor: inverted ? PALETTE.bgDark : PALETTE.bgDark,
      strokeWidth: 6,
      alpha: clamp(dropEv.norm * 1.2, 0, 1),
      aberration: dropEv.norm * 6,
    });
    ctx.restore();
  }
}

export function drawOpening(ctx, t, kickEv, clapEv) {
  // 0.00s - 1.60s: Aviso rápido de fotossensibilidade
  if (t < 1.6) {
    const fadeIn = clamp(t / 0.15, 0, 1);
    const fadeOut = clamp((1.6 - t) / 0.15, 0, 1);
    const alpha = Math.min(fadeIn, fadeOut);
    const blink = Math.floor(t * 10) % 2 === 0 ? 1 : 0.72;

    ctx.save();
    ctx.globalAlpha = alpha;
    // Faixas de alerta topo/base
    ctx.fillStyle = PALETTE.pink;
    ctx.fillRect(0, 0, W, 18);
    ctx.fillRect(0, H - 18, W, 18);

    drawTextWithEffects(ctx, 'WARNING: FLASHING LIGHTS', W / 2, H / 2 - 25, {
      font: `900 92px ${FONT_EN}`,
      color: PALETTE.white,
      strokeColor: PALETTE.pink,
      strokeWidth: 6,
      alpha: alpha * blink,
      aberration: 4,
    });
    drawTextWithEffects(ctx, 'PHOTOSENSITIVE EPILEPSY ADVISORY // CYBER-POP KINETIC EDITION', W / 2, H / 2 + 65, {
      font: `800 32px ${FONT_JP}`,
      color: PALETTE.cyan,
      strokeWidth: 0,
      alpha: alpha * 0.9,
    });
    ctx.restore();
    return;
  }

  // 1.60s - 4.00s: Title card cinético
  if (t < 4.0) {
    const localT = t - 1.6;
    const zoom = lerp(1.55, 1.0, easeOutBack(clamp(localT / 0.28, 0, 1)));
    const shake = kickEv ? kickEv.norm * 6 : 0;

    drawBinaryRain(ctx, t, clamp(localT / 2.4, 0, 1));

    ctx.save();
    ctx.translate(W / 2, H / 2 - 30);
    ctx.scale(zoom, zoom);
    drawTextWithEffects(ctx, PROJECT_CFG.title, 0, 0, {
      font: `900 180px ${FONT_EN}`,
      color: PALETTE.white,
      strokeColor: PALETTE.pink,
      strokeWidth: 14,
      aberration: 6 + shake,
      blurDx: localT < 0.25 ? 28 * (1 - localT / 0.25) : 0,
    });
    ctx.restore();

    const subZoom = lerp(1.4, 1.0, easeOutExpo(clamp((localT - 0.15) / 0.25, 0, 1)));
    if (localT > 0.15 && PROJECT_CFG.subtitleCompact) {
      ctx.save();
      ctx.translate(W / 2, H / 2 + 125);
      ctx.scale(subZoom, subZoom);
      drawTextWithEffects(ctx, PROJECT_CFG.subtitleCompact, 0, 0, {
        font: `900 96px ${FONT_JP}`,
        color: PALETTE.cyan,
        strokeColor: PALETTE.bgDark,
        strokeWidth: 10,
        aberration: 4,
      });
      ctx.restore();
    }
    return;
  }

  // 4.00s - 6.0952s: Créditos rápidos terminando em flash seco na entrada do verse_1
  const localT = t - 4.0;
  const colorByKey = {
    lavender: PALETTE.lavender,
    accent: PALETTE.pink,
    pink: PALETTE.pink,
    secondary: PALETTE.cyan,
    cyan: PALETTE.cyan,
    primary: PALETTE.purple,
    white: PALETTE.white,
  };
  const credits = PROJECT_CFG.openingCredits.map((c) => ({
    label: c.label,
    value: c.value,
    color: colorByKey[c.colorKey] || PALETTE.lavender,
  }));

  const cardWidth = 520;
  const startX = W / 2 - ((credits.length - 1) * cardWidth) / 2;
  credits.forEach((c, idx) => {
    const enter = clamp((localT - idx * 0.22) / 0.2, 0, 1);
    if (enter <= 0) return;
    const x = startX + idx * cardWidth;
    const yOff = lerp(60, 0, easeOutBack(enter));

    ctx.save();
    ctx.globalAlpha = enter;
    drawTextWithEffects(ctx, c.label, x, H / 2 - 55 + yOff, {
      font: `900 34px ${FONT_EN}`,
      color: c.color,
      strokeWidth: 4,
    });
    drawTextWithEffects(ctx, c.value, x, H / 2 + 15 + yOff, {
      font: `900 62px ${FONT_JP}`,
      color: PALETTE.white,
      strokeColor: PALETTE.bgDark,
      strokeWidth: 8,
      aberration: clapEv ? clapEv.norm * 6 : 2,
    });
    ctx.restore();
  });

  // Flash seco branco nos últimos 120ms antes de 6.0952s
  if (t >= 5.98) {
    const flash = clamp((t - 5.98) / 0.115, 0, 1);
    ctx.fillStyle = `rgba(255, 255, 255, ${flash})`;
    ctx.fillRect(0, 0, W, H);
  }
}

export function drawVerse2Chat(ctx, t, dialogues, activeIdx, kickEv, aberration) {
  // Janela de chat Cyber-Pop
  const winW = 1360;
  const winH = 740;
  const winX = (W - winW) / 2;
  const winY = (H - winH) / 2 + 20;

  ctx.save();
  // Moldura da janela
  ctx.fillStyle = 'rgba(7, 9, 19, 0.84)';
  ctx.strokeStyle = PALETTE.cyan;
  ctx.lineWidth = 4;
  ctx.fillRect(winX, winY, winW, winH);
  ctx.strokeRect(winX, winY, winW, winH);

  // Barra de título
  ctx.fillStyle = PALETTE.purple;
  ctx.fillRect(winX, winY, winW, 56);
  drawTextWithEffects(ctx, PROJECT_CFG.chatHeader, winX + 28, winY + 28, {
    font: `900 30px ${FONT_EN}`,
    color: PALETTE.white,
    strokeWidth: 0,
    align: 'left',
  });
  drawTextWithEffects(ctx, '● LIVE', winX + winW - 28, winY + 28, {
    font: `900 28px ${FONT_EN}`,
    color: PALETTE.bgDark,
    strokeWidth: 0,
    align: 'right',
  });

  // Área de mensagens (clip)
  ctx.beginPath();
  ctx.rect(winX + 12, winY + 64, winW - 24, winH - 76);
  ctx.clip();

  // Mostra até 4 mensagens anteriores + a atual
  const startIdx = Math.max(0, activeIdx - 3);
  const visible = dialogues.slice(startIdx, activeIdx + 1);
  const rowH = 148;
  const baseY = winY + winH - 125;

  visible.forEach((line, idx) => {
    const posFromBottom = visible.length - 1 - idx;
    const isCurrent = idx === visible.length - 1;
    const age = Math.max(0, t - line.start);
    const pop = isCurrent ? easeOutBack(clamp(age / 0.16, 0, 1)) : 1;
    const y = baseY - posFromBottom * rowH;

    ctx.save();
    ctx.translate(winX + 46, y);
    ctx.scale(isCurrent ? lerp(0.92, 1.0, pop) : 1, isCurrent ? lerp(0.92, 1.0, pop) : 1);

    // Balão de mensagem
    ctx.fillStyle = isCurrent ? 'rgba(255, 79, 163, 0.22)' : 'rgba(0, 229, 255, 0.10)';
    ctx.strokeStyle = isCurrent ? PALETTE.pink : 'rgba(0, 229, 255, 0.45)';
    ctx.lineWidth = isCurrent ? 3 : 1.5;
    ctx.fillRect(0, -52, winW - 92, 118);
    ctx.strokeRect(0, -52, winW - 92, 118);

    // Handle do usuário
    const sender = isCurrent ? PROJECT_CFG.chatHandle : PROJECT_CFG.listenerHandle;
    drawTextWithEffects(ctx, sender, 22, -26, {
      font: `900 24px ${FONT_EN}`,
      color: isCurrent ? PALETTE.cyan : PALETTE.pink,
      strokeWidth: 0,
      align: 'left',
    });

    // Texto da letra entrando palavra por palavra
    const revealedWords = line.words.filter((w) => t >= w.start);
    const shownText = revealedWords.map((w) => w.text).join(' ');
    drawTextWithEffects(ctx, shownText || line.text, 22, 24, {
      font: `900 ${isCurrent ? 50 : 42}px ${FONT_JP}`,
      color: PALETTE.white,
      strokeColor: PALETTE.bgDark,
      strokeWidth: 6,
      align: 'left',
      aberration: isCurrent ? aberration * 0.6 : 0,
      alpha: isCurrent ? 1 : 0.72,
    });
    ctx.restore();
  });

  ctx.restore();
}
