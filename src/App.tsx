import { useEffect, useRef, useState } from 'react';
import { HUD } from './components/HUD';
import { LobbyOverlay } from './components/LobbyOverlay';
import { PuzzleModals } from './components/PuzzleModals';
import { HollowmereEngine } from './game/HollowmereEngine';
import { FloorMode, GameSettings, HudSnapshot, ItemType, PlayerRole, SaveProfile } from './types/game';

const INITIAL_PROFILE: SaveProfile = {
  tokens: 150,
  deaths: 0,
  wins: 0,
  bestDoor: 0,
  badges: [],
  entitiesEncountered: [],
  name: '',
  role: 'runner',
};

export default function App() {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<HollowmereEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [profile, setProfile] = useState<SaveProfile>(INITIAL_PROFILE);
  const [settings, setSettings] = useState<GameSettings>({
    masterVolume: 0.7,
    mouseSensitivity: 1.0,
    mouseSmoothing: 0.3,
    fov: 75,
    pointerLockEnabled: true,
  });
  const [selectedFloor, setSelectedFloor] = useState<FloorMode>('hotel');

  useEffect(() => {
    if (!viewportRef.current) return;
    const engine = new HollowmereEngine(
      viewportRef.current,
      (snapshot) => setHud(snapshot),
      (saved) => setProfile(saved)
    );
    engineRef.current = engine;
    setSettings(engine.getSettings());

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleUpdateSettings = (partial: Partial<GameSettings>) => {
    engineRef.current?.updateSettings(partial);
    if (engineRef.current) setSettings(engineRef.current.getSettings());
  };

  const handleHeartbeatButton = (key: 'Q' | 'E') => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: key === 'Q' ? 'KeyQ' : 'KeyE' }));
  };

  const handleStartRun = (floor: FloorMode, gear: ItemType[]) => {
    const engine = engineRef.current;
    if (!engine) return;
    setSelectedFloor(floor);
    engine.setPendingGear(gear);
    engine.startRunFromLobby(floor);
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-black">
      {/* Three.js viewport */}
      <div ref={viewportRef} className="h-full w-full" />

      {/* Lobby, party & multiplayer setup */}
      {hud && hud.phase === 'lobby' && (
        <LobbyOverlay
          profile={profile}
          party={hud.party}
          selectedFloor={selectedFloor}
          onSelectFloor={setSelectedFloor}
          onStartRun={handleStartRun}
          onSetIdentity={(name, role: PlayerRole) => engineRef.current?.setIdentity(name, role)}
          onConnect={(url) => engineRef.current?.connectServer(url)}
          onDisconnect={() => engineRef.current?.disconnectServer()}
          onCreateRoom={() => engineRef.current?.createRoom()}
          onJoinRoom={(code) => engineRef.current?.joinRoom(code)}
          onLeaveRoom={() => engineRef.current?.leaveRoom()}
          onRefreshRooms={() => engineRef.current?.refreshRooms()}
        />
      )}

      {/* In-run HUD, elevator transition, party feed, chat & radar */}
      {hud && (
        <HUD
          hud={hud}
          onSelectSlot={(idx) => engineRef.current?.selectSlot(idx)}
          onUseHeld={() => engineRef.current?.useHeldItem()}
          onPause={() => engineRef.current?.pauseGame()}
          onHeartbeatInput={handleHeartbeatButton}
          onAbility={() => engineRef.current?.useAbility()}
          onPing={() => engineRef.current?.pingWorld()}
          onGive={() => engineRef.current?.giveSelectedItem()}
          onEmote={() => engineRef.current?.sendEmote()}
          onOpenChat={() => engineRef.current?.setChatOpen(true)}
          onSendChat={(text) => engineRef.current?.sendChat(text)}
          onCloseChat={() => engineRef.current?.setChatOpen(false)}
        />
      )}

      {/* Puzzles, pause, death, and victory screens */}
      {hud && (
        <PuzzleModals
          hud={hud}
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onResume={() => engineRef.current?.resumeGame()}
          onReturnLobby={() => engineRef.current?.returnToLobby()}
          onRetryRun={(floor) => {
            engineRef.current?.setPendingGear([]);
            engineRef.current?.startRunFromLobby(floor);
          }}
          onSubmitLibraryCode={(digits) => (engineRef.current ? engineRef.current.submitLibraryCode(digits) : false)}
          onToggleBreaker={(idx) => engineRef.current?.toggleBreakerSwitch(idx)}
        />
      )}
    </div>
  );
}
