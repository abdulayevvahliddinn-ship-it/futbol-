import { useCallback, useEffect, useRef, useState } from 'react';
import { MainMenu } from './components/MainMenu';
import { MatchHud } from './components/MatchHud';
import { FootballEngine } from './game/FootballEngine';
import { TEAMS } from './game/teams';
import {
  DEFAULT_SETTINGS,
  FormationId,
  GameSettings,
  MatchHudSnapshot,
  TeamConfig,
} from './game/types';

const SETTINGS_STORAGE_KEY = 'pitch-elite-26-settings-v1';

function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

const INITIAL_HUD: MatchHudSnapshot = {
  phase: 'menu',
  half: 1,
  matchMinute: 0,
  matchSecond: 0,
  stoppageMinutes: 2,
  stats: {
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
  },
  activePlayerName: 'Mbappe',
  activePlayerNumber: 9,
  activePlayerRole: 'FWD',
  activePlayerStamina: 100,
  shotCharge: 0,
  setPieceTeam: 'home',
  setPieceLabel: '',
  commentaryText: '',
  commentaryUrgent: false,
  lastGoalScorer: null,
  radar: [],
  isUserPossession: false,
  penaltyAim: { x: 0.45, y: 0.35 },
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<FootballEngine | null>(null);

  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [homeTeam, setHomeTeam] = useState<TeamConfig>(TEAMS[0]);
  const [awayTeam, setAwayTeam] = useState<TeamConfig>(TEAMS[1]);
  const [homeFormation, setHomeFormation] = useState<FormationId>('4-3-3');
  const [awayFormation, setAwayFormation] = useState<FormationId>('4-3-3');
  const [hud, setHud] = useState<MatchHudSnapshot>(INITIAL_HUD);
  const [paused, setPaused] = useState(false);
  const [lastModeShootout, setLastModeShootout] = useState(false);
  const [webglError, setWebglError] = useState(false);

  // Mount isolated Three.js WebGL engine once
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;
    try {
      const engine = new FootballEngine(mount, loadSettings(), (snap) => {
        setHud(snap);
      });
      engineRef.current = engine;
      return () => {
        engine.dispose();
        engineRef.current = null;
      };
    } catch {
      setWebglError(true);
    }
  }, []);

  // Sync teams & formations to engine
  useEffect(() => {
    engineRef.current?.setTeamsAndFormations(
      homeTeam,
      awayTeam,
      homeFormation,
      awayFormation,
    );
  }, [homeTeam, awayTeam, homeFormation, awayFormation]);

  // Sync settings to engine & localStorage
  useEffect(() => {
    engineRef.current?.applySettings(settings);
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota issues
    }
  }, [settings]);

  // Escape key toggles Pause during active match
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && hud.phase !== 'menu' && hud.phase !== 'halftime' && hud.phase !== 'fulltime') {
        setPaused((prev) => {
          const next = !prev;
          engineRef.current?.setPaused(next);
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hud.phase]);

  const handleStartMatch = useCallback((penaltyShootout: boolean) => {
    setLastModeShootout(penaltyShootout);
    setPaused(false);
    engineRef.current?.startNewMatch(penaltyShootout);
  }, []);

  const handleTogglePause = useCallback(() => {
    setPaused((prev) => {
      const next = !prev;
      engineRef.current?.setPaused(next);
      return next;
    });
  }, []);

  const handleRestart = useCallback(() => {
    setPaused(false);
    engineRef.current?.startNewMatch(lastModeShootout);
  }, [lastModeShootout]);

  const handleResumeSecondHalf = useCallback(() => {
    setPaused(false);
    engineRef.current?.resumeSecondHalf();
  }, []);

  const handleReturnToMenu = useCallback(() => {
    setPaused(false);
    engineRef.current?.returnToMenu();
  }, []);

  const handleVirtualMove = useCallback((x: number, y: number) => {
    engineRef.current?.setVirtualMove(x, y);
  }, []);

  const handleVirtualAction = useCallback(
    (
      action:
        | 'shoot-start'
        | 'shoot-end'
        | 'pass-start'
        | 'pass-end'
        | 'switch'
        | 'sprint-start'
        | 'sprint-end',
    ) => {
      engineRef.current?.triggerVirtualAction(action);
    },
    [],
  );

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#090d16]">
      {/* Isolated WebGL Viewport Container */}
      <div ref={canvasMountRef} className="w-full h-full" />

      {webglError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950 p-6 text-center">
          <div className="max-w-md bg-slate-900 border border-white/15 rounded-xl p-6">
            <h1 className="font-display text-2xl font-bold text-white">3D Renderer Unavailable</h1>
            <p className="text-sm text-slate-300 mt-2">
              Your browser environment could not initialize WebGL2. Please enable hardware acceleration or use a modern desktop browser to play Pitch Elite 26.
            </p>
          </div>
        </div>
      )}

      {hud.phase === 'menu' ? (
        <MainMenu
          homeTeam={homeTeam}
          awayTeam={awayTeam}
          homeFormation={homeFormation}
          awayFormation={awayFormation}
          settings={settings}
          onSelectHomeTeam={setHomeTeam}
          onSelectAwayTeam={setAwayTeam}
          onSelectHomeFormation={setHomeFormation}
          onSelectAwayFormation={setAwayFormation}
          onUpdateSettings={setSettings}
          onStartMatch={handleStartMatch}
        />
      ) : (
        <MatchHud
          hud={hud}
          homeTeam={homeTeam}
          awayTeam={awayTeam}
          homeFormation={homeFormation}
          paused={paused}
          settings={settings}
          onTogglePause={handleTogglePause}
          onRestart={handleRestart}
          onResumeSecondHalf={handleResumeSecondHalf}
          onReturnToMenu={handleReturnToMenu}
          onChangeFormation={setHomeFormation}
          onUpdateSettings={setSettings}
          onVirtualMove={handleVirtualMove}
          onVirtualAction={handleVirtualAction}
        />
      )}
    </div>
  );
}
