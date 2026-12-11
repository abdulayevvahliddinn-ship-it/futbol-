import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { StadiumAudioEngine } from './audio';
import { PlayerRig } from './playerModel';
import {
  GOAL_DEPTH,
  GOAL_HALF_WIDTH,
  GOAL_HEIGHT,
  HALF_LENGTH,
  HALF_WIDTH,
  StadiumScene,
} from './stadium';
import { FORMATIONS, TEAMS } from './teams';
import { createBallTexture } from './textures';
import {
  FormationId,
  GameSettings,
  MatchHudSnapshot,
  MatchPhase,
  MatchStats,
  PlayerBio,
  TeamConfig,
  TeamSide,
} from './types';

const BALL_RADIUS = 0.22;
const GRAVITY = -19.6;

interface SimPlayer {
  index: number;
  side: TeamSide;
  bio: PlayerBio;
  rig: PlayerRig;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  facing: number;
  stamina: number;
  slotLabel: string;
  baseX: number;
  baseZ: number;
  tackleCooldown: number;
  stunTimer: number;
  gkHoldTimer: number;
}

export class FootballEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;

  private stadium: StadiumScene;
  private audio = new StadiumAudioEngine();
  private clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;

  private ballMesh: THREE.Mesh;
  private ballShadow: THREE.Mesh;
  private ballTex: THREE.CanvasTexture;
  private ballPos = new THREE.Vector3(0, BALL_RADIUS, 0);
  private ballVel = new THREE.Vector3(0, 0, 0);
  private ballSpin = 0; // lateral curve spin
  private lastTouchSide: TeamSide = 'home';
  private lastTouchPlayer: SimPlayer | null = null;
  private possessionSide: TeamSide | null = null;
  private kickCooldown = 0;

  // Set piece visual aim target
  private aimArrow: THREE.Mesh;
  private penaltyReticle: THREE.Mesh;
  private penaltyAim = { x: 0.45, y: 0.35 }; // normalized inside goal (-1..1, 0..1)
  private freeKickAimAngle = 0;

  private homeTeam: TeamConfig = TEAMS[0];
  private awayTeam: TeamConfig = TEAMS[1];
  private homeFormation: FormationId = '4-3-3';
  private awayFormation: FormationId = '4-3-3';
  private settings: GameSettings;

  private homePlayers: SimPlayer[] = [];
  private awayPlayers: SimPlayer[] = [];
  private activeHomeIdx = 9; // striker default
  private passTargetPlayer: SimPlayer | null = null;

  private phase: MatchPhase = 'menu';
  private paused = false;
  private isPenaltyShootoutOnly = false;
  private shootoutRound = 1;
  private shootoutTurn: TeamSide = 'home';

  private half: 1 | 2 = 1;
  private halfElapsedReal = 0;
  private stoppageMinutes = 2;
  private phaseTimer = 0;
  private setPieceTeam: TeamSide = 'home';
  private setPieceLabel = '';
  private setPieceSpot = new THREE.Vector3();

  private stats: MatchStats = this.emptyStats();
  private lastGoalScorer: MatchHudSnapshot['lastGoalScorer'] = null;
  private commentaryText = 'Welcome to Pitch Elite 26. Select your squad and kick off.';
  private commentaryUrgent = false;

  // Input state
  private keys = new Set<string>();
  private virtualMove = { x: 0, y: 0 };
  private isChargingShot = false;
  private shotCharge = 0;
  private isChargingPass = false;
  private passCharge = 0;
  private hudEmitTimer = 0;
  private onHudUpdate: (snap: MatchHudSnapshot) => void;

  // Pre-allocated math helpers (Zero GC in tick)
  private readonly _v1 = new THREE.Vector3();
  private readonly _v2 = new THREE.Vector3();
  private readonly _v3 = new THREE.Vector3();
  private readonly _camPos = new THREE.Vector3(0, 26, 38);
  private readonly _camLook = new THREE.Vector3(0, 0, 0);
  private readonly _camForward = new THREE.Vector3();
  private readonly _camRight = new THREE.Vector3();

  constructor(
    container: HTMLElement,
    initialSettings: GameSettings,
    onHudUpdate: (snap: MatchHudSnapshot) => void,
  ) {
    this.container = container;
    this.settings = { ...initialSettings };
    this.onHudUpdate = onHudUpdate;

    // Detect software WebGL cleanly from GPU renderer string
    this.isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(
      46,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.5,
      650,
    );
    this.camera.position.copy(this._camPos);
    this.camera.lookAt(this._camLook);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.stadium = new StadiumScene(this.scene, maxAniso, this.isSoftwareGl);
    this.stadium.applyLighting(this.settings.lighting);

    // Match ball
    this.ballTex = createBallTexture(maxAniso);
    const ballGeo = new THREE.SphereGeometry(BALL_RADIUS, 20, 16);
    const ballMat = new THREE.MeshStandardMaterial({
      map: this.ballTex,
      roughness: 0.42,
      metalness: 0.05,
    });
    this.ballMesh = new THREE.Mesh(ballGeo, ballMat);
    this.ballMesh.castShadow = !this.isSoftwareGl;
    this.scene.add(this.ballMesh);

    const ballShadowGeo = new THREE.CircleGeometry(BALL_RADIUS * 1.15, 14);
    const ballShadowMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.ballShadow = new THREE.Mesh(ballShadowGeo, ballShadowMat);
    this.ballShadow.rotation.x = -Math.PI / 2;
    this.ballShadow.position.y = 0.02;
    this.scene.add(this.ballShadow);

    // Set-piece aim arrow on ground
    const arrowShape = new THREE.Shape();
    arrowShape.moveTo(0, 0.14);
    arrowShape.lineTo(3.2, 0.14);
    arrowShape.lineTo(3.2, 0.42);
    arrowShape.lineTo(4.3, 0);
    arrowShape.lineTo(3.2, -0.42);
    arrowShape.lineTo(3.2, -0.14);
    arrowShape.lineTo(0, -0.14);
    arrowShape.closePath();
    const arrowGeo = new THREE.ShapeGeometry(arrowShape);
    const arrowMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.aimArrow = new THREE.Mesh(arrowGeo, arrowMat);
    this.aimArrow.rotation.x = -Math.PI / 2;
    this.aimArrow.position.y = 0.04;
    this.aimArrow.visible = false;
    this.scene.add(this.aimArrow);

    // Penalty aim reticle in goal mouth
    this.penaltyReticle = new THREE.Mesh(
      new THREE.RingGeometry(0.28, 0.38, 24),
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      }),
    );
    this.penaltyReticle.rotation.y = Math.PI / 2;
    this.penaltyReticle.visible = false;
    this.scene.add(this.penaltyReticle);

    // Build initial 22 players for live stadium showcase
    this.rebuildSquads();
    this.positionTeamsForKickoff();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.audio.setConfig(
      this.settings.soundEnabled,
      this.settings.crowdVolume,
      this.settings.commentaryEnabled,
    );

    this.clock.start();
    this.tick();
  }

  private emptyStats(): MatchStats {
    return {
      homeGoals: 0,
      awayGoals: 0,
      homeShots: 0,
      awayShots: 0,
      homeShotsOnTarget: 0,
      awayShotsOnTarget: 0,
      homePossessionSeconds: 0,
      awayPossessionSeconds: 0,
      homePasses: 0,
      awayPasses: 0,
      homeTackles: 0,
      awayTackles: 0,
      homeCorners: 0,
      awayCorners: 0,
    };
  }

  public setTeamsAndFormations(
    home: TeamConfig,
    away: TeamConfig,
    homeForm: FormationId,
    awayForm: FormationId,
  ): void {
    const needsRebuild =
      home.id !== this.homeTeam.id ||
      away.id !== this.awayTeam.id ||
      this.homePlayers.length === 0;
    this.homeTeam = home;
    this.awayTeam = away;
    this.homeFormation = homeForm;
    this.awayFormation = awayForm;

    if (needsRebuild) {
      this.rebuildSquads();
    } else {
      this.applyFormationAnchors();
    }
    this.stadium.setTeamCrowdColors(home.kit, away.kit);
    if (this.phase === 'menu') {
      this.positionTeamsForKickoff();
    }
  }

  public applySettings(next: GameSettings): void {
    this.settings = { ...next };
    this.stadium.applyLighting(next.lighting);
    this.audio.setConfig(next.soundEnabled, next.crowdVolume, next.commentaryEnabled);
  }

  private rebuildSquads(): void {
    [...this.homePlayers, ...this.awayPlayers].forEach((p) => {
      this.scene.remove(p.rig.root);
      p.rig.dispose();
    });
    this.homePlayers = [];
    this.awayPlayers = [];

    const createTeam = (team: TeamConfig, side: TeamSide, formId: FormationId): SimPlayer[] => {
      const form = FORMATIONS[formId];
      return team.roster.map((bio, idx) => {
        const slot = form.slots[idx];
        const rig = new PlayerRig(bio, side, team.kit, this.isSoftwareGl);
        this.scene.add(rig.root);
        return {
          index: idx,
          side,
          bio,
          rig,
          pos: new THREE.Vector3(),
          vel: new THREE.Vector3(),
          facing: side === 'home' ? Math.PI / 2 : -Math.PI / 2,
          stamina: 100,
          slotLabel: slot.label,
          baseX: slot.x,
          baseZ: slot.z,
          tackleCooldown: 0,
          stunTimer: 0,
          gkHoldTimer: 0,
        };
      });
    };

    this.homePlayers = createTeam(this.homeTeam, 'home', this.homeFormation);
    this.awayPlayers = createTeam(this.awayTeam, 'away', this.awayFormation);
    this.stadium.setTeamCrowdColors(this.homeTeam.kit, this.awayTeam.kit);
    this.activeHomeIdx = 9;
  }

  private applyFormationAnchors(): void {
    const hForm = FORMATIONS[this.homeFormation];
    const aForm = FORMATIONS[this.awayFormation];
    this.homePlayers.forEach((p, idx) => {
      p.baseX = hForm.slots[idx].x;
      p.baseZ = hForm.slots[idx].z;
      p.slotLabel = hForm.slots[idx].label;
    });
    this.awayPlayers.forEach((p, idx) => {
      p.baseX = aForm.slots[idx].x;
      p.baseZ = aForm.slots[idx].z;
      p.slotLabel = aForm.slots[idx].label;
    });
  }

  public startNewMatch(penaltyShootoutOnly = false): void {
    this.audio.unlock();
    this.paused = false;
    this.isPenaltyShootoutOnly = penaltyShootoutOnly;
    this.stats = this.emptyStats();
    this.half = 1;
    this.halfElapsedReal = 0;
    this.stoppageMinutes = 1 + Math.floor(Math.random() * 3);
    this.lastGoalScorer = null;
    this.possessionSide = null;
    this.isChargingShot = false;
    this.shotCharge = 0;
    this.isChargingPass = false;
    this.passCharge = 0;

    if (penaltyShootoutOnly) {
      this.shootoutRound = 1;
      this.shootoutTurn = 'home';
      this.setupPenaltyKick('home', 'PENALTY SHOOTOUT — ROUND 1');
      this.setCommentary(`Penalty Shootout! ${this.homeTeam.name} step up first.`, true);
    } else {
      this.startKickoff('home');
      this.setCommentary(
        `Kick-off! ${this.homeTeam.name} vs ${this.awayTeam.name} is underway under the lights!`,
        true,
      );
      this.audio.playWhistle('double');
    }
    this.emitHud();
  }

  public returnToMenu(): void {
    this.paused = false;
    this.phase = 'menu';
    this.aimArrow.visible = false;
    this.penaltyReticle.visible = false;
    this.positionTeamsForKickoff();
    this.emitHud();
  }

  public setPaused(val: boolean): void {
    this.paused = val;
    this.keys.clear();
    this.isChargingShot = false;
    this.shotCharge = 0;
  }

  public resumeSecondHalf(): void {
    if (this.phase !== 'halftime') return;
    this.half = 2;
    this.halfElapsedReal = 0;
    this.stoppageMinutes = 2 + Math.floor(Math.random() * 3);
    this.startKickoff('away');
    this.audio.playWhistle('double');
    this.setCommentary(`Second half underway! ${this.awayTeam.name} get us restarted.`, true);
  }

  private getAttackDir(side: TeamSide): number {
    // Home attacks +X in 1st half, -X in 2nd half (unless penalty shootout keeps +X)
    const homeDir = this.isPenaltyShootoutOnly ? 1 : this.half === 1 ? 1 : -1;
    return side === 'home' ? homeDir : -homeDir;
  }

  private startKickoff(side: TeamSide): void {
    this.phase = 'kickoff';
    this.phaseTimer = 1.1;
    this.setPieceTeam = side;
    this.setPieceLabel = 'KICK OFF';
    this.aimArrow.visible = false;
    this.penaltyReticle.visible = false;
    this.positionTeamsForKickoff();

    const taker = side === 'home' ? this.homePlayers[9] : this.awayPlayers[9];
    taker.pos.set(side === 'home' ? -0.45 * this.getAttackDir('home') : -0.45 * this.getAttackDir('away'), 0, 0);
    if (side === 'home') this.activeHomeIdx = 9;
  }

  private positionTeamsForKickoff(): void {
    this.ballPos.set(0, BALL_RADIUS, 0);
    this.ballVel.set(0, 0, 0);
    this.ballSpin = 0;
    this.kickCooldown = 0.2;

    const place = (players: SimPlayer[], side: TeamSide) => {
      const dir = this.getAttackDir(side);
      players.forEach((p) => {
        // Keep inside own half at kickoff
        const rawX = p.baseX * (HALF_LENGTH - 4);
        const clampedX = Math.min(rawX, -2.5);
        p.pos.set(clampedX * dir, 0, p.baseZ * (HALF_WIDTH - 4));
        p.vel.set(0, 0, 0);
        p.facing = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        p.rig.animState = p.bio.role === 'GK' ? 'gk-ready' : 'idle';
        p.rig.animTimer = 0;
        p.gkHoldTimer = 0;
        p.stunTimer = 0;
      });
    };

    place(this.homePlayers, 'home');
    place(this.awayPlayers, 'away');
    this.activeHomeIdx = 9;
  }

  private setupCornerKick(side: TeamSide, ballZSign: number): void {
    const dir = this.getAttackDir(side);
    const goalX = dir * HALF_LENGTH;
    const cornerZ = ballZSign >= 0 ? HALF_WIDTH - 0.45 : -HALF_WIDTH + 0.45;
    const cornerX = goalX - dir * 0.45;

    this.phase = 'corner-kick';
    this.phaseTimer = side === 'home' ? 12 : 1.3;
    this.setPieceTeam = side;
    this.setPieceLabel = `${side === 'home' ? this.homeTeam.shortName : this.awayTeam.shortName} CORNER KICK`;
    this.setPieceSpot.set(cornerX, BALL_RADIUS, cornerZ);

    this.ballPos.copy(this.setPieceSpot);
    this.ballVel.set(0, 0, 0);
    this.ballSpin = 0;

    if (side === 'home') this.stats.homeCorners++;
    else this.stats.awayCorners++;

    // Position takers & box crowd
    const attackers = side === 'home' ? this.homePlayers : this.awayPlayers;
    const defenders = side === 'home' ? this.awayPlayers : this.homePlayers;

    // Kicker
    const taker = attackers[10];
    taker.pos.set(cornerX - dir * 0.5, 0, cornerZ + (cornerZ > 0 ? 0.6 : -0.6));
    taker.facing = Math.atan2(-cornerX, -cornerZ);
    if (side === 'home') this.activeHomeIdx = taker.index;

    // Attackers in penalty box
    attackers.forEach((p, idx) => {
      if (idx === 0 || idx === taker.index) return;
      if (p.bio.role === 'DEF') {
        p.pos.set(0, 0, (idx - 2.5) * 8);
      } else {
        p.pos.set(
          goalX - dir * (7 + (idx % 3) * 3.5),
          0,
          (idx - 7.5) * 4.2,
        );
      }
      p.vel.set(0, 0, 0);
    });

    // Defenders + GK in box
    defenders.forEach((p, idx) => {
      if (idx === 0) {
        p.pos.set(goalX - dir * 1.1, 0, cornerZ > 0 ? 1.1 : -1.1);
      } else {
        p.pos.set(
          goalX - dir * (4.5 + (idx % 4) * 3.2),
          0,
          ((idx % 5) - 2) * 4.5,
        );
      }
      p.vel.set(0, 0, 0);
    });

    this.freeKickAimAngle = Math.atan2(0 - cornerZ, (goalX - dir * 10) - cornerX);
    this.audio.playWhistle('short');
    this.setCommentary(
      `Corner kick for ${side === 'home' ? this.homeTeam.name : this.awayTeam.name}! Players pack the box.`,
      true,
    );
  }

  private setupGoalKick(side: TeamSide): void {
    const dir = this.getAttackDir(side);
    const ownGoalX = -dir * HALF_LENGTH;
    const kickX = ownGoalX + dir * 5.2;

    this.phase = 'goal-kick';
    this.phaseTimer = side === 'home' ? 6 : 1.1;
    this.setPieceTeam = side;
    this.setPieceLabel = 'GOAL KICK';
    this.ballPos.set(kickX, BALL_RADIUS, 0);
    this.ballVel.set(0, 0, 0);
    this.ballSpin = 0;

    const team = side === 'home' ? this.homePlayers : this.awayPlayers;
    const opp = side === 'home' ? this.awayPlayers : this.homePlayers;
    team[0].pos.set(kickX - dir * 0.8, 0, 0);
    team[0].vel.set(0, 0, 0);
    if (side === 'home') this.activeHomeIdx = 0;

    // Push outfielders out of the box
    team.forEach((p, i) => {
      if (i === 0) return;
      p.pos.set(p.baseX * dir * (HALF_LENGTH - 6), 0, p.baseZ * (HALF_WIDTH - 6));
      p.vel.set(0, 0, 0);
    });
    opp.forEach((p, i) => {
      if (i === 0) {
        p.pos.set(dir * (HALF_LENGTH - 1.5), 0, 0);
      } else {
        p.pos.set(-p.baseX * dir * (HALF_LENGTH - 12), 0, p.baseZ * (HALF_WIDTH - 6));
      }
      p.vel.set(0, 0, 0);
    });

    this.audio.playWhistle('short');
  }

  private setupThrowIn(side: TeamSide, x: number, z: number): void {
    const clampedX = THREE.MathUtils.clamp(x, -HALF_LENGTH + 2, HALF_LENGTH - 2);
    const edgeZ = z >= 0 ? HALF_WIDTH : -HALF_WIDTH;

    this.phase = 'throw-in';
    this.phaseTimer = side === 'home' ? 8 : 1.0;
    this.setPieceTeam = side;
    this.setPieceLabel = 'THROW-IN';
    this.ballPos.set(clampedX, 1.35, edgeZ);
    this.ballVel.set(0, 0, 0);
    this.ballSpin = 0;

    const team = side === 'home' ? this.homePlayers : this.awayPlayers;
    // Closest outfield player takes throw
    let best = team[2];
    let bestD = Infinity;
    for (let i = 1; i < team.length; i++) {
      const d = team[i].pos.distanceTo(this.ballPos);
      if (d < bestD) {
        bestD = d;
        best = team[i];
      }
    }
    best.pos.set(clampedX, 0, edgeZ + (edgeZ > 0 ? 0.55 : -0.55));
    best.vel.set(0, 0, 0);
    best.facing = edgeZ > 0 ? Math.PI : 0;
    if (side === 'home') this.activeHomeIdx = best.index;

    this.audio.playWhistle('short');
    this.setCommentary(`Throw-in for ${side === 'home' ? this.homeTeam.name : this.awayTeam.name}.`, false);
  }

  private setupFreeKick(side: TeamSide, spotX: number, spotZ: number): void {
    const dir = this.getAttackDir(side);
    const targetGoalX = dir * HALF_LENGTH;

    this.phase = 'free-kick';
    this.phaseTimer = side === 'home' ? 14 : 1.5;
    this.setPieceTeam = side;
    this.setPieceLabel = `${side === 'home' ? this.homeTeam.shortName : this.awayTeam.shortName} FREE KICK`;
    this.ballPos.set(spotX, BALL_RADIUS, spotZ);
    this.ballVel.set(0, 0, 0);
    this.ballSpin = 0;

    const attackers = side === 'home' ? this.homePlayers : this.awayPlayers;
    const defenders = side === 'home' ? this.awayPlayers : this.homePlayers;

    const taker = attackers[9];
    taker.pos.set(spotX - dir * 0.9, 0, spotZ);
    taker.vel.set(0, 0, 0);
    const toGoalAngle = Math.atan2(targetGoalX - spotX, 0 - spotZ);
    taker.facing = toGoalAngle;
    this.freeKickAimAngle = Math.atan2(0 - spotZ, targetGoalX - spotX);
    if (side === 'home') this.activeHomeIdx = taker.index;

    // Line up 3-man wall 9.15m toward goal
    const wallDist = Math.min(9.15, Math.hypot(targetGoalX - spotX, -spotZ) * 0.65);
    const wallDirX = Math.cos(this.freeKickAimAngle);
    const wallDirZ = Math.sin(this.freeKickAimAngle);
    const perpX = -wallDirZ;
    const perpZ = wallDirX;

    defenders[0].pos.set(targetGoalX - dir * 1.1, 0, THREE.MathUtils.clamp(spotZ * 0.25, -2.5, 2.5));
    for (let w = 1; w <= 3; w++) {
      const offset = (w - 2) * 0.65;
      defenders[w].pos.set(
        spotX + wallDirX * wallDist + perpX * offset,
        0,
        spotZ + wallDirZ * wallDist + perpZ * offset,
      );
      defenders[w].vel.set(0, 0, 0);
      defenders[w].facing = Math.atan2(spotX - defenders[w].pos.x, spotZ - defenders[w].pos.z);
    }

    this.audio.playWhistle('short');
    this.setCommentary(
      `Free kick awarded to ${side === 'home' ? this.homeTeam.name : this.awayTeam.name}! Dangerous position.`,
      true,
    );
  }

  private setupPenaltyKick(side: TeamSide, customLabel?: string): void {
    const dir = this.getAttackDir(side);
    const goalX = dir * HALF_LENGTH;
    const penSpotX = goalX - dir * 11;

    this.phase = 'penalty-kick';
    this.phaseTimer = side === 'home' ? 15 : 1.5;
    this.setPieceTeam = side;
    this.setPieceLabel = customLabel ?? 'PENALTY KICK!';
    this.ballPos.set(penSpotX, BALL_RADIUS, 0);
    this.ballVel.set(0, 0, 0);
    this.ballSpin = 0;
    this.penaltyAim = { x: 0.4, y: 0.35 };

    const attackers = side === 'home' ? this.homePlayers : this.awayPlayers;
    const defenders = side === 'home' ? this.awayPlayers : this.homePlayers;

    // Position all other players outside the box
    attackers.forEach((p, idx) => {
      p.vel.set(0, 0, 0);
      if (idx === 9) {
        p.pos.set(penSpotX - dir * 2.2, 0, 0);
        p.facing = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      } else if (idx === 0) {
        p.pos.set(-goalX + dir * 1.1, 0, 0);
      } else {
        p.pos.set(penSpotX - dir * (10 + (idx % 3) * 3), 0, (idx - 5.5) * 3.8);
      }
    });
    defenders.forEach((p, idx) => {
      p.vel.set(0, 0, 0);
      if (idx === 0) {
        p.pos.set(goalX - dir * 0.55, 0, 0);
        p.facing = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
        p.rig.animState = 'gk-ready';
      } else {
        p.pos.set(penSpotX - dir * (9.5 + (idx % 4) * 2.5), 0, (idx - 5.5) * 4.2);
      }
    });

    if (side === 'home') this.activeHomeIdx = 9;
    this.audio.playWhistle('short');
    this.audio.swellCrowd(0.85, 2.0);
    this.setCommentary(
      `Penalty kick for ${side === 'home' ? this.homeTeam.name : this.awayTeam.name}! Keeper vs Striker.`,
      true,
    );
  }

  private setCommentary(text: string, urgent = false): void {
    this.commentaryText = text;
    this.commentaryUrgent = urgent;
    if (urgent) {
      this.audio.speakCommentary(text, true);
    }
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (this.phase === 'menu' || this.paused) return;
    const code = e.code;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
      e.preventDefault();
    }
    this.audio.unlock();

    if (!this.keys.has(code)) {
      this.keys.add(code);
      if (code === 'KeyQ') {
        this.switchPlayer();
      } else if (code === 'Space') {
        this.beginShootOrTackle();
      } else if (code === 'KeyE') {
        this.beginPassOrPress();
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    const code = e.code;
    this.keys.delete(code);
    if (code === 'Space' && this.isChargingShot) {
      this.releaseShot();
    } else if (code === 'KeyE' && this.isChargingPass) {
      this.releasePass();
    }
  };

  // Virtual touch/mouse control hooks for mobile & on-screen buttons
  public setVirtualMove(x: number, y: number): void {
    this.virtualMove.x = x;
    this.virtualMove.y = y;
  }

  public triggerVirtualAction(action: 'shoot-start' | 'shoot-end' | 'pass-start' | 'pass-end' | 'switch' | 'sprint-start' | 'sprint-end'): void {
    this.audio.unlock();
    if (action === 'switch') this.switchPlayer();
    else if (action === 'shoot-start') this.beginShootOrTackle();
    else if (action === 'shoot-end' && this.isChargingShot) this.releaseShot();
    else if (action === 'pass-start') this.beginPassOrPress();
    else if (action === 'pass-end' && this.isChargingPass) this.releasePass();
    else if (action === 'sprint-start') this.keys.add('ShiftLeft');
    else if (action === 'sprint-end') this.keys.delete('ShiftLeft');
  }

  private getMovementInput(): { x: number; z: number; sprint: boolean } {
    let rawX = this.virtualMove.x;
    let rawY = -this.virtualMove.y; // up is positive forward

    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) rawX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) rawX += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) rawY += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) rawY -= 1;

    const len = Math.hypot(rawX, rawY);
    if (len > 1) {
      rawX /= len;
      rawY /= len;
    }

    // Transform input into horizontal camera space so controls always feel intuitive
    this.camera.getWorldDirection(this._camForward);
    this._camForward.y = 0;
    if (this._camForward.lengthSq() < 0.001) this._camForward.set(0, 0, -1);
    this._camForward.normalize();
    this._camRight.crossVectors(this._camForward, THREE.Object3D.DEFAULT_UP).normalize();

    const worldX = this._camRight.x * rawX + this._camForward.x * rawY;
    const worldZ = this._camRight.z * rawX + this._camForward.z * rawY;
    const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    return { x: worldX, z: worldZ, sprint };
  }

  private switchPlayer(): void {
    if (this.phase !== 'playing') return;
    // Switch to outfield teammate closest to ball (not currently active)
    let bestIdx = this.activeHomeIdx;
    let bestDist = Infinity;
    for (let i = 1; i < this.homePlayers.length; i++) {
      if (i === this.activeHomeIdx) continue;
      const d = this.homePlayers[i].pos.distanceTo(this.ballPos);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    this.activeHomeIdx = bestIdx;
  }

  private beginShootOrTackle(): void {
    const active = this.homePlayers[this.activeHomeIdx];
    const distBall = active.pos.distanceTo(this.ballPos);

    if (
      this.phase === 'corner-kick' ||
      this.phase === 'free-kick' ||
      this.phase === 'penalty-kick' ||
      this.phase === 'goal-kick' ||
      this.phase === 'throw-in'
    ) {
      if (this.setPieceTeam === 'home') {
        this.isChargingShot = true;
        this.shotCharge = 0.15;
      }
      return;
    }

    if (this.phase !== 'playing') return;

    // If user is close to ball or team has ball -> charge shot; otherwise perform tackle!
    if (distBall < 2.2 || this.possessionSide === 'home') {
      this.isChargingShot = true;
      this.shotCharge = 0.12;
    } else {
      this.performTackle(active);
    }
  }

  private beginPassOrPress(): void {
    if (this.phase === 'kickoff' && this.setPieceTeam === 'home') {
      this.executeSetPiecePass('home');
      return;
    }
    if (
      (this.phase === 'corner-kick' ||
        this.phase === 'free-kick' ||
        this.phase === 'goal-kick' ||
        this.phase === 'throw-in') &&
      this.setPieceTeam === 'home'
    ) {
      this.executeSetPiecePass('home');
      return;
    }

    if (this.phase !== 'playing') return;
    const active = this.homePlayers[this.activeHomeIdx];
    if (active.pos.distanceTo(this.ballPos) < 2.4 || this.possessionSide === 'home') {
      this.isChargingPass = true;
      this.passCharge = 0.25;
    } else {
      // Quick switch to nearest defender when pressing E off-ball
      this.switchPlayer();
    }
  }

  private releaseShot(): void {
    this.isChargingShot = false;
    const power = THREE.MathUtils.clamp(this.shotCharge, 0.15, 1.0);
    this.shotCharge = 0;

    if (this.phase === 'penalty-kick' && this.setPieceTeam === 'home') {
      this.executePenaltyShot('home', power);
      return;
    }
    if (this.phase === 'free-kick' && this.setPieceTeam === 'home') {
      this.executeFreeKickShot('home', power);
      return;
    }
    if (this.phase === 'corner-kick' && this.setPieceTeam === 'home') {
      this.executeCornerCross('home', power);
      return;
    }
    if (this.phase === 'goal-kick' && this.setPieceTeam === 'home') {
      this.executeGoalKick('home', power);
      return;
    }
    if (this.phase === 'throw-in' && this.setPieceTeam === 'home') {
      this.executeSetPiecePass('home');
      return;
    }

    if (this.phase !== 'playing') return;
    const active = this.homePlayers[this.activeHomeIdx];
    if (active.pos.distanceTo(this.ballPos) > 2.6) return;

    this.kickBallShot(active, power);
  }

  private releasePass(): void {
    this.isChargingPass = false;
    const power = THREE.MathUtils.clamp(this.passCharge, 0.2, 1.0);
    this.passCharge = 0;
    if (this.phase !== 'playing') return;

    const active = this.homePlayers[this.activeHomeIdx];
    if (active.pos.distanceTo(this.ballPos) > 2.6) return;
    this.kickBallPass(active, power);
  }

  private kickBallShot(player: SimPlayer, power: number): void {
    const dir = this.getAttackDir(player.side);
    const goalX = dir * HALF_LENGTH;
    const move = player.side === 'home' ? this.getMovementInput() : { x: 0, z: 0, sprint: false };

    // Aim toward goal mouth with subtle player directional bias
    let targetZ = move.z * 3.1;
    if (player.side === 'away') {
      targetZ = (Math.random() - 0.5) * 5.8;
    }
    targetZ = THREE.MathUtils.clamp(targetZ, -GOAL_HALF_WIDTH + 0.3, GOAL_HALF_WIDTH - 0.3);

    const dx = goalX - this.ballPos.x;
    const dz = targetZ - this.ballPos.z;
    const dist = Math.hypot(dx, dz) || 1;

    const statBoost = 0.85 + (player.bio.shooting / 100) * 0.3;
    const speed = (20 + power * 18) * statBoost;
    const loft = 2.8 + power * 6.4;

    this.ballVel.set((dx / dist) * speed, loft, (dz / dist) * speed);
    this.ballSpin = move.z * 2.2 * power;
    this.lastTouchSide = player.side;
    this.lastTouchPlayer = player;
    this.possessionSide = null;
    this.kickCooldown = 0.24;

    player.rig.triggerOneShotAnim('kick', 0.35);
    player.facing = Math.atan2(dx, dz);
    this.audio.playKick(power);

    if (player.side === 'home') this.stats.homeShots++;
    else this.stats.awayShots++;

    if (Math.abs(targetZ) <= GOAL_HALF_WIDTH && dist < 35) {
      if (player.side === 'home') this.stats.homeShotsOnTarget++;
      else this.stats.awayShotsOnTarget++;
    }

    if (dist < 28) {
      this.audio.swellCrowd(0.75, 1.4);
      this.setCommentary(`${player.bio.name} unleashes a fierce strike!`, true);
    }
  }

  private findBestPassTarget(player: SimPlayer, inputX: number, inputZ: number): SimPlayer | null {
    const teammates = player.side === 'home' ? this.homePlayers : this.awayPlayers;
    const hasInput = Math.hypot(inputX, inputZ) > 0.2;
    const aimX = hasInput ? inputX : Math.sin(player.facing);
    const aimZ = hasInput ? inputZ : Math.cos(player.facing);

    let best: SimPlayer | null = null;
    let bestScore = -Infinity;

    for (const mate of teammates) {
      if (mate === player) continue;
      const dx = mate.pos.x - player.pos.x;
      const dz = mate.pos.z - player.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 2 || d > 48) continue;

      const dot = (dx / d) * aimX + (dz / d) * aimZ;
      const score = dot * 2.4 - d * 0.032 + (mate.bio.role !== 'GK' ? 0.3 : -0.5);
      if (score > bestScore) {
        bestScore = score;
        best = mate;
      }
    }
    return best;
  }

  private kickBallPass(player: SimPlayer, power: number): void {
    const move = player.side === 'home' ? this.getMovementInput() : { x: 0, z: 0, sprint: false };
    const target = this.findBestPassTarget(player, move.x, move.z);

    let vx = Math.sin(player.facing) * 16;
    let vz = Math.cos(player.facing) * 16;
    let vy = 0.6;

    if (target) {
      const leadX = target.pos.x + target.vel.x * 0.28;
      const leadZ = target.pos.z + target.vel.z * 0.28;
      const dx = leadX - this.ballPos.x;
      const dz = leadZ - this.ballPos.z;
      const d = Math.hypot(dx, dz) || 1;
      const speed = THREE.MathUtils.clamp(11 + d * 0.42 + power * 5, 11, 27);
      vx = (dx / d) * speed;
      vz = (dz / d) * speed;
      vy = d > 22 ? 4.8 : 0.4;
      player.facing = Math.atan2(dx, dz);

      if (player.side === 'home' && target.bio.role !== 'GK') {
        // Smart auto-switch toward receiver on clean pass
        this.activeHomeIdx = target.index;
      }
    }

    this.ballVel.set(vx, vy, vz);
    this.ballSpin = 0;
    this.lastTouchSide = player.side;
    this.lastTouchPlayer = player;
    this.kickCooldown = 0.22;
    player.rig.triggerOneShotAnim('kick', 0.3);
    this.audio.playKick(0.45);

    if (player.side === 'home') this.stats.homePasses++;
    else this.stats.awayPasses++;
  }

  private performTackle(player: SimPlayer): void {
    if (player.tackleCooldown > 0) return;
    player.tackleCooldown = 1.1;
    player.rig.triggerOneShotAnim('tackle', 0.48);

    const dirX = Math.sin(player.facing);
    const dirZ = Math.cos(player.facing);
    player.vel.set(dirX * 11.5, 0, dirZ * 11.5);

    const dist = player.pos.distanceTo(this.ballPos);
    if (dist < 2.25) {
      // Cleanly win the ball!
      this.ballVel.set(dirX * 11, 0.8, dirZ * 11);
      this.lastTouchSide = player.side;
      this.lastTouchPlayer = player;
      this.possessionSide = player.side;
      this.kickCooldown = 0.18;
      this.audio.playKick(0.55);
      if (player.side === 'home') this.stats.homeTackles++;
      else this.stats.awayTackles++;
      this.setCommentary(`Crisp sliding tackle by ${player.bio.name}!`, false);
    } else {
      // Check if collided recklessly with opponent ball-carrier -> potential foul!
      const opps = player.side === 'home' ? this.awayPlayers : this.homePlayers;
      for (const opp of opps) {
        if (opp.pos.distanceTo(player.pos) < 1.35 && opp.pos.distanceTo(this.ballPos) < 2.0) {
          opp.stunTimer = 0.8;
          const oppGoalDir = this.getAttackDir(opp.side);
          const inPenaltyBox =
            Math.abs(opp.pos.x - oppGoalDir * HALF_LENGTH) < 16.5 &&
            Math.abs(opp.pos.z) < 20.16;
          if (Math.random() < 0.48) {
            if (inPenaltyBox) {
              this.setupPenaltyKick(opp.side);
            } else {
              this.setupFreeKick(opp.side, opp.pos.x, opp.pos.z);
            }
          }
          break;
        }
      }
    }
  }

  private executeSetPiecePass(side: TeamSide): void {
    const team = side === 'home' ? this.homePlayers : this.awayPlayers;
    const taker = this.phase === 'kickoff' ? team[9] : this.phase === 'corner-kick' ? team[10] : team[this.activeHomeIdx] || team[9];
    this.phase = 'playing';
    this.aimArrow.visible = false;
    this.penaltyReticle.visible = false;
    this.ballPos.y = BALL_RADIUS;

    if (this.phaseLabelWasCorner()) {
      this.executeCornerCross(side, 0.65);
      return;
    }
    this.kickBallPass(taker, 0.55);
  }

  private phaseLabelWasCorner(): boolean {
    return this.setPieceLabel.includes('CORNER');
  }

  private executeCornerCross(side: TeamSide, power: number): void {
    const dir = this.getAttackDir(side);
    const goalX = dir * HALF_LENGTH;
    const targetX = goalX - dir * (7 + power * 5);
    const targetZ = Math.sin(this.freeKickAimAngle) * 6;

    const dx = targetX - this.ballPos.x;
    const dz = targetZ - this.ballPos.z;
    const d = Math.hypot(dx, dz) || 1;
    const speed = 15 + power * 10;

    this.ballVel.set((dx / d) * speed, 6.2 + power * 3.5, (dz / d) * speed);
    this.ballSpin = (this.ballPos.z > 0 ? -1 : 1) * 2.5;
    this.lastTouchSide = side;
    this.kickCooldown = 0.25;
    this.phase = 'playing';
    this.aimArrow.visible = false;
    this.audio.playKick(0.8);
    this.setCommentary(`Swinging corner whipped into the penalty area!`, true);
  }

  private executeFreeKickShot(side: TeamSide, power: number): void {
    const dir = this.getAttackDir(side);
    const goalX = dir * HALF_LENGTH;
    const speed = 21 + power * 15;
    const vx = Math.cos(this.freeKickAimAngle) * speed;
    const vz = Math.sin(this.freeKickAimAngle) * speed;
    const dist = Math.hypot(goalX - this.ballPos.x, this.ballPos.z);

    this.ballVel.set(vx, 4.2 + power * 4.5, vz);
    this.ballSpin = Math.sin(this.freeKickAimAngle) * -2.2;
    this.lastTouchSide = side;
    this.kickCooldown = 0.25;
    this.phase = 'playing';
    this.aimArrow.visible = false;
    this.audio.playKick(power);

    if (side === 'home') this.stats.homeShots++;
    else this.stats.awayShots++;
    if (dist < 32) this.audio.swellCrowd(0.9, 1.8);
    this.setCommentary(`Up and over the wall!`, true);
  }

  private executeGoalKick(side: TeamSide, power: number): void {
    const dir = this.getAttackDir(side);
    const team = side === 'home' ? this.homePlayers : this.awayPlayers;
    team[0].rig.triggerOneShotAnim('kick', 0.35);

    this.ballVel.set(dir * (20 + power * 11), 7.5 + power * 3.5, (Math.random() - 0.5) * 10);
    this.ballSpin = 0;
    this.lastTouchSide = side;
    this.kickCooldown = 0.3;
    this.phase = 'playing';
    this.aimArrow.visible = false;
    this.audio.playKick(0.85);
  }

  private executePenaltyShot(side: TeamSide, power: number): void {
    const dir = this.getAttackDir(side);
    const goalX = dir * HALF_LENGTH;
    const targetZ = this.penaltyAim.x * (GOAL_HALF_WIDTH - 0.35);
    const targetY = 0.35 + this.penaltyAim.y * (GOAL_HEIGHT - 0.55);

    const dx = goalX - this.ballPos.x;
    const dz = targetZ - this.ballPos.z;
    const d = Math.hypot(dx, dz) || 1;
    const speed = 24 + power * 13;
    const flightTime = d / speed;
    const vy = (targetY - BALL_RADIUS - 0.5 * GRAVITY * flightTime * flightTime) / flightTime;

    const takers = side === 'home' ? this.homePlayers : this.awayPlayers;
    takers[9].rig.triggerOneShotAnim('kick', 0.38);

    this.ballVel.set((dx / d) * speed, vy, (dz / d) * speed);
    this.ballSpin = this.penaltyAim.x * 1.4;
    this.lastTouchSide = side;
    this.lastTouchPlayer = takers[9];
    this.kickCooldown = 0.25;
    this.phase = 'playing';
    this.penaltyReticle.visible = false;
    this.audio.playKick(0.95);
    this.audio.swellCrowd(1.0, 2.0);

    if (side === 'home') this.stats.homeShots++;
    else this.stats.awayShots++;
    this.setCommentary(`${takers[9].bio.name} strikes the penalty!`, true);
  }

  private tick = (): void => {
    if (this.disposed) return;

    const rawDt = this.clock.getDelta();
    const dt = Math.min(rawDt, 0.05);
    const elapsed = this.clock.elapsedTime;

    if (!this.paused) {
      this.stepSimulation(dt, elapsed);
    }

    this.stadium.update(dt, elapsed);
    this.updateCamera(dt, elapsed);
    this.renderer.render(this.scene, this.camera);

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.08) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private stepSimulation(dt: number, elapsed: number): void {
    if (this.phase === 'menu') {
      // Gentle idle animation in stadium background
      for (const p of [...this.homePlayers, ...this.awayPlayers]) {
        p.rig.root.position.copy(p.pos);
        p.rig.root.rotation.y = p.facing;
        p.rig.updateAnimation(dt, 0, false, elapsed);
      }
      this.ballMesh.position.copy(this.ballPos);
      this.ballShadow.position.set(this.ballPos.x, 0.02, this.ballPos.z);
      return;
    }

    if (this.kickCooldown > 0) this.kickCooldown -= dt;

    // Shot & pass charging
    if (this.isChargingShot) {
      this.shotCharge = Math.min(1, this.shotCharge + dt * 1.15);
    }
    if (this.isChargingPass) {
      this.passCharge = Math.min(1, this.passCharge + dt * 1.25);
    }

    // Match Clock progression during active play
    if (this.phase === 'playing' && !this.isPenaltyShootoutOnly) {
      this.halfElapsedReal += dt;
      const halfDur = this.settings.halfDurationSeconds;
      if (this.halfElapsedReal >= halfDur + (this.stoppageMinutes * halfDur) / 45) {
        // End of half when ball is not imminently crossing goal line
        if (Math.abs(this.ballPos.x) < HALF_LENGTH - 8) {
          if (this.half === 1) {
            this.phase = 'halftime';
            this.audio.playWhistle('double');
            this.setCommentary('Half-time whistle! Time for tactical adjustments.', true);
          } else {
            this.phase = 'fulltime';
            this.audio.playWhistle('fulltime');
            this.setCommentary('Full-time! The referee brings a thrilling contest to a close.', true);
          }
          this.emitHud();
          return;
        }
      }
    }

    // Set-piece / celebration timers
    if (this.phase === 'kickoff') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.executeSetPiecePass(this.setPieceTeam);
      }
    } else if (this.phase === 'goal-celebration') {
      this.phaseTimer -= dt;
      this.updateBallPhysics(dt, true);
      if (this.phaseTimer <= 0) {
        if (this.isPenaltyShootoutOnly) {
          this.advanceShootout();
        } else {
          const concededBy: TeamSide = this.lastGoalScorer?.side === 'home' ? 'away' : 'home';
          this.startKickoff(concededBy);
        }
      }
    } else if (
      this.phase === 'corner-kick' ||
      this.phase === 'free-kick' ||
      this.phase === 'penalty-kick' ||
      this.phase === 'goal-kick' ||
      this.phase === 'throw-in'
    ) {
      this.handleSetPieceAiming(dt);
    }

    if (this.phase === 'playing') {
      if (this.possessionSide === 'home') this.stats.homePossessionSeconds += dt;
      else if (this.possessionSide === 'away') this.stats.awayPossessionSeconds += dt;

      this.updateBallPhysics(dt, false);
      this.updatePlayersAIAndInput(dt);
      this.resolvePlayerCollisions();
    }

    // Sync Three.js transforms & procedural animations
    for (const p of this.homePlayers) {
      p.rig.root.position.copy(p.pos);
      p.rig.root.rotation.y = p.facing;
      const isAct = p.index === this.activeHomeIdx && this.phase !== 'goal-celebration';
      const isTarget = p === this.passTargetPlayer && this.possessionSide === 'home';
      p.rig.setActiveIndicator(isAct, isAct ? this.shotCharge : 0, isTarget);
      const speed = Math.hypot(p.vel.x, p.vel.z);
      p.rig.updateAnimation(dt, speed, speed > 7.6, elapsed);
    }
    for (const p of this.awayPlayers) {
      p.rig.root.position.copy(p.pos);
      p.rig.root.rotation.y = p.facing;
      p.rig.setActiveIndicator(false, 0, false);
      const speed = Math.hypot(p.vel.x, p.vel.z);
      p.rig.updateAnimation(dt, speed, speed > 7.6, elapsed);
    }

    this.ballMesh.position.copy(this.ballPos);
    const groundShadowScale = THREE.MathUtils.clamp(1 - this.ballPos.y * 0.06, 0.45, 1.0);
    this.ballShadow.position.set(this.ballPos.x, 0.02, this.ballPos.z);
    this.ballShadow.scale.set(groundShadowScale, groundShadowScale, 1);
  }

  private handleSetPieceAiming(dt: number): void {
    if (this.setPieceTeam === 'away') {
      this.aimArrow.visible = false;
      this.penaltyReticle.visible = false;
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        if (this.phase === 'penalty-kick') {
          this.penaltyAim.x = (Math.random() - 0.5) * 1.4;
          this.penaltyAim.y = 0.2 + Math.random() * 0.55;
          this.executePenaltyShot('away', 0.68);
        } else if (this.phase === 'free-kick') {
          this.executeFreeKickShot('away', 0.72);
        } else if (this.phase === 'corner-kick') {
          this.executeCornerCross('away', 0.7);
        } else if (this.phase === 'goal-kick') {
          this.executeGoalKick('away', 0.65);
        } else {
          this.executeSetPiecePass('away');
        }
      }
      return;
    }

    // User set piece controls
    const move = this.getMovementInput();
    if (this.phase === 'penalty-kick') {
      this.aimArrow.visible = false;
      this.penaltyReticle.visible = true;
      const dir = this.getAttackDir('home');
      const goalX = dir * HALF_LENGTH;

      let ax = 0;
      let ay = 0;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) ax -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ax += 1;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ay += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ay -= 1;
      if (Math.abs(this.virtualMove.x) > 0.1) ax = this.virtualMove.x;
      if (Math.abs(this.virtualMove.y) > 0.1) ay = -this.virtualMove.y;

      this.penaltyAim.x = THREE.MathUtils.clamp(this.penaltyAim.x + ax * dt * 1.35, -0.92, 0.92);
      this.penaltyAim.y = THREE.MathUtils.clamp(this.penaltyAim.y + ay * dt * 1.15, 0.08, 0.92);

      this.penaltyReticle.position.set(
        goalX - dir * 0.08,
        0.35 + this.penaltyAim.y * (GOAL_HEIGHT - 0.55),
        this.penaltyAim.x * (GOAL_HALF_WIDTH - 0.35),
      );
    } else if (this.phase === 'free-kick' || this.phase === 'corner-kick') {
      this.penaltyReticle.visible = false;
      this.aimArrow.visible = true;
      this.freeKickAimAngle += move.z * dt * 1.4;
      this.aimArrow.position.set(this.ballPos.x, 0.05, this.ballPos.z);
      this.aimArrow.rotation.z = -this.freeKickAimAngle;
    } else {
      this.aimArrow.visible = false;
      this.penaltyReticle.visible = false;
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        if (this.phase === 'goal-kick') this.executeGoalKick('home', 0.65);
        else this.executeSetPiecePass('home');
      }
    }
  }

  private updateBallPhysics(dt: number, inGoalCelebration: boolean): void {
    // Gravity & aerodynamic drag
    if (this.ballPos.y > BALL_RADIUS || this.ballVel.y > 0) {
      this.ballVel.y += GRAVITY * dt;
      // Magnus curve perpendicular to horizontal velocity
      if (Math.abs(this.ballSpin) > 0.01) {
        this.ballVel.x += -this.ballVel.z * this.ballSpin * 0.16 * dt;
        this.ballVel.z += this.ballVel.x * this.ballSpin * 0.16 * dt;
        this.ballSpin *= Math.exp(-0.9 * dt);
      }
    }

    this.ballPos.addScaledVector(this.ballVel, dt);

    // Ball roll rotation
    const horizSpeed = Math.hypot(this.ballVel.x, this.ballVel.z);
    if (horizSpeed > 0.05) {
      this._v1.set(this.ballVel.z, 0, -this.ballVel.x).normalize();
      this.ballMesh.rotateOnWorldAxis(this._v1, (horizSpeed * dt) / BALL_RADIUS);
    }

    // Turf bounce & rolling friction
    if (this.ballPos.y <= BALL_RADIUS) {
      this.ballPos.y = BALL_RADIUS;
      if (this.ballVel.y < -1.4) {
        this.ballVel.y = -this.ballVel.y * 0.56;
        this.ballVel.x *= 0.92;
        this.ballVel.z *= 0.92;
      } else {
        this.ballVel.y = 0;
        const drag = Math.exp(-1.55 * dt);
        this.ballVel.x *= drag;
        this.ballVel.z *= drag;
      }
    } else {
      // Air drag
      this.ballVel.x *= Math.exp(-0.22 * dt);
      this.ballVel.z *= Math.exp(-0.22 * dt);
    }

    // Goalpost & Crossbar collisions
    for (const sign of [-1, 1]) {
      const gx = sign * HALF_LENGTH;
      // Left & right posts
      for (const pz of [-GOAL_HALF_WIDTH, GOAL_HALF_WIDTH]) {
        if (this.ballPos.y <= GOAL_HEIGHT + BALL_RADIUS) {
          const dx = this.ballPos.x - gx;
          const dz = this.ballPos.z - pz;
          const dist = Math.hypot(dx, dz);
          const minDist = BALL_RADIUS + 0.065;
          if (dist < minDist && dist > 0.0001) {
            const nx = dx / dist;
            const nz = dz / dist;
            this.ballPos.x = gx + nx * minDist;
            this.ballPos.z = pz + nz * minDist;
            const vn = this.ballVel.x * nx + this.ballVel.z * nz;
            if (vn < 0) {
              this.ballVel.x -= 1.75 * vn * nx;
              this.ballVel.z -= 1.75 * vn * nz;
              this.audio.playPostHit();
              this.setCommentary('Off the woodwork! Inches away!', true);
            }
          }
        }
      }
      // Crossbar
      if (Math.abs(this.ballPos.z) <= GOAL_HALF_WIDTH) {
        const dx = this.ballPos.x - gx;
        const dy = this.ballPos.y - GOAL_HEIGHT;
        const dist = Math.hypot(dx, dy);
        const minDist = BALL_RADIUS + 0.065;
        if (dist < minDist && dist > 0.0001) {
          const nx = dx / dist;
          const ny = dy / dist;
          this.ballPos.x = gx + nx * minDist;
          this.ballPos.y = GOAL_HEIGHT + ny * minDist;
          const vn = this.ballVel.x * nx + this.ballVel.y * ny;
          if (vn < 0) {
            this.ballVel.x -= 1.75 * vn * nx;
            this.ballVel.y -= 1.75 * vn * ny;
            this.audio.playPostHit();
            this.setCommentary('Clangs off the crossbar!', true);
          }
        }
      }
    }

    if (inGoalCelebration) {
      // Keep ball softly inside the goal net
      const sign = this.ballPos.x >= 0 ? 1 : -1;
      const maxDepth = HALF_LENGTH + GOAL_DEPTH - BALL_RADIUS - 0.12;
      if (Math.abs(this.ballPos.x) > maxDepth) {
        this.ballPos.x = sign * maxDepth;
        this.ballVel.x *= -0.25;
      }
      this.ballPos.z = THREE.MathUtils.clamp(
        this.ballPos.z,
        -GOAL_HALF_WIDTH + BALL_RADIUS,
        GOAL_HALF_WIDTH - BALL_RADIUS,
      );
      this.ballPos.y = Math.min(this.ballPos.y, GOAL_HEIGHT - BALL_RADIUS);
      this.ballVel.multiplyScalar(Math.exp(-3.2 * dt));
      return;
    }

    // Check Goal / Out-of-bounds
    const inGoalMouthZ = Math.abs(this.ballPos.z) < GOAL_HALF_WIDTH - 0.1;
    const underBar = this.ballPos.y < GOAL_HEIGHT - 0.08;

    if (Math.abs(this.ballPos.x) > HALF_LENGTH + BALL_RADIUS * 0.45) {
      if (inGoalMouthZ && underBar) {
        const scoredInPositiveGoal = this.ballPos.x > 0;
        const homeAttacksPos = this.getAttackDir('home') > 0;
        const scoringSide: TeamSide = scoredInPositiveGoal === homeAttacksPos ? 'home' : 'away';
        this.handleGoalScored(scoringSide, scoredInPositiveGoal ? 'away' : 'home');
      } else {
        // Ball crossed endline (Corner or Goal Kick)
        const crossedPosGoal = this.ballPos.x > 0;
        const defendingSide: TeamSide =
          crossedPosGoal === (this.getAttackDir('home') > 0) ? 'away' : 'home';
        if (this.isPenaltyShootoutOnly) {
          this.setCommentary('Saved or wide! Next penalty.', true);
          this.advanceShootout();
          return;
        }
        if (this.lastTouchSide === defendingSide) {
          const attackingSide: TeamSide = defendingSide === 'home' ? 'away' : 'home';
          this.setupCornerKick(attackingSide, this.ballPos.z);
        } else {
          this.setupGoalKick(defendingSide);
        }
      }
      return;
    }

    // Sideline check -> Throw-in
    if (Math.abs(this.ballPos.z) > HALF_WIDTH + BALL_RADIUS * 0.6) {
      if (this.isPenaltyShootoutOnly) {
        this.advanceShootout();
        return;
      }
      const nextSide: TeamSide = this.lastTouchSide === 'home' ? 'away' : 'home';
      this.setupThrowIn(nextSide, this.ballPos.x, this.ballPos.z);
    }
  }

  private handleGoalScored(scoringSide: TeamSide, netEnd: 'home' | 'away'): void {
    this.phase = 'goal-celebration';
    this.phaseTimer = 3.2;
    this.aimArrow.visible = false;
    this.penaltyReticle.visible = false;

    if (scoringSide === 'home') this.stats.homeGoals++;
    else this.stats.awayGoals++;

    const scorer =
      this.lastTouchPlayer && this.lastTouchPlayer.side === scoringSide
        ? this.lastTouchPlayer
        : scoringSide === 'home'
          ? this.homePlayers[9]
          : this.awayPlayers[9];

    const minute = this.getCurrentMatchMinute();
    this.lastGoalScorer = {
      name: scorer.bio.name,
      number: scorer.bio.number,
      minute,
      side: scoringSide,
    };

    const teamName = scoringSide === 'home' ? this.homeTeam.name : this.awayTeam.name;
    this.stadium.rippleNet(netEnd, this.ballPos.z, this.ballPos.y, 0.95);
    this.stadium.triggerCrowdExcitement(1.4);
    this.audio.playWhistle('short');
    this.audio.playGoalCelebration();
    this.setCommentary(
      `GOAL! ${scorer.bio.name} finds the back of the net for ${teamName}! (${minute}')`,
      true,
    );

    // Celebrate animation on scoring team
    const celebrators = scoringSide === 'home' ? this.homePlayers : this.awayPlayers;
    celebrators.forEach((p, idx) => {
      if (idx > 0) p.rig.animState = 'celebrate';
    });
    this.emitHud();
  }

  private advanceShootout(): void {
    if (this.shootoutTurn === 'home') {
      this.shootoutTurn = 'away';
      this.setupPenaltyKick('away', `PENALTY SHOOTOUT — ROUND ${this.shootoutRound}`);
    } else {
      this.shootoutRound++;
      if (this.shootoutRound > 5 && this.stats.homeGoals !== this.stats.awayGoals) {
        this.phase = 'fulltime';
        this.audio.playWhistle('fulltime');
        this.setCommentary('The penalty shootout is decided!', true);
        return;
      }
      this.shootoutTurn = 'home';
      this.setupPenaltyKick('home', `PENALTY SHOOTOUT — ROUND ${this.shootoutRound}`);
    }
  }

  private updatePlayersAIAndInput(dt: number): void {
    const move = this.getMovementInput();
    const active = this.homePlayers[this.activeHomeIdx];
    this.passTargetPlayer = this.findBestPassTarget(active, move.x, move.z);

    const diffScale =
      this.settings.difficulty === 'amateur'
        ? 0.78
        : this.settings.difficulty === 'pro'
          ? 0.96
          : 1.12;

    // Identify nearest AI chaser on away team & home AI support
    let awayChaser = this.awayPlayers[9];
    let awayBestD = Infinity;
    for (let i = 1; i < this.awayPlayers.length; i++) {
      const d = this.awayPlayers[i].pos.distanceTo(this.ballPos);
      if (d < awayBestD) {
        awayBestD = d;
        awayChaser = this.awayPlayers[i];
      }
    }

    const updateTeam = (players: SimPlayer[], side: TeamSide) => {
      const dir = this.getAttackDir(side);
      const teamFactor = side === 'away' ? diffScale : 1.0;

      for (const p of players) {
        if (p.tackleCooldown > 0) p.tackleCooldown -= dt;
        if (p.stunTimer > 0) {
          p.stunTimer -= dt;
          p.vel.multiplyScalar(Math.exp(-6 * dt));
          p.pos.addScaledVector(p.vel, dt);
          continue;
        }

        // Goalkeeper AI
        if (p.bio.role === 'GK') {
          this.updateGoalkeeperAI(p, side, dir, dt, teamFactor);
          continue;
        }

        const isUserControlled = side === 'home' && p.index === this.activeHomeIdx;
        const maxWalk = 6.2 + (p.bio.pace / 100) * 1.4;
        const maxSprint = 8.4 + (p.bio.pace / 100) * 2.1;

        if (isUserControlled) {
          const canSprint = move.sprint && p.stamina > 6;
          const speed = canSprint ? maxSprint : maxWalk;
          if (canSprint && (Math.abs(move.x) > 0.1 || Math.abs(move.z) > 0.1)) {
            p.stamina = Math.max(0, p.stamina - dt * 19);
          } else {
            p.stamina = Math.min(100, p.stamina + dt * 11);
          }

          if (p.rig.animState !== 'tackle') {
            this._v1.set(move.x * speed, 0, move.z * speed);
            p.vel.lerp(this._v1, 1 - Math.exp(-12 * dt));
          } else {
            p.vel.multiplyScalar(Math.exp(-4.5 * dt));
          }

          if (Math.hypot(p.vel.x, p.vel.z) > 0.35) {
            p.facing = Math.atan2(p.vel.x, p.vel.z);
          }

          p.pos.addScaledVector(p.vel, dt);
          this.clampPlayerToPitch(p);
          this.handlePlayerBallDribble(p, dt);
          continue;
        }

        // Autonomous AI teammate / opponent
        p.stamina = Math.min(100, p.stamina + dt * 8);
        const anchorX = p.baseX * dir * (HALF_LENGTH - 7) + this.ballPos.x * 0.42;
        const anchorZ = p.baseZ * (HALF_WIDTH - 6) + this.ballPos.z * 0.28;

        let targetX = THREE.MathUtils.clamp(anchorX, -HALF_LENGTH + 3, HALF_LENGTH - 3);
        let targetZ = THREE.MathUtils.clamp(anchorZ, -HALF_WIDTH + 2, HALF_WIDTH - 2);
        let desiredSpeed = maxWalk * 0.86;

        const isAwayChaser = side === 'away' && p === awayChaser;
        const isHomeSupportChaser =
          side === 'home' &&
          this.possessionSide !== 'home' &&
          p.pos.distanceTo(this.ballPos) < 14 &&
          p.index !== this.activeHomeIdx;

        if (isAwayChaser || (isHomeSupportChaser && p.bio.role !== 'DEF')) {
          targetX = this.ballPos.x;
          targetZ = this.ballPos.z;
          desiredSpeed = maxSprint * 0.9 * teamFactor;
        } else if (this.possessionSide === side && p.bio.role === 'FWD') {
          // Make intelligent attacking runs
          targetX = THREE.MathUtils.clamp(targetX + dir * 11, -HALF_LENGTH + 5, HALF_LENGTH - 5);
        }

        const dx = targetX - p.pos.x;
        const dz = targetZ - p.pos.z;
        const dist = Math.hypot(dx, dz);

        if (dist > 0.6) {
          const s = Math.min(desiredSpeed, dist * 3.0);
          this._v1.set((dx / dist) * s, 0, (dz / dist) * s);
          p.vel.lerp(this._v1, 1 - Math.exp(-8 * dt));
          p.facing = Math.atan2(dx, dz);
        } else {
          p.vel.multiplyScalar(Math.exp(-8 * dt));
        }

        p.pos.addScaledVector(p.vel, dt);
        this.clampPlayerToPitch(p);
        this.handlePlayerBallDribble(p, dt);

        // Opponent AI decision-making when possessing ball
        if (side === 'away' && p.pos.distanceTo(this.ballPos) < 1.35 && this.kickCooldown <= 0) {
          const goalX = dir * HALF_LENGTH;
          const distToGoal = Math.hypot(goalX - p.pos.x, p.pos.z);

          // Shoot if in range!
          if (distToGoal < 24 && Math.random() < 0.08 * teamFactor) {
            this.kickBallShot(p, 0.58 + Math.random() * 0.34);
          } else {
            // Check if pressured by Home player -> pass!
            const pressured = active.pos.distanceTo(p.pos) < 4.5;
            if ((pressured && Math.random() < 0.14 * teamFactor) || Math.random() < 0.015) {
              this.kickBallPass(p, 0.55);
            } else {
              // Dribble toward Home goal
              const gx = goalX - p.pos.x;
              const gz = (Math.sin(p.index + this.halfElapsedReal) * 9) - p.pos.z;
              const gd = Math.hypot(gx, gz) || 1;
              p.vel.set((gx / gd) * maxWalk * teamFactor, 0, (gz / gd) * maxWalk * teamFactor);
              p.facing = Math.atan2(gx, gz);
            }
          }
        }
      }
    };

    updateTeam(this.homePlayers, 'home');
    updateTeam(this.awayPlayers, 'away');
  }

  private updateGoalkeeperAI(
    gk: SimPlayer,
    side: TeamSide,
    dir: number,
    dt: number,
    teamFactor: number,
  ): void {
    const ownGoalX = -dir * HALF_LENGTH;
    const baseLineX = ownGoalX + dir * 1.15;

    // If GK just caught the ball, hold briefly then distribute cleanly
    if (gk.gkHoldTimer > 0) {
      gk.gkHoldTimer -= dt;
      this.ballPos.set(gk.pos.x + dir * 0.55, 0.95, gk.pos.z);
      this.ballVel.set(0, 0, 0);
      gk.vel.set(0, 0, 0);
      if (gk.gkHoldTimer <= 0) {
        this.kickBallPass(gk, 0.72);
        this.setCommentary(`${gk.bio.name} distributes quickly from the back.`, false);
      }
      return;
    }

    // Track angle between ball & goal mouth
    const ballDistToGoal = Math.abs(this.ballPos.x - ownGoalX);
    const stepOut = ballDistToGoal < 18 ? THREE.MathUtils.clamp((18 - ballDistToGoal) * 0.16, 0, 3.2) : 0;
    const targetX = ownGoalX + dir * (1.15 + stepOut);
    const targetZ = THREE.MathUtils.clamp(this.ballPos.z * 0.34, -GOAL_HALF_WIDTH + 0.55, GOAL_HALF_WIDTH - 0.55);

    // Detect incoming shot heading toward own goal
    const ballMovingTowardGoal = (this.ballVel.x * -dir) > 8.5 && ballDistToGoal < 28;
    let diveTargetZ = targetZ;
    let maxGkSpeed = 6.2 * teamFactor;

    if (ballMovingTowardGoal) {
      const timeToLine = Math.abs((gk.pos.x - this.ballPos.x) / (this.ballVel.x || 0.01));
      if (timeToLine > 0 && timeToLine < 1.3) {
        diveTargetZ = THREE.MathUtils.clamp(
          this.ballPos.z + this.ballVel.z * timeToLine,
          -GOAL_HALF_WIDTH - 0.4,
          GOAL_HALF_WIDTH + 0.4,
        );
        maxGkSpeed = 9.8 * teamFactor;

        if (
          Math.abs(diveTargetZ - gk.pos.z) > 0.75 &&
          gk.rig.animTimer <= 0 &&
          timeToLine < 0.55
        ) {
          const diveLeft = (diveTargetZ - gk.pos.z) * dir > 0;
          gk.rig.triggerOneShotAnim(diveLeft ? 'gk-dive-left' : 'gk-dive-right', 0.72);
        }
      }
    }

    const dx = targetX - gk.pos.x;
    const dz = diveTargetZ - gk.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.08) {
      const s = Math.min(maxGkSpeed, d * 6.0);
      gk.vel.set((dx / d) * s, 0, (dz / d) * s);
      gk.pos.addScaledVector(gk.vel, dt);
    } else {
      gk.vel.multiplyScalar(Math.exp(-10 * dt));
    }

    gk.facing = Math.atan2(this.ballPos.x - gk.pos.x, this.ballPos.z - gk.pos.z);

    // Goalkeeper save / catch check
    if (this.kickCooldown <= 0 && this.ballPos.y < 2.35) {
      const reachZ = gk.rig.animTimer > 0 ? 1.45 : 0.92;
      const reachX = 0.95;
      if (
        Math.abs(this.ballPos.x - gk.pos.x) < reachX &&
        Math.abs(this.ballPos.z - gk.pos.z) < reachZ
      ) {
        const ballSpeed = this.ballVel.length();
        this.lastTouchSide = side;
        this.lastTouchPlayer = gk;
        this.kickCooldown = 0.35;

        if (ballSpeed > 15.5) {
          // Dramatic diving parry deflection!
          this.ballVel.x = dir * (6.5 + Math.random() * 4.5);
          this.ballVel.z = (this.ballPos.z >= gk.pos.z ? 1 : -1) * (6.0 + Math.random() * 5.0);
          this.ballVel.y = 2.6;
          this.possessionSide = null;
          this.audio.playKick(0.6);
          this.audio.swellCrowd(0.9, 1.6);
          this.stadium.triggerCrowdExcitement(0.8);
          this.setCommentary(`Sensational save by ${gk.bio.name}!`, true);
        } else {
          // Clean catch!
          gk.gkHoldTimer = 1.05;
          this.possessionSide = side;
          this.audio.swellCrowd(0.4, 1.0);
          this.setCommentary(`${gk.bio.name} gathers it safely.`, false);
        }
      }
    }

    // Keep GK near goal area
    gk.pos.x = THREE.MathUtils.clamp(
      gk.pos.x,
      Math.min(baseLineX, ownGoalX + dir * 5.5),
      Math.max(baseLineX, ownGoalX + dir * 5.5),
    );
  }

  private handlePlayerBallDribble(p: SimPlayer, dt: number): void {
    if (this.kickCooldown > 0 || this.ballPos.y > 1.05) return;
    const dist = p.pos.distanceTo(this.ballPos);
    if (dist < 1.02) {
      this.possessionSide = p.side;
      this.lastTouchSide = p.side;
      this.lastTouchPlayer = p;

      // Gently guide ball just ahead of player's boots
      const forwardX = Math.sin(p.facing);
      const forwardZ = Math.cos(p.facing);
      const playerSpeed = Math.hypot(p.vel.x, p.vel.z);

      const targetX = p.pos.x + forwardX * 0.62;
      const targetZ = p.pos.z + forwardZ * 0.62;
      const blend = 1 - Math.exp(-15 * dt);
      this.ballPos.x = THREE.MathUtils.lerp(this.ballPos.x, targetX, blend);
      this.ballPos.z = THREE.MathUtils.lerp(this.ballPos.z, targetZ, blend);
      this.ballVel.x = p.vel.x * 1.06 + forwardX * (playerSpeed > 1 ? 0.6 : 0);
      this.ballVel.z = p.vel.z * 1.06 + forwardZ * (playerSpeed > 1 ? 0.6 : 0);
    }
  }

  private resolvePlayerCollisions(): void {
    const all = [...this.homePlayers, ...this.awayPlayers];
    const minDist = 0.88;
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i];
        const b = all[j];
        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < minDist * minDist && dSq > 0.0001) {
          const d = Math.sqrt(dSq);
          const overlap = (minDist - d) * 0.5;
          const nx = dx / d;
          const nz = dz / d;
          a.pos.x -= nx * overlap;
          a.pos.z -= nz * overlap;
          b.pos.x += nx * overlap;
          b.pos.z += nz * overlap;
        }
      }
    }
  }

  private clampPlayerToPitch(p: SimPlayer): void {
    p.pos.x = THREE.MathUtils.clamp(p.pos.x, -HALF_LENGTH - 2.5, HALF_LENGTH + 2.5);
    p.pos.z = THREE.MathUtils.clamp(p.pos.z, -HALF_WIDTH - 2.5, HALF_WIDTH + 2.5);
  }

  private updateCamera(dt: number, elapsed: number): void {
    if (this.phase === 'menu') {
      // Sweeping stadium helicopter flyover
      const angle = elapsed * 0.14;
      this._v1.set(Math.cos(angle) * 62, 26 + Math.sin(elapsed * 0.25) * 4, Math.sin(angle) * 44);
      this._v2.set(0, 2, 0);
      this.camera.position.lerp(this._v1, 1 - Math.exp(-3 * dt));
      this._camLook.lerp(this._v2, 1 - Math.exp(-3 * dt));
      this.camera.lookAt(this._camLook);
      return;
    }

    if (this.phase === 'penalty-kick') {
      const dir = this.getAttackDir(this.setPieceTeam);
      this._v1.set(this.ballPos.x - dir * 8.5, 3.2, 0.6);
      this._v2.set(dir * HALF_LENGTH, 1.3, this.penaltyAim.x * 1.4);
      this.camera.position.lerp(this._v1, 1 - Math.exp(-6 * dt));
      this._camLook.lerp(this._v2, 1 - Math.exp(-6 * dt));
      this.camera.lookAt(this._camLook);
      return;
    }

    if (this.phase === 'corner-kick' && this.setPieceTeam === 'home') {
      const dir = this.getAttackDir('home');
      this._v1.set(this.ballPos.x - dir * 6.5, 4.2, this.ballPos.z + (this.ballPos.z > 0 ? 5.5 : -5.5));
      this._v2.set(dir * (HALF_LENGTH - 8), 1.0, 0);
      this.camera.position.lerp(this._v1, 1 - Math.exp(-5 * dt));
      this._camLook.lerp(this._v2, 1 - Math.exp(-5 * dt));
      this.camera.lookAt(this._camLook);
      return;
    }

    const active = this.homePlayers[this.activeHomeIdx];
    const mode = this.settings.cameraMode;

    if (mode === 'third-person') {
      const dir = this.getAttackDir('home');
      const focusX = THREE.MathUtils.lerp(active.pos.x, this.ballPos.x, 0.45);
      const focusZ = THREE.MathUtils.lerp(active.pos.z, this.ballPos.z, 0.45);
      this._v1.set(focusX - dir * 15, 7.6, focusZ * 0.72);
      this._v2.set(focusX + dir * 9, 1.1, focusZ * 0.85);
    } else if (mode === 'dynamic-wide') {
      this._v1.set(this.ballPos.x * 0.62, 24, 38 + this.ballPos.z * 0.25);
      this._v2.set(this.ballPos.x * 0.85, 0.8, this.ballPos.z * 0.55);
    } else {
      // Broadcast Tele (classic FIFA TV angle)
      const boxZoom = Math.abs(this.ballPos.x) > 30 ? 3.5 : 0;
      this._v1.set(this.ballPos.x * 0.72, 21.5 - boxZoom * 0.4, 31 - boxZoom + this.ballPos.z * 0.35);
      this._v2.set(this.ballPos.x * 0.9, 0.8, this.ballPos.z * 0.6);
    }

    // Subtle FOV kick on sprint or high-speed ball
    const activeSpeed = Math.hypot(active.vel.x, active.vel.z);
    const targetFov = activeSpeed > 8 ? 50 : 46;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
      this.camera.updateProjectionMatrix();
    }

    const dampK = mode === 'third-person' ? 5.5 : 4.5;
    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this._v1.x, dampK, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this._v1.y, dampK, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this._v1.z, dampK, dt);

    this._camLook.x = THREE.MathUtils.damp(this._camLook.x, this._v2.x, dampK + 1.5, dt);
    this._camLook.y = THREE.MathUtils.damp(this._camLook.y, this._v2.y, dampK + 1.5, dt);
    this._camLook.z = THREE.MathUtils.damp(this._camLook.z, this._v2.z, dampK + 1.5, dt);
    this.camera.lookAt(this._camLook);
  }

  private getCurrentMatchMinute(): number {
    if (this.isPenaltyShootoutOnly) return 120;
    const halfBase = this.half === 1 ? 0 : 45;
    const progress = this.halfElapsedReal / this.settings.halfDurationSeconds;
    return Math.min(90 + this.stoppageMinutes, halfBase + Math.floor(progress * 45));
  }

  private emitHud(): void {
    const active = this.homePlayers[this.activeHomeIdx] || this.homePlayers[0];
    const halfBase = this.half === 1 ? 0 : 45;
    const progress = this.halfElapsedReal / this.settings.halfDurationSeconds;
    const totalMatchSecs = Math.floor(progress * 45 * 60);
    const matchMinute = this.isPenaltyShootoutOnly
      ? 120
      : halfBase + Math.floor(totalMatchSecs / 60);
    const matchSecond = this.isPenaltyShootoutOnly ? 0 : totalMatchSecs % 60;

    const radar: MatchHudSnapshot['radar'] = [
      ...this.homePlayers.map((p) => ({
        x: p.pos.x,
        z: p.pos.z,
        side: 'home' as const,
        isActive: p.index === this.activeHomeIdx,
      })),
      ...this.awayPlayers.map((p) => ({
        x: p.pos.x,
        z: p.pos.z,
        side: 'away' as const,
      })),
      { x: this.ballPos.x, z: this.ballPos.z, side: 'ball' as const },
    ];

    this.onHudUpdate({
      phase: this.phase,
      half: this.half,
      matchMinute,
      matchSecond,
      stoppageMinutes: this.stoppageMinutes,
      stats: { ...this.stats },
      activePlayerName: active.bio.name,
      activePlayerNumber: active.bio.number,
      activePlayerRole: active.bio.role,
      activePlayerStamina: Math.round(active.stamina),
      shotCharge: this.shotCharge,
      setPieceTeam: this.setPieceTeam,
      setPieceLabel: this.setPieceLabel,
      commentaryText: this.commentaryText,
      commentaryUrgent: this.commentaryUrgent,
      lastGoalScorer: this.lastGoalScorer,
      radar,
      isUserPossession: this.possessionSide === 'home',
      penaltyAim: { ...this.penaltyAim },
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);

    [...this.homePlayers, ...this.awayPlayers].forEach((p) => p.rig.dispose());
    this.stadium.dispose();
    this.ballTex.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
