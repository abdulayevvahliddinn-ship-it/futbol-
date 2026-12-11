import * as THREE from 'three';
import { createAdBoardTexture, createPitchTexture } from './textures';
import { LightingPreset, TeamKit } from './types';

export const PITCH_LENGTH = 105; // X: -52.5 to +52.5
export const PITCH_WIDTH = 68; // Z: -34 to +34
export const HALF_LENGTH = PITCH_LENGTH / 2;
export const HALF_WIDTH = PITCH_WIDTH / 2;
export const GOAL_WIDTH = 7.32;
export const GOAL_HALF_WIDTH = GOAL_WIDTH / 2;
export const GOAL_HEIGHT = 2.44;
export const GOAL_DEPTH = 2.2;

interface NetMeshState {
  mesh: THREE.Mesh;
  basePositions: Float32Array;
  rippleStrength: number;
  impactZ: number;
  impactY: number;
  rippleTime: number;
}

export class StadiumScene {
  public readonly group = new THREE.Group();
  private pitchTex: THREE.CanvasTexture;
  private adTex: THREE.CanvasTexture;
  private spectators!: THREE.InstancedMesh;
  private spectatorCount = 0;
  private spectatorBaseMatrices: THREE.Matrix4[] = [];
  private spectatorPhases: Float32Array = new Float32Array(0);
  private spectatorExcitement = 0;

  private nets: { home: NetMeshState; away: NetMeshState } | null = null;
  private cornerFlags: THREE.Mesh[] = [];
  private floodlightPanels: THREE.MeshStandardMaterial[] = [];

  private keyLight!: THREE.DirectionalLight;
  private fillLight!: THREE.HemisphereLight;
  private rimLight!: THREE.DirectionalLight;

  constructor(
    private scene: THREE.Scene,
    maxAnisotropy: number,
    isSoftwareGl: boolean,
  ) {
    this.pitchTex = createPitchTexture(maxAnisotropy);
    this.adTex = createAdBoardTexture();

    this.buildLighting(isSoftwareGl);
    this.buildGroundAndPitch(isSoftwareGl);
    this.buildGoals();
    this.buildCornerFlags();
    this.buildAdBoards();
    this.buildGrandstandsAndRoof(isSoftwareGl);
    this.buildSpectators();
    this.buildFloodlights();

    this.scene.add(this.group);
    this.applyLighting('night');
  }

  private buildLighting(isSoftwareGl: boolean): void {
    this.fillLight = new THREE.HemisphereLight(0x9ec5ff, 0x1b3b22, 0.72);
    this.scene.add(this.fillLight);

    this.keyLight = new THREE.DirectionalLight(0xfff4e0, 1.9);
    this.keyLight.position.set(38, 64, 42);
    this.keyLight.castShadow = !isSoftwareGl;
    this.keyLight.shadow.mapSize.width = 2048;
    this.keyLight.shadow.mapSize.height = 2048;
    this.keyLight.shadow.camera.near = 10;
    this.keyLight.shadow.camera.far = 175;
    this.keyLight.shadow.camera.left = -68;
    this.keyLight.shadow.camera.right = 68;
    this.keyLight.shadow.camera.top = 52;
    this.keyLight.shadow.camera.bottom = -52;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.025;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x93c5fd, 0.65);
    this.rimLight.position.set(-45, 36, -38);
    this.scene.add(this.rimLight);
  }

  public applyLighting(preset: LightingPreset): void {
    if (preset === 'night') {
      this.scene.background = new THREE.Color('#090f1d');
      this.scene.fog = new THREE.FogExp2('#090f1d', 0.0032);
      this.keyLight.color.set('#f8fafc');
      this.keyLight.intensity = 2.05;
      this.keyLight.position.set(35, 62, 42);
      this.fillLight.color.set('#93c5fd');
      this.fillLight.groundColor.set('#142c1a');
      this.fillLight.intensity = 0.75;
      this.rimLight.color.set('#bae6fd');
      this.rimLight.intensity = 0.75;
      this.floodlightPanels.forEach((m) => (m.emissiveIntensity = 3.2));
    } else if (preset === 'sunset') {
      this.scene.background = new THREE.Color('#2d1f36');
      this.scene.fog = new THREE.FogExp2('#3b263d', 0.0034);
      this.keyLight.color.set('#ffb36b');
      this.keyLight.intensity = 2.25;
      this.keyLight.position.set(-55, 28, 36);
      this.fillLight.color.set('#fdba74');
      this.fillLight.groundColor.set('#1e3120');
      this.fillLight.intensity = 0.72;
      this.rimLight.color.set('#c4b5fd');
      this.rimLight.intensity = 0.65;
      this.floodlightPanels.forEach((m) => (m.emissiveIntensity = 1.6));
    } else {
      this.scene.background = new THREE.Color('#7db8e8');
      this.scene.fog = new THREE.FogExp2('#94c5eb', 0.0028);
      this.keyLight.color.set('#fffbe8');
      this.keyLight.intensity = 2.3;
      this.keyLight.position.set(42, 74, 34);
      this.fillLight.color.set('#e0f2fe');
      this.fillLight.groundColor.set('#224628');
      this.fillLight.intensity = 0.85;
      this.rimLight.color.set('#e0f2fe');
      this.rimLight.intensity = 0.45;
      this.floodlightPanels.forEach((m) => (m.emissiveIntensity = 0.15));
    }
  }

  private buildGroundAndPitch(isSoftwareGl: boolean): void {
    // Extended horizon ground plane so outdoor world extends smoothly into fog
    const horizonGeo = new THREE.PlaneGeometry(1100, 1100);
    const horizonMat = new THREE.MeshStandardMaterial({
      color: 0x132419,
      roughness: 0.95,
      metalness: 0.0,
    });
    const horizon = new THREE.Mesh(horizonGeo, horizonMat);
    horizon.rotation.x = -Math.PI / 2;
    horizon.position.y = -0.18;
    horizon.receiveShadow = false;
    this.group.add(horizon);

    // Outer stadium athletic track apron (dark slate-teal running surround)
    const trackGeo = new THREE.PlaneGeometry(132, 92);
    const trackMat = new THREE.MeshStandardMaterial({
      color: 0x1d2d3a,
      roughness: 0.88,
      metalness: 0.05,
    });
    const track = new THREE.Mesh(trackGeo, trackMat);
    track.rotation.x = -Math.PI / 2;
    track.position.y = -0.05;
    track.receiveShadow = !isSoftwareGl;
    this.group.add(track);

    // Main FIFA Pitch (116m x 78m including lush 5.5m apron around touchlines)
    const pitchGeo = new THREE.PlaneGeometry(116, 78);
    const pitchMat = new THREE.MeshStandardMaterial({
      map: this.pitchTex,
      roughness: 0.86,
      metalness: 0.02,
    });
    const pitch = new THREE.Mesh(pitchGeo, pitchMat);
    pitch.rotation.x = -Math.PI / 2;
    pitch.position.y = 0;
    pitch.receiveShadow = !isSoftwareGl;
    this.group.add(pitch);
  }

  private buildGoals(): void {
    const postMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.28,
      metalness: 0.65,
    });
    const netMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.7,
      metalness: 0.05,
      wireframe: true,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
    });

    const createSingleGoal = (isHome: boolean): NetMeshState => {
      const sign = isHome ? -1 : 1;
      const goalX = sign * HALF_LENGTH;
      const g = new THREE.Group();

      const postRadius = 0.065;
      const postGeo = new THREE.CylinderGeometry(postRadius, postRadius, GOAL_HEIGHT, 14);
      const crossbarGeo = new THREE.CylinderGeometry(postRadius, postRadius, GOAL_WIDTH + postRadius * 2, 14);

      const leftPost = new THREE.Mesh(postGeo, postMat);
      leftPost.position.set(goalX, GOAL_HEIGHT / 2, -GOAL_HALF_WIDTH);
      leftPost.castShadow = true;
      g.add(leftPost);

      const rightPost = new THREE.Mesh(postGeo, postMat);
      rightPost.position.set(goalX, GOAL_HEIGHT / 2, GOAL_HALF_WIDTH);
      rightPost.castShadow = true;
      g.add(rightPost);

      const crossbar = new THREE.Mesh(crossbarGeo, postMat);
      crossbar.rotation.x = Math.PI / 2;
      crossbar.position.set(goalX, GOAL_HEIGHT, 0);
      crossbar.castShadow = true;
      g.add(crossbar);

      // Rear frame stanchions
      const depth = GOAL_DEPTH;
      const backX = goalX + sign * depth;
      const stanchionMat = new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        roughness: 0.35,
        metalness: 0.7,
      });

      const backBar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.04, GOAL_WIDTH, 10),
        stanchionMat,
      );
      backBar.rotation.x = Math.PI / 2;
      backBar.position.set(backX, 0.04, 0);
      g.add(backBar);

      const topBackBar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.04, GOAL_WIDTH, 10),
        stanchionMat,
      );
      topBackBar.rotation.x = Math.PI / 2;
      topBackBar.position.set(backX - sign * 0.3, GOAL_HEIGHT, 0);
      g.add(topBackBar);

      [-GOAL_HALF_WIDTH, GOAL_HALF_WIDTH].forEach((z) => {
        const topArm = new THREE.Mesh(
          new THREE.CylinderGeometry(0.038, 0.038, depth, 8),
          stanchionMat,
        );
        topArm.rotation.z = Math.PI / 2;
        topArm.position.set(goalX + sign * (depth * 0.45), GOAL_HEIGHT, z);
        g.add(topArm);

        const rearDrop = new THREE.Mesh(
          new THREE.CylinderGeometry(0.038, 0.038, GOAL_HEIGHT + 0.1, 8),
          stanchionMat,
        );
        rearDrop.position.set(backX - sign * 0.15, GOAL_HEIGHT / 2, z);
        rearDrop.rotation.z = sign * 0.12;
        g.add(rearDrop);
      });

      // Deformable rear net panel
      const netGeo = new THREE.PlaneGeometry(GOAL_WIDTH, GOAL_HEIGHT, 16, 8);
      const netMesh = new THREE.Mesh(netGeo, netMat);
      netMesh.position.set(backX - sign * 0.12, GOAL_HEIGHT / 2, 0);
      netMesh.rotation.y = isHome ? Math.PI / 2 : -Math.PI / 2;
      g.add(netMesh);

      // Side & roof net panels
      const sideNetGeo = new THREE.PlaneGeometry(depth, GOAL_HEIGHT, 6, 8);
      [-GOAL_HALF_WIDTH, GOAL_HALF_WIDTH].forEach((z) => {
        const sNet = new THREE.Mesh(sideNetGeo, netMat);
        sNet.position.set(goalX + sign * (depth * 0.48), GOAL_HEIGHT / 2, z);
        g.add(sNet);
      });

      const roofNetGeo = new THREE.PlaneGeometry(depth, GOAL_WIDTH, 6, 16);
      const roofNet = new THREE.Mesh(roofNetGeo, netMat);
      roofNet.rotation.x = Math.PI / 2;
      roofNet.position.set(goalX + sign * (depth * 0.45), GOAL_HEIGHT, 0);
      g.add(roofNet);

      this.group.add(g);

      const posAttr = netGeo.attributes.position as THREE.BufferAttribute;
      return {
        mesh: netMesh,
        basePositions: new Float32Array(posAttr.array as Float32Array),
        rippleStrength: 0,
        impactZ: 0,
        impactY: GOAL_HEIGHT * 0.5,
        rippleTime: 0,
      };
    };

    this.nets = {
      home: createSingleGoal(true),
      away: createSingleGoal(false),
    };
  }

  public rippleNet(side: 'home' | 'away', worldZ: number, worldY: number, strength = 0.65): void {
    if (!this.nets) return;
    const net = this.nets[side];
    net.rippleStrength = Math.min(1.1, strength);
    net.impactZ = THREE.MathUtils.clamp(worldZ, -GOAL_HALF_WIDTH, GOAL_HALF_WIDTH);
    net.impactY = THREE.MathUtils.clamp(worldY, 0.2, GOAL_HEIGHT);
    net.rippleTime = 0;
  }

  private buildCornerFlags(): void {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
    const flagMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      roughness: 0.5,
      side: THREE.DoubleSide,
    });
    const poleGeo = new THREE.CylinderGeometry(0.025, 0.025, 1.45, 8);
    const flagGeo = new THREE.PlaneGeometry(0.45, 0.3, 4, 2);

    const corners: Array<[number, number]> = [
      [-HALF_LENGTH, -HALF_WIDTH],
      [-HALF_LENGTH, HALF_WIDTH],
      [HALF_LENGTH, -HALF_WIDTH],
      [HALF_LENGTH, HALF_WIDTH],
    ];

    corners.forEach(([x, z]) => {
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.set(x, 0.725, z);
      pole.castShadow = true;
      this.group.add(pole);

      const flag = new THREE.Mesh(flagGeo, flagMat);
      flag.position.set(x + 0.22, 1.3, z);
      this.group.add(flag);
      this.cornerFlags.push(flag);
    });
  }

  private buildAdBoards(): void {
    const mat = new THREE.MeshStandardMaterial({
      map: this.adTex,
      emissive: 0xffffff,
      emissiveMap: this.adTex,
      emissiveIntensity: 0.45,
      roughness: 0.35,
    });

    const boardH = 1.05;
    const boardY = boardH / 2;

    // North & South long boards
    const longGeo = new THREE.BoxGeometry(108, boardH, 0.35);
    [-38.5, 38.5].forEach((z) => {
      const b = new THREE.Mesh(longGeo, mat);
      b.position.set(0, boardY, z);
      this.group.add(b);
    });

    // East & West behind-goal boards (split on left/right of goal or behind goal)
    const endGeo = new THREE.BoxGeometry(0.35, boardH, 72);
    [-58.5, 58.5].forEach((x) => {
      const b = new THREE.Mesh(endGeo, mat);
      b.position.set(x, boardY, 0);
      this.group.add(b);
    });
  }

  private buildGrandstandsAndRoof(isSoftwareGl: boolean): void {
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.85,
      metalness: 0.1,
    });
    const tierMat = new THREE.MeshStandardMaterial({
      color: 0x263348,
      roughness: 0.8,
      metalness: 0.1,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.45,
      metalness: 0.55,
      side: THREE.DoubleSide,
    });
    const fasciaMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.55,
      roughness: 0.3,
    });

    // Build stepped tiers on all 4 sides
    const buildStandSide = (
      x: number,
      z: number,
      rotY: number,
      length: number,
      hasRoof: boolean,
    ) => {
      const stand = new THREE.Group();
      stand.position.set(x, 0, z);
      stand.rotation.y = rotY;

      // Perimeter wall
      const wall = new THREE.Mesh(new THREE.BoxGeometry(length, 2.2, 1.2), concreteMat);
      wall.position.set(0, 1.1, 0);
      stand.add(wall);

      // 8 stepped concrete rows
      const rows = 8;
      for (let r = 0; r < rows; r++) {
        const step = new THREE.Mesh(
          new THREE.BoxGeometry(length, 1.15, 2.2),
          r % 2 === 0 ? tierMat : concreteMat,
        );
        step.position.set(0, 1.8 + r * 1.15, 1.6 + r * 2.0);
        step.receiveShadow = !isSoftwareGl;
        stand.add(step);
      }

      // Upper concourse & second tier
      const upperDeck = new THREE.Mesh(new THREE.BoxGeometry(length, 1.8, 12), concreteMat);
      upperDeck.position.set(0, 12.2, 20);
      stand.add(upperDeck);

      for (let r = 0; r < 5; r++) {
        const uStep = new THREE.Mesh(
          new THREE.BoxGeometry(length, 1.2, 2.1),
          tierMat,
        );
        uStep.position.set(0, 13.5 + r * 1.2, 15.5 + r * 2.0);
        stand.add(uStep);
      }

      // Rear stadium facade
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(length, 22, 1.5), concreteMat);
      backWall.position.set(0, 11, 26);
      stand.add(backWall);

      if (hasRoof) {
        const roof = new THREE.Mesh(new THREE.BoxGeometry(length + 4, 0.7, 25), roofMat);
        roof.position.set(0, 22.8, 14.5);
        roof.rotation.x = 0.08;
        stand.add(roof);

        const fascia = new THREE.Mesh(new THREE.BoxGeometry(length + 4, 0.35, 0.4), fasciaMat);
        fascia.position.set(0, 21.8, 2.2);
        stand.add(fascia);
      }

      this.group.add(stand);
    };

    // North & South main stands
    buildStandSide(0, -45, Math.PI, 122, true);
    buildStandSide(0, 45, 0, 122, true);
    // East & West behind-goal stands
    buildStandSide(-65, 0, -Math.PI / 2, 86, true);
    buildStandSide(65, 0, Math.PI / 2, 86, true);

    // 4 Corner infill towers / blocks
    const cornerGeo = new THREE.BoxGeometry(22, 19, 22);
    [
      [-64, -44],
      [64, -44],
      [-64, 44],
      [64, 44],
    ].forEach(([cx, cz]) => {
      const tower = new THREE.Mesh(cornerGeo, concreteMat);
      tower.position.set(cx, 9.5, cz);
      this.group.add(tower);
    });
  }

  private buildSpectators(): void {
    // Low-poly sculpted spectator silhouette (torso + head merged conceptually via capsule)
    const specGeo = new THREE.CapsuleGeometry(0.28, 0.55, 3, 6);
    const specMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.05,
    });

    const placements: Array<{ x: number; y: number; z: number; rotY: number }> = [];

    // Populate North & South stands
    for (const side of [-1, 1]) {
      const baseZ = side * 45;
      for (let row = 0; row < 8; row++) {
        const y = 2.6 + row * 1.15;
        const z = baseZ + side * (1.6 + row * 2.0);
        for (let x = -56; x <= 56; x += 1.45) {
          if (Math.random() < 0.08) continue; // realistic small gaps/aisles
          placements.push({
            x: x + (Math.random() - 0.5) * 0.25,
            y,
            z,
            rotY: side === 1 ? Math.PI : 0,
          });
        }
      }
      // Upper tier spectators
      for (let row = 0; row < 5; row++) {
        const y = 14.3 + row * 1.2;
        const z = baseZ + side * (15.5 + row * 2.0);
        for (let x = -55; x <= 55; x += 1.7) {
          if (Math.random() < 0.12) continue;
          placements.push({ x, y, z, rotY: side === 1 ? Math.PI : 0 });
        }
      }
    }

    // Populate East & West behind-goal stands
    for (const side of [-1, 1]) {
      const baseX = side * 65;
      for (let row = 0; row < 8; row++) {
        const y = 2.6 + row * 1.15;
        const x = baseX + side * (1.6 + row * 2.0);
        for (let z = -38; z <= 38; z += 1.5) {
          if (Math.random() < 0.08) continue;
          placements.push({
            x,
            y,
            z: z + (Math.random() - 0.5) * 0.25,
            rotY: side === 1 ? -Math.PI / 2 : Math.PI / 2,
          });
        }
      }
    }

    this.spectatorCount = placements.length;
    this.spectators = new THREE.InstancedMesh(specGeo, specMat, this.spectatorCount);
    this.spectators.frustumCulled = false;

    this.spectatorPhases = new Float32Array(this.spectatorCount);
    const dummy = new THREE.Object3D();

    for (let i = 0; i < this.spectatorCount; i++) {
      const p = placements[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      const sc = 0.88 + Math.random() * 0.24;
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      this.spectators.setMatrixAt(i, dummy.matrix);
      this.spectatorBaseMatrices.push(dummy.matrix.clone());
      this.spectatorPhases[i] = Math.random() * Math.PI * 2;
    }

    this.spectators.instanceMatrix.needsUpdate = true;
    this.spectators.computeBoundingSphere();
    this.group.add(this.spectators);
  }

  public setTeamCrowdColors(homeKit: TeamKit, awayKit: TeamKit): void {
    const homeCol = new THREE.Color(homeKit.primary);
    const awayCol = new THREE.Color(awayKit.primary);
    const neutralPalette = [
      new THREE.Color('#334155'),
      new THREE.Color('#475569'),
      new THREE.Color('#94a3b8'),
      new THREE.Color('#1e293b'),
    ];
    const tmp = new THREE.Color();

    for (let i = 0; i < this.spectatorCount; i++) {
      const r = Math.random();
      if (r < 0.52) {
        tmp.copy(homeCol).offsetHSL(0, 0, (Math.random() - 0.5) * 0.12);
      } else if (r < 0.78) {
        tmp.copy(awayCol).offsetHSL(0, 0, (Math.random() - 0.5) * 0.12);
      } else {
        tmp.copy(neutralPalette[i % neutralPalette.length]);
      }
      this.spectators.setColorAt(i, tmp);
    }
    if (this.spectators.instanceColor) {
      this.spectators.instanceColor.needsUpdate = true;
    }
  }

  private buildFloodlights(): void {
    const pylonMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.5,
      metalness: 0.7,
    });
    const pylonGeo = new THREE.CylinderGeometry(0.45, 0.85, 36, 8);
    const bankGeo = new THREE.BoxGeometry(6.5, 2.8, 0.5);

    const towers: Array<[number, number]> = [
      [-68, -48],
      [68, -48],
      [-68, 48],
      [68, 48],
    ];

    towers.forEach(([tx, tz]) => {
      const tower = new THREE.Group();
      tower.position.set(tx, 0, tz);

      const mast = new THREE.Mesh(pylonGeo, pylonMat);
      mast.position.y = 18;
      tower.add(mast);

      const panelMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xe0f2fe,
        emissiveIntensity: 3.0,
        roughness: 0.2,
      });
      this.floodlightPanels.push(panelMat);

      const bank = new THREE.Mesh(bankGeo, panelMat);
      bank.position.set(0, 35.5, 0);
      bank.lookAt(0, 0, 0);
      tower.add(bank);

      this.group.add(tower);
    });
  }

  public triggerCrowdExcitement(amount = 1.0): void {
    this.spectatorExcitement = Math.min(1.5, Math.max(this.spectatorExcitement, amount));
  }

  public update(dt: number, elapsed: number): void {
    // Scroll perimeter LED ad boards smoothly
    this.adTex.offset.x = (this.adTex.offset.x + dt * 0.035) % 1;

    // Flutter corner flags gently
    for (let i = 0; i < this.cornerFlags.length; i++) {
      this.cornerFlags[i].rotation.y = Math.sin(elapsed * 5.2 + i) * 0.28;
    }

    // Deform goal nets if struck by ball
    for (const side of ['home', 'away'] as const) {
      if (!this.nets) break;
      const net = this.nets[side];
      if (net.rippleStrength > 0.005) {
        net.rippleTime += dt;
        net.rippleStrength *= Math.exp(-2.8 * dt);
        const pos = net.mesh.geometry.attributes.position as THREE.BufferAttribute;
        const arr = pos.array as Float32Array;
        const base = net.basePositions;

        for (let i = 0; i < pos.count; i++) {
          const ix = i * 3;
          const bx = base[ix]; // across goal width
          const by = base[ix + 1]; // across goal height
          const dist = Math.hypot(bx - net.impactZ, by - (net.impactY - GOAL_HEIGHT / 2));
          const wave =
            Math.exp(-dist * 0.55) *
            Math.sin(net.rippleTime * 18 - dist * 1.5) *
            net.rippleStrength *
            0.65;
          const bulge = Math.exp(-dist * 0.4) * net.rippleStrength * 0.55;
          arr[ix + 2] = base[ix + 2] - bulge + wave * 0.35;
        }
        pos.needsUpdate = true;
      }
    }

    // Animate crowd bounce during goals / near misses (only update subset per frame if calm, or all when excited)
    this.spectatorExcitement = Math.max(0, this.spectatorExcitement - dt * 0.35);
    const amp = 0.03 + this.spectatorExcitement * 0.28;
    const speed = 2.6 + this.spectatorExcitement * 7.5;

    // Efficient direct matrix Y-offset update without allocations
    const count = this.spectatorCount;
    const step = this.spectatorExcitement > 0.1 ? 1 : 3;
    const offset = Math.floor(elapsed * 60) % step;
    for (let i = offset; i < count; i += step) {
      const m = this.spectatorBaseMatrices[i];
      const bounce = Math.abs(Math.sin(elapsed * speed + this.spectatorPhases[i])) * amp;
      m.elements[13] += bounce;
      this.spectators.setMatrixAt(i, m);
      m.elements[13] -= bounce;
    }
    this.spectators.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    this.pitchTex.dispose();
    this.adTex.dispose();
  }
}
