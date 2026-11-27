import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { VRMAnimationLoaderPlugin, createVRMAnimationClip } from '@pixiv/three-vrm-animation';

const VOWELS = ['aa', 'ih', 'ou', 'ee', 'oh'];

export class VRMController {
  constructor(scene, lipsync, bpm = 105.47, options = {}) {
    this.scene = scene;
    this.lipsync = lipsync;
    this.bpm = bpm;
    this.invertRootZ = Boolean(options.invertRootZ ?? false);
    this.microphoneModel = options.microphoneModel || 'assets/microphone_3d.glb';
    this.microphoneEnabled = options.microphoneEnabled !== false;
    this.vrm = null;
    this.mixer = null;
    this.hasVrma = false;
  }

  async load(vrmUrl = '/assets/murasami.vrm', vrmaUrl = '/build/dance.vrma') {
    const loader = new GLTFLoader();
    loader.register((parser) => new VRMLoaderPlugin(parser));
    loader.register((parser) => new VRMAnimationLoaderPlugin(parser));

    const micUrl = '/' + String(this.microphoneModel).replace(/^\/+/, '');
    const [gltf, micGltf] = await Promise.all([
      loader.loadAsync(vrmUrl),
      this.microphoneEnabled && this.microphoneModel ? loader.loadAsync(micUrl) : Promise.resolve(null),
    ]);
    const vrm = gltf.userData.vrm;
    if (!vrm) {
      throw new Error('Falha ao carregar VRM de ' + vrmUrl);
    }

    VRMUtils.rotateVRM0(vrm);
    if (this.invertRootZ) {
      vrm.scene.rotation.y += Math.PI;
    }

    vrm.scene.traverse((obj) => {
      obj.frustumCulled = false;
      if (obj.isMesh && obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          const mname = mat?.name || '';
          if (mname.includes('EyeIris')) {
            obj.renderOrder = 1;
            mat.depthWrite = false;
          } else if (mname.includes('EyeHighlight')) {
            obj.renderOrder = 2;
            mat.depthWrite = false;
          } else if (
            mname.includes('FaceEyeline') ||
            mname.includes('FaceEyelash') ||
            mname.includes('FaceBrow')
          ) {
            obj.renderOrder = 3;
            mat.depthWrite = false;
          }
        }
      }
    });

    this.vrm = vrm;
    this.scene.add(vrm.scene);

    // Anexar microfone 3D PBR na palma da mão direita da Murasami
    const rightHand = vrm.humanoid?.getRawBoneNode('rightHand');
    const rightMiddle = vrm.humanoid?.getRawBoneNode('rightMiddleProximal');
    if (rightHand && micGltf?.scene) {
      const micRoot = micGltf.scene;
      micRoot.traverse((obj) => {
        obj.frustumCulled = false;
        if (obj.isMesh && obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const mat of mats) {
            // Sem envMap HDR, suaviza metalness/roughness e adiciona leve emissivo roxo para destacar o globo metálico
            if (typeof mat.metalness === 'number') {
              mat.metalness = Math.min(mat.metalness, 0.72);
            }
            if (typeof mat.roughness === 'number') {
              mat.roughness = Math.max(mat.roughness, 0.28);
            }
            if (mat.emissive) {
              mat.emissive.set('#1C1230');
              mat.emissiveIntensity = 0.28;
            }
          }
        }
      });

      // Posiciona no centro da palma normalizada (eixo +X dedos, -Y palma, -Z polegar)
      if (rightMiddle) {
        const palmCenter = rightMiddle.position.clone().multiplyScalar(0.55);
        micRoot.position.copy(palmCenter).add(new THREE.Vector3(0.0, -0.024, -0.01));
      } else {
        micRoot.position.set(0.04, -0.024, -0.01);
      }
      micRoot.scale.setScalar(0.90);
      micRoot.rotation.set(-Math.PI * 0.45, 0.0, 0.15);
      rightHand.add(micRoot);
    }

    // Tentar carregar build/dance.vrma se existir
    try {
      const headResp = await fetch(vrmaUrl, { method: 'HEAD' });
      if (headResp.ok) {
        const animGltf = await loader.loadAsync(vrmaUrl);
        const vrmAnimations = animGltf.userData.vrmAnimations;
        if (vrmAnimations && vrmAnimations.length > 0) {
          const clip = createVRMAnimationClip(vrmAnimations[0], vrm);
          this.mixer = new THREE.AnimationMixer(vrm.scene);
          const action = this.mixer.clipAction(clip);
          action.play();
          this.hasVrma = true;
          console.log('[vrm] Animação carregada:', vrmaUrl);
        }
      }
    } catch (err) {
      console.log('[vrm] dance.vrma indisponível, usando fallback procedural:', err?.message || err);
    }

    if (!this.hasVrma) {
      this._applyProceduralPose(0);
    }

    this.vrm.springBoneManager?.reset();
    // Aquecimento: 60 ticks de vrm.update(1/60) na pose inicial para estabilizar cabelo e orelhas
    for (let i = 0; i < 60; i++) {
      this.vrm.update(1 / 60);
    }
  }

  _applyProceduralPose(t) {
    if (!this.vrm?.humanoid) return;
    const h = this.vrm.humanoid;
    const beatFreq = (this.bpm / 60) * Math.PI; // meio-beat suave

    // Abaixar braços da T-pose para pose natural relaxada
    const lUpper = h.getNormalizedBoneNode('leftUpperArm');
    const rUpper = h.getNormalizedBoneNode('rightUpperArm');
    const lLower = h.getNormalizedBoneNode('leftLowerArm');
    const rLower = h.getNormalizedBoneNode('rightLowerArm');
    if (lUpper) lUpper.rotation.z = 1.18 + Math.sin(t * beatFreq) * 0.03;
    if (rUpper) rUpper.rotation.z = -1.18 - Math.sin(t * beatFreq) * 0.03;
    if (lLower) lLower.rotation.y = 0.22;
    if (rLower) rLower.rotation.y = -0.22;

    // Respiração e balanço suave no tronco e cabeça
    const hips = h.getNormalizedBoneNode('hips');
    const spine = h.getNormalizedBoneNode('spine');
    const chest = h.getNormalizedBoneNode('chest');
    const head = h.getNormalizedBoneNode('head');

    if (hips) {
      hips.rotation.y = Math.sin(t * beatFreq * 0.5) * 0.05;
      hips.rotation.z = Math.sin(t * beatFreq * 0.5) * 0.025;
    }
    if (spine) {
      spine.rotation.x = Math.sin(t * 1.6) * 0.018;
      spine.rotation.y = Math.sin(t * beatFreq * 0.5 + 0.4) * 0.035;
    }
    if (chest) {
      chest.rotation.x = Math.sin(t * 1.6 + 0.5) * 0.02;
    }
    if (head) {
      head.rotation.z = Math.sin(t * beatFreq * 0.5 + 0.8) * 0.045;
      head.rotation.x = Math.sin(t * beatFreq) * 0.025 - 0.02;
    }
  }

  _updateExpressions(frameIndex, t) {
    const em = this.vrm?.expressionManager;
    if (!em) return;

    const frames = this.lipsync?.frames;
    if (frames && frames.length > 0) {
      const f = frames[Math.min(frameIndex, frames.length - 1)];
      for (const v of VOWELS) {
        em.setValue(v, f[v] ?? 0);
      }
    }

    // Piscada automática suave a cada 3.2s
    const cycle = t % 3.2;
    let blink = 0;
    if (cycle >= 2.95 && cycle <= 3.13) {
      const p = (cycle - 2.95) / 0.18;
      blink = Math.sin(p * Math.PI);
    }
    em.setValue('blink', blink);
  }

  _applyMicGrip() {
    const h = this.vrm?.humanoid;
    if (!h) return;
    const fingerCurl = [
      'rightIndexProximal',
      'rightIndexIntermediate',
      'rightMiddleProximal',
      'rightMiddleIntermediate',
      'rightRingProximal',
      'rightRingIntermediate',
      'rightLittleProximal',
      'rightLittleIntermediate',
    ];
    for (const bname of fingerCurl) {
      const node = h.getNormalizedBoneNode(bname);
      if (node) node.rotation.z = -0.95;
    }
    const thumbProx = h.getNormalizedBoneNode('rightThumbProximal');
    const thumbInter = h.getNormalizedBoneNode('rightThumbIntermediate');
    if (thumbProx) {
      thumbProx.rotation.y = 0.45;
      thumbProx.rotation.z = 0.35;
    }
    if (thumbInter) {
      thumbInter.rotation.y = 0.45;
    }
  }

  update(frameIndex, t, dt = 1 / 60) {
    if (!this.vrm) return;

    if (this.hasVrma && this.mixer) {
      this.mixer.setTime(t);
    } else {
      this._applyProceduralPose(t);
    }

    if (this.microphoneEnabled) {
      this._applyMicGrip();
    }
    this._updateExpressions(frameIndex, t);
    this.vrm.update(dt);
  }
}
