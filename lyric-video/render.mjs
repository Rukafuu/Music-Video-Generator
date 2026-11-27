#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    const fallback = path.join(ROOT_DIR, 'renderer', 'node_modules', 'playwright', 'index.mjs');
    return await import(pathToFileURL(fallback).href);
  }
}

function parseArgs(argv) {
  const args = {
    preview: false,
    full: false,
    start: 0,
    duration: 10,
    out: null,
    width: 1920,
    height: 1080,
    project: 'project.json',
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--preview') args.preview = true;
    else if (a === '--full') args.full = true;
    else if (a === '--start') args.start = parseFloat(argv[++i]);
    else if (a === '--duration') args.duration = parseFloat(argv[++i]);
    else if (a === '--out') args.out = argv[++i];
    else if (a === '--width') args.width = parseInt(argv[++i], 10);
    else if (a === '--height') args.height = parseInt(argv[++i], 10);
    else if (a === '--project') args.project = argv[++i];
  }
  return args;
}

function loadProjectJson(projectArg) {
  const candidate = path.isAbsolute(projectArg) ? projectArg : path.resolve(ROOT_DIR, projectArg);
  if (!fs.existsSync(candidate)) {
    throw new Error(`Projeto não encontrado: ${candidate}`);
  }
  return {
    project: JSON.parse(fs.readFileSync(candidate, 'utf-8')),
    projectDir: path.dirname(candidate),
  };
}

function resolveProjectFile(projectDir, relOrAbs) {
  const p = path.resolve(projectDir, relOrAbs);
  return fs.existsSync(p) ? p : path.resolve(ROOT_DIR, relOrAbs);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.ass': 'text/plain; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
};

function writePipe(stream, buffer) {
  if (stream.write(buffer)) return Promise.resolve();
  return new Promise((resolve) => stream.once('drain', resolve));
}

function startStaticServer(onFrameBuffer, project) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);

      if (urlPath === '/__project.json') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(project));
        return;
      }

      if (req.method === 'POST' && urlPath === '/__frame') {
        const chunks = [];
        req.on('data', (chunk) => chunks.push(chunk));
        req.on('end', async () => {
          try {
            const buf = Buffer.concat(chunks);
            await onFrameBuffer(buf);
            res.writeHead(200);
            res.end('ok');
          } catch (err) {
            res.writeHead(500);
            res.end(String(err));
          }
        });
        return;
      }

      const rel = urlPath === '/' ? 'lyric-video/index.html' : urlPath.replace(/^\/+/, '');
      let fullPath = path.resolve(ROOT_DIR, rel);
      if (!fs.existsSync(fullPath)) {
        const altPath = path.resolve(__dirname, rel);
        if (fs.existsSync(altPath)) fullPath = altPath;
      }
      if (!fullPath.startsWith(ROOT_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(fullPath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
    });
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.preview && !args.full) {
    console.error('Uso: node lyric-video/render.mjs --preview --start <segundos> --duration <segundos> | --full [--out <arquivo>] [--project <project.json>]');
    process.exit(1);
  }

  const { project, projectDir } = loadProjectJson(args.project);
  const outputs = project.outputs || {};
  const timelinePath = resolveProjectFile(projectDir, outputs.timeline || 'config/timeline.json');
  const timeline = JSON.parse(fs.readFileSync(timelinePath, 'utf-8'));
  const audioPath = resolveProjectFile(projectDir, project.audio?.full || 'assets/Zero to One.wav');
  const fps = project.fps || 60;

  let startFrame = 0;
  let totalFrames = Math.ceil(timeline.duration * fps);
  let startSec = 0;
  let durSec = timeline.duration;
  let outPath = args.out;

  if (args.preview) {
    startSec = Math.max(0, args.start);
    durSec = Math.max(0.1, args.duration);
    startFrame = Math.round(startSec * fps);
    totalFrames = Math.max(1, Math.round(durSec * fps));
    if (!outPath) {
      outPath = path.join(
        projectDir,
        'output',
        `preview_lyrics_${startSec.toFixed(2)}s_${durSec.toFixed(2)}s.mp4`
      );
    }
  } else {
    if (!outPath) {
      outPath = path.resolve(projectDir, outputs.lyricRaw || 'build/lyric_raw.mp4');
    }
  }

  outPath = path.resolve(ROOT_DIR, outPath);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const ffmpegArgs = [
    '-y',
    '-f', 'image2pipe',
    '-vcodec', 'mjpeg',
    '-framerate', '60',
    '-i', '-',
  ];

  if (args.preview) {
    ffmpegArgs.push('-ss', startSec.toFixed(4), '-t', durSec.toFixed(4));
  }
  ffmpegArgs.push(
    '-i', audioPath,
    '-map', '0:v:0',
    '-map', '1:a:0',
    '-c:v', 'libx264',
    '-crf', '16',
    '-pix_fmt', 'yuv420p',
    '-preset', 'medium',
    '-c:a', 'aac',
    '-b:a', '320k',
    '-shortest',
    outPath
  );

  const ff = spawn('ffmpeg', ffmpegArgs, { stdio: ['pipe', 'inherit', 'inherit'] });
  const ffDone = new Promise((resolve, reject) => {
    ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
  });

  const { chromium } = await loadPlaywright();
  const { server, port } = await startStaticServer(async () => {}, project);
  const baseUrl = `http://127.0.0.1:${port}/`;

  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });

  const page = await browser.newPage({ viewport: { width: args.width, height: args.height } });
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.error('[browser error]', msg.text());
  });
  page.on('pageerror', (err) => console.error('[pageerror]', err));

  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  const meta = await page.evaluate(
    (opts) => window.__LYRIC_RENDERER__.init(opts),
    { width: args.width, height: args.height, project }
  );
  console.log(
    `[lyric-video] Inicializado: ${meta.totalFrames} frames (${meta.duration}s), linhas=${meta.dialogueCount}, kicks=${meta.kicks}, claps=${meta.claps}, drops=${meta.drops}`
  );

  const t0 = Date.now();
  for (let i = 0; i < totalFrames; i++) {
    const frame = startFrame + i;
    await page.evaluate((f) => window.__LYRIC_RENDERER__.renderFrame(f), frame);
    const buf = await page.screenshot({ type: 'jpeg', quality: 98 });
    await writePipe(ff.stdin, buf);

    if ((i + 1) % 60 === 0 || i + 1 === totalFrames) {
      const elapsed = (Date.now() - t0) / 1000;
      const fpsRate = (i + 1) / Math.max(0.01, elapsed);
      console.log(
        `[render] ${i + 1}/${totalFrames} frames (${(((i + 1) / totalFrames) * 100).toFixed(1)}%) - ${fpsRate.toFixed(2)} fps`
      );
    }
  }

  ff.stdin.end();
  await ffDone;
  await browser.close();
  server.close();
  console.log(`[ok] Exportado: ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
