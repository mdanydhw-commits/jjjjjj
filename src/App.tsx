import { useCallback, useEffect, useRef, useState } from 'react';
import { Gamepad2, Keyboard, Maximize2, Minimize2 } from 'lucide-react';
import { FighterPortrait } from './components/FighterPortrait';
import { audioEngine } from './game/audio';
import { AA, ARENAS, CH, DEFAULT_PAD, H, W } from './game/constants';
import {
  ACTION_META,
  cloneBindings,
  DEFAULT_BINDINGS,
  formatKeyCode,
  formatPs4Button,
  getPs4ButtonColor,
  loadControlBindings,
  loadGraphicsQuality,
  loadTouchVisibilityMode,
  saveControlBindings,
  saveGraphicsQuality,
  saveTouchVisibilityMode,
  type ActionId,
  type ControlBindings,
  type GraphicsQuality,
  type InputDevice,
  type TouchVisibilityMode,
} from './game/controls';
import { FightingGameEngine } from './game/engine';
import type {
  ArenaId,
  CharId,
  DomainButtonMode,
  GamePhase,
  InputKey,
  InputState,
  MenuOverlayInfo,
  NetBroadcastEvents,
  NetStateSnapshot,
  PadSettingKey,
  PadSettings,
  RoomView,
} from './game/types';

const PAD_STORAGE_KEY = 'hlpad';
const NAME_STORAGE_KEY = 'hl_player_name';

type SettingsTab = 'performance' | 'controls' | 'audio';
type RemapTarget = { action: ActionId; device: 'keyboard' | 'gamepad' } | null;

function loadPadSettings(): PadSettings {
  try {
    const raw = localStorage.getItem(PAD_STORAGE_KEY);
    if (raw) {
      return { ...DEFAULT_PAD, ...JSON.parse(raw) };
    }
  } catch {
    // ignore storage errors
  }
  return { ...DEFAULT_PAD };
}

function loadPlayerName(): string {
  try {
    const raw = localStorage.getItem(NAME_STORAGE_KEY);
    if (raw && raw.trim()) return raw.trim().slice(0, 18);
  } catch {
    // ignore
  }
  return '';
}

interface OnlineMatchEndState {
  winnerSlot: 0 | 1 | -1;
  wins: [number, number];
  chars: [CharId, CharId];
}

export default function App() {
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<FightingGameEngine | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const pendingWsMsgsRef = useRef<unknown[]>([]);
  const mySlotRef = useRef<0 | 1>(0);
  const phaseRef = useRef<GamePhase>('menu');

  const [selectedChar, setSelectedChar] = useState<CharId>(0);
  const [randomMode, setRandomMode] = useState<boolean>(true);
  const [activeChars, setActiveChars] = useState<[CharId, CharId]>([0, 1]);
  const [selectedArena, setSelectedArena] = useState<ArenaId>('rooftop');
  const [phase, setPhase] = useState<GamePhase>('menu');
  const [domainReady, setDomainReady] = useState(false);
  const [domainBtnMode, setDomainBtnMode] = useState<DomainButtonMode>('none');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showControlsHelp, setShowControlsHelp] = useState(false);

  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [playerName, setPlayerName] = useState<string>(loadPlayerName);
  const [joinCode, setJoinCode] = useState('');
  const [roomView, setRoomView] = useState<RoomView | null>(null);
  const [mySlot, setMySlot] = useState<0 | 1>(0);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [roomNotice, setRoomNotice] = useState<string | null>(null);
  const [copiedLabel, setCopiedLabel] = useState<'code' | 'link' | null>(null);
  const [onlineResult, setOnlineResult] = useState<OnlineMatchEndState | null>(null);
  const [rematchSent, setRematchSent] = useState(false);

  const [menuInfo, setMenuInfo] = useState<MenuOverlayInfo>({
    visible: true,
    title: 'حلبة الليل',
    subtitle: 'اختيار المقاتلين عشوائي للقتال! أو اختر مقاتلاً يدوياً وتحدَّ الخصوم.',
    btn1Label: 'ابدأ التحدي',
    btn2Label: 'لاعبان على الكيبورد',
  });

  const [pad, setPad] = useState<PadSettings>(loadPadSettings);
  const [activePadKeys, setActivePadKeys] = useState<Partial<Record<InputKey, boolean>>>({});

  const [soundEnabled, setSoundEnabled] = useState(true);
  const [volume, setVolume] = useState(85);
  const [musicHint, setMusicHint] = useState('اختياري — ارفع ملف موسيقى خاص بك للقتال.');

  const [settingsTab, setSettingsTab] = useState<SettingsTab>('performance');
  const [quality, setQuality] = useState<GraphicsQuality>(loadGraphicsQuality);
  const [lightingPreset, setLightingPreset] = useState<'night' | 'overcast'>('night');
  const [touchMode, setTouchMode] = useState<TouchVisibilityMode>(loadTouchVisibilityMode);
  const [activeDevice, setActiveDevice] = useState<InputDevice>('keyboard');
  const [gamepadConnected, setGamepadConnected] = useState(false);
  const [gamepadName, setGamepadName] = useState('');
  const [toastMsg, setToastMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [bindings, setBindings] = useState<ControlBindings>(loadControlBindings);
  const [remapTarget, setRemapTarget] = useState<RemapTarget>(null);
  const [isTouchCapable, setIsTouchCapable] = useState(false);

  const showToast = useCallback((text: string, ok: boolean) => {
    setToastMsg({ text, ok });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  useEffect(() => {
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    setIsTouchCapable(coarse || navigator.maxTouchPoints > 0);
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const sendWs = useCallback((payload: unknown) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  const connectAndSend = useCallback((payload?: unknown) => {
    const existing = wsRef.current;
    if (existing && existing.readyState === WebSocket.OPEN) {
      if (payload) existing.send(JSON.stringify(payload));
      return;
    }
    if (payload) {
      pendingWsMsgsRef.current.push(payload);
    }
    if (existing && existing.readyState === WebSocket.CONNECTING) {
      return;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    wsRef.current = ws;

    ws.onopen = () => {
      setRoomError(null);
      const queued = pendingWsMsgsRef.current.splice(0, pendingWsMsgsRef.current.length);
      for (const item of queued) {
        ws.send(JSON.stringify(item));
      }
    };

    ws.onmessage = (ev) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      const type = msg.type;

      if (type === 'room:joined') {
        const slot = msg.slot === 1 ? 1 : 0;
        const room = msg.room as RoomView;
        mySlotRef.current = slot;
        setMySlot(slot);
        setRoomView(room);
        setRoomError(null);
        setRoomNotice(null);
        setOnlineResult(null);
        setRematchSent(false);
        setRoomModalOpen(true);
        return;
      }

      if (type === 'room:update') {
        const room = msg.room as RoomView;
        setRoomView(room);
        if (room.status === 'lobby' && phaseRef.current !== 'menu' && engineRef.current?.sim.mode === 'online') {
          engineRef.current.exitToMenu();
          setOnlineResult(null);
          setRematchSent(false);
          setRoomModalOpen(true);
        }
        return;
      }

      if (type === 'room:error') {
        setRoomError(typeof msg.message === 'string' ? msg.message : 'حدث خطأ في الغرفة.');
        return;
      }

      if (type === 'room:notice') {
        setRoomNotice(typeof msg.message === 'string' ? msg.message : null);
        return;
      }

      if (type === 'match:start') {
        const chars = msg.chars as [CharId, CharId];
        const arena = (msg.arena === 'shrine' ? 'shrine' : 'rooftop') as ArenaId;
        const snapshot = msg.snapshot as NetStateSnapshot | undefined;
        setSelectedArena(arena);
        setRoomModalOpen(false);
        setOnlineResult(null);
        setRematchSent(false);
        setRoomNotice(null);
        setMenuInfo((prev) => ({ ...prev, visible: false }));
        engineRef.current?.startOnlineMatch(mySlotRef.current, chars, arena, snapshot);
        return;
      }

      if (type === 'match:state') {
        const snapshot = msg.snapshot as NetStateSnapshot;
        const events = msg.events as NetBroadcastEvents | undefined;
        engineRef.current?.receiveOnlineState(snapshot, events);
        return;
      }

      if (type === 'match:end') {
        const room = msg.room as RoomView;
        const winnerSlot = (msg.winnerSlot === 0 || msg.winnerSlot === 1 ? msg.winnerSlot : -1) as 0 | 1 | -1;
        const wins = (Array.isArray(msg.wins) ? msg.wins : [0, 0]) as [number, number];
        const chars = (Array.isArray(msg.chars) ? msg.chars : [0, 1]) as [CharId, CharId];
        setRoomView(room);
        setOnlineResult({ winnerSlot, wins, chars });
        setRematchSent(false);
      }
    };

    ws.onerror = () => {
      setRoomError('تعذر الاتصال بخادم الغرفة، حاول مجدداً.');
    };

    ws.onclose = () => {
      if (wsRef.current === ws) {
        wsRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const bgc = bgCanvasRef.current;
    const gl = glCanvasRef.current;
    const c = fxCanvasRef.current;
    if (!bgc || !gl || !c) return;

    const engine = new FightingGameEngine(bgc, gl, c, {
      onPhaseChange: (p) => {
        phaseRef.current = p;
        setPhase(p);
      },
      onMenuUpdate: (info) => setMenuInfo(info),
      onReadyUpdate: (rdy) => setDomainReady(rdy),
      onDomainButtonMode: (m) => setDomainBtnMode(m),
      onActiveCharsChange: (chars) => setActiveChars(chars),
      onInputDeviceChange: (dev) => setActiveDevice(dev),
      onGamepadStatusChange: (connected, name) => {
        setGamepadConnected(connected);
        setGamepadName(name);
        showToast(connected ? 'PS4 Controller Connected' : 'تم فصل يد التحكم PS4', connected);
      },
      onToggleSettings: () => {
        setSettingsOpen((prev) => {
          const next = !prev;
          if (!next) setRemapTarget(null);
          if (engineRef.current?.sim.mode !== 'online') {
            engineRef.current?.setPaused(next);
          }
          return next;
        });
      },
      onOnlineInput: (inp: InputState) => {
        sendWs({ type: 'room:input', inp });
      },
    });
    engineRef.current = engine;

    const inviteRoom = new URLSearchParams(window.location.search).get('room')?.trim().toUpperCase();
    if (inviteRoom && inviteRoom.length >= 3) {
      setJoinCode(inviteRoom);
      setRoomModalOpen(true);
      connectAndSend({
        type: 'room:join',
        roomId: inviteRoom,
        name: loadPlayerName() || 'اللاعب 2',
      });
    }

    return () => {
      engine.destroy();
      engineRef.current = null;
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [connectAndSend, sendWs, showToast]);

  // Sync remapping capture mode with engine and capture next Key / Mouse / PS4 button
  useEffect(() => {
    engineRef.current?.setRemappingMode(Boolean(remapTarget));
    if (!remapTarget) return;

    const applyNewBinding = (codeOrBtn: string | number) => {
      setBindings((prev) => {
        const next = cloneBindings(prev);
        if (remapTarget.device === 'keyboard' && typeof codeOrBtn === 'string') {
          const cur = next.keyboard[remapTarget.action];
          next.keyboard[remapTarget.action] = [codeOrBtn, ...cur.filter((x) => x !== codeOrBtn)].slice(0, 3);
        } else if (remapTarget.device === 'gamepad' && typeof codeOrBtn === 'number') {
          const cur = next.gamepad[remapTarget.action];
          next.gamepad[remapTarget.action] = [codeOrBtn, ...cur.filter((x) => x !== codeOrBtn)].slice(0, 3);
        }
        saveControlBindings(next);
        engineRef.current?.setControlBindings(next);
        return next;
      });
      setRemapTarget(null);
    };

    if (remapTarget.device === 'keyboard') {
      const onKey = (e: KeyboardEvent) => {
        if (e.code === 'F11') return;
        e.preventDefault();
        e.stopPropagation();
        if (e.code === 'Escape' && remapTarget.action !== 'pause') {
          setRemapTarget(null);
          return;
        }
        applyNewBinding(e.code);
      };
      const onMouse = (e: MouseEvent) => {
        if (e.button !== 0 && e.button !== 2) return;
        const target = e.target as HTMLElement | null;
        if (target?.closest('[data-remap-cancel]')) return;
        e.preventDefault();
        e.stopPropagation();
        applyNewBinding(e.button === 0 ? 'Mouse0' : 'Mouse2');
      };
      window.addEventListener('keydown', onKey, true);
      window.addEventListener('mousedown', onMouse, true);
      return () => {
        window.removeEventListener('keydown', onKey, true);
        window.removeEventListener('mousedown', onMouse, true);
      };
    }

    // Gamepad live button capture
    let raf = 0;
    const prevPressed = new Set<number>();
    const initialPads = navigator.getGamepads?.();
    if (initialPads) {
      for (const gp of initialPads) {
        if (!gp) continue;
        gp.buttons.forEach((b, idx) => {
          if (b.pressed || b.value > 0.5) prevPressed.add(idx);
        });
      }
    }
    const poll = () => {
      const pads = navigator.getGamepads?.();
      if (pads) {
        for (const gp of pads) {
          if (!gp || !gp.connected) continue;
          for (let i = 0; i < gp.buttons.length; i++) {
            const down = gp.buttons[i].pressed || gp.buttons[i].value > 0.5;
            if (down && !prevPressed.has(i)) {
              applyNewBinding(i);
              return;
            }
            if (!down) prevPressed.delete(i);
          }
        }
      }
      raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(raf);
  }, [remapTarget]);

  const savePlayerName = (val: string) => {
    const trimmed = val.slice(0, 18);
    setPlayerName(trimmed);
    try {
      localStorage.setItem(NAME_STORAGE_KEY, trimmed);
    } catch {
      // ignore
    }
  };

  const updatePadSetting = (key: PadSettingKey, val: number) => {
    setPad((prev) => {
      const next = { ...prev, [key]: val };
      try {
        localStorage.setItem(PAD_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const resetPadSettings = () => {
    setPad({ ...DEFAULT_PAD });
    try {
      localStorage.setItem(PAD_STORAGE_KEY, JSON.stringify(DEFAULT_PAD));
    } catch {
      // ignore
    }
  };

  const handleSelectChar = (ch: CharId) => {
    setRandomMode(false);
    setSelectedChar(ch);
    engineRef.current?.setSelectedChar(ch);
  };

  const handleSelectArena = (id: ArenaId) => {
    setSelectedArena(id);
    engineRef.current?.setArena(id);
  };

  const toggleSoundQuick = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      audioEngine.setSoundEnabled(next);
      return next;
    });
  };

  const handleStart = (mode: 1 | 2 | '1v2') => {
    try {
      const d = document.documentElement;
      if (d.requestFullscreen) {
        d.requestFullscreen()
          .then(() => (screen.orientation as unknown as { lock?: (o: string) => Promise<void> })?.lock?.('landscape'))
          .catch(() => {});
      }
    } catch {
      // ignore fullscreen restrictions
    }
    setMenuInfo((prev) => ({ ...prev, visible: false }));
    engineRef.current?.startMatch(mode, { randomChars: randomMode });
  };

  const openRoomModal = () => {
    setRoomError(null);
    setRoomModalOpen(true);
    connectAndSend();
  };

  const handleCreateRoom = (isPublic = false) => {
    setRoomError(null);
    setRoomNotice(null);
    connectAndSend({
      type: 'room:create',
      name: playerName.trim() || 'اللاعب 1',
      arena: selectedArena,
      isPublic,
    });
  };

  const handleQuickMatch = () => {
    setRoomError(null);
    setRoomNotice(null);
    connectAndSend({
      type: 'room:quick',
      name: playerName.trim() || 'مقاتل',
      arena: selectedArena,
    });
  };

  const handleJoinRoom = () => {
    const code = joinCode.trim().toUpperCase();
    if (!code) {
      setRoomError('أدخل رمز الغرفة أولاً.');
      return;
    }
    setRoomError(null);
    setRoomNotice(null);
    connectAndSend({
      type: 'room:join',
      roomId: code,
      name: playerName.trim() || 'اللاعب 2',
    });
  };

  const handleLeaveRoom = () => {
    sendWs({ type: 'room:leave' });
    setRoomView(null);
    setOnlineResult(null);
    setRoomNotice(null);
    setRoomError(null);
    setRematchSent(false);
    setRoomModalOpen(false);
    if (engineRef.current?.sim.mode === 'online') {
      engineRef.current.exitToMenu();
    }
  };

  const handleCopy = (kind: 'code' | 'link') => {
    if (!roomView) return;
    const text =
      kind === 'code'
        ? roomView.id
        : `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(roomView.id)}`;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedLabel(kind);
    window.setTimeout(() => setCopiedLabel(null), 1800);
  };

  const handleChangeQuality = (q: GraphicsQuality) => {
    setQuality(q);
    saveGraphicsQuality(q);
    engineRef.current?.setGraphicsQuality(q);
  };

  const handleChangeLighting = (preset: 'night' | 'overcast') => {
    setLightingPreset(preset);
    engineRef.current?.setLightingPreset(preset);
  };

  const handleChangeTouchMode = (m: TouchVisibilityMode) => {
    setTouchMode(m);
    saveTouchVisibilityMode(m);
  };

  const handleResetBindings = () => {
    const fresh = cloneBindings(DEFAULT_BINDINGS);
    setBindings(fresh);
    saveControlBindings(fresh);
    engineRef.current?.setControlBindings(fresh);
    setRemapTarget(null);
  };

  const handleToggleFullscreen = () => {
    engineRef.current?.toggleFullscreen();
  };

  const toggleSettings = () => {
    setSettingsOpen((prev) => {
      const next = !prev;
      if (!next) setRemapTarget(null);
      if (engineRef.current?.sim.mode !== 'online') {
        engineRef.current?.setPaused(next);
      }
      return next;
    });
  };

  const closeSettings = () => {
    setRemapTarget(null);
    setSettingsOpen(false);
    engineRef.current?.setPaused(false);
  };

  const handleExitGame = () => {
    setRemapTarget(null);
    setSettingsOpen(false);
    if (engineRef.current?.sim.mode === 'online' || roomView) {
      sendWs({ type: 'room:leave' });
      setRoomView(null);
      setOnlineResult(null);
      setRematchSent(false);
    }
    engineRef.current?.exitToMenu();
    try {
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
    } catch {
      // ignore
    }
  };

  const bindPadPointer = (k: InputKey) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      engineRef.current?.setTouchInput(k, true);
      setActivePadKeys((prev) => ({ ...prev, [k]: true }));
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    },
    onPointerUp: () => {
      engineRef.current?.setTouchInput(k, false);
      setActivePadKeys((prev) => ({ ...prev, [k]: false }));
    },
    onPointerCancel: () => {
      engineRef.current?.setTouchInput(k, false);
      setActivePadKeys((prev) => ({ ...prev, [k]: false }));
    },
    onLostPointerCapture: () => {
      engineRef.current?.setTouchInput(k, false);
      setActivePadKeys((prev) => ({ ...prev, [k]: false }));
    },
  });

  const activeCharForPad: CharId =
    phase !== 'menu'
      ? engineRef.current?.sim.mode === 'online'
        ? activeChars[mySlot]
        : activeChars[0]
      : selectedChar;
  const moveLabels = AA[activeCharForPad];

  // Auto-hide mobile touch controls on PC keyboards or when PS4 controller is connected
  const shouldShowTouchPad =
    touchMode === 'show'
      ? phase !== 'menu' || settingsOpen
      : touchMode === 'hide'
        ? false
        : (phase !== 'menu' || (settingsOpen && settingsTab === 'audio')) &&
          isTouchCapable &&
          activeDevice !== 'ps4' &&
          !gamepadConnected;
  const padVisible = shouldShowTouchPad;

  const hintItems = [
    {
      label: 'حركة',
      key: activeDevice === 'ps4' ? 'L-Stick' : `${formatKeyCode(bindings.keyboard.left[0] ?? 'KeyA')}/${formatKeyCode(bindings.keyboard.right[0] ?? 'KeyD')}`,
      psCol: '#d8d2e8',
    },
    {
      label: 'خفيف',
      key: activeDevice === 'ps4' ? formatPs4Button(bindings.gamepad.light[0] ?? 2) : formatKeyCode(bindings.keyboard.light[0] ?? 'KeyJ'),
      psCol: getPs4ButtonColor(formatPs4Button(bindings.gamepad.light[0] ?? 2)),
    },
    {
      label: 'ثقيل',
      key: activeDevice === 'ps4' ? formatPs4Button(bindings.gamepad.heavy[0] ?? 3) : formatKeyCode(bindings.keyboard.heavy[0] ?? 'KeyK'),
      psCol: getPs4ButtonColor(formatPs4Button(bindings.gamepad.heavy[0] ?? 3)),
    },
    {
      label: 'اندفاع',
      key: activeDevice === 'ps4' ? formatPs4Button(bindings.gamepad.dash[0] ?? 1) : formatKeyCode(bindings.keyboard.dash[0] ?? 'ShiftLeft'),
      psCol: getPs4ButtonColor(formatPs4Button(bindings.gamepad.dash[0] ?? 1)),
    },
    {
      label: 'قفز',
      key: activeDevice === 'ps4' ? formatPs4Button(bindings.gamepad.jump[0] ?? 0) : formatKeyCode(bindings.keyboard.jump[0] ?? 'Space'),
      psCol: getPs4ButtonColor(formatPs4Button(bindings.gamepad.jump[0] ?? 0)),
    },
    {
      label: 'صدّ',
      key: activeDevice === 'ps4' ? formatPs4Button(bindings.gamepad.block[0] ?? 4) : formatKeyCode(bindings.keyboard.block[0] ?? 'KeyQ'),
      psCol: getPs4ButtonColor(formatPs4Button(bindings.gamepad.block[0] ?? 4)),
    },
    {
      label: 'خاصة',
      key: activeDevice === 'ps4' ? formatPs4Button(bindings.gamepad.special[0] ?? 7) : formatKeyCode(bindings.keyboard.special[0] ?? 'KeyE'),
      psCol: getPs4ButtonColor(formatPs4Button(bindings.gamepad.special[0] ?? 7)),
    },
    {
      label: 'المجال',
      key: activeDevice === 'ps4' ? 'L1+R1' : formatKeyCode(bindings.keyboard.domain[0] ?? 'KeyR'),
      psCol: '#2fe3a3',
    },
    {
      label: 'إيقاف',
      key: activeDevice === 'ps4' ? formatPs4Button(bindings.gamepad.pause[0] ?? 9) : formatKeyCode(bindings.keyboard.pause[0] ?? 'Escape'),
      psCol: '#d8d2e8',
    },
  ];

  const myRoomPlayer = roomView?.players[mySlot] ?? null;
  const isHost = mySlot === 0;
  const bothPresent = Boolean(roomView?.players[0] && roomView?.players[1]);

  return (
    <div className="w-screen h-screen flex flex-col items-center justify-center bg-[#0d0818] text-[#f6efff] overflow-hidden relative">
      {/* Main Full-Viewport Game Stage Container (100vw x 100vh) */}
      <div id="wrap" className="relative w-full h-full overflow-hidden">
        <canvas ref={bgCanvasRef} id="bgc" width={W} height={H} className="absolute inset-0 w-full h-full block" />
        <canvas ref={glCanvasRef} id="gl" width={W} height={H} className="absolute inset-0 w-full h-full block" />
        <canvas ref={fxCanvasRef} id="c" width={W} height={H} className="relative w-full h-full block cursor-crosshair" />

        {/* Lightweight PS4 Controller Connection Toast */}
        {toastMsg && (
          <div
            role="status"
            className={`fixed top-3 right-3 z-40 flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-extrabold shadow-xl transition-opacity ${
              toastMsg.ok
                ? 'bg-[#101c2d]/95 border-[#37e6ff] text-[#d9fbff]'
                : 'bg-[#2a1220]/95 border-[#ff3a5a] text-[#ffd6de]'
            }`}
          >
            <Gamepad2 className="w-4 h-4 shrink-0" />
            <span dir="auto">{toastMsg.text}</span>
          </div>
        )}

        {/* Roster & Start Menu Overlay */}
        {menuInfo.visible && (
          <div
            id="ov"
            className="absolute inset-0 z-10 flex flex-col items-center justify-start gap-2 text-center p-[clamp(8px,2vh,18px)] overflow-auto"
            style={{
              background: 'radial-gradient(ellipse at 50% 15%, rgba(73,35,112,0.95), rgba(10,8,20,0.98) 74%)',
            }}
          >
            <h1 className="font-display text-[clamp(28px,5.2vh,48px)] text-[#ffc83d] leading-none m-0 drop-shadow-[0_3px_18px_rgba(255,181,43,0.45)]">
              {menuInfo.title}
            </h1>
            <p className="m-0 text-[clamp(11px,1.8vh,14px)] max-w-[65ch] leading-snug text-[#d8d2e8]">
              {menuInfo.subtitle}
            </p>

            <div className="flex items-center justify-between w-[min(760px,98%)] gap-2 mt-0.5 flex-wrap">
              <div className="flex items-center gap-2">
                <strong className="font-display text-[clamp(17px,3vh,25px)] text-white font-normal">المقاتلون</strong>
                <button
                  type="button"
                  onClick={() => setRandomMode((prev) => !prev)}
                  className={`text-[clamp(10px,1.6vh,12px)] font-extrabold px-2.5 py-1 rounded-lg border cursor-pointer transition-all active:scale-95 ${
                    randomMode
                      ? 'border-[#ffc83d] bg-[#ffc83d]/20 text-[#ffc83d] shadow-[0_0_12px_rgba(255,200,61,0.3)]'
                      : 'border-[#67527e] bg-[#1f1833] text-[#d8d2e8] hover:border-[#ffc83d]'
                  }`}
                >
                  {randomMode ? '🎲 اختيار عشوائي: مفعّل ✓' : '🎲 تفعيل الاختيار العشوائي'}
                </button>
              </div>
              <span className="text-[clamp(10px,1.7vh,12px)] text-[#b9aecb]">09 / 20 — 9 مقاتلين متاحين</span>
            </div>

            <div
              id="roster"
              aria-label="اختيار الشخصية"
              className="w-[min(760px,98%)] grid grid-cols-5 gap-[clamp(4px,1vw,9px)]"
            >
              {Array.from({ length: 20 }, (_, i) => {
                const h = CH[i];
                const isSelected = !randomMode && i === selectedChar;
                if (h) {
                  return (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => handleSelectChar(h.id)}
                      className={`relative min-w-0 aspect-[1.28/1] rounded-lg border flex flex-col items-center justify-center gap-0.5 p-1 overflow-hidden cursor-pointer transition-transform active:scale-95 ${
                        isSelected
                          ? 'border-2 border-[#ffc83d] shadow-[0_0_0_1px_#ffc83d66,0_0_16px_#ffc83d55] bg-gradient-to-br from-[#51402b] to-[#1c1726]'
                          : 'border-[#67527e] bg-gradient-to-br from-[#29213a] to-[#11101b] hover:border-[#9e84bc]'
                      }`}
                    >
                      <span
                        className="absolute inset-0 opacity-15 pointer-events-none"
                        style={{ background: `linear-gradient(135deg, ${h.fx} 0%, transparent 65%)` }}
                      />
                      <span
                        className="relative w-[clamp(28px,5.6vh,48px)] h-[clamp(28px,5.6vh,48px)] rounded-full overflow-hidden border-2 shrink-0"
                        style={{ borderColor: h.fx }}
                      >
                        <FighterPortrait ch={h.id} />
                      </span>
                      <b className="relative text-[clamp(10px,1.8vh,13px)] leading-tight text-white">{h.n}</b>
                      <small className="relative text-[clamp(7px,1.2vh,9px)] text-[#c9c0d8]">{h.title}</small>
                      {isSelected && (
                        <span className="absolute top-0.5 left-1.5 text-[#ffc83d] font-black text-sm leading-none">✓</span>
                      )}
                    </button>
                  );
                }
                return (
                  <button
                    key={i}
                    type="button"
                    disabled
                    className="relative min-w-0 aspect-[1.28/1] rounded-lg border border-dashed border-[#393246] bg-gradient-to-br from-[#171522] to-[#0d0c14] text-[#6c6578] flex flex-col items-center justify-center gap-0.5 p-1 cursor-default"
                  >
                    <span className="w-[clamp(24px,4.5vh,40px)] h-[clamp(24px,4.5vh,40px)] rounded-full border border-dashed border-[#50475d] bg-[#15131e] text-[#51495d] grid place-items-center font-black text-sm">
                      ؟
                    </span>
                    <b className="text-[clamp(8px,1.4vh,10px)] font-semibold">قريباً</b>
                    <small className="text-[clamp(7px,1.1vh,9px)] opacity-70">{i + 1}</small>
                  </button>
                );
              })}
            </div>

            <div className="font-display text-[clamp(14px,2.2vh,19px)] text-[#ffc83d]">
              {randomMode ? (
                <>
                  🎲 الاختيار العشوائي مفعّل —{' '}
                  <span className="text-[#d9ceef] font-sans text-xs font-bold">
                    تُختار شخصيتان عشوائيتان تلقائياً لكل قتال
                  </span>
                </>
              ) : (
                <>
                  المقاتل المختار: {CH[selectedChar].n} —{' '}
                  <span className="text-[#d9ceef] font-sans text-xs font-bold">{CH[selectedChar].title}</span>
                </>
              )}
            </div>

            {/* Arena Selector */}
            <div className="w-[min(760px,98%)] grid grid-cols-2 gap-2" aria-label="اختيار الحلبة">
              {ARENAS.map((ar) => {
                const isArenaSelected = ar.id === selectedArena;
                return (
                  <button
                    key={ar.id}
                    type="button"
                    onClick={() => handleSelectArena(ar.id)}
                    className={`relative rounded-lg border px-3 py-1.5 flex items-center gap-2.5 text-right cursor-pointer transition-transform active:scale-[0.98] ${
                      isArenaSelected
                        ? 'border-2 bg-[#251d3a] shadow-[0_0_14px_rgba(255,200,61,0.22)]'
                        : 'border-[#55446d] bg-[#161224]/90 hover:border-[#8e74b2]'
                    }`}
                    style={isArenaSelected ? { borderColor: ar.accent } : undefined}
                  >
                    <span
                      className="w-10 h-7 rounded border border-white/20 shrink-0"
                      style={{ background: ar.bgGradient }}
                    />
                    <span className="min-w-0 flex-1">
                      <b className="block text-[clamp(11px,1.7vh,13px)] text-white leading-tight">{ar.name}</b>
                      <small className="block text-[clamp(9px,1.3vh,11px)] text-[#c3b9d4] truncate">
                        {ar.subtitle}
                      </small>
                    </span>
                    {isArenaSelected && (
                      <span className="text-sm font-black shrink-0" style={{ color: ar.accent }}>
                        ✓
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => handleStart(1)}
                className="font-extrabold text-[clamp(13px,2.6vw,16px)] border-2 border-[#ff3d8b] bg-[#ff3d8b] hover:bg-[#ff5398] text-white rounded-[10px] px-3.5 py-2 cursor-pointer transition-transform active:scale-95"
              >
                {menuInfo.btn1Label}
              </button>
              <button
                type="button"
                onClick={() => handleStart('1v2')}
                className="font-extrabold text-[clamp(13px,2.6vw,16px)] border-2 border-[#ffc83d] bg-[#2a1c3f] hover:bg-[#3b2757] text-[#ffc83d] rounded-[10px] px-3.5 py-2 cursor-pointer transition-transform active:scale-95 shadow-[0_0_16px_rgba(255,200,61,0.2)]"
              >
                🤖 1 ضد 2 (روبوتين)
              </button>
              <button
                type="button"
                onClick={() => handleStart(2)}
                className="font-extrabold text-[clamp(13px,2.6vw,16px)] border-2 border-[#ff3d8b] bg-transparent hover:bg-[#ff3d8b]/15 text-[#ff3d8b] rounded-[10px] px-3.5 py-2 cursor-pointer transition-transform active:scale-95"
              >
                {menuInfo.btn2Label}
              </button>
              <button
                type="button"
                onClick={openRoomModal}
                className="font-extrabold text-[clamp(13px,2.6vw,16px)] border-2 border-[#37e6ff] bg-[#16273c] hover:bg-[#1e3552] text-[#37e6ff] rounded-[10px] px-3.5 py-2 cursor-pointer transition-transform active:scale-95 shadow-[0_0_16px_rgba(55,230,255,0.2)]"
              >
                🌐 غرفة قتال (شخصان)
              </button>
              <button
                type="button"
                onClick={() => setShowControlsHelp((v) => !v)}
                className="font-bold text-xs border border-[#67527e] bg-[#1f1833] hover:border-[#37e6ff] text-[#d8d2e8] rounded-[10px] px-3 py-2 cursor-pointer"
              >
                {showControlsHelp ? 'إخفاء طريقة اللعب' : 'طريقة اللعب والحركات'}
              </button>
            </div>

            {showControlsHelp && (
              <div className="max-w-[68ch] bg-[#17112b]/90 border border-[#59436f] rounded-lg px-3 py-2 text-[clamp(10px,1.5vh,12px)] text-[#d8d2e8] leading-relaxed text-right">
                <div>
                  <strong className="text-[#37e6ff]">الحاسوب (كيبورد وماوس):</strong> WASD أو الأسهم للحركة، J أو زر الماوس الأيسر خفيف، K أو الأيمن ثقيل، Shift اندفاع، Space قفز، Q أو L صدّ، E أو U خاصة، R أو F المجال، Esc إعدادات، F11 ملء الشاشة.
                </div>
                <div>
                  <strong className="text-[#ffc83d]">يد PS4 (DualShock 4):</strong> العصا اليسرى أو D-Pad للحركة، العصا اليمنى للكاميرا، □ خفيف، △ ثقيل، ○ اندفاع، × قفز، L1/R1 صدّ، L2/R2 خاصة، L1+R1 أو R3 المجال، Options إيقاف مؤقت.
                </div>
                <div>
                  <strong className="text-[#ff3d8b]">لاعبان على نفس الكيبورد:</strong> اللاعب 1 يستخدم WASD، واللاعب 2 يستخدم الأسهم و1 و2 و3 و4.
                </div>
                <div className="mt-1 text-[#c9c0d8]">
                  <strong className="text-[#ffc83d]">حركات الزرين معاً:</strong> اضغط <strong className="text-white">J+K</strong> (أو{' '}
                  <strong className="text-white">1+2</strong>) أو <strong className="text-white">K+L</strong> (أو{' '}
                  <strong className="text-white">2+3</strong>) لتنفيذ حركات قتالية إضافية لكل مقاتل!{' '}
                  <strong className="text-[#ff3a5a]">بلاك فلاش (غوجو وسوكونا):</strong> عند اقتراب امتلاء الشريط (شبه ممتلئ) اضغط زر المجال للاندفاع نحو الخصم وضربه ببرق أحمر (مرة واحدة في الجولة وتفرغ الشريط).{' '}
                  <span className="text-[#59c8ff]">غوجو:</span> اضغط مرتين للخلف للتنقل للوراء أو للأمام خلف العدو (كل ثانية).{' '}
                  <span className="text-[#ff7a7a]">سوكونا:</span> اضغط مرتين للأمام أو الخلف للتنقل عبر بوابة ظلال دائرية 5 خطوات بسرعة، وصدّ + الدم لماهوراغا.{' '}
                  <span className="text-[#7cffa0]">توجي:</span> حتى 3 قفزات، وصدّ S أو I يحطّم مجال الخصم (حتى مجال إيتادوري).{' '}
                  <span className="text-[#ff859a]">إيتادوري:</span> بلاك فلاش ضربة أساسية (كل 1.5ث، وتدفع الخصم 5 خطوات للخلف)، اللكمة الزرقاء بضربتين مع الرجوع السريع، مشي أسرع 5×، يصدّ كل الهجمات حتى الخلفية (ما عدا المجال)، ومجاله ينقلك لخارج المستشفى لـ5ث مع بلاك فلاش حرّ فيه وفي تصادم المجالات.{' '}
                  <span className="text-[#ff70b8]">هلو كيتي (شخصية خارجية):</span> تطلق طلقات قلوب (ويمكنها التقدّم خطوتين بسرعة لمكان القلوب بالضغط مرتين أو S+J)، وشعاع الحب الوردي للأمام، وتعالج دمها قليلاً كل 5 ثوانٍ، ومجالها منطقة قلوب وردية تحضن الخصم وتطلقه بعيداً 8 خطوات للخلف بضرر كبير!{' '}
                  <span className="text-[#f3cc5c]">ماهوراغا:</span> تتفعّل ضرباته كل 1.5ث، يتحرك ويقاتل ويكسر أي مجال (بزر المجال) ويصدّ ضرباته، يتكيّف مع أي حركة تتكرر عليه مباشرةً على التوالي، دمه صعب الكسر وتزداد صلابته كلما قلّ، يطير بأجنحة لـ4ث (S)، يرفع الخصم للسماء ويُسقطه 7 خطوات للخلف (K كل 4ث)، ويكتسب سرعة توجي عند مواجهته!{' '}
                  <span className="text-[#38d2ff]">ميغومي فوشيغورو:</span> قتال بعيد المدى؛ يطلق كلاباً بيضاء تهاجم الخصم (كل ثانيتين)، صقر نوي الضخم ورماح الظل، يتنقل بظلال أسرع من سوكونا تحت الأرض بالضغط مرتين، ومجاله بقعة سوداء بدوائر ظلالية لـ4ث يمكنه داخله استدعاء ماهوراغا ليصبح القتال 1v2!{' '}
                  <span className="text-[#47f3ff]">تودو:</span> يضرب بيديه ورجله وكومبو مزدوج، يبدّل موضعه مع الخصم بالتصفيق (◀◀/▶▶ أو S+L)، ويطلق حصاة سريعة (L) يتبدّل موضعها معه بعد 1.5ث (أو فوراً عند إعادة الضغط)!{' '}
                  <span className="text-[#ffd83b]">غوكو (شخصية خارجية):</span> محارب السايان؛ انتقال آني خلف الخصم (◀◀/▶▶)، كاميهاميها (K)، كرات الكي (L)، والغريزة الفائقة (K+L)، ومجاله قنبلة الروح الخارقة!
                </div>
              </div>
            )}
          </div>
        )}

        {/* 2-Player Online Room Modal */}
        {roomModalOpen && phase === 'menu' && (
          <div
            className="absolute inset-0 z-20 flex items-center justify-center p-3 overflow-auto"
            style={{ background: 'rgba(10, 7, 20, 0.92)' }}
          >
            <div className="w-[min(660px,96%)] bg-[#19122b] border-2 border-[#37e6ff] rounded-2xl p-4 shadow-[0_0_32px_rgba(55,230,255,0.22)] text-right space-y-3">
              <div className="flex items-center justify-between gap-2 border-b border-[#4c3a6e] pb-2">
                <div>
                  <h2 className="m-0 font-display text-[clamp(20px,3.6vh,28px)] text-[#37e6ff] font-normal">
                    غرفة قتال لشخصين
                  </h2>
                  <p className="m-0 text-xs text-[#c9c0d8]">
                    🎲 اختيار الشخصيات عشوائي بالكامل عند كل قتال بين اللاعبين
                  </p>
                </div>
                <button
                  type="button"
                  onClick={roomView ? handleLeaveRoom : () => setRoomModalOpen(false)}
                  className="text-xs font-extrabold px-3 py-1.5 rounded-lg border border-[#67527e] bg-[#241b3d] hover:border-[#ff3d8b] text-[#f6efff] cursor-pointer"
                >
                  {roomView ? 'مغادرة الغرفة' : 'إغلاق'}
                </button>
              </div>

              {roomError && (
                <div className="rounded-lg border border-[#ff3a5a] bg-[#ff3a5a]/15 px-3 py-2 text-xs font-bold text-[#ff9aa8]">
                  {roomError}
                </div>
              )}

              {roomNotice && (
                <div className="rounded-lg border border-[#ffc83d] bg-[#ffc83d]/15 px-3 py-2 text-xs font-bold text-[#ffe28a]">
                  {roomNotice}
                </div>
              )}

              {!roomView ? (
                <div className="space-y-3">
                  <label className="block space-y-1">
                    <span className="block text-xs font-bold text-[#d8d2e8]">اسمك في الحلبة</span>
                    <input
                      type="text"
                      maxLength={18}
                      value={playerName}
                      onChange={(e) => savePlayerName(e.target.value)}
                      placeholder="مثال: مقاتل الظل"
                      className="w-full rounded-lg border border-[#5e4a82] bg-[#100b1d] px-3 py-2 text-sm text-white outline-none focus:border-[#37e6ff]"
                    />
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleCreateRoom(false)}
                      className="rounded-xl border-2 border-[#ff3d8b] bg-[#ff3d8b] hover:bg-[#ff5398] text-white font-extrabold py-2.5 px-4 text-sm cursor-pointer transition-transform active:scale-95"
                    >
                      إنشاء غرفة جديدة
                    </button>
                    <button
                      type="button"
                      onClick={handleQuickMatch}
                      className="rounded-xl border-2 border-[#37e6ff] bg-[#16273c] hover:bg-[#1f3754] text-[#37e6ff] font-extrabold py-2.5 px-4 text-sm cursor-pointer transition-transform active:scale-95"
                    >
                      ⚡ بحث سريع عن خصم
                    </button>
                  </div>

                  <div className="rounded-xl border border-[#4c3a6e] bg-[#120d21] p-3 space-y-2">
                    <span className="block text-xs font-bold text-[#ffc83d]">أو الانضمام برمز غرفة</span>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={6}
                        dir="ltr"
                        value={joinCode}
                        onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                        placeholder="ABCD"
                        className="flex-1 rounded-lg border border-[#5e4a82] bg-[#19122b] px-3 py-2 text-center font-mono text-base tracking-[0.25em] text-[#ffc83d] uppercase outline-none focus:border-[#ffc83d]"
                      />
                      <button
                        type="button"
                        onClick={handleJoinRoom}
                        className="rounded-lg border-2 border-[#ffc83d] bg-[#ffc83d] hover:bg-[#ffd464] text-[#140d23] font-extrabold px-5 py-2 text-sm cursor-pointer"
                      >
                        انضمام
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Room Code & Invite */}
                  <div className="flex items-center justify-between flex-wrap gap-2 rounded-xl border border-[#4c3a6e] bg-[#120d21] px-3 py-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-[#c9c0d8]">رمز الغرفة:</span>
                      <span dir="ltr" className="font-mono text-lg font-black tracking-[0.22em] text-[#ffc83d]">
                        {roomView.id}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleCopy('code')}
                        className="text-xs font-bold px-2.5 py-1 rounded-lg border border-[#67527e] bg-[#211839] hover:border-[#ffc83d] text-white cursor-pointer"
                      >
                        {copiedLabel === 'code' ? 'تم النسخ ✓' : 'نسخ الرمز'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopy('link')}
                        className="text-xs font-bold px-2.5 py-1 rounded-lg border border-[#37e6ff]/60 bg-[#15283d] hover:border-[#37e6ff] text-[#37e6ff] cursor-pointer"
                      >
                        {copiedLabel === 'link' ? 'تم نسخ الرابط ✓' : 'نسخ رابط الدعوة'}
                      </button>
                    </div>
                  </div>

                  {/* Two Fighter Slots */}
                  <div className="grid grid-cols-2 gap-2.5">
                    {([0, 1] as const).map((slotIdx) => {
                      const pl = roomView.players[slotIdx];
                      const isMe = slotIdx === mySlot;
                      return (
                        <div
                          key={slotIdx}
                          className={`rounded-xl border p-3 flex flex-col gap-1.5 ${
                            pl
                              ? isMe
                                ? 'border-[#37e6ff] bg-[#162339]'
                                : 'border-[#ff3d8b]/70 bg-[#26162f]'
                              : 'border-dashed border-[#4e3f69] bg-[#120e1f]'
                          }`}
                        >
                          <div className="flex items-center justify-between text-[11px] font-bold">
                            <span className={slotIdx === 0 ? 'text-[#37e6ff]' : 'text-[#ff7ab2]'}>
                              {slotIdx === 0 ? 'اللاعب 1 (المضيف)' : 'اللاعب 2 (الضيف)'}
                            </span>
                            {isMe && <span className="text-[#ffc83d]">أنت</span>}
                          </div>
                          {pl ? (
                            <>
                              <div className="text-base font-extrabold text-white truncate">{pl.name}</div>
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="text-[#ffc83d] font-bold">🎲 شخصية عشوائية</span>
                                <span
                                  className={`font-extrabold ${
                                    pl.ready ? 'text-[#2fe3a3]' : 'text-[#b9aecb]'
                                  }`}
                                >
                                  {pl.ready ? 'جاهز ✓' : 'في الانتظار'}
                                </span>
                              </div>
                            </>
                          ) : (
                            <div className="py-2 text-xs text-[#9c8fb5] text-center">
                              بانتظار دخول الخصم... شارك رمز الغرفة
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Arena Picker inside Room */}
                  <div className="grid grid-cols-2 gap-2">
                    {ARENAS.map((ar) => {
                      const active = roomView.arena === ar.id;
                      return (
                        <button
                          key={ar.id}
                          type="button"
                          disabled={!isHost}
                          onClick={() => sendWs({ type: 'room:arena', arena: ar.id })}
                          className={`rounded-lg border px-2.5 py-1.5 flex items-center gap-2 text-right ${
                            isHost ? 'cursor-pointer' : 'cursor-default opacity-85'
                          } ${active ? 'border-2 bg-[#251d3a]' : 'border-[#4c3a6e] bg-[#140f22]'}`}
                          style={active ? { borderColor: ar.accent } : undefined}
                        >
                          <span className="w-8 h-6 rounded border border-white/20 shrink-0" style={{ background: ar.bgGradient }} />
                          <span className="min-w-0 flex-1">
                            <b className="block text-xs text-white truncate">{ar.name}</b>
                            <small className="block text-[10px] text-[#b9aecb]">
                              {isHost ? 'تغيير الحلبة' : 'حلبة الغرفة'}
                            </small>
                          </span>
                          {active && <span style={{ color: ar.accent }}>✓</span>}
                        </button>
                      );
                    })}
                  </div>

                  {/* Room Controls */}
                  <div className="flex items-center justify-center gap-2.5 flex-wrap pt-1">
                    <button
                      type="button"
                      onClick={() => sendWs({ type: 'room:ready', ready: !myRoomPlayer?.ready })}
                      className={`font-extrabold text-sm rounded-xl px-5 py-2 border-2 cursor-pointer transition-transform active:scale-95 ${
                        myRoomPlayer?.ready
                          ? 'border-[#2fe3a3] bg-[#2fe3a3]/20 text-[#2fe3a3]'
                          : 'border-[#ffc83d] bg-[#ffc83d] text-[#140d23]'
                      }`}
                    >
                      {myRoomPlayer?.ready ? '✓ جاهز (اضغط للإلغاء)' : 'أنا جاهز للقتال'}
                    </button>
                    {isHost && bothPresent && (
                      <button
                        type="button"
                        onClick={() => sendWs({ type: 'room:start' })}
                        className="font-extrabold text-sm rounded-xl px-5 py-2 border-2 border-[#ff3d8b] bg-[#ff3d8b] hover:bg-[#ff5398] text-white cursor-pointer transition-transform active:scale-95"
                      >
                        🎲 ابدأ القتال الآن
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Online Match End / Rematch Overlay */}
        {onlineResult && phase !== 'menu' && roomView && (
          <div
            className="absolute inset-0 z-20 flex items-center justify-center p-4"
            style={{ background: 'rgba(10, 7, 20, 0.78)' }}
          >
            <div className="w-[min(480px,94%)] bg-[#19122b]/95 border-2 border-[#ffc83d] rounded-2xl p-5 text-center space-y-3 shadow-[0_0_32px_rgba(255,200,61,0.28)]">
              <h2 className="m-0 font-display text-[clamp(24px,4.5vh,36px)] text-[#ffc83d] font-normal">
                {onlineResult.winnerSlot === -1
                  ? 'انتهى القتال بالتعادل!'
                  : `الفائز: ${roomView.players[onlineResult.winnerSlot]?.name ?? `اللاعب ${onlineResult.winnerSlot + 1}`}`}
              </h2>
              <div className="text-sm font-bold text-[#d8d2e8]">
                النتيجة: {onlineResult.wins[0]} — {onlineResult.wins[1]}
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg border border-[#37e6ff]/50 bg-[#142034] p-2">
                  <div className="font-bold text-[#37e6ff] truncate">
                    {roomView.players[0]?.name ?? 'اللاعب 1'}
                  </div>
                  <div className="text-white mt-0.5">{CH[onlineResult.chars[0]].n}</div>
                </div>
                <div className="rounded-lg border border-[#ff3d8b]/50 bg-[#251329] p-2">
                  <div className="font-bold text-[#ff7ab2] truncate">
                    {roomView.players[1]?.name ?? 'اللاعب 2'}
                  </div>
                  <div className="text-white mt-0.5">{CH[onlineResult.chars[1]].n}</div>
                </div>
              </div>
              <div className="flex items-center justify-center gap-2 flex-wrap pt-1">
                <button
                  type="button"
                  disabled={!bothPresent || rematchSent}
                  onClick={() => {
                    setRematchSent(true);
                    sendWs({ type: 'room:rematch' });
                  }}
                  className="font-extrabold text-sm rounded-xl px-4 py-2 border-2 border-[#ff3d8b] bg-[#ff3d8b] hover:bg-[#ff5398] disabled:opacity-60 text-white cursor-pointer"
                >
                  {rematchSent ? 'بانتظار موافقة الخصم...' : '🎲 قتال جديد بشخصيات عشوائية'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    engineRef.current?.exitToMenu();
                    setOnlineResult(null);
                    setRoomModalOpen(true);
                  }}
                  className="font-extrabold text-sm rounded-xl px-4 py-2 border-2 border-[#37e6ff] bg-transparent text-[#37e6ff] hover:bg-[#37e6ff]/15 cursor-pointer"
                >
                  العودة للغرفة
                </button>
                <button
                  type="button"
                  onClick={handleLeaveRoom}
                  className="font-bold text-xs rounded-xl px-3 py-2 border border-[#67527e] bg-[#241b3d] text-[#d8d2e8] cursor-pointer"
                >
                  خروج للقائمة
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Compact Dynamic HUD Control Hints (Auto-switches between Keyboard & PS4 Icons) */}
      {phase !== 'menu' && !settingsOpen && (
        <div
          dir="ltr"
          className="fixed bottom-[max(56px,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-15 pointer-events-none hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#0d0818]/88 border border-white/15"
        >
          <span className="text-[#37e6ff] flex items-center pr-1 border-r border-white/15">
            {activeDevice === 'ps4' ? <Gamepad2 className="w-3.5 h-3.5" /> : <Keyboard className="w-3.5 h-3.5" />}
          </span>
          {hintItems.map((it) => (
            <span key={it.label} className="flex items-center gap-1 text-[10px] font-bold text-[#e6e0f2]">
              <kbd
                className="px-1.5 py-0.5 rounded bg-white/10 border border-white/20 font-mono text-[10px] leading-none"
                style={activeDevice === 'ps4' ? { color: it.psCol } : { color: '#ffc83d' }}
              >
                {it.key}
              </kbd>
              <span className="text-[#bdb2d2]">{it.label}</span>
            </span>
          ))}
        </div>
      )}

      {/* Quick Audio Mute, Fullscreen (F11) + Settings Gear Buttons */}
      <div className="fixed bottom-[max(10px,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-20 flex items-center gap-2">
        <button
          id="gear"
          type="button"
          onClick={toggleSettings}
          aria-label="الإعدادات"
          title="الإعدادات (Esc / Options)"
          className="w-10 h-10 p-0 rounded-full border-2 border-white/30 bg-[#120b24]/90 hover:border-[#ffc83d] text-[#f6efff] text-xl leading-none flex items-center justify-center cursor-pointer"
        >
          ⚙︎
        </button>
        <button
          type="button"
          onClick={handleToggleFullscreen}
          aria-label={isFullscreen ? 'إنهاء ملء الشاشة' : 'ملء الشاشة'}
          title="ملء الشاشة (F11)"
          className="w-10 h-10 p-0 rounded-full border-2 border-white/30 bg-[#120b24]/90 hover:border-[#37e6ff] text-[#f6efff] flex items-center justify-center cursor-pointer"
        >
          {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={toggleSoundQuick}
          aria-label={soundEnabled ? 'كتم الصوت' : 'تفعيل الصوت'}
          className={`w-10 h-10 p-0 rounded-full border-2 bg-[#120b24]/90 text-base leading-none flex items-center justify-center cursor-pointer ${
            soundEnabled ? 'border-white/30 hover:border-[#37e6ff] text-[#f6efff]' : 'border-[#ff3a5a] text-[#ff3a5a]'
          }`}
        >
          {soundEnabled ? '🔊' : '🔇'}
        </button>
      </div>

      {/* Settings Modal */}
      {settingsOpen && (
        <div
          id="set"
          className="fixed top-[max(12px,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-30 w-[min(640px,94vw)] max-h-[84vh] overflow-auto bg-[#120b24]/96 border-2 border-[#ff3d8b] rounded-xl p-3.5 text-[13px] font-bold shadow-2xl"
        >
          <div className="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
            <h2 className="m-0 font-display text-xl text-[#ffc83d] font-normal">الإعدادات والتحكم</h2>
            <div className={`flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-full border ${
              gamepadConnected
                ? 'border-[#2fe3a3]/60 bg-[#2fe3a3]/10 text-[#2fe3a3]'
                : 'border-white/15 bg-white/5 text-[#b9aecb]'
            }`}>
              <Gamepad2 className="w-3.5 h-3.5" />
              <span>{gamepadConnected ? `يد PS4 متصلة` : 'لا توجد يد تحكم متصلة'}</span>
            </div>
          </div>

          {/* Settings Tabs */}
          <div className="grid grid-cols-3 gap-1.5 mb-3 bg-[#0c0718] p-1 rounded-lg border border-[#3e2f56]">
            {([
              { id: 'performance' as SettingsTab, label: 'الأداء والواجهة' },
              { id: 'controls' as SettingsTab, label: 'تخصيص الأزرار' },
              { id: 'audio' as SettingsTab, label: 'الصوت واللمس' },
            ]).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setRemapTarget(null);
                  setSettingsTab(tab.id);
                }}
                className={`py-1.5 px-2 rounded-md text-xs font-extrabold cursor-pointer transition-colors ${
                  settingsTab === tab.id
                    ? 'bg-[#ff3d8b] text-white'
                    : 'text-[#c9c0d8] hover:bg-white/5'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Tab 1: Performance & Display */}
          {settingsTab === 'performance' && (
            <div className="space-y-3 text-right">
              <div className="rounded-lg border border-[#4c3a6e] bg-[#18102d] p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="m-0 text-[13px] text-[#37e6ff]">جودة الرسومات والدقة</h3>
                  <span className="text-[10px] text-[#b9aecb]">موصى به لأجهزة Intel UHD 620: متوسط</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {([
                    { id: 'low' as GraphicsQuality, title: 'منخفض', desc: 'أقصى سلاسة' },
                    { id: 'medium' as GraphicsQuality, title: 'متوسط', desc: '60 FPS متوازن' },
                    { id: 'high' as GraphicsQuality, title: 'عالي', desc: 'انعكاس + Bloom' },
                  ]).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleChangeQuality(opt.id)}
                      className={`p-2 rounded-lg border text-center cursor-pointer transition-all ${
                        quality === opt.id
                          ? 'border-2 border-[#ffc83d] bg-[#ffc83d]/15 text-[#ffc83d]'
                          : 'border-[#55446d] bg-[#110b21] text-[#d8d2e8] hover:border-[#8e74b2]'
                      }`}
                    >
                      <div className="text-xs font-extrabold">{opt.title}</div>
                      <div className="text-[10px] opacity-80 mt-0.5">{opt.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-[#4c3a6e] bg-[#18102d] p-3 space-y-2">
                <h3 className="m-0 text-[13px] text-[#37e6ff]">إضاءة الحلبة (فحص الخامات / الليل)</h3>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    { id: 'night' as const, title: 'ليل نيون مطير', desc: 'IBL + مطر + انعكاس' },
                    { id: 'overcast' as const, title: 'نهار غائم', desc: 'لفحص خامات PBR والخشونة' },
                  ]).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleChangeLighting(opt.id)}
                      className={`p-2 rounded-lg border text-center cursor-pointer transition-all ${
                        lightingPreset === opt.id
                          ? 'border-2 border-[#37e6ff] bg-[#37e6ff]/15 text-[#37e6ff]'
                          : 'border-[#55446d] bg-[#110b21] text-[#d8d2e8] hover:border-[#8e74b2]'
                      }`}
                    >
                      <div className="text-xs font-extrabold">{opt.title}</div>
                      <div className="text-[10px] opacity-80 mt-0.5">{opt.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-[#4c3a6e] bg-[#18102d] p-3 space-y-2">
                <h3 className="m-0 text-[13px] text-[#37e6ff]">أزرار اللمس على الشاشة</h3>
                <div className="grid grid-cols-3 gap-2">
                  {([
                    { id: 'auto' as TouchVisibilityMode, label: 'تلقائي' },
                    { id: 'show' as TouchVisibilityMode, label: 'إظهار دائماً' },
                    { id: 'hide' as TouchVisibilityMode, label: 'إخفاء دائماً' },
                  ]).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleChangeTouchMode(opt.id)}
                      className={`py-1.5 px-2 rounded-lg border text-xs font-extrabold cursor-pointer ${
                        touchMode === opt.id
                          ? 'border-2 border-[#37e6ff] bg-[#37e6ff]/15 text-[#37e6ff]'
                          : 'border-[#55446d] bg-[#110b21] text-[#d8d2e8]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-[#4c3a6e] bg-[#18102d] p-3 flex items-center justify-between gap-2">
                <div>
                  <div className="text-[13px] text-white">وضع ملء الشاشة</div>
                  <div className="text-[10px] text-[#b9aecb]">اختصار سريع: اضغط F11 في أي وقت</div>
                </div>
                <button
                  type="button"
                  onClick={handleToggleFullscreen}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#37e6ff] bg-[#16273c] text-[#37e6ff] text-xs font-extrabold cursor-pointer"
                >
                  {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                  <span>{isFullscreen ? 'خروج' : 'ملء الشاشة'}</span>
                </button>
              </div>

              {gamepadConnected && gamepadName && (
                <div className="text-[11px] text-[#a9f5d7] bg-[#10251f] border border-[#2fe3a3]/40 rounded-lg px-3 py-1.5 truncate" dir="ltr">
                  {gamepadName}
                </div>
              )}
            </div>
          )}

          {/* Tab 2: Live Keyboard/Mouse & PS4 Button Remapping */}
          {settingsTab === 'controls' && (
            <div className="space-y-2 text-right">
              <div className="flex items-center justify-between gap-2 text-[11px] text-[#c9c0d8]">
                <span>اضغط على أي زر لإعادة تعيينه (يدعم الكيبورد، الماوس، ويد PS4).</span>
                <button
                  type="button"
                  data-remap-cancel
                  onClick={handleResetBindings}
                  className="text-[11px] px-2.5 py-1 rounded border border-[#ff3d8b]/70 text-[#ff8ab8] hover:bg-[#ff3d8b]/15 cursor-pointer shrink-0"
                >
                  إعادة تعيين الافتراضي
                </button>
              </div>

              <div className="rounded-lg border border-[#4c3a6e] overflow-hidden">
                <div className="grid grid-cols-[1.2fr_1fr_1fr] gap-1 bg-[#1e1536] px-2.5 py-1.5 text-[11px] text-[#37e6ff]">
                  <span>الأمر</span>
                  <span className="text-center">كيبورد / ماوس</span>
                  <span className="text-center">يد PS4</span>
                </div>
                <div className="divide-y divide-[#2f2347] max-h-[38vh] overflow-auto">
                  {ACTION_META.map((act) => {
                    const kbListening = remapTarget?.action === act.id && remapTarget.device === 'keyboard';
                    const gpListening = remapTarget?.action === act.id && remapTarget.device === 'gamepad';
                    return (
                      <div key={act.id} className="grid grid-cols-[1.2fr_1fr_1fr] gap-1 items-center px-2.5 py-1.5 bg-[#140e24]">
                        <span className="text-xs text-[#f1ecfa]">{act.labelAr}</span>
                        <button
                          type="button"
                          data-remap-cancel
                          dir="ltr"
                          onClick={() => setRemapTarget(kbListening ? null : { action: act.id, device: 'keyboard' })}
                          className={`text-[11px] font-mono py-1 px-1.5 rounded border cursor-pointer truncate ${
                            kbListening
                              ? 'border-[#ffc83d] bg-[#ffc83d]/25 text-[#ffc83d]'
                              : 'border-[#55446d] bg-[#0e091b] text-[#ffd670] hover:border-[#37e6ff]'
                          }`}
                        >
                          {kbListening ? 'اضغط زراً...' : bindings.keyboard[act.id].slice(0, 2).map(formatKeyCode).join(' / ')}
                        </button>
                        <button
                          type="button"
                          data-remap-cancel
                          dir="ltr"
                          onClick={() => setRemapTarget(gpListening ? null : { action: act.id, device: 'gamepad' })}
                          className={`text-[11px] font-mono py-1 px-1.5 rounded border cursor-pointer truncate ${
                            gpListening
                              ? 'border-[#2fe3a3] bg-[#2fe3a3]/25 text-[#2fe3a3]'
                              : 'border-[#55446d] bg-[#0e091b] text-[#7ae8ff] hover:border-[#2fe3a3]'
                          }`}
                        >
                          {gpListening
                            ? 'اضغط زر اليد...'
                            : act.id === 'domain'
                              ? `L1+R1 / ${bindings.gamepad[act.id].slice(0, 1).map(formatPs4Button).join('')}`
                              : bindings.gamepad[act.id].slice(0, 2).map(formatPs4Button).join(' / ')}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
              {remapTarget && (
                <div className="flex items-center justify-between text-[11px] text-[#ffc83d] bg-[#2a1f10] border border-[#ffc83d]/40 rounded-lg px-3 py-1.5">
                  <span>بانتظار الضغط لتعيين «{ACTION_META.find((a) => a.id === remapTarget.action)?.labelAr}»...</span>
                  <button
                    type="button"
                    data-remap-cancel
                    onClick={() => setRemapTarget(null)}
                    className="underline cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Tab 3: Audio & Touch Layout */}
          {settingsTab === 'audio' && (
            <div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                <div>
                  <h3 className="m-0 mb-1 text-[13px] text-[#37e6ff]">الأسهم (يسار)</h3>
                  <label className="flex items-center gap-2 my-1">
                    <span className="w-12 shrink-0">الحجم</span>
                    <input
                      type="range"
                      min={0.7}
                      max={1.8}
                      step={0.05}
                      value={pad.sL}
                      onChange={(e) => updatePadSetting('sL', +e.target.value)}
                      className="flex-1 accent-[#ff3d8b]"
                    />
                  </label>
                  <label className="flex items-center gap-2 my-1">
                    <span className="w-12 shrink-0">أفقي</span>
                    <input
                      type="range"
                      min={0}
                      max={300}
                      step={5}
                      value={pad.xL}
                      onChange={(e) => updatePadSetting('xL', +e.target.value)}
                      className="flex-1 accent-[#ff3d8b]"
                    />
                  </label>
                  <label className="flex items-center gap-2 my-1">
                    <span className="w-12 shrink-0">عمودي</span>
                    <input
                      type="range"
                      min={0}
                      max={200}
                      step={5}
                      value={pad.yL}
                      onChange={(e) => updatePadSetting('yL', +e.target.value)}
                      className="flex-1 accent-[#ff3d8b]"
                    />
                  </label>
                </div>

                <div>
                  <h3 className="m-0 mb-1 text-[13px] text-[#37e6ff]">الأزرار (يمين)</h3>
                  <label className="flex items-center gap-2 my-1">
                    <span className="w-12 shrink-0">الحجم</span>
                    <input
                      type="range"
                      min={0.7}
                      max={1.8}
                      step={0.05}
                      value={pad.sR}
                      onChange={(e) => updatePadSetting('sR', +e.target.value)}
                      className="flex-1 accent-[#ff3d8b]"
                    />
                  </label>
                  <label className="flex items-center gap-2 my-1">
                    <span className="w-12 shrink-0">أفقي</span>
                    <input
                      type="range"
                      min={0}
                      max={300}
                      step={5}
                      value={pad.xR}
                      onChange={(e) => updatePadSetting('xR', +e.target.value)}
                      className="flex-1 accent-[#ff3d8b]"
                    />
                  </label>
                  <label className="flex items-center gap-2 my-1">
                    <span className="w-12 shrink-0">عمودي</span>
                    <input
                      type="range"
                      min={0}
                      max={200}
                      step={5}
                      value={pad.yR}
                      onChange={(e) => updatePadSetting('yR', +e.target.value)}
                      className="flex-1 accent-[#ff3d8b]"
                    />
                  </label>
                </div>
              </div>

              <div className="border-t border-[#59436f] pt-2.5 space-y-2">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h3 className="m-0 text-[13px] text-[#37e6ff]">المؤثرات القتالية</h3>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        audioEngine.unlock();
                        audioEngine.sfx('punch', 1100, 1100);
                      }}
                      className="text-[11px] px-2.5 py-1 rounded bg-[#272042] border border-[#67527e] hover:border-[#37e6ff] cursor-pointer"
                    >
                      اختبار ضربة
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        audioEngine.unlock();
                        audioEngine.sfx('blackflash', 1100, 1100);
                      }}
                      className="text-[11px] px-2.5 py-1 rounded bg-[#272042] border border-[#67527e] hover:border-[#ff3a5a] cursor-pointer"
                    >
                      اختبار بلاك فلاش
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="flex items-center gap-2">
                    <span className="w-24 shrink-0">مستوى الصوت</span>
                    <input
                      id="vol"
                      type="range"
                      min={0}
                      max={100}
                      value={volume}
                      onChange={(e) => {
                        const v = +e.target.value;
                        setVolume(v);
                        audioEngine.setVolume(v);
                      }}
                      className="flex-1 accent-[#ff3d8b]"
                    />
                    <span className="w-8 text-left text-xs text-[#ffc83d]">{volume}%</span>
                  </label>

                  <div className="flex items-center gap-4">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        id="soundOn"
                        type="checkbox"
                        checked={soundEnabled}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setSoundEnabled(checked);
                          audioEngine.setSoundEnabled(checked);
                        }}
                        className="accent-[#ff3d8b] w-4 h-4"
                      />
                      <span>تفعيل المؤثرات الصوتية</span>
                    </label>
                  </div>
                </div>

                <div className="space-y-1.5 pt-1 text-xs">
                  <label className="flex items-center gap-2 pt-1">
                    <span className="w-24 shrink-0">موسيقى القتال</span>
                    <input
                      id="musicFile"
                      type="file"
                      accept="audio/*"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        audioEngine.setCustomMusic(f);
                        setMusicHint('تم تحميل الموسيقى: ' + f.name);
                      }}
                      className="flex-1 text-[11px] file:mr-2 file:py-0.5 file:px-2 file:rounded file:border-0 file:bg-[#372a57] file:text-white cursor-pointer"
                    />
                  </label>
                  <small className="block text-[11px] text-[#c9c0d8]">{musicHint}</small>
                </div>
              </div>
            </div>
          )}

          <div className="flex gap-2 justify-end mt-3 pt-2 border-t border-[#3b2c54]">
            <button
              type="button"
              onClick={handleExitGame}
              className="font-extrabold text-sm border-2 border-[#ff3d8b] bg-transparent text-[#ff3d8b] rounded-[10px] px-4 py-1.5 cursor-pointer"
            >
              خروج للقائمة
            </button>
            {settingsTab === 'audio' && (
              <button
                type="button"
                onClick={resetPadSettings}
                className="font-extrabold text-sm border-2 border-[#ff3d8b] bg-transparent text-[#ff3d8b] rounded-[10px] px-4 py-1.5 cursor-pointer"
              >
                إعادة ضبط
              </button>
            )}
            <button
              type="button"
              onClick={closeSettings}
              className="font-extrabold text-sm border-2 border-[#ff3d8b] bg-[#ff3d8b] text-white rounded-[10px] px-5 py-1.5 cursor-pointer"
            >
              تم
            </button>
          </div>
        </div>
      )}

      {/* Portrait Mode Prompt */}
      <div
        id="rot"
        className="hidden portrait:flex fixed inset-0 z-40 bg-[#120b24] items-center justify-center font-extrabold text-[22px] text-center p-5"
      >
        دوّر هاتفك بالعرض للعب
      </div>

      {/* PlayStation-Style Touch Controls */}
      <div
        id="pad"
        dir="ltr"
        style={{
          visibility: padVisible ? 'visible' : 'hidden',
          ['--u' as string]: 'clamp(34px,11.5vh,50px)',
        }}
        className="fixed left-0 right-0 bottom-0 flex justify-between items-end px-[max(22px,env(safe-area-inset-left))] pb-[max(20px,env(safe-area-inset-bottom))] pointer-events-none z-10"
      >
        {/* Left D-Pad */}
        <div
          className="relative pointer-events-none"
          style={{
            transformOrigin: 'left bottom',
            transform: `translate(${pad.xL}px, ${-pad.yL}px) scale(${pad.sL})`,
          }}
        >
          <div className="relative grid grid-cols-[calc(var(--u)*.95)_calc(var(--u)*.8)_calc(var(--u)*.95)] grid-rows-[calc(var(--u)*.95)_calc(var(--u)*.8)_calc(var(--u)*.95)] drop-shadow-[0_3px_0_#07070c]">
            <i className="col-start-2 row-start-2 relative bg-[#2c2e38]" />
            <button
              type="button"
              aria-label="قفز"
              className={`pad-dp-btn pad-dp-u col-start-2 row-start-1 rounded-t-[calc(var(--u)*.22)] ${activePadKeys.u ? 'on' : ''}`}
              {...bindPadPointer('u')}
            />
            <button
              type="button"
              aria-label="يسار"
              className={`pad-dp-btn pad-dp-l col-start-1 row-start-2 rounded-l-[calc(var(--u)*.22)] ${activePadKeys.l ? 'on' : ''}`}
              {...bindPadPointer('l')}
            />
            <button
              type="button"
              aria-label="يمين"
              className={`pad-dp-btn pad-dp-r col-start-3 row-start-2 rounded-r-[calc(var(--u)*.22)] ${activePadKeys.r ? 'on' : ''}`}
              {...bindPadPointer('r')}
            />
            <button
              type="button"
              aria-label="صدّ"
              className={`pad-dp-btn pad-dp-b col-start-2 row-start-3 rounded-b-[calc(var(--u)*.22)] text-[clamp(7px,2.1vh,9px)] font-extrabold ${activePadKeys.b ? 'on' : ''}`}
              {...bindPadPointer('b')}
            >
              <small>صدّ</small>
            </button>
          </div>
        </div>

        {/* Right Face Buttons */}
        <div
          className="relative pointer-events-none"
          style={{
            transformOrigin: 'right bottom',
            transform: `translate(${-pad.xR}px, ${-pad.yR}px) scale(${pad.sR})`,
          }}
        >
          <div className="grid grid-cols-3 grid-rows-3" style={{ gridAutoColumns: 'calc(var(--u)*.8)', gridAutoRows: 'calc(var(--u)*.8)' }}>
            {(
              [
                {
                  k: 'x' as InputKey,
                  area: '1 / 2',
                  col: domainBtnMode === 'bf' ? '#ff3a5a' : '#2fe3a3',
                  label: domainBtnMode === 'bf' ? 'بلاك فلاش' : moveLabels.x.lab,
                  svg: <path d="M12 3.5 21 19.5H3Z" />,
                },
                {
                  k: 'p' as InputKey,
                  area: '2 / 1',
                  col: '#ff8bd8',
                  label: moveLabels.p.lab,
                  svg: <rect x="4" y="4" width="16" height="16" rx="1.5" />,
                },
                {
                  k: 's' as InputKey,
                  area: '2 / 3',
                  col: '#ff5d6c',
                  label: moveLabels.s.lab,
                  svg: <circle cx="12" cy="12" r="8.5" />,
                },
                {
                  k: 'k' as InputKey,
                  area: '3 / 2',
                  col: '#6b9bff',
                  label: moveLabels.k.lab,
                  svg: <path d="M4.5 4.5 19.5 19.5M19.5 4.5 4.5 19.5" />,
                },
              ] as const
            ).map((btn) => {
              const isOn = Boolean(activePadKeys[btn.k]);
              const isRdy = btn.k === 'x' && domainReady;
              return (
                <button
                  key={btn.k}
                  type="button"
                  style={{
                    gridArea: btn.area,
                    width: 'var(--u)',
                    height: 'var(--u)',
                    ['--c' as string]: btn.col,
                    color: btn.col,
                    background: isOn
                      ? 'radial-gradient(circle at 35% 28%, #60657a, #2c2e3a 62%, #191a22)'
                      : 'radial-gradient(circle at 35% 28%, #4b4f5e, #252731 62%, #15161c)',
                    boxShadow: isOn
                      ? `0 1px 0 #07070c, 0 0 12px ${btn.col}, inset 0 1px 1px rgba(255,255,255,0.22)`
                      : '0 3px 0 #07070c, 0 6px 9px rgba(0,0,0,0.5), inset 0 1px 1px rgba(255,255,255,0.22)',
                  }}
                  className={`place-self-center border-0 p-0 rounded-full pointer-events-auto touch-none flex flex-col items-center justify-center gap-0.5 transition-transform ${
                    isOn ? 'translate-y-0.5 scale-95' : ''
                  } ${isRdy ? 'fb-rdy' : ''}`}
                  {...bindPadPointer(btn.k)}
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="w-[40%] h-[40%] fill-none stroke-current stroke-[2.8]"
                    style={{ strokeLinecap: 'round', strokeLinejoin: 'round', filter: `drop-shadow(0 0 3px ${btn.col})` }}
                  >
                    {btn.svg}
                  </svg>
                  <small className="text-[rgba(246,239,255,0.86)] font-extrabold text-[clamp(7px,2.1vh,9px)] leading-none whitespace-nowrap">
                    {btn.label}
                  </small>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
