export type TeamSide = 'home' | 'away';

export type FormationId = '4-3-3' | '4-4-2' | '3-5-2' | '4-2-3-1';

export type CameraMode = 'broadcast' | 'third-person' | 'dynamic-wide';

export type Difficulty = 'amateur' | 'pro' | 'world-class';

export type LightingPreset = 'night' | 'sunset' | 'daylight';

export type PlayerRole = 'GK' | 'DEF' | 'MID' | 'FWD';

export interface PlayerBio {
  id: string;
  name: string;
  number: number;
  role: PlayerRole;
  pace: number; // 1-99
  shooting: number; // 1-99
  passing: number; // 1-99
  defending: number; // 1-99
  skinColor: string;
  hairColor: string;
}

export interface TeamKit {
  primary: string;
  secondary: string;
  shorts: string;
  socks: string;
  gkPrimary: string;
  gkSecondary: string;
  pattern: 'solid' | 'stripes' | 'sash' | 'hoops';
}

export interface TeamConfig {
  id: string;
  name: string;
  shortName: string;
  league: string;
  rating: {
    att: number;
    mid: number;
    def: number;
  };
  kit: TeamKit;
  roster: PlayerBio[];
}

export interface FormationSlot {
  role: PlayerRole;
  label: string;
  /** Normalized pitch position for home team attacking +X (-1..1 in X, -1..1 in Z) */
  x: number;
  z: number;
}

export type MatchPhase =
  | 'menu'
  | 'kickoff'
  | 'playing'
  | 'goal-celebration'
  | 'set-piece-intro'
  | 'corner-kick'
  | 'free-kick'
  | 'penalty-kick'
  | 'goal-kick'
  | 'throw-in'
  | 'halftime'
  | 'fulltime';

export interface MatchStats {
  homeGoals: number;
  awayGoals: number;
  homeShots: number;
  awayShots: number;
  homeShotsOnTarget: number;
  awayShotsOnTarget: number;
  homePossessionSeconds: number;
  awayPossessionSeconds: number;
  homePasses: number;
  awayPasses: number;
  homeTackles: number;
  awayTackles: number;
  homeCorners: number;
  awayCorners: number;
}

export interface RadarDot {
  x: number; // -52.5 .. 52.5
  z: number; // -34 .. 34
  side: TeamSide | 'ball';
  isActive?: boolean;
}

export interface MatchHudSnapshot {
  phase: MatchPhase;
  half: 1 | 2;
  matchMinute: number; // 0..90+
  matchSecond: number; // 0..59
  stoppageMinutes: number;
  stats: MatchStats;
  activePlayerName: string;
  activePlayerNumber: number;
  activePlayerRole: PlayerRole;
  activePlayerStamina: number; // 0..100
  shotCharge: number; // 0..1
  setPieceTeam: TeamSide;
  setPieceLabel: string;
  commentaryText: string;
  commentaryUrgent: boolean;
  lastGoalScorer: {
    name: string;
    number: number;
    minute: number;
    side: TeamSide;
  } | null;
  radar: RadarDot[];
  isUserPossession: boolean;
  penaltyAim: { x: number; y: number }; // -1..1
}

export interface GameSettings {
  halfDurationSeconds: number; // 90, 150, 240 (real seconds per 45 match minutes)
  difficulty: Difficulty;
  cameraMode: CameraMode;
  lighting: LightingPreset;
  soundEnabled: boolean;
  commentaryEnabled: boolean;
  crowdVolume: number; // 0..1
  showVirtualControls: 'auto' | 'always' | 'off';
}

export const DEFAULT_SETTINGS: GameSettings = {
  halfDurationSeconds: 120,
  difficulty: 'pro',
  cameraMode: 'broadcast',
  lighting: 'night',
  soundEnabled: true,
  commentaryEnabled: true,
  crowdVolume: 0.7,
  showVirtualControls: 'auto',
};
