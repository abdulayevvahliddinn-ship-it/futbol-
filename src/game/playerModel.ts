import * as THREE from 'three';
import { createJerseyTexture } from './textures';
import { PlayerBio, TeamKit, TeamSide } from './types';

export type PlayerAnimState =
  | 'idle'
  | 'run'
  | 'sprint'
  | 'kick'
  | 'tackle'
  | 'celebrate'
  | 'gk-ready'
  | 'gk-dive-left'
  | 'gk-dive-right';

export class PlayerRig {
  public readonly root = new THREE.Group();
  private readonly bodyPivot = new THREE.Group();
  private readonly torsoGroup = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly leftArmPivot = new THREE.Group();
  private readonly rightArmPivot = new THREE.Group();
  private readonly leftHipPivot = new THREE.Group();
  private readonly rightHipPivot = new THREE.Group();
  private readonly leftKneePivot = new THREE.Group();
  private readonly rightKneePivot = new THREE.Group();

  private selectionRing: THREE.Mesh;
  private powerArc: THREE.Mesh;
  private passTargetRing: THREE.Mesh;
  private jerseyTex: THREE.CanvasTexture;

  public animState: PlayerAnimState = 'idle';
  public animTimer = 0;
  private stridePhase = Math.random() * Math.PI * 2;

  constructor(
    public readonly bio: PlayerBio,
    public readonly side: TeamSide,
    kit: TeamKit,
    isSoftwareGl: boolean,
  ) {
    const isGK = bio.role === 'GK';
    this.jerseyTex = createJerseyTexture(kit, bio.number, isGK);

    const skinMat = new THREE.MeshStandardMaterial({
      color: bio.skinColor,
      roughness: 0.65,
      metalness: 0.02,
    });
    const hairMat = new THREE.MeshStandardMaterial({
      color: bio.hairColor,
      roughness: 0.85,
      metalness: 0.05,
    });
    const jerseyMat = new THREE.MeshStandardMaterial({
      map: this.jerseyTex,
      roughness: 0.72,
      metalness: 0.04,
    });
    const shortsMat = new THREE.MeshStandardMaterial({
      color: isGK ? kit.gkSecondary : kit.shorts,
      roughness: 0.75,
      metalness: 0.03,
    });
    const socksMat = new THREE.MeshStandardMaterial({
      color: isGK ? kit.gkPrimary : kit.socks,
      roughness: 0.75,
    });
    const bootMat = new THREE.MeshStandardMaterial({
      color: isGK ? '#111827' : side === 'home' ? '#f8fafc' : '#0f172a',
      roughness: 0.35,
      metalness: 0.25,
    });

    // Ground contact shadow disc (bottom-center pivot)
    const shadowGeo = new THREE.CircleGeometry(0.42, 16);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.015;
    this.root.add(contactShadow);

    // Active player tactical selection ring
    const ringGeo = new THREE.RingGeometry(0.55, 0.72, 28);
    const ringMat = new THREE.MeshBasicMaterial({
      color: side === 'home' ? 0x38bdf8 : 0xf43f5e,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.selectionRing = new THREE.Mesh(ringGeo, ringMat);
    this.selectionRing.rotation.x = -Math.PI / 2;
    this.selectionRing.position.y = 0.025;
    this.selectionRing.visible = false;
    this.root.add(this.selectionRing);

    // Shot charge arc around active player
    const arcGeo = new THREE.RingGeometry(0.78, 0.96, 24, 1, 0, Math.PI * 2);
    const arcMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    this.powerArc = new THREE.Mesh(arcGeo, arcMat);
    this.powerArc.rotation.x = -Math.PI / 2;
    this.powerArc.position.y = 0.03;
    this.powerArc.visible = false;
    this.root.add(this.powerArc);

    // Subtle pass-target indicator ring
    const passGeo = new THREE.RingGeometry(0.45, 0.54, 20);
    const passMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    });
    this.passTargetRing = new THREE.Mesh(passGeo, passMat);
    this.passTargetRing.rotation.x = -Math.PI / 2;
    this.passTargetRing.position.y = 0.024;
    this.passTargetRing.visible = false;
    this.root.add(this.passTargetRing);

    // Build articulated body hierarchy (height ~1.82m)
    this.root.add(this.bodyPivot);

    // Pelvis / Shorts block
    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.22, 0.24), shortsMat);
    pelvis.position.y = 0.92;
    pelvis.castShadow = !isSoftwareGl;
    this.bodyPivot.add(pelvis);

    // Torso
    this.torsoGroup.position.set(0, 1.02, 0);
    this.bodyPivot.add(this.torsoGroup);

    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.52, 0.25), jerseyMat);
    chest.position.y = 0.26;
    chest.castShadow = !isSoftwareGl;
    this.torsoGroup.add(chest);

    // Head & Hair
    this.headGroup.position.set(0, 0.56, 0);
    this.torsoGroup.add(this.headGroup);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.1, 8), skinMat);
    neck.position.y = 0.04;
    this.headGroup.add(neck);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 10), skinMat);
    head.position.y = 0.17;
    head.castShadow = !isSoftwareGl;
    this.headGroup.add(head);

    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(0.132, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
      hairMat,
    );
    hair.position.set(0, 0.185, -0.015);
    hair.rotation.x = -0.2;
    this.headGroup.add(hair);

    // Arms (sleeve + forearm + glove for GK)
    const buildArm = (isLeft: boolean, pivot: THREE.Group) => {
      const sign = isLeft ? -1 : 1;
      pivot.position.set(sign * 0.26, 0.48, 0);
      this.torsoGroup.add(pivot);

      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.055, 0.22, 8), jerseyMat);
      sleeve.position.y = -0.1;
      sleeve.castShadow = !isSoftwareGl;
      pivot.add(sleeve);

      const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.042, 0.28, 8), skinMat);
      forearm.position.y = -0.33;
      pivot.add(forearm);

      const hand = new THREE.Mesh(
        new THREE.SphereGeometry(isGK ? 0.062 : 0.046, 8, 8),
        isGK ? new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 }) : skinMat,
      );
      hand.position.y = -0.49;
      pivot.add(hand);
    };
    buildArm(true, this.leftArmPivot);
    buildArm(false, this.rightArmPivot);

    // Legs (thigh + knee + socked shin + cleat boot)
    const buildLeg = (isLeft: boolean, hipPivot: THREE.Group, kneePivot: THREE.Group) => {
      const sign = isLeft ? -1 : 1;
      hipPivot.position.set(sign * 0.11, 0.86, 0);
      this.bodyPivot.add(hipPivot);

      const thighShort = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.072, 0.24, 8), shortsMat);
      thighShort.position.y = -0.12;
      thighShort.castShadow = !isSoftwareGl;
      hipPivot.add(thighShort);

      const thighSkin = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.058, 0.2, 8), skinMat);
      thighSkin.position.y = -0.32;
      hipPivot.add(thighSkin);

      kneePivot.position.set(0, -0.42, 0);
      hipPivot.add(kneePivot);

      const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.046, 0.36, 8), socksMat);
      sock.position.y = -0.18;
      sock.castShadow = !isSoftwareGl;
      kneePivot.add(sock);

      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.24), bootMat);
      boot.position.set(0, -0.39, 0.045);
      boot.castShadow = !isSoftwareGl;
      kneePivot.add(boot);
    };
    buildLeg(true, this.leftHipPivot, this.leftKneePivot);
    buildLeg(false, this.rightHipPivot, this.rightKneePivot);
  }

  public setActiveIndicator(active: boolean, shotCharge = 0, isPassTarget = false): void {
    this.selectionRing.visible = active;
    this.passTargetRing.visible = !active && isPassTarget;
    if (active && shotCharge > 0.02) {
      this.powerArc.visible = true;
      const scale = 0.9 + shotCharge * 0.45;
      this.powerArc.scale.set(scale, scale, 1);
      const mat = this.powerArc.material as THREE.MeshBasicMaterial;
      mat.color.setHex(shotCharge > 0.78 ? 0xef4444 : shotCharge > 0.45 ? 0xfacc15 : 0x22c55e);
    } else {
      this.powerArc.visible = false;
    }
  }

  public triggerOneShotAnim(state: 'kick' | 'tackle' | 'gk-dive-left' | 'gk-dive-right', duration = 0.45): void {
    this.animState = state;
    this.animTimer = duration;
  }

  public updateAnimation(dt: number, speed: number, isSprinting: boolean, elapsed: number): void {
    // Decrement one-shot timers
    if (this.animTimer > 0) {
      this.animTimer -= dt;
      if (this.animTimer <= 0) {
        this.animState = this.bio.role === 'GK' ? 'gk-ready' : 'idle';
      }
    }

    // Reset dynamic offsets smoothly
    const damp = (cur: number, target: number, lambda = 14) =>
      THREE.MathUtils.damp(cur, target, lambda, dt);

    if (this.animState === 'kick') {
      const p = 1 - Math.max(0, this.animTimer / 0.35);
      const kickSwing = Math.sin(p * Math.PI) * 1.35;
      this.torsoGroup.rotation.x = damp(this.torsoGroup.rotation.x, 0.16, 18);
      this.rightHipPivot.rotation.x = -kickSwing;
      this.rightKneePivot.rotation.x = Math.max(0, (1 - p) * 0.8);
      this.leftHipPivot.rotation.x = 0.25;
      this.leftArmPivot.rotation.x = -0.7;
      this.rightArmPivot.rotation.x = 0.55;
      this.bodyPivot.position.y = 0;
      this.bodyPivot.rotation.z = damp(this.bodyPivot.rotation.z, 0, 14);
      return;
    }

    if (this.animState === 'tackle') {
      this.bodyPivot.position.y = damp(this.bodyPivot.position.y, -0.58, 18);
      this.bodyPivot.rotation.x = damp(this.bodyPivot.rotation.x, -0.95, 18);
      this.rightHipPivot.rotation.x = damp(this.rightHipPivot.rotation.x, -0.75, 18);
      this.leftHipPivot.rotation.x = damp(this.leftHipPivot.rotation.x, 0.35, 18);
      this.leftArmPivot.rotation.z = -0.6;
      this.rightArmPivot.rotation.z = 0.6;
      return;
    }

    if (this.animState === 'gk-dive-left' || this.animState === 'gk-dive-right') {
      const dir = this.animState === 'gk-dive-left' ? 1 : -1;
      const p = Math.sin(Math.min(1, 1 - this.animTimer / 0.72) * Math.PI);
      this.bodyPivot.position.y = 0.2 + p * 0.55;
      this.bodyPivot.rotation.z = dir * p * 1.38;
      this.bodyPivot.rotation.x = 0;
      this.leftArmPivot.rotation.x = -2.6;
      this.rightArmPivot.rotation.x = -2.6;
      this.leftHipPivot.rotation.x = 0.15;
      this.rightHipPivot.rotation.x = -0.15;
      return;
    }

    if (this.animState === 'celebrate') {
      this.bodyPivot.position.y = Math.abs(Math.sin(elapsed * 8)) * 0.22;
      this.bodyPivot.rotation.x = 0;
      this.bodyPivot.rotation.z = 0;
      this.torsoGroup.rotation.x = -0.12;
      this.leftArmPivot.rotation.x = -2.4 + Math.sin(elapsed * 10) * 0.25;
      this.rightArmPivot.rotation.x = -2.4 - Math.sin(elapsed * 10) * 0.25;
      this.leftArmPivot.rotation.z = -0.35;
      this.rightArmPivot.rotation.z = 0.35;
      this.leftHipPivot.rotation.x = Math.sin(elapsed * 8) * 0.35;
      this.rightHipPivot.rotation.x = -Math.sin(elapsed * 8) * 0.35;
      return;
    }

    // Normal locomotion blending
    this.bodyPivot.position.y = damp(this.bodyPivot.position.y, 0, 14);
    this.bodyPivot.rotation.x = damp(this.bodyPivot.rotation.x, 0, 14);
    this.bodyPivot.rotation.z = damp(this.bodyPivot.rotation.z, 0, 14);
    this.leftArmPivot.rotation.z = damp(this.leftArmPivot.rotation.z, -0.12, 12);
    this.rightArmPivot.rotation.z = damp(this.rightArmPivot.rotation.z, 0.12, 12);

    if (speed > 0.45) {
      const freq = isSprinting ? 14.5 : 10.2;
      this.stridePhase += dt * freq * Math.min(1.3, speed / 7.5);
      const amp = Math.min(1.05, 0.32 + speed * 0.085);
      const s = Math.sin(this.stridePhase);
      const c = Math.cos(this.stridePhase);

      this.leftHipPivot.rotation.x = s * amp;
      this.rightHipPivot.rotation.x = -s * amp;
      this.leftKneePivot.rotation.x = Math.max(0, -c * amp * 1.15);
      this.rightKneePivot.rotation.x = Math.max(0, c * amp * 1.15);

      this.leftArmPivot.rotation.x = -s * amp * 0.85;
      this.rightArmPivot.rotation.x = s * amp * 0.85;

      this.torsoGroup.rotation.x = damp(this.torsoGroup.rotation.x, isSprinting ? 0.24 : 0.12, 10);
      this.bodyPivot.position.y = Math.abs(c) * 0.075;
    } else {
      // Idle or GK ready crouch
      const isGK = this.bio.role === 'GK';
      const breathe = Math.sin(elapsed * 2.5 + this.stridePhase) * 0.02;
      this.torsoGroup.rotation.x = damp(this.torsoGroup.rotation.x, isGK ? 0.22 : 0.02 + breathe, 10);
      this.leftHipPivot.rotation.x = damp(this.leftHipPivot.rotation.x, isGK ? -0.25 : 0, 10);
      this.rightHipPivot.rotation.x = damp(this.rightHipPivot.rotation.x, isGK ? -0.25 : 0, 10);
      this.leftKneePivot.rotation.x = damp(this.leftKneePivot.rotation.x, isGK ? 0.42 : 0.05, 10);
      this.rightKneePivot.rotation.x = damp(this.rightKneePivot.rotation.x, isGK ? 0.42 : 0.05, 10);
      this.leftArmPivot.rotation.x = damp(this.leftArmPivot.rotation.x, isGK ? -0.55 : 0.04, 10);
      this.rightArmPivot.rotation.x = damp(this.rightArmPivot.rotation.x, isGK ? -0.55 : 0.04, 10);
      if (isGK) {
        this.leftArmPivot.rotation.z = damp(this.leftArmPivot.rotation.z, -0.35, 10);
        this.rightArmPivot.rotation.z = damp(this.rightArmPivot.rotation.z, 0.35, 10);
      }
    }
  }

  public dispose(): void {
    this.jerseyTex.dispose();
  }
}
