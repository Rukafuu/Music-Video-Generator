import * as THREE from 'three';

/**
 * Controlador determinístico de câmera por seção lendo config/timeline.json.
 */
export class CameraRig {
  constructor(camera, timeline, aspect = 16 / 9) {
    this.camera = camera;
    this.timeline = timeline;
    this.isVertical = aspect < 1.0;
    this.sections = timeline.sections || [];
    this.beatTimes = timeline.beat_times || [];
    this._pos = new THREE.Vector3(0, 1.35, 2.8);
    this._target = new THREE.Vector3(0, 1.18, 0);
  }

  getSectionInfo(t) {
    for (let i = 0; i < this.sections.length; i++) {
      const s = this.sections[i];
      if (t >= s.start && (t < s.end || i === this.sections.length - 1)) {
        const dur = Math.max(0.001, s.end - s.start);
        return {
          section: s,
          localT: t - s.start,
          progress: Math.max(0, Math.min(1, (t - s.start) / dur)),
        };
      }
    }
    const last = this.sections[this.sections.length - 1];
    return { section: last, localT: 0, progress: 1 };
  }

  getBeatState(t) {
    if (!this.beatTimes.length) {
      return { index: 0, phase: 0, pulse: 0 };
    }
    let idx = 0;
    // Busca binária para o beat atual
    let lo = 0;
    let hi = this.beatTimes.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (this.beatTimes[mid] <= t) {
        idx = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    const b0 = this.beatTimes[idx];
    const b1 = idx + 1 < this.beatTimes.length ? this.beatTimes[idx + 1] : b0 + 0.5688;
    const phase = Math.max(0, Math.min(1, (t - b0) / Math.max(0.1, b1 - b0)));
    const pulse = Math.pow(1 - phase, 2.2);
    return { index: idx, phase, pulse };
  }

  update(t) {
    const { section, localT, progress } = this.getSectionInfo(t);
    const beat = this.getBeatState(t);
    const id = section.id;

    let x = 0;
    let y = 1.35;
    let z = 2.6;
    let tx = 0;
    let ty = 1.18;
    let tz = 0;
    let fov = 36;

    if (id === 'intro_credits') {
      x = 0;
      y = 1.35;
      z = 2.85;
      ty = 1.15;
    } else if (id === 'verse_1') {
      // Close-ups e giro suave
      const angle = Math.sin(localT * 0.28) * 0.55;
      const dist = 1.55 + Math.sin(localT * 0.45) * 0.18;
      x = Math.sin(angle) * dist;
      z = Math.cos(angle) * dist;
      y = 1.38 + Math.sin(localT * 0.6) * 0.06;
      ty = 1.30;
      fov = 33;
    } else if (id === 'pre_chorus_1') {
      // Pull-back revelando palco e barras
      const dist = 1.65 + progress * 1.45;
      const angle = (1 - progress) * 0.35;
      x = Math.sin(angle) * dist;
      z = Math.cos(angle) * dist;
      y = 1.32 + progress * 0.18;
      ty = 1.15 - progress * 0.08;
      fov = 35 + progress * 4;
    } else if (id === 'chorus_1' || id === 'dance_break' || id === 'chorus_2') {
      // Cortes dinâmicos no beat (a cada 4 beats)
      const cutSlot = Math.floor(beat.index / 4) % 4;
      const kick = beat.pulse * 0.12;
      if (cutSlot === 0) {
        // Hero frontal baixo
        x = Math.sin(localT * 0.8) * 0.25;
        y = 1.08;
        z = 2.75 - kick;
        ty = 1.06;
        fov = 38;
      } else if (cutSlot === 1) {
        // 3/4 esquerda
        x = -1.65;
        y = 1.32;
        z = 1.85 - kick;
        ty = 1.15;
        fov = 36;
      } else if (cutSlot === 2) {
        // 3/4 direita
        x = 1.65;
        y = 1.38;
        z = 1.80 - kick;
        ty = 1.16;
        fov = 36;
      } else {
        // Plano aberto de palco
        x = Math.sin(localT * 0.6) * 0.45;
        y = 1.62;
        z = 3.35 - kick * 1.4;
        ty = 1.05;
        fov = 40;
      }
    } else if (id === 'verse_2' || id === 'pre_chorus_2') {
      // Planos próximos de estúdio
      const slot = Math.floor(localT / 6.0) % 2;
      const drift = Math.sin(localT * 0.5) * 0.16;
      x = (slot === 0 ? -0.45 : 0.45) + drift;
      y = 1.36 + Math.cos(localT * 0.4) * 0.04;
      z = id === 'pre_chorus_2' ? 1.85 + progress * 0.5 : 1.48;
      ty = 1.28;
      fov = 32;
    } else if (id === 'bridge') {
      // Câmera lenta flutuante
      const angle = -0.45 + progress * 0.9;
      const dist = 2.35 + Math.sin(progress * Math.PI) * 0.35;
      x = Math.sin(angle) * dist;
      z = Math.cos(angle) * dist;
      y = 1.40 + Math.sin(localT * 0.35) * 0.14;
      ty = 1.20;
      fov = 34;
    } else if (id === 'final_chorus') {
      // Variação cinematográfica de ângulos a cada take (4 compassos ≈ 9.102s) sobre a ilha
      const takeDur = 9.102;
      const takeIdx = Math.floor(localT / takeDur);
      const sub = Math.max(0, Math.min(1, (localT % takeDur) / takeDur));
      const kick = beat.pulse * 0.10;

      if (this.isVertical) {
        if (localT < 13.0) {
          // Take 1 (176.0s - 185.1s): Portrait 9:16 com Murasami inteira e Via Láctea acima
          x = -0.55 + sub * 1.10;
          y = 1.18;
          z = 3.25 - kick;
          ty = 1.00;
          fov = 50;
        } else if (localT < 31.0) {
          // Take 2 (194.2s - 203.3s): Arco 3/4 direito em 9:16
          x = 1.75 - sub * 0.65;
          y = 1.52 + sub * 0.12;
          z = 2.65 - kick;
          ty = 1.00;
          fov = 49;
        } else {
          // Take 3 (212.4s - 221.5s): Grua ampla 9:16 na ilha sob o céu estrelado
          x = -1.15 * (1 - sub);
          y = 1.32 + sub * 0.72;
          z = 3.15 + sub * 1.15 - beat.pulse * 0.12;
          ty = 0.98;
          fov = 52 + sub * 2;
        }
      } else if (localT < 13.0) {
        // Take 1 (176.0s - 185.1s): Hero dinâmico baixo varrendo da esquerda para direita
        x = -0.8 + sub * 1.6;
        y = 1.12;
        z = 2.85 - kick;
        ty = 1.04;
        fov = 38;
      } else if (localT < 31.0) {
        // Take 2 (194.2s - 203.3s): Arco 3/4 direito mostrando palmeiras e Via Láctea
        x = 1.95 - sub * 0.7;
        y = 1.55 + sub * 0.15;
        z = 2.05 - kick;
        ty = 1.15;
        fov = 35;
      } else {
        // Take 3 (212.4s - 221.5s): Subida ampla de grua revelando a ilha sob a Via Láctea
        x = -1.35 * (1 - sub);
        y = 1.30 + sub * 0.85;
        z = 2.65 + sub * 1.45 - beat.pulse * 0.12;
        ty = 1.10;
        fov = 39 + sub * 3;
      }
      void takeIdx;
    } else {
      // outro: afastamento lento
      x = Math.sin(localT * 0.2) * 0.35;
      y = 1.45 + progress * 0.55;
      z = 2.95 + progress * 2.15;
      ty = 1.10;
      fov = 37;
    }

    this._pos.set(x, y, z);
    this._target.set(tx, ty, tz);
    this.camera.position.copy(this._pos);
    this.camera.lookAt(this._target);
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }

    return { sectionId: id, progress, beat };
  }
}
