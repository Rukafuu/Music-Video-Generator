#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const args = {
    preview: false,
    full: false,
    start: 0,
    duration: 10,
    out: null,
    invertRootZ: false,
    width: 1920,
    height: 1080,
    project: 'project.json',
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--preview') args.preview = true;
    else if (a === '--full') args.full = true;
    else if (a === '--invert-root-z') args.invertRootZ = true;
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

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.vrm': 'application/octet-stream',
  '.vrma': 'application/octet-stream',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.wav': 'audio/wav',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.css': 'text/css; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

function startStaticServer(project) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      if (urlPath === '/__project.json') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(project));
        return;
      }
      const rel = urlPath === '/' ? 'renderer/index.html' : urlPath.replace(/^\/+/, '');
      const fullPath = path.resolve(ROOT_DIR, rel);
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

function writePipe(stream, buffer) {
  if (stream.write(buffer)) return Promise.resolve();
  return new Promise((resolve) => stream.once('drain', resolve));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.preview && !args.full) {
    console.error('Uso: node render.mjs --preview --start <s> --duration <s> | --full [--out <arquivo>] [--project <project.json>] [--invert-root-z]');
    process.exit(1);
  }

  // Garantir bundle atualizado
  console.log('[build] Empacotando renderer/src/main.js via esbuild...');
  execSync('npm run build', { cwd: __dirname, stdio: 'inherit' });

  const { project, projectDir } = loadProjectJson(args.project);
  const outputs = project.outputs || {};
  const timelineRel = outputs.timeline || 'config/timeline.json';
  const timelinePath = fs.existsSync(path.resolve(projectDir, timelineRel))
    ? path.resolve(projectDir, timelineRel)
    : path.resolve(ROOT_DIR, timelineRel);

  const timeline = JSON.parse(fs.readFileSync(timelinePath, 'utf-8'));
  const fps = project.fps || 60;

  let startFrame = 0;
  let totalFrames = Math.ceil(timeline.duration * fps);
  let outPath = args.out;

  if (args.preview) {
    startFrame = Math.max(0, Math.round(args.start * fps));
    totalFrames = Math.max(1, Math.round(args.duration * fps));
    if (!outPath) {
      outPath = path.join(projectDir, 'build', `preview_${args.start.toFixed(2)}s_${args.duration.toFixed(2)}s.mp4`);
    }
  } else {
    if (!outPath) {
      outPath = path.resolve(projectDir, outputs.stageRaw || 'build/stage_raw.mp4');
    }
  }

  outPath = path.resolve(ROOT_DIR, outPath);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const { server, port } = await startStaticServer(project);
  const baseUrl = `http://127.0.0.1:${port}/`;

  const browser = await chromium.launch({
    headless: true,
    args: [
      '--use-gl=angle',
      '--use-angle=d3d11',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--no-sandbox',
    ],
  });

  const page = await browser.newPage({ viewport: { width: args.width, height: args.height } });
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.error('[browser error]', msg.text());
  });
  page.on('pageerror', (err) => console.error('[pageerror]', err));

  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  const meta = await page.evaluate((opts) => window.__AMV_RENDERER__.init(opts), {
    invertRootZ: args.invertRootZ || Boolean(project.stage3d?.invertRootZ),
    width: args.width,
    height: args.height,
    project,
  });
  console.log(`[renderer] Inicializado: ${meta.totalFrames} frames totais (${meta.duration}s), dance.vrma=${meta.hasVrma}`);

  const crf = args.full ? '16' : '18';
  const ffmpegArgs = [
    '-y',
    '-f', 'image2pipe',
    '-vcodec', 'mjpeg',
    '-framerate', '60',
    '-i', '-',
    '-c:v', 'libx264',
    '-pix_fmt', 'yuv420p',
    '-crf', crf,
    '-preset', 'medium',
    outPath,
  ];

  const ff = spawn('ffmpeg', ffmpegArgs, { stdio: ['pipe', 'inherit', 'inherit'] });
  const ffDone = new Promise((resolve, reject) => {
    ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
  });

  const t0 = Date.now();
  for (let i = 0; i < totalFrames; i++) {
    const frame = startFrame + i;
    await page.evaluate((f) => window.__AMV_RENDERER__.renderFrame(f), frame);
    const buf = await page.screenshot({ type: 'jpeg', quality: 98 });
    await writePipe(ff.stdin, buf);

    if ((i + 1) % 60 === 0 || i + 1 === totalFrames) {
      const elapsed = (Date.now() - t0) / 1000;
      const fpsRate = (i + 1) / Math.max(0.01, elapsed);
      console.log(`[render] ${i + 1}/${totalFrames} frames (${((i + 1) / totalFrames * 100).toFixed(1)}%) - ${fpsRate.toFixed(2)} fps`);
    }
  }

  ff.stdin.end();
  await ffDone;
  await browser.close();
  server.close();
  console.log(`[ok] Render concluído: ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
