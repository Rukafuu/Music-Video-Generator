import { StageScene } from './stageScene.js';
import { CameraRig } from './cameraRig.js';
import { VRMController } from './vrmController.js';
import { drawIntroOverlay } from './introOverlay.js';

const DT = 1 / 60;

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Falha ao carregar ${url}: ${res.status}`);
  return res.json();
}

async function fetchOptionalJson(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

function toWebUrl(relPath) {
  return '/' + String(relPath).replace(/^\/+/, '');
}

let state = null;

async function init(options = {}) {
  const width = options.width ?? 1920;
  const height = options.height ?? 1080;
  const project = options.project || (await fetchOptionalJson('/__project.json')) || {};
  const outputs = project.outputs || {};
  const stage3d = project.stage3d || {};

  const [timeline, lipsync, audioEnergy] = await Promise.all([
    fetchJson(toWebUrl(outputs.timeline || 'config/timeline.json')),
    fetchJson(toWebUrl(outputs.lipsync || 'build/lipsync.json')),
    fetchJson(toWebUrl(outputs.audioEnergy || 'build/audio_energy.json')),
  ]);

  document.documentElement.style.width = `${width}px`;
  document.documentElement.style.height = `${height}px`;
  document.body.style.width = `${width}px`;
  document.body.style.height = `${height}px`;

  const stageCanvas = document.getElementById('stage');
  const overlayCanvas = document.getElementById('overlay');
  for (const c of [stageCanvas, overlayCanvas]) {
    c.width = width;
    c.height = height;
    c.style.width = `${width}px`;
    c.style.height = `${height}px`;
  }
  const overlayCtx = overlayCanvas.getContext('2d');

  const stage = new StageScene(stageCanvas, audioEnergy, width, height, project);
  const cameraRig = new CameraRig(stage.camera, timeline, width / height);
  const vrmCtrl = new VRMController(stage.scene, lipsync, timeline.bpm, {
    invertRootZ: Boolean(options.invertRootZ ?? stage3d.invertRootZ ?? false),
    microphoneModel: stage3d.microphoneModel || 'assets/microphone_3d.glb',
    microphoneEnabled: stage3d.microphoneEnabled !== false,
    palette: project.palette || {},
  });

  await Promise.all([
    stage.loadEnvironment(),
    vrmCtrl.load(
      toWebUrl(stage3d.vrm || 'assets/murasami.vrm'),
      toWebUrl(outputs.choreographyVrma || 'build/dance.vrma')
    ),
  ]);

  const introSec = timeline.sections?.find((s) => s.id === 'intro_credits');
  const introEnd = introSec ? introSec.end : 6.0952;
  const chimePeak = timeline.intro_chime_peak ?? 5.5155;

  state = {
    timeline,
    stage,
    cameraRig,
    vrmCtrl,
    overlayCtx,
    introEnd,
    chimePeak,
    project,
  };

  return {
    duration: timeline.duration,
    fps: project.fps || 60,
    totalFrames: Math.ceil(timeline.duration * (project.fps || 60)),
    hasVrma: vrmCtrl.hasVrma,
  };
}

function renderFrame(frameIndex) {
  if (!state) throw new Error('Renderer não inicializado');
  const t = frameIndex * DT;
  const camState = state.cameraRig.update(t);
  state.vrmCtrl.update(frameIndex, t, DT);
  state.stage.update(frameIndex, t, camState);
  state.stage.render();
  drawIntroOverlay(state.overlayCtx, t, state.introEnd, state.chimePeak, state.project);
}

window.__AMV_RENDERER__ = {
  init,
  renderFrame,
};
