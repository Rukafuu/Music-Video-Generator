/**
 * Parser determinístico para build/karaoke.ass (formato ASS com tags \kf / \k).
 * Converte cada linha Dialogue em palavras/blocos com timestamps exatos em segundos.
 */

function parseAssTime(str) {
  // H:MM:SS.cc
  const m = str.trim().match(/^(\d+):(\d{2}):(\d{2})\.(\d{2})$/);
  if (!m) return 0;
  const h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  const sec = parseInt(m[3], 10);
  const cs = parseInt(m[4], 10);
  return h * 3600 + min * 60 + sec + cs * 0.01;
}

export function parseKaraokeAss(assText) {
  const lines = assText.split(/\r?\n/);
  const dialogues = [];

  for (const rawLine of lines) {
    if (!rawLine.startsWith('Dialogue:')) continue;
    const body = rawLine.slice('Dialogue:'.length).trim();
    // Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
    const parts = [];
    let idx = 0;
    for (let i = 0; i < 9; i++) {
      const comma = body.indexOf(',', idx);
      if (comma === -1) break;
      parts.push(body.slice(idx, comma));
      idx = comma + 1;
    }
    if (parts.length < 9) continue;
    const text = body.slice(idx);
    const lineStart = parseAssTime(parts[1]);
    const lineEnd = parseAssTime(parts[2]);

    // Tokenize {\kfN} or {\kN} tags
    const tokens = [];
    const tagRegex = /\{\\k[f]?(\d+)\}([^{]*)/g;
    let cursorTime = lineStart;
    let match;

    while ((match = tagRegex.exec(text)) !== null) {
      const durSec = parseInt(match[1], 10) * 0.01;
      const chunkText = match[2];
      const tStart = cursorTime;
      const tEnd = cursorTime + durSec;
      cursorTime = tEnd;

      if (chunkText.length > 0) {
        tokens.push({
          text: chunkText,
          start: tStart,
          end: tEnd,
        });
      }
    }

    // Group tokens into words/phrases separated by spaces
    const words = [];
    let currentWord = null;

    for (const tok of tokens) {
      // Split if token starts with space
      const leadingSpace = /^\s+/.test(tok.text);
      const clean = tok.text.trim();

      if (leadingSpace && currentWord) {
        words.push(currentWord);
        currentWord = null;
      }

      if (!clean) continue;

      if (!currentWord) {
        currentWord = {
          text: clean,
          start: tok.start,
          end: tok.end,
          syllables: [{ text: clean, start: tok.start, end: tok.end }],
        };
      } else {
        currentWord.text += clean;
        currentWord.end = Math.max(currentWord.end, tok.end);
        currentWord.syllables.push({ text: clean, start: tok.start, end: tok.end });
      }
    }
    if (currentWord) words.push(currentWord);

    const fullText = words.map((w) => w.text).join(' ');
    dialogues.push({
      start: lineStart,
      end: lineEnd,
      text: fullText,
      words,
    });
  }

  return dialogues;
}
