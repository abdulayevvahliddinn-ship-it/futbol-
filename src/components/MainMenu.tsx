import React, { useState } from 'react';
import { Play, Settings, Users, Trophy, Volume2, VolumeX, Camera, Sun, Moon, Sunset, Shield } from 'lucide-react';
import { FORMATIONS, TEAMS } from '../game/teams';
import {
  CameraMode,
  Difficulty,
  FormationId,
  GameSettings,
  LightingPreset,
  TeamConfig,
} from '../game/types';

interface MainMenuProps {
  homeTeam: TeamConfig;
  awayTeam: TeamConfig;
  homeFormation: FormationId;
  awayFormation: FormationId;
  settings: GameSettings;
  onSelectHomeTeam: (t: TeamConfig) => void;
  onSelectAwayTeam: (t: TeamConfig) => void;
  onSelectHomeFormation: (f: FormationId) => void;
  onSelectAwayFormation: (f: FormationId) => void;
  onUpdateSettings: (s: GameSettings) => void;
  onStartMatch: (penaltyShootout: boolean) => void;
}

type MenuTab = 'play' | 'squads' | 'settings';

export const MainMenu: React.FC<MainMenuProps> = ({
  homeTeam,
  awayTeam,
  homeFormation,
  awayFormation,
  settings,
  onSelectHomeTeam,
  onSelectAwayTeam,
  onSelectHomeFormation,
  onSelectAwayFormation,
  onUpdateSettings,
  onStartMatch,
}) => {
  const [tab, setTab] = useState<MenuTab>('play');
  const [editingSide, setEditingSide] = useState<'home' | 'away'>('home');

  const activeTeam = editingSide === 'home' ? homeTeam : awayTeam;
  const activeFormation = editingSide === 'home' ? homeFormation : awayFormation;
  const slots = FORMATIONS[activeFormation].slots;

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between bg-gradient-to-t from-[#070b14]/95 via-[#070b14]/65 to-[#070b14]/85 p-6 md:p-10 pointer-events-auto overflow-y-auto">
      {/* Top Broadcast Navigation Header */}
      <header className="max-w-6xl w-full mx-auto flex flex-wrap items-center justify-between gap-6 pb-5 border-b border-white/10">
        <span className="font-display text-2xl md:text-3xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0">
          PITCH ELITE 26
        </span>

        <nav className="flex items-center gap-2 bg-slate-900/90 p-1 rounded-lg border border-white/10">
          <button
            type="button"
            onClick={() => setTab('play')}
            className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
              tab === 'play'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Play className="w-4 h-4" />
            Matchday
          </button>
          <button
            type="button"
            onClick={() => setTab('squads')}
            className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
              tab === 'squads'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Users className="w-4 h-4" />
            Team Selection
          </button>
          <button
            type="button"
            onClick={() => setTab('settings')}
            className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
              tab === 'settings'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Settings className="w-4 h-4" />
            Settings
          </button>
        </nav>

        <button
          type="button"
          onClick={() => onStartMatch(false)}
          className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Kick Off
        </button>
      </header>

      {/* Main Content Area */}
      <main className="max-w-6xl w-full mx-auto my-auto py-6">
        {tab === 'play' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            {/* Hero Matchup Card */}
            <div className="lg:col-span-7 bg-slate-950/90 border border-white/10 rounded-xl p-6 md:p-8 flex flex-col justify-between">
              <div>
                <div className="text-xs font-medium text-emerald-400 tracking-wide mb-2">
                  Exhibition Match · 11v11 Full Simulation
                </div>
                <h1 className="font-display text-4xl md:text-5xl font-extrabold text-white tracking-tight text-balance">
                  Stadium Lights, Total Control
                </h1>
                <p className="text-slate-300 text-sm md:text-base mt-3 max-w-xl leading-relaxed">
                  Command all eleven players across realistic grass physics, responsive passing, curved power shots, diving goalkeeper saves, corners, free kicks, and penalties.
                </p>
              </div>

              {/* Matchup Strip */}
              <div className="my-8 grid grid-cols-11 items-center gap-3 bg-slate-900/90 border border-white/10 rounded-lg p-5">
                <div className="col-span-5 flex items-center gap-3.5">
                  <div
                    className="w-11 h-11 rounded-lg border border-white/20 shrink-0 flex items-center justify-center font-display font-extrabold text-sm"
                    style={{
                      backgroundColor: homeTeam.kit.primary,
                      color: homeTeam.kit.primary === '#f8fafc' ? '#0f172a' : '#ffffff',
                    }}
                  >
                    {homeTeam.shortName}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs text-slate-400">Home · {homeFormation}</div>
                    <div className="font-display text-xl font-bold text-white truncate">
                      {homeTeam.name}
                    </div>
                  </div>
                </div>

                <div className="col-span-1 text-center font-display text-lg font-bold text-slate-400">
                  VS
                </div>

                <div className="col-span-5 flex items-center justify-end gap-3.5 text-right">
                  <div className="min-w-0">
                    <div className="text-xs text-slate-400">Away · {awayFormation}</div>
                    <div className="font-display text-xl font-bold text-white truncate">
                      {awayTeam.name}
                    </div>
                  </div>
                  <div
                    className="w-11 h-11 rounded-lg border border-white/20 shrink-0 flex items-center justify-center font-display font-extrabold text-sm"
                    style={{
                      backgroundColor: awayTeam.kit.primary,
                      color: awayTeam.kit.primary === '#f8fafc' || awayTeam.kit.primary === '#facc15' ? '#0f172a' : '#ffffff',
                    }}
                  >
                    {awayTeam.shortName}
                  </div>
                </div>
              </div>

              {/* Primary Actions */}
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => onStartMatch(false)}
                  className="flex items-center gap-2.5 px-7 py-3.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-base rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-5 h-5 fill-current" />
                  Play Full Match
                </button>
                <button
                  type="button"
                  onClick={() => onStartMatch(true)}
                  className="flex items-center gap-2.5 px-6 py-3.5 bg-slate-800 hover:bg-slate-700 text-white font-semibold text-sm rounded-lg border border-white/10 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Trophy className="w-4 h-4 text-amber-400" />
                  Penalty Shootout
                </button>
                <button
                  type="button"
                  onClick={() => setTab('squads')}
                  className="px-5 py-3.5 text-slate-200 hover:text-white font-medium text-sm transition-colors cursor-pointer whitespace-nowrap"
                >
                  Change Teams &amp; Formation
                </button>
              </div>
            </div>

            {/* Right Controls & Match Info Panel */}
            <div className="lg:col-span-5 bg-slate-950/90 border border-white/10 rounded-xl p-6 md:p-8 flex flex-col justify-between">
              <div>
                <h2 className="font-display text-2xl font-bold text-white mb-4">
                  Match Controls
                </h2>
                <div className="space-y-3 text-sm">
                  {[
                    ['WASD / Arrows', 'Move player & aim shots / passes'],
                    ['Shift', 'Sprint burst (uses stamina)'],
                    ['E', 'Pass to teammate · Switch defender'],
                    ['Space (Hold)', 'Power Shot · Slide Tackle off-ball'],
                    ['Q', 'Switch active player'],
                    ['Esc', 'Pause match & tactical menu'],
                  ].map(([keyLabel, desc]) => (
                    <div
                      key={keyLabel}
                      className="flex items-center justify-between gap-4 py-2 border-b border-white/5 last:border-b-0"
                    >
                      <kbd className="font-mono-tabular text-xs font-semibold px-2.5 py-1 bg-slate-900 border border-white/15 rounded text-emerald-300 whitespace-nowrap">
                        {keyLabel}
                      </kbd>
                      <span className="text-slate-300 text-right">{desc}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-6 pt-5 border-t border-white/10 flex items-center justify-between text-xs text-slate-400">
                <span>
                  Difficulty: <strong className="text-slate-200 capitalize">{settings.difficulty}</strong>
                </span>
                <span>
                  Half: <strong className="text-slate-200 tabular-nums">{Math.round(settings.halfDurationSeconds / 60 * 10) / 10} min</strong>
                </span>
                <span>
                  Camera: <strong className="text-slate-200 capitalize">{settings.cameraMode}</strong>
                </span>
              </div>
            </div>
          </div>
        )}

        {tab === 'squads' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Team Selector Column */}
            <div className="lg:col-span-7 bg-slate-950/90 border border-white/10 rounded-xl p-6">
              <div className="flex items-center justify-between gap-4 mb-5">
                <h2 className="font-display text-2xl font-bold text-white">
                  Club &amp; Formation Setup
                </h2>
                <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-lg border border-white/10">
                  <button
                    type="button"
                    onClick={() => setEditingSide('home')}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      editingSide === 'home' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300'
                    }`}
                  >
                    Home ({homeTeam.shortName})
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingSide('away')}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      editingSide === 'away' ? 'bg-sky-400 text-slate-950' : 'text-slate-300'
                    }`}
                  >
                    Away ({awayTeam.shortName})
                  </button>
                </div>
              </div>

              {/* 6 Club Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
                {TEAMS.map((team) => {
                  const isSelected = activeTeam.id === team.id;
                  return (
                    <button
                      key={team.id}
                      type="button"
                      onClick={() =>
                        editingSide === 'home'
                          ? onSelectHomeTeam(team)
                          : onSelectAwayTeam(team)
                      }
                      className={`text-left p-4 rounded-lg border transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                        isSelected
                          ? 'bg-slate-800 border-emerald-400'
                          : 'bg-slate-900/80 border-white/10 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-10 h-10 rounded-md border border-white/20 shrink-0 flex items-center justify-center font-display font-bold text-xs"
                          style={{
                            backgroundColor: team.kit.primary,
                            color:
                              team.kit.primary === '#f8fafc' || team.kit.primary === '#facc15'
                                ? '#0f172a'
                                : '#ffffff',
                          }}
                        >
                          {team.shortName}
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold text-white text-sm truncate">
                            {team.name}
                          </div>
                          <div className="text-xs text-slate-400 truncate">
                            {team.league}
                          </div>
                        </div>
                      </div>
                      <div className="text-right font-mono-tabular text-xs text-slate-300 shrink-0">
                        <div>ATT {team.rating.att}</div>
                        <div className="text-slate-400">
                          MID {team.rating.mid} · DEF {team.rating.def}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Formation Selector */}
              <div>
                <div className="text-xs font-semibold text-slate-400 mb-2">
                  Tactical Formation ({editingSide === 'home' ? 'Home' : 'Away'})
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {(Object.keys(FORMATIONS) as FormationId[]).map((fid) => (
                    <button
                      key={fid}
                      type="button"
                      onClick={() =>
                        editingSide === 'home'
                          ? onSelectHomeFormation(fid)
                          : onSelectAwayFormation(fid)
                      }
                      className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                        activeFormation === fid
                          ? 'bg-emerald-500/20 border-emerald-400 text-white'
                          : 'bg-slate-900 border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <div className="font-display text-lg font-bold">{fid}</div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {FORMATIONS[fid].name}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Tactical Pitch Preview & Starting XI */}
            <div className="lg:col-span-5 bg-slate-950/90 border border-white/10 rounded-xl p-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <div className="text-xs text-slate-400">Starting XI · {activeFormation}</div>
                  <div className="font-display text-2xl font-bold text-white">
                    {activeTeam.name}
                  </div>
                </div>
                <Shield className="w-5 h-5 text-emerald-400" />
              </div>

              {/* Mini Tactical Pitch Diagram */}
              <div className="relative w-full h-60 rounded-lg bg-[#195628] border border-white/20 overflow-hidden mb-4">
                <div className="absolute inset-y-0 left-1/2 w-px bg-white/25" />
                <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-14 h-14 rounded-full border border-white/25" />
                <div className="absolute left-0 top-1/2 -translate-y-1/2 w-7 h-24 border-y border-r border-white/25" />
                <div className="absolute right-0 top-1/2 -translate-y-1/2 w-7 h-24 border-y border-l border-white/25" />

                {slots.map((slot, idx) => {
                  const player = activeTeam.roster[idx];
                  const leftPct = 50 + slot.x * 43;
                  const topPct = 50 + slot.z * 42;
                  return (
                    <div
                      key={player.id}
                      style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
                    >
                      <div
                        className="w-6 h-6 rounded-full border border-white/80 flex items-center justify-center text-[10px] font-bold shadow"
                        style={{
                          backgroundColor:
                            slot.role === 'GK' ? activeTeam.kit.gkPrimary : activeTeam.kit.primary,
                          color:
                            activeTeam.kit.primary === '#f8fafc' || activeTeam.kit.primary === '#facc15'
                              ? '#0f172a'
                              : '#ffffff',
                        }}
                      >
                        {player.number}
                      </div>
                      <span className="mt-0.5 px-1 bg-slate-950/80 rounded text-[9px] font-medium text-white whitespace-nowrap">
                        {player.name}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="text-xs text-slate-400">
                {FORMATIONS[activeFormation].description}
              </div>
            </div>
          </div>
        )}

        {tab === 'settings' && (
          <div className="max-w-3xl mx-auto bg-slate-950/90 border border-white/10 rounded-xl p-6 md:p-8 space-y-6">
            <h2 className="font-display text-2xl font-bold text-white">
              Match &amp; Stadium Settings
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Match Length */}
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-2">
                  Half Duration (90 Match Minutes)
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: '1.5 Min', secs: 90 },
                    { label: '2 Min', secs: 120 },
                    { label: '4 Min', secs: 240 },
                  ].map((opt) => (
                    <button
                      key={opt.secs}
                      type="button"
                      onClick={() =>
                        onUpdateSettings({ ...settings, halfDurationSeconds: opt.secs })
                      }
                      className={`py-2 px-3 rounded-lg text-xs font-semibold border cursor-pointer ${
                        settings.halfDurationSeconds === opt.secs
                          ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                          : 'bg-slate-900 text-slate-300 border-white/10'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Difficulty */}
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-2">
                  AI Difficulty
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['amateur', 'pro', 'world-class'] as Difficulty[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => onUpdateSettings({ ...settings, difficulty: d })}
                      className={`py-2 px-3 rounded-lg text-xs font-semibold border capitalize cursor-pointer ${
                        settings.difficulty === d
                          ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                          : 'bg-slate-900 text-slate-300 border-white/10'
                      }`}
                    >
                      {d.replace('-', ' ')}
                    </button>
                  ))}
                </div>
              </div>

              {/* Camera Mode */}
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-2">
                  <span className="inline-flex items-center gap-1.5">
                    <Camera className="w-3.5 h-3.5" /> Camera Angle
                  </span>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['broadcast', 'Broadcast'],
                      ['third-person', '3rd Person'],
                      ['dynamic-wide', 'Wide'],
                    ] as Array<[CameraMode, string]>
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onUpdateSettings({ ...settings, cameraMode: id })}
                      className={`py-2 px-3 rounded-lg text-xs font-semibold border cursor-pointer ${
                        settings.cameraMode === id
                          ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                          : 'bg-slate-900 text-slate-300 border-white/10'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Lighting / Time of Day */}
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-2">
                  Stadium Atmosphere
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['night', 'Night', Moon],
                      ['sunset', 'Sunset', Sunset],
                      ['daylight', 'Day', Sun],
                    ] as Array<[LightingPreset, string, typeof Moon]>
                  ).map(([id, label, Icon]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onUpdateSettings({ ...settings, lighting: id })}
                      className={`py-2 px-3 rounded-lg text-xs font-semibold border flex items-center justify-center gap-1.5 cursor-pointer ${
                        settings.lighting === id
                          ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                          : 'bg-slate-900 text-slate-300 border-white/10'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Audio & Touch Controls */}
            <div className="pt-4 border-t border-white/10 grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2.5">
                  {settings.soundEnabled ? (
                    <Volume2 className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-slate-400" />
                  )}
                  <span className="text-sm font-medium text-white">Stadium Audio &amp; SFX</span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({ ...settings, soundEnabled: !settings.soundEnabled })
                  }
                  className={`px-3.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                    settings.soundEnabled
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {settings.soundEnabled ? 'Enabled' : 'Muted'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-4">
                <span className="text-sm font-medium text-white">Voice Commentary</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      commentaryEnabled: !settings.commentaryEnabled,
                    })
                  }
                  className={`px-3.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                    settings.commentaryEnabled
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {settings.commentaryEnabled ? 'On' : 'Off'}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      <footer className="max-w-6xl w-full mx-auto pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-400">
        <span>Pitch Elite 26 · Realistic 3D Football Engine</span>
        <span>Press Esc during a match to pause or adjust tactics</span>
      </footer>
    </div>
  );
};
