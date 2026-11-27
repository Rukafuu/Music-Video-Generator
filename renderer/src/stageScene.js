import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeSymbolTexture(symbol, color, glow) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = glow;
  ctx.shadowBlur = 18;
  ctx.fillStyle = color;
  ctx.font = 'bold 76px "Segoe UI", "Noto Sans JP", sans-serif';
  ctx.fillText(symbol, 64, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function toWebUrl(relPath) {
  return '/' + String(relPath).replace(/^\/+/, '');
}

export class StageScene {
  constructor(canvas, audioEnergy, width = 1920, height = 1080, project = {}) {
    this.canvas = canvas;
    this.audioEnergy = audioEnergy;
    this.project = project || {};
    const pal = this.project.palette || {};
    this.colors = {
      stageBg: pal.stageBg || '#0D071E',
      stageBridgeBg: pal.stageBridgeBg || '#090518',
      primary: pal.primary || '#A855F7',
      accent: pal.accent || '#FF4FA3',
      secondary: pal.secondary || '#00E5FF',
      lavender: pal.lavender || '#C084FC',
    };

    this.scene = new THREE.Scene();
    this.bgColor = new THREE.Color(this.colors.stageBg);
    this.scene.background = this.bgColor;
    this.scene.fog = new THREE.FogExp2(this.colors.stageBg, 0.008);

    this.camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 260);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.setSize(width, height, false);
    this.renderer.setPixelRatio(1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;

    // Post-processing com Bloom controlado (threshold > 1.0 preserva o rosto da Murasami)
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.30, 0.40, 1.05);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.skybox = null;
    this.island = null;
    this.islandMixer = null;

    this._setupLights();
    this._setupStageRings();
    this._setupAudioBars();
    this._setupParticles();
  }

  _setupLights() {
    // Atmosfera roxa noturna da Murasami
    this.hemiLight = new THREE.HemisphereLight('#EDE0FF', '#1B0F38', 0.62);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight('#FFF4FA', 0.85);
    this.keyLight.position.set(1.8, 3.2, 3.5);
    this.scene.add(this.keyLight);

    // Rim lights roxo Murasami e rosa neon + preenchimento ciano suave
    this.purpleRim = new THREE.DirectionalLight(this.colors.primary, 1.15);
    this.purpleRim.position.set(-2.8, 2.2, -2.5);
    this.scene.add(this.purpleRim);

    this.pinkRim = new THREE.DirectionalLight(this.colors.accent, 0.95);
    this.pinkRim.position.set(2.8, 2.0, -2.5);
    this.scene.add(this.pinkRim);

    this.cyanFill = new THREE.DirectionalLight(this.colors.secondary, 0.35);
    this.cyanFill.position.set(0.0, 1.5, -3.5);
    this.scene.add(this.cyanFill);
  }

  _setupStageRings() {
    // Anéis holográficos sutis sobre a areia da ilha ao redor da Murasami
    const ringPurple = new THREE.Mesh(
      new THREE.RingGeometry(1.55, 1.60, 96),
      new THREE.MeshBasicMaterial({
        color: this.colors.primary,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      })
    );
    ringPurple.rotation.x = -Math.PI / 2;
    ringPurple.position.y = 0.04;
    this.scene.add(ringPurple);

    const ringPink = new THREE.Mesh(
      new THREE.RingGeometry(2.30, 2.34, 96),
      new THREE.MeshBasicMaterial({
        color: this.colors.accent,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
      })
    );
    ringPink.rotation.x = -Math.PI / 2;
    ringPink.position.y = 0.04;
    this.scene.add(ringPink);

    this.ringPurple = ringPurple;
    this.ringPink = ringPink;
  }

  async loadEnvironment() {
    const loader = new GLTFLoader();
    const s3d = this.project.stage3d || {};
    const stageRel = s3d.stageModel === undefined ? 'assets/tropical_island.glb' : s3d.stageModel;
    const skyRel = s3d.skyboxModel === undefined ? 'assets/milky_way_skybox_hdri_panorama.glb' : s3d.skyboxModel;

    const [islandGltf, skyGltf] = await Promise.all([
      stageRel ? loader.loadAsync(toWebUrl(stageRel)) : Promise.resolve(null),
      skyRel ? loader.loadAsync(toWebUrl(skyRel)) : Promise.resolve(null),
    ]);

    // 1. Skybox
    if (skyGltf) {
      const sky = skyGltf.scene;
      sky.scale.setScalar(s3d.skyboxScale ?? 90);
      sky.traverse((obj) => {
        obj.frustumCulled = false;
        if (obj.isMesh && obj.material) {
          obj.renderOrder = -10;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            m.fog = false;
            m.depthWrite = false;
            if (m.emissive) {
              m.emissive.set('#D8C8FF');
              m.emissiveIntensity = 0.88;
            }
          }
        }
      });
      this.skybox = sky;
      this.scene.add(sky);
    }

    // 2. Cenário / Palco 3D
    if (islandGltf) {
      const island = islandGltf.scene;
      const pos = Array.isArray(s3d.stagePosition) ? s3d.stagePosition : [0, -0.1, 0];
      island.position.set(pos[0] ?? 0, pos[1] ?? -0.1, pos[2] ?? 0);
      island.rotation.y = s3d.stageRotationY ?? Math.PI;
      island.traverse((obj) => {
        obj.frustumCulled = false;
        const objName = obj.name || '';
        if (objName.includes('Skybox')) {
          obj.visible = false;
          return;
        }
        if (obj.isMesh && obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            const matName = m?.name || '';
            if (matName.includes('Skybox')) {
              obj.visible = false;
              continue;
            }
            if (matName.includes('Material.001')) {
              m.color.multiply(new THREE.Color('#5F558E'));
            } else {
              m.color.multiply(new THREE.Color('#8F82B8'));
            }
          }
        }
      });
      this.island = island;
      this.scene.add(island);

      if (islandGltf.animations && islandGltf.animations.length > 0) {
        this.islandMixer = new THREE.AnimationMixer(island);
        const act = this.islandMixer.clipAction(islandGltf.animations[0]);
        act.timeScale = 0.35;
        act.play();
      }
    }
  }

  _setupAudioBars() {
    this.bars = [];
    const totalBars = 32; // 16 bandas espelhadas
    const radius = 3.8;
    const barGeo = new THREE.BoxGeometry(0.10, 1.0, 0.10);
    barGeo.translate(0, 0.5, 0);

    for (let i = 0; i < totalBars; i++) {
      const frac = i / (totalBars - 1);
      const angle = Math.PI * 0.18 + frac * Math.PI * 0.64; // arco atrás da Murasami
      const colorHex = i % 2 === 0 ? this.colors.primary : this.colors.accent;
      const mat = new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: 1.05,
        roughness: 0.25,
        metalness: 0.4,
        transparent: true,
        opacity: 0.65,
      });
      const mesh = new THREE.Mesh(barGeo, mat);
      mesh.position.set(Math.cos(angle) * radius, 0.02, -Math.sin(angle) * radius);
      mesh.rotation.y = -angle + Math.PI / 2;
      this.scene.add(mesh);
      this.bars.push({
        mesh,
        bandIdx: i < 16 ? 15 - i : i - 16,
      });
    }
  }

  _setupParticles() {
    const rand = seededRandom(20261126);
    const symbols = this.project.stage3d?.particleSymbols || ['0', '1', '♥'];
    const sym0 = symbols[0] || '0';
    const sym1 = symbols[1] || '1';
    const symHeart = symbols[2] || '♥';
    const tex0 = makeSymbolTexture(sym0, this.colors.lavender, this.colors.primary);
    const tex1 = makeSymbolTexture(sym1, this.colors.secondary, this.colors.primary);
    const texHeart = makeSymbolTexture(symHeart, this.colors.accent, this.colors.accent);

    this.digitParticles = [];
    this.heartParticles = [];

    for (let i = 0; i < 65; i++) {
      const mat = new THREE.SpriteMaterial({
        map: i % 2 === 0 ? tex0 : tex1,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      const scale = 0.09 + rand() * 0.10;
      sprite.scale.set(scale, scale, 1);
      this.scene.add(sprite);
      this.digitParticles.push({
        sprite,
        x0: (rand() - 0.5) * 9.0,
        y0: rand() * 5.0,
        z0: -4.5 + rand() * 6.5,
        speed: 0.25 + rand() * 0.45,
        phase: rand() * Math.PI * 2,
      });
    }

    for (let i = 0; i < 36; i++) {
      const mat = new THREE.SpriteMaterial({
        map: texHeart,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      const scale = 0.12 + rand() * 0.12;
      sprite.scale.set(scale, scale, 1);
      this.scene.add(sprite);
      this.heartParticles.push({
        sprite,
        x0: (rand() - 0.5) * 7.5,
        y0: rand() * 4.5,
        z0: -3.5 + rand() * 5.0,
        speed: 0.45 + rand() * 0.55,
        phase: rand() * Math.PI * 2,
      });
    }
  }

  update(frameIndex, t, camState) {
    const { sectionId, beat } = camState;
    const isBridge = sectionId === 'bridge';
    const isChorus =
      sectionId === 'chorus_1' || sectionId === 'chorus_2' || sectionId === 'final_chorus';

    const targetBg = isBridge
      ? new THREE.Color(this.colors.stageBridgeBg)
      : new THREE.Color(this.colors.stageBg);
    this.bgColor.lerp(targetBg, 0.15);
    this.scene.fog.color.copy(this.bgColor);

    if (this.skybox) {
      this.skybox.rotation.y = t * 0.008;
    }
    if (this.islandMixer) {
      this.islandMixer.setTime(t);
    }

    this.hemiLight.intensity = isBridge ? 0.48 : 0.62;
    this.keyLight.intensity = isBridge ? 0.62 : 0.85;
    this.purpleRim.intensity = (isBridge ? 0.85 : 1.15) + (isChorus ? beat.pulse * 0.35 : 0);
    this.pinkRim.intensity = (isBridge ? 0.45 : 0.95) + (isChorus ? beat.pulse * 0.40 : 0);
    this.bloomPass.strength = isBridge ? 0.24 : isChorus ? 0.32 + beat.pulse * 0.08 : 0.28;

    // Anéis sutis pulsando no beat
    if (this.ringPurple && this.ringPink) {
      const s = 1 + beat.pulse * 0.02;
      this.ringPurple.scale.set(s, s, 1);
      this.ringPink.scale.set(1 + beat.pulse * 0.015, 1 + beat.pulse * 0.015, 1);
    }

    // Barras de áudio reativas
    const bands =
      this.audioEnergy?.bands?.[Math.min(frameIndex, (this.audioEnergy?.frame_count || 1) - 1)] ||
      new Array(16).fill(0.1);
    for (const bar of this.bars) {
      const energy = bands[bar.bandIdx] ?? 0.1;
      const h = 0.12 + energy * 1.95;
      bar.mesh.scale.y = h;
      bar.mesh.material.emissiveIntensity = 1.1 + energy * 1.6;
    }

    // Partículas 0 e 1 determinísticas em função de t
    const speedMult = isBridge ? 0.45 : 1.0;
    for (const p of this.digitParticles) {
      const y = (p.y0 + t * p.speed * speedMult) % 5.0;
      const x = p.x0 + Math.sin(t * 0.9 + p.phase) * 0.25;
      p.sprite.position.set(x, y, p.z0);
      p.sprite.material.opacity = isBridge ? 0.42 : 0.70;
    }

    // Corações / likes nos refrões
    const heartOpacity = isChorus ? 0.80 : 0.0;
    for (const h of this.heartParticles) {
      const y = (h.y0 + t * h.speed) % 4.6;
      const x = h.x0 + Math.cos(t * 1.1 + h.phase) * 0.28;
      h.sprite.position.set(x, y, h.z0);
      h.sprite.material.opacity = heartOpacity;
    }
  }

  render() {
    this.composer.render();
  }
}
