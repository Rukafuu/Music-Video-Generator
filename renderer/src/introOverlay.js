/**
 * Desenha a abertura embutida determinística (0.00s - 6.10s + fade-out do flash até 6.75s)
 * no canvas 2D #overlay (1920x1080) com tema Murasami (roxo + rosa neon) e créditos CC-BY obrigatórios.
 */

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(x) {
  const t = clamp01(x);
  return 1 - Math.pow(1 - t, 3);
}

function hexToRgb(hex, fallback) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(String(hex || ''));
  if (!m) return fallback;
  return `${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}`;
}

export function drawIntroOverlay(ctx, t, introEnd = 6.0952, chimePeak = 5.5155, project = {}) {
  const W = ctx.canvas?.width || 1920;
  const H = ctx.canvas?.height || 1080;
  ctx.clearRect(0, 0, W, H);

  const flashOutEnd = introEnd + 0.65;
  if (t > flashOutEnd) {
    return;
  }

  const pal = project.palette || {};
  const primary = pal.primary || '#A855F7';
  const accent = pal.accent || '#FF4FA3';
  const secondary = pal.secondary || '#00E5FF';
  const lavender = pal.lavender || '#C084FC';
  const deepDark = pal.deepDark || '#080414';

  const primaryRgb = hexToRgb(primary, '168, 85, 247');
  const accentRgb = hexToRgb(accent, '255, 79, 163');
  const secondaryRgb = hexToRgb(secondary, '0, 229, 255');
  const lavenderRgb = hexToRgb(lavender, '192, 132, 252');

  const title = project.title || 'ZERO to ONE';
  const subtitle = project.subtitle || '0 と 1';
  const artistBadge = (project.artist || 'MURASAMI').toUpperCase();
  const symbols = project.stage3d?.particleSymbols || ['0', '1'];
  const sym0 = symbols[0] || '0';
  const sym1 = symbols[1] || '1';
  const credits = project.credits || {};
  const introLine1 = credits.introLine1 ?? 'Vocal: Murasami (Usami Counterpart)   •   Produtor: Reskyume';
  const introLine2 = credits.introLine2 ?? 'Model: "Neko school girl | by KUROKOOOOO" by KUROKOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOO (CC-BY 4.0)';
  const introLine3 = credits.introLine3 ?? 'Stage: "Tropical Island" by Elin (CC-BY 4.0)   •   Sky: "Milky Way Skybox" by Aliaksandr.melas (CC-BY 4.0)';

  // Fundo escuro noturno durante a abertura (0.00s até introEnd)
  if (t <= introEnd) {
    ctx.fillStyle = deepDark;
    ctx.fillRect(0, 0, W, H);
  }

  // Visual central sutil em toda a abertura
  if (t < 5.85) {
    const fadeIn = easeOutCubic(t / 0.45);
    const fadeOut = t > 5.25 ? 1 - (t - 5.25) / 0.55 : 1;
    const alpha = clamp01(Math.min(fadeIn, fadeOut));
    const pulse = 0.5 + 0.5 * Math.sin(t * Math.PI * 2.6);

    ctx.save();
    ctx.globalAlpha = alpha;

    // Anéis concêntricos respirando no centro
    ctx.strokeStyle = `rgba(${primaryRgb}, 0.30)`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(W / 2, H / 2 - 40, 88 + pulse * 18, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = `rgba(${accentRgb}, 0.28)`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(W / 2, H / 2 - 40, 136 - pulse * 12, 0, Math.PI * 2);
    ctx.stroke();

    // Glow do ponto central
    const grad = ctx.createRadialGradient(W / 2, H / 2 - 40, 2, W / 2, H / 2 - 40, 115 + pulse * 30);
    grad.addColorStop(0, `rgba(${accentRgb}, 0.96)`);
    grad.addColorStop(0.35, `rgba(${primaryRgb}, 0.42)`);
    grad.addColorStop(1, `rgba(${primaryRgb}, 0.0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(W / 2, H / 2 - 40, 145, 0, Math.PI * 2);
    ctx.fill();

    // Ponto central
    const radius = 12 + pulse * 7;
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(W / 2, H / 2 - 40, radius, 0, Math.PI * 2);
    ctx.fill();

    // Símbolos discretos ao lado do ponto
    const blink0 = t < 1.1 ? (Math.sin(t * Math.PI * 5.0) > -0.2 ? 0.85 : 0.2) : 0.45 + 0.25 * Math.sin(t * 2.5);
    const blink1 = t < 1.1 ? (Math.cos(t * Math.PI * 5.0) > -0.2 ? 0.85 : 0.2) : 0.45 + 0.25 * Math.cos(t * 2.5);

    ctx.font = '700 44px "Consolas", "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = `rgba(${lavenderRgb}, ${blink0})`;
    ctx.fillText(sym0, W / 2 - 140, H / 2 - 40);

    ctx.fillStyle = `rgba(${secondaryRgb}, ${blink1})`;
    ctx.fillText(sym1, W / 2 + 140, H / 2 - 40);

    ctx.restore();
  }

  // Bloco unificado: Título + Créditos no canto inferior esquerdo (1.10s - 5.75s)
  if (t >= 1.10 && t <= 5.75) {
    const localT = t - 1.10;
    const fadeIn = easeOutCubic(localT / 0.50);
    const fadeOut = t > 5.20 ? 1 - (t - 5.20) / 0.55 : 1;
    const alpha = clamp01(Math.min(fadeIn, fadeOut));
    const slideX = (1 - easeOutCubic(localT / 0.55)) * -24;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(slideX, 0);

    const baseX = Math.round(W * 0.05);
    const topY = H - 310;

    // Barra vertical neon
    const barGrad = ctx.createLinearGradient(baseX, topY, baseX, topY + 225);
    barGrad.addColorStop(0, primary);
    barGrad.addColorStop(0.55, accent);
    barGrad.addColorStop(1, secondary);
    ctx.fillStyle = barGrad;
    ctx.fillRect(baseX, topY, 5, 225);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    // Título principal
    ctx.shadowColor = `rgba(${primaryRgb}, 0.55)`;
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 66px "Segoe UI", "Noto Sans JP", sans-serif';
    ctx.fillText(title, baseX + 26, topY + 58);

    // Subtítulo + badge artista ao lado do título
    const titleWidth = ctx.measureText(title).width;
    ctx.shadowColor = `rgba(${accentRgb}, 0.55)`;
    ctx.shadowBlur = 14;
    ctx.fillStyle = accent;
    ctx.font = '600 30px "Noto Sans JP", "Yu Gothic", sans-serif';
    ctx.fillText(subtitle, baseX + 26 + titleWidth + 24, topY + 56);

    const subWidth = ctx.measureText(subtitle).width;
    const badgeX = baseX + 26 + titleWidth + 24 + subWidth + 24;
    ctx.shadowBlur = 0;
    ctx.font = '700 18px "Consolas", "Courier New", monospace';
    const badgeW = Math.max(120, Math.round(ctx.measureText(artistBadge).width + 48));
    ctx.fillStyle = `rgba(${primaryRgb}, 0.25)`;
    ctx.strokeStyle = `rgba(${lavenderRgb}, 0.75)`;
    ctx.lineWidth = 1.5;
    ctx.fillRect(badgeX, topY + 26, badgeW, 34);
    ctx.strokeRect(badgeX, topY + 26, badgeW, 34);
    ctx.fillStyle = '#E9D5FF';
    ctx.fillText(artistBadge, badgeX + 24, topY + 49);

    // Linha divisória fina
    const lineGrad = ctx.createLinearGradient(baseX + 26, 0, baseX + 1060, 0);
    lineGrad.addColorStop(0, `rgba(${primaryRgb}, 0.85)`);
    lineGrad.addColorStop(0.5, `rgba(${accentRgb}, 0.65)`);
    lineGrad.addColorStop(1, `rgba(${secondaryRgb}, 0.15)`);
    ctx.fillStyle = lineGrad;
    ctx.fillRect(baseX + 26, topY + 84, 1040, 2);

    // Créditos agrupados abaixo
    ctx.fillStyle = '#F3EAFF';
    ctx.font = '600 22px "Segoe UI", "Noto Sans JP", sans-serif';
    ctx.fillText(introLine1, baseX + 26, topY + 126);

    ctx.fillStyle = '#D8C8F5';
    ctx.font = '500 17px "Segoe UI", "Consolas", sans-serif';
    ctx.fillText(introLine2, baseX + 26, topY + 166);

    ctx.fillStyle = '#B5A4D8';
    ctx.font = '500 16px "Segoe UI", "Consolas", sans-serif';
    ctx.fillText(introLine3, baseX + 26, topY + 202);

    ctx.restore();
  }

  // Flash suave no pico do chime (5.45s - 6.75s) abrindo o palco em introEnd (6.0952s)
  if (t >= chimePeak - 0.06 && t <= flashOutEnd) {
    let flashAlpha = 0;
    if (t <= introEnd) {
      flashAlpha = easeOutCubic((t - (chimePeak - 0.06)) / (introEnd - (chimePeak - 0.06))) * 0.88;
    } else {
      flashAlpha = (1 - easeOutCubic((t - introEnd) / 0.65)) * 0.88;
    }
    if (flashAlpha > 0.005) {
      ctx.fillStyle = `rgba(246, 236, 255, ${clamp01(flashAlpha)})`;
      ctx.fillRect(0, 0, W, H);
    }
  }
}
