import { audioEngine } from './audio';
import {
  AA,
  BF_MIN,
  CH,
  GY,
  H,
  MEGUMI_DOM_DURATION,
  PC,
  W,
  YUJI_DOM_DURATION,
} from './constants';
import {
  applyDeadzone,
  loadControlBindings,
  loadGraphicsQuality,
  P2_KEYBOARD_BINDINGS,
  STICK_DEADZONE,
  type ActionId,
  type ControlBindings,
  type GraphicsQuality,
  type InputDevice,
} from './controls';
import { createScene3D, updateScene3D, type ProjectedPoint, type Scene3DContext } from './models3d';
import { CombatSim, emptyInput } from './sim';
import type {
  ArenaId,
  CharId,
  DomainButtonMode,
  Fighter,
  GameMode,
  GamePhase,
  InputKey,
  InputState,
  MenuOverlayInfo,
  NetBroadcastEvents,
  NetStateSnapshot,
  NetVoiceEvent,
} from './types';

export interface EngineCallbacks {
  onPhaseChange?: (phase: GamePhase) => void;
  onMenuUpdate?: (info: MenuOverlayInfo) => void;
  onReadyUpdate?: (domainReady: boolean) => void;
  onDomainButtonMode?: (mode: DomainButtonMode) => void;
  onOnlineInput?: (inp: InputState) => void;
  onActiveCharsChange?: (chars: [CharId, CharId]) => void;
  onInputDeviceChange?: (device: InputDevice) => void;
  onGamepadStatusChange?: (connected: boolean, name: string) => void;
  onToggleSettings?: () => void;
}

const INPUT_KEYS: InputKey[] = ['l', 'r', 'u', 'b', 'p', 'k', 's', 'x'];
const ACTION_TO_INPUT: Partial<Record<ActionId, InputKey>> = {
  left: 'l',
  right: 'r',
  jump: 'u',
  block: 'b',
  light: 'p',
  heavy: 'k',
  special: 's',
  domain: 'x',
};
const ARROW_CODES = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);

export class FightingGameEngine {
  private bgCanvas: HTMLCanvasElement;
  private glCanvas: HTMLCanvasElement;
  private fxCanvas: HTMLCanvasElement;
  private bgCtx: CanvasRenderingContext2D;
  private fxCtx: CanvasRenderingContext2D;
  private scene3d: Scene3DContext;
  private callbacks: EngineCallbacks;
  public sim: CombatSim;
  public onlineSlot: 0 | 1 = 0;

  private K: Record<string, number> = {};
  private T: Record<string, number> = {};
  private latchedTap: InputState = emptyInput();
  private lastSentInput: InputState = emptyInput();

  private bindings: ControlBindings = loadControlBindings();
  private quality: GraphicsQuality = loadGraphicsQuality();
  private activeDevice: InputDevice = 'keyboard';
  private remappingMode = false;

  private connectedGamepadIndex: number | null = null;
  private lastGpInput: InputState = emptyInput();
  private prevGpDash = false;
  private prevGpPause = false;
  private gpDashLatched = false;
  private keyDashLatched = false;
  private dashCooldown = 0;

  private rafId = 0;
  private lastTs = 0;
  private acc = 0;
  private bgCleared = true;
  private destroyed = false;
  private pA: ProjectedPoint = { x: 0, y: 0, scale: 1 };
  private pB: ProjectedPoint = { x: 0, y: 0, scale: 1 };

  constructor(
    bgCanvas: HTMLCanvasElement,
    glCanvas: HTMLCanvasElement,
    fxCanvas: HTMLCanvasElement,
    callbacks: EngineCallbacks = {},
  ) {
    this.bgCanvas = bgCanvas;
    this.glCanvas = glCanvas;
    this.fxCanvas = fxCanvas;
    this.callbacks = callbacks;

    this.bgCtx = bgCanvas.getContext('2d')!;
    this.fxCtx = fxCanvas.getContext('2d')!;
    this.setupHiDpiCanvas(this.bgCanvas, this.bgCtx);
    this.setupHiDpiCanvas(this.fxCanvas, this.fxCtx);

    const initRect = glCanvas.parentElement?.getBoundingClientRect();
    const initW = Math.max(320, Math.round(initRect?.width || window.innerWidth || W));
    const initH = Math.max(180, Math.round(initRect?.height || window.innerHeight || H));
    this.scene3d = createScene3D(glCanvas, initW, initH, 'rooftop', this.quality);
    this.sim = new CombatSim({
      onPhaseChange: (phase) => {
        if (phase === 'fight') audioEngine.resumeMusic();
        if (phase === 'menu' && this.sim.mode !== 'online') audioEngine.setInFight(false);
        this.callbacks.onPhaseChange?.(phase);
      },
      onMenuUpdate: (info) => this.callbacks.onMenuUpdate?.(info),
      onSfx: (kind, x, cx) => audioEngine.sfx(kind, x, cx),
      onVoice: (ev) => this.handleVoiceEvent(ev),
    });

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('gamepadconnected', this.onGamepadConnected);
    window.addEventListener('gamepaddisconnected', this.onGamepadDisconnected);
    document.addEventListener('fullscreenchange', this.handleResize);
    this.fxCanvas.addEventListener('mousedown', this.onMouseDown);
    this.glCanvas.addEventListener('webglcontextlost', this.onContextLost);

    // Check if a PS4 / standard gamepad was already connected before mount
    this.detectExistingGamepad();

    this.lastTs = performance.now();
    this.scheduleNextTick();
  }

  private get P() {
    return this.sim.P;
  }
  private get allyMah() {
    return this.sim.allyMah;
  }
  private get dom() {
    return this.sim.dom;
  }
  private get cl() {
    return this.sim.cl;
  }
  private get mh() {
    return this.sim.mh;
  }
  private get pr() {
    return this.sim.pr;
  }
  private get sp() {
    return this.sim.sp;
  }
  private get ghosts() {
    return this.sim.ghosts;
  }
  private get portals() {
    return this.sim.portals;
  }
  private get shat() {
    return this.sim.shat;
  }
  private get pop() {
    return this.sim.pop;
  }
  private get F() {
    return this.sim.F;
  }
  private get shake() {
    return this.sim.shake;
  }
  private get flash() {
    return this.sim.flash;
  }
  private get impactFrame() {
    return this.sim.impactFrame;
  }
  private get round() {
    return this.sim.round;
  }
  private get tm() {
    return this.sim.tm;
  }
  private get ic() {
    return this.sim.ic;
  }
  private get wins() {
    return this.sim.wins;
  }
  private get msg() {
    return this.sim.msg;
  }
  private get sub() {
    return this.sim.sub;
  }
  private get G() {
    return this.sim.G;
  }
  private get mode() {
    return this.sim.mode;
  }

  private orbs(p: Fighter) {
    return this.sim.orbs(p);
  }

  private hasFreeBlackFlash(p: Fighter) {
    return this.sim.hasFreeBlackFlash(p);
  }

  private domR(t: number) {
    return this.sim.domR(t);
  }

  private domA(t: number) {
    return this.sim.domA(t);
  }

  private handleVoiceEvent(ev: NetVoiceEvent) {
    if (ev.kind === 'domain' && ev.ch !== undefined) {
      audioEngine.playDomainVoice(ev.ch);
    } else if (ev.kind === 'toji') {
      audioEngine.playTojiIntro();
    } else if (ev.kind === 'stopVoices') {
      audioEngine.stopAllVoices();
    } else if (ev.kind === 'stopBlade') {
      audioEngine.stopBlade();
    }
  }

  private setupHiDpiCanvas(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D) {
    const rawDpr = window.devicePixelRatio || 1;
    const cap = this.quality === 'high' ? 1.5 : 1.0;
    const dpr = Math.min(rawDpr, cap);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.direction = 'ltr';
  }

  private setActiveDevice(d: InputDevice) {
    if (this.activeDevice === d) return;
    this.activeDevice = d;
    this.callbacks.onInputDeviceChange?.(d);
  }

  private detectExistingGamepad() {
    const pads = navigator.getGamepads?.();
    if (!pads) return;
    for (let i = 0; i < pads.length; i++) {
      const gp = pads[i];
      if (gp && gp.connected) {
        this.connectedGamepadIndex = gp.index;
        this.callbacks.onGamepadStatusChange?.(true, gp.id || 'PS4 Controller');
        this.setActiveDevice('ps4');
        break;
      }
    }
  }

  private onGamepadConnected = (e: GamepadEvent) => {
    this.connectedGamepadIndex = e.gamepad.index;
    this.callbacks.onGamepadStatusChange?.(true, e.gamepad.id || 'PS4 Controller');
    this.setActiveDevice('ps4');
    audioEngine.unlock();
  };

  private onGamepadDisconnected = (e: GamepadEvent) => {
    if (this.connectedGamepadIndex === e.gamepad.index) {
      this.connectedGamepadIndex = null;
      this.lastGpInput = emptyInput();
      this.prevGpDash = false;
      this.gpDashLatched = false;
      this.scene3d.setCameraLookOffset(0, 0, true);
      this.callbacks.onGamepadStatusChange?.(false, e.gamepad.id || 'PS4 Controller');
      this.setActiveDevice('keyboard');
    }
  };

  public handleResize = () => {
    const rect = this.glCanvas.parentElement?.getBoundingClientRect();
    const w = Math.max(320, Math.round(rect?.width || window.innerWidth || W));
    const h = Math.max(180, Math.round(rect?.height || window.innerHeight || H));
    this.scene3d.setSize(w, h);
    this.setupHiDpiCanvas(this.bgCanvas, this.bgCtx);
    this.setupHiDpiCanvas(this.fxCanvas, this.fxCtx);
  };

  public toggleFullscreen() {
    try {
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      } else {
        document.documentElement.requestFullscreen?.().catch(() => {});
      }
    } catch {
      // ignore fullscreen restrictions
    }
  }

  public setGraphicsQuality(q: GraphicsQuality) {
    this.quality = q;
    this.scene3d.setQuality(q);
    this.setupHiDpiCanvas(this.bgCanvas, this.bgCtx);
    this.setupHiDpiCanvas(this.fxCanvas, this.fxCtx);
  }

  public setLightingPreset(preset: 'night' | 'overcast') {
    this.scene3d.setLightingPreset(preset);
  }

  public getLightingPreset(): 'night' | 'overcast' {
    return this.scene3d.lightingPreset;
  }

  public setControlBindings(b: ControlBindings) {
    this.bindings = b;
  }

  public setRemappingMode(active: boolean) {
    this.remappingMode = active;
    if (active) {
      this.K = {};
      this.keyDashLatched = false;
      this.gpDashLatched = false;
    }
  }

  private onWindowBlur = () => {
    this.K = {};
    this.keyDashLatched = false;
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
  };

  private onMouseDown = (e: MouseEvent) => {
    if (this.remappingMode || this.sim.G !== 'fight' || this.sim.paused) return;
    if (e.button !== 0 && e.button !== 2) return;
    const code = e.button === 0 ? 'Mouse0' : 'Mouse2';
    const wasDown = Boolean(this.K[code]);
    this.K[code] = 1;
    audioEngine.unlock();
    this.setActiveDevice('keyboard');

    if (!wasDown) {
      if (this.bindings.keyboard.dash.includes(code)) {
        this.keyDashLatched = true;
      }
      if (this.sim.mode === 'online') {
        for (const [act, inpKey] of Object.entries(ACTION_TO_INPUT) as [ActionId, InputKey][]) {
          if (this.bindings.keyboard[act].includes(code)) {
            this.latchedTap[inpKey] = 1;
          }
        }
      }
    }
  };

  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) this.K['Mouse0'] = 0;
    if (e.button === 2) this.K['Mouse2'] = 0;
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.code === 'F11') {
      e.preventDefault();
      this.toggleFullscreen();
      return;
    }

    const activeTag = document.activeElement?.tagName;
    const inTextInput = activeTag === 'INPUT' || activeTag === 'TEXTAREA';
    if (this.remappingMode) return;

    const wasDown = Boolean(this.K[e.code]);
    if (!inTextInput) {
      this.K[e.code] = 1;
      audioEngine.unlock();
      this.setActiveDevice('keyboard');
    }

    if (!wasDown && this.bindings.keyboard.pause.includes(e.code)) {
      e.preventDefault();
      this.callbacks.onToggleSettings?.();
      return;
    }

    if (inTextInput) return;

    if (!wasDown) {
      if (this.bindings.keyboard.dash.includes(e.code) && this.sim.G === 'fight' && !this.sim.paused) {
        this.keyDashLatched = true;
      }
      if (this.sim.mode === 'online' && this.sim.G === 'fight') {
        for (const [act, inpKey] of Object.entries(ACTION_TO_INPUT) as [ActionId, InputKey][]) {
          if (this.bindings.keyboard[act].includes(e.code)) {
            this.latchedTap[inpKey] = 1;
          }
        }
      }
    }

    if (e.code.startsWith('Arrow') || e.code === 'Space') {
      e.preventDefault();
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.K[e.code] = 0;
  };

  public setTouchInput(key: InputKey, active: boolean) {
    const wasActive = Boolean(this.T[key]);
    this.T[key] = active ? 1 : 0;
    if (active) {
      audioEngine.unlock();
      this.setActiveDevice('touch');
      if (!wasActive && this.sim.mode === 'online' && this.sim.G === 'fight') {
        this.latchedTap[key] = 1;
      }
    }
  }

  public setSelectedChar(ch: CharId) {
    this.sim.setSelectedChar(ch);
    audioEngine.unlock();
    audioEngine.sfx('ui_select', this.sim.camCenterX(), this.sim.camCenterX());
    this.callbacks.onActiveCharsChange?.([this.sim.sel, this.sim.op]);
  }

  public setArena(id: ArenaId) {
    this.sim.arena = id;
    this.scene3d.setArena(id);
    audioEngine.unlock();
    audioEngine.sfx('ui_select', this.sim.camCenterX(), this.sim.camCenterX());
  }

  public startMatch(m: GameMode, opts?: { randomChars?: boolean }) {
    audioEngine.unlock();
    this.sim.startMatch(m, opts);
    this.callbacks.onActiveCharsChange?.([this.sim.sel, this.sim.op]);
    audioEngine.setInFight(true);
  }

  public startOnlineMatch(slot: 0 | 1, chars: [CharId, CharId], arena: ArenaId, initialSnap?: NetStateSnapshot) {
    audioEngine.unlock();
    this.onlineSlot = slot;
    this.sim.arena = arena;
    this.scene3d.setArena(arena);
    this.sim.startMatch('online', { chars });
    this.latchedTap = emptyInput();
    this.lastSentInput = emptyInput();
    if (initialSnap) {
      this.sim.applyRemoteSnapshot(initialSnap);
    }
    this.callbacks.onActiveCharsChange?.(chars);
    audioEngine.setInFight(true);
  }

  public receiveOnlineState(snapshot: NetStateSnapshot, events?: NetBroadcastEvents) {
    if (this.sim.mode !== 'online') return;
    this.sim.applyRemoteSnapshot(snapshot, events);
  }

  public exitToMenu() {
    audioEngine.setInFight(false);
    this.latchedTap = emptyInput();
    this.lastSentInput = emptyInput();
    this.sim.exitToMenu();
    this.callbacks.onActiveCharsChange?.([this.sim.sel, this.sim.op]);
  }

  public setPaused(p: boolean) {
    this.sim.paused = p;
    if (p) {
      audioEngine.pauseAll();
    } else if (this.sim.G === 'fight' || this.sim.G === 'intro') {
      audioEngine.resumeMusic();
    }
  }

  private isGpPressed(gp: Gamepad, indices: number[]): boolean {
    for (const idx of indices) {
      const btn = gp.buttons[idx];
      if (btn && (btn.pressed || btn.value > 0.35)) return true;
    }
    return false;
  }

  private pollGamepad() {
    const pads = navigator.getGamepads?.();
    if (!pads) return;

    let gp: Gamepad | null = null;
    if (this.connectedGamepadIndex !== null && pads[this.connectedGamepadIndex]?.connected) {
      gp = pads[this.connectedGamepadIndex];
    } else {
      for (let i = 0; i < pads.length; i++) {
        const candidate = pads[i];
        if (candidate?.connected) {
          gp = candidate;
          this.connectedGamepadIndex = candidate.index;
          this.callbacks.onGamepadStatusChange?.(true, candidate.id || 'PS4 Controller');
          break;
        }
      }
    }

    if (!gp) {
      this.lastGpInput = emptyInput();
      this.prevGpDash = false;
      this.prevGpPause = false;
      return;
    }

    if (this.remappingMode) return;

    const pausePressed = this.isGpPressed(gp, this.bindings.gamepad.pause);
    if (pausePressed && !this.prevGpPause) {
      audioEngine.unlock();
      this.setActiveDevice('ps4');
      this.callbacks.onToggleSettings?.();
    }
    this.prevGpPause = pausePressed;

    const lx = applyDeadzone(gp.axes[0] ?? 0, STICK_DEADZONE);
    const ly = applyDeadzone(gp.axes[1] ?? 0, STICK_DEADZONE);
    const rx = applyDeadzone(gp.axes[2] ?? 0, STICK_DEADZONE);
    const ry = applyDeadzone(gp.axes[3] ?? 0, STICK_DEADZONE);

    // Right Stick: subtle smooth camera pan / lock-on return when released
    this.scene3d.setCameraLookOffset(rx * 1.45, -ry * 0.72, Math.abs(rx) < 0.05 && Math.abs(ry) < 0.05);

    const out = emptyInput();
    out.l = lx < -0.22 || this.isGpPressed(gp, this.bindings.gamepad.left) ? 1 : 0;
    out.r = lx > 0.22 || this.isGpPressed(gp, this.bindings.gamepad.right) ? 1 : 0;
    out.u = ly < -0.45 || this.isGpPressed(gp, this.bindings.gamepad.jump) ? 1 : 0;
    out.b = ly > 0.45 || this.isGpPressed(gp, this.bindings.gamepad.block) ? 1 : 0;
    out.p = this.isGpPressed(gp, this.bindings.gamepad.light) ? 1 : 0;
    out.k = this.isGpPressed(gp, this.bindings.gamepad.heavy) ? 1 : 0;
    out.s = this.isGpPressed(gp, this.bindings.gamepad.special) ? 1 : 0;

    // Domain Expansion: L1 + R1 pressed simultaneously OR bound button (default L3/R3)
    const l1r1 = this.isGpPressed(gp, [4]) && this.isGpPressed(gp, [5]);
    out.x = l1r1 || this.isGpPressed(gp, this.bindings.gamepad.domain) ? 1 : 0;

    const dashNow = this.isGpPressed(gp, this.bindings.gamepad.dash);
    if (dashNow && !this.prevGpDash && this.sim.G === 'fight' && !this.sim.paused) {
      this.gpDashLatched = true;
    }
    this.prevGpDash = dashNow;

    let anyActivity = dashNow || pausePressed || Math.abs(rx) > 0.2 || Math.abs(ry) > 0.2 || Math.abs(lx) > 0.2 || Math.abs(ly) > 0.2;
    for (const k of INPUT_KEYS) {
      if (out[k]) {
        anyActivity = true;
        if (!this.lastGpInput[k] && this.sim.mode === 'online' && this.sim.G === 'fight') {
          this.latchedTap[k] = 1;
        }
      }
    }
    if (anyActivity) {
      audioEngine.unlock();
      this.setActiveDevice('ps4');
    }
    this.lastGpInput = out;
  }

  private isKeyActionDown(action: ActionId, excludeArrows: boolean): boolean {
    const codes = this.bindings.keyboard[action];
    for (const c of codes) {
      if (excludeArrows && ARROW_CODES.has(c)) continue;
      if (this.K[c]) return true;
    }
    return false;
  }

  private readP1Inputs(a: Fighter, excludeArrows: boolean) {
    for (const [act, inpKey] of Object.entries(ACTION_TO_INPUT) as [ActionId, InputKey][]) {
      a.inp[inpKey] =
        this.isKeyActionDown(act, excludeArrows) || this.lastGpInput[inpKey] || this.T[inpKey] ? 1 : 0;
    }
  }

  private readInputs(a: Fighter, mapping: Record<InputKey, string[]>) {
    INPUT_KEYS.forEach((k) => {
      a.inp[k] = mapping[k].some((c) => this.K[c]) ? 1 : 0;
    });
  }

  private tryTriggerDash(f: Fighter) {
    const wantDash = this.keyDashLatched || this.gpDashLatched;
    this.keyDashLatched = false;
    this.gpDashLatched = false;
    if (!wantDash || this.dashCooldown > 0 || this.sim.G !== 'fight') return;
    if (f.st !== 'idle' && f.st !== 'walk' && f.st !== 'jump' && f.st !== 'block') return;

    const dir = f.inp.r ? 1 : f.inp.l ? -1 : f.f;
    f.vx = dir * 18.5;
    f.inv = Math.max(f.inv, 8);
    this.dashCooldown = 28;
    this.sim.ghosts.push({
      x: f.x,
      y: f.y,
      f: f.f,
      ch: f.ch,
      color: CH[f.ch]?.fx || '#38d2ff',
      l: 14,
      l0: 14,
      lean: dir * f.f * 0.25,
    });
    audioEngine.sfx('dash', f.x, this.sim.camCenterX());
  }

  private sampleOnlineInput(): InputState {
    const out = emptyInput();
    let changed = false;
    for (const [act, inpKey] of Object.entries(ACTION_TO_INPUT) as [ActionId, InputKey][]) {
      const live =
        this.isKeyActionDown(act, false) || this.lastGpInput[inpKey] || this.T[inpKey] ? 1 : 0;
      const val = live || this.latchedTap[inpKey] ? 1 : 0;
      out[inpKey] = val;
      if (val !== this.lastSentInput[inpKey]) changed = true;
      this.latchedTap[inpKey] = 0;
    }
    this.keyDashLatched = false;
    this.gpDashLatched = false;
    if (changed) {
      this.lastSentInput = { ...out };
      this.callbacks.onOnlineInput?.(out);
    }
    return out;
  }

  private step() {
    if (this.dashCooldown > 0) this.dashCooldown--;

    if (this.sim.mode === 'online') {
      if (!this.sim.paused) {
        this.sim.stepOnlineClientVisuals();
        if (this.sim.G === 'fight') {
          this.sampleOnlineInput();
        }
      }
      return;
    }

    const isLocal2P = this.sim.mode === 2;
    this.sim.step((a, b) => {
      this.readP1Inputs(a, isLocal2P);
      this.tryTriggerDash(a);
      if (isLocal2P) {
        this.readInputs(b, P2_KEYBOARD_BINDINGS);
      }
    });
  }

  private isLocalControl(idx: number): boolean {
    if (this.mode === 2) return true;
    if (this.mode === 'online') return idx === this.onlineSlot;
    return idx === 0;
  }

  private render(dt: number, alpha = 1) {
    const activeFighters = this.allyMah ? [...this.P, this.allyMah] : this.P;
    updateScene3D(this.scene3d, activeFighters, this.mh, this.dom, this.cl, this.shake, this.F, dt, alpha);

    const bc = this.bgCtx;
    if ((this.dom && this.dom.o.ch !== 3 && this.dom.o.ch !== 6) || this.cl) {
      bc.clearRect(0, 0, W, H);
      this.bgCleared = false;
      if (this.dom) this.drawDom(bc);
      else if (this.cl) this.drawClash(bc);
    } else if (!this.bgCleared) {
      bc.clearRect(0, 0, W, H);
      this.bgCleared = true;
    }

    const g = this.fxCtx;
    g.save();
    g.clearRect(-40, -40, W + 80, H + 80);
    if (this.shake > 0.5) {
      g.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    }

    this.drawAmb(g);
    this.drawPortals(g);
    this.drawAfterimages(g);
    if (this.flash > 0) {
      g.fillStyle = `rgba(0,0,0,${(this.flash / 12) * 0.7})`;
      g.fillRect(-30, -30, W + 60, H + 60);
    }
    this.drawMh(g);
    this.drawShat(g);
    this.drawPr(g, alpha);
    this.drawOrbs(g);
    this.drawSp(g);
    this.drawDomFx(g);
    this.drawClashFx(g);
    if (this.impactFrame > 0) {
      g.fillStyle = this.impactFrame % 2 === 0 ? 'rgba(255,255,255,0.72)' : 'rgba(10,5,18,0.65)';
      g.fillRect(-30, -30, W + 60, H + 60);
    }
    g.restore();

    this.drawHud(g);

    const localFighter = this.mode === 'online' ? this.P[this.onlineSlot] : this.P[0];
    const domReady = Boolean(
      localFighter &&
        this.G === 'fight' &&
        ((localFighter.ch !== 2 && localFighter.ch !== 5 && localFighter.m >= 100 && !this.dom) ||
          ((localFighter.ch === 2 || localFighter.ch === 5) && this.dom?.v === localFighter) ||
          (localFighter.ch === 6 && this.dom?.o === localFighter && !this.sim.megumiSummonedInDom)),
    );
    const bfReady = Boolean(
      localFighter &&
        (localFighter.ch === 0 || localFighter.ch === 1) &&
        !localFighter.bfUsed &&
        localFighter.m >= BF_MIN &&
        localFighter.m < 100 &&
        this.G === 'fight',
    );
    this.callbacks.onReadyUpdate?.(domReady || bfReady);
    this.callbacks.onDomainButtonMode?.(domReady ? 'dom' : bfReady ? 'bf' : 'none');
  }

  private drawPortals(g: CanvasRenderingContext2D) {
    this.portals.forEach((p) => {
      const k = p.l / p.l0;
      const openCurve = Math.sin(Math.min(1, (1 - k) * 3.5) * Math.PI * 0.5) * Math.min(1, k * 2.2);
      const pt = this.scene3d.projectWorld(p.x, p.y, this.pA);
      if (p.ground) {
        const rx = 46 * openCurve * pt.scale;
        const ry = 13 * openCurve * pt.scale;
        if (rx < 1 || ry < 1) return;
        g.save();
        g.translate(pt.x, pt.y);
        const grad = g.createRadialGradient(0, 0, rx * 0.2, 0, 0, rx * 1.25);
        grad.addColorStop(0, 'rgba(3, 4, 9, 0.98)');
        grad.addColorStop(0.65, 'rgba(16, 48, 76, 0.72)');
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        g.fillStyle = grad;
        g.beginPath();
        g.ellipse(0, 0, rx * 1.3, ry * 1.3, 0, 0, Math.PI * 2);
        g.fill();

        g.fillStyle = '#030408';
        g.beginPath();
        g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        g.fill();

        g.strokeStyle = p.col;
        g.lineWidth = 2.4 * pt.scale;
        g.beginPath();
        g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        g.stroke();

        g.strokeStyle = 'rgba(190, 240, 255, 0.7)';
        g.lineWidth = 1.4 * pt.scale;
        g.beginPath();
        g.ellipse(0, 0, rx * 0.62, ry * 0.62, 0, 0, Math.PI * 2);
        g.stroke();
        g.restore();
        return;
      }

      const rx = 28 * openCurve * pt.scale;
      const ry = 56 * openCurve * pt.scale;
      if (rx < 1 || ry < 1) return;

      g.save();
      g.translate(pt.x, pt.y);

      // Outer crimson/violet circular shadow glow
      const grad = g.createRadialGradient(0, 0, rx * 0.35, 0, 0, ry * 1.35);
      grad.addColorStop(0, 'rgba(5, 1, 10, 0.96)');
      grad.addColorStop(0.55, 'rgba(140, 12, 36, 0.72)');
      grad.addColorStop(0.85, 'rgba(255, 42, 74, 0.45)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      g.fillStyle = grad;
      g.beginPath();
      g.ellipse(0, 0, rx * 1.45, ry * 1.25, 0, 0, Math.PI * 2);
      g.fill();

      // Pitch-black circular gateway interior
      g.fillStyle = '#05010a';
      g.beginPath();
      g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      g.fill();

      // Rotating glowing crimson border ring
      g.strokeStyle = p.col;
      g.lineWidth = 3 * pt.scale;
      g.beginPath();
      g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      g.stroke();

      g.strokeStyle = '#ffd0da';
      g.lineWidth = 1.6 * pt.scale;
      g.beginPath();
      g.ellipse(0, 0, rx * 0.85, ry * 0.85, 0, this.F * 0.22, this.F * 0.22 + 3.8);
      g.stroke();

      g.restore();
    });
  }

  private drawAfterimages(g: CanvasRenderingContext2D) {
    this.ghosts.forEach((gh) => {
      const k = gh.l / gh.l0;
      const pt = this.scene3d.projectWorld(gh.x, gh.y - 68, this.pA);
      g.save();
      g.globalAlpha = k * 0.42;
      g.translate(pt.x, pt.y);
      g.scale(pt.scale, pt.scale);
      g.rotate(gh.lean * gh.f);
      const grad = g.createRadialGradient(0, 0, 4, 0, 0, 56);
      grad.addColorStop(0, gh.color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.beginPath();
      g.ellipse(0, 0, 26, 62, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    });
  }

  private drawAmb(g: CanvasRenderingContext2D) {
    if ((this.dom && this.dom.o.ch !== 3 && this.dom.o.ch !== 6) || this.cl) return;
    const isShrine = this.scene3d.arenaId === 'shrine';
    g.save();
    for (let i = 0; i < 24; i++) {
      const x = (i * 119.3 + Math.sin(this.F * 0.02 + i) * 18) % W;
      const y = (i * 67.7 + this.F * (0.28 + (i % 4) * 0.14)) % H;
      g.globalAlpha = (isShrine ? 0.35 : 0.25) + 0.25 * Math.sin(this.F * 0.08 + i);
      g.fillStyle = isShrine ? (i % 2 === 0 ? '#ffb3d1' : '#ffd9ec') : '#ffffff';
      g.beginPath();
      if (isShrine) {
        g.ellipse(x, y, 2.2 + (i % 2), 1.1, this.F * 0.04 + i, 0, Math.PI * 2);
      } else {
        g.arc(x, y, 0.7 + (i % 3) * 0.5, 0, Math.PI * 2);
      }
      g.fill();
    }
    g.restore();
  }

  private drawMh(g: CanvasRenderingContext2D) {
    const m = this.mh;
    if (!m || (this.dom && this.dom.o.ch !== 3 && this.dom.o.ch !== 6) || this.cl) return;
    const t = m.t;
    const o = m.o;
    if (t > 2 && t < 30) {
      const k = Math.min(1, (t - 2) / 20);
      const x2 = o.x + (m.x - o.x) * k;
      const p1 = this.scene3d.projectWorld(o.x, GY + 8, this.pA);
      const p2 = this.scene3d.projectWorld(x2, GY + 8, this.pB);
      g.save();
      g.lineCap = 'round';
      g.globalAlpha = 0.75 * (1 - Math.max(0, (t - 22) / 8));
      g.strokeStyle = '#07030f';
      g.lineWidth = 12 * p1.scale;
      g.beginPath();
      g.moveTo(p1.x, p1.y);
      g.lineTo(p2.x, p2.y);
      g.stroke();
      g.globalAlpha *= 0.85;
      g.strokeStyle = '#8a4cff';
      g.lineWidth = 2.5 * p1.scale;
      g.beginPath();
      g.moveTo(p1.x, p1.y - 3 * p1.scale);
      g.lineTo(p2.x, p2.y - 3 * p2.scale);
      g.stroke();
      g.restore();
    }
  }

  private drawShat(g: CanvasRenderingContext2D) {
    if (!this.shat) return;
    const s = this.shat;
    const u = Math.max(0, s.t - 4);
    const k = Math.max(0, 1 - u / 46);
    s.sh.forEach((p) => {
      g.save();
      g.translate(p.x + p.vx * u, p.y + p.vy * u + 0.2 * u * u);
      g.rotate(p.sp * u);
      g.globalAlpha = k;
      g.fillStyle = p.c;
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1.5;
      g.beginPath();
      p.v.forEach((q, idx) => (idx ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])));
      g.closePath();
      g.fill();
      g.stroke();
      g.restore();
    });
    if (s.t < 5) {
      g.globalAlpha = (1 - s.t / 5) * 0.8;
      g.fillStyle = '#ffffff';
      g.fillRect(-30, -30, W + 60, H + 60);
    }
    g.globalAlpha = 1;
  }

  private drawHeart2D(g: CanvasRenderingContext2D, x: number, y: number, sz: number) {
    g.beginPath();
    g.moveTo(x, y + sz * 0.35);
    g.bezierCurveTo(x - sz * 0.6, y - sz * 0.2, x - sz * 1.1, y + sz * 0.55, x, y + sz * 1.25);
    g.bezierCurveTo(x + sz * 1.1, y + sz * 0.55, x + sz * 0.6, y - sz * 0.2, x, y + sz * 0.35);
    g.closePath();
  }

  private drawPr(g: CanvasRenderingContext2D, alpha = 1) {
    this.pr.forEach((p) => {
      const t = p.m.pt || 'red';
      const r = (p.m.big ? 34 : 18) * (p.m.sz || 1);
      const long = t === 'fuga' || t === 'blood' || t === 'purple';
      const rx = p.px + (p.x - p.px) * alpha;
      const ry = p.py + (p.y - p.py) * alpha;
      const pt = this.scene3d.projectWorld(rx, ry, this.pA);
      g.save();
      g.translate(pt.x, pt.y);
      g.scale(pt.scale, pt.scale);

      if (t === 'heart') {
        const gr = g.createRadialGradient(0, 0, 2, 0, 0, r * 1.65);
        gr.addColorStop(0, '#ffffff');
        gr.addColorStop(0.35, '#ff69b4');
        gr.addColorStop(1, 'rgba(255,40,130,0)');
        g.fillStyle = gr;
        g.beginPath();
        g.arc(0, 0, r * 1.65, 0, Math.PI * 2);
        g.fill();

        g.fillStyle = '#ff4d9e';
        this.drawHeart2D(g, 0, -r * 0.55, r * 0.9);
        g.fill();
        g.fillStyle = '#ffd6eb';
        this.drawHeart2D(g, 0, -r * 0.32, r * 0.45);
        g.fill();
        g.restore();
        return;
      }

      if (t === 'dog') {
        // Facing right inside rotated/flipped local coordinate space
        const dir = p.vx >= 0 ? 1 : -1;
        g.scale(dir, 1);
        const stride = Math.sin(this.F * 0.45 + p.l0) * 5;
        const sc = p.m.big ? 1.25 : 0.96;
        g.scale(sc, sc);
        // Dark Ten Shadows aura around the white Shikigami hound
        g.fillStyle = 'rgba(56, 210, 255, 0.28)';
        g.beginPath();
        g.ellipse(0, 0, 32, 16, 0, 0, Math.PI * 2);
        g.fill();
        // Legs in sprint stride
        g.strokeStyle = '#ffffff';
        g.lineWidth = 4;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(-12, 4);
        g.lineTo(-18 - stride, 16);
        g.moveTo(10, 4);
        g.lineTo(18 + stride, 14);
        g.stroke();
        // Sleek white dog torso + streaming tail
        g.fillStyle = '#f5f8ff';
        g.strokeStyle = '#0c1526';
        g.lineWidth = 2;
        g.beginPath();
        g.ellipse(-2, 0, 18, 9, 0, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        // Head + pointed snout + ears
        g.beginPath();
        g.moveTo(10, -4);
        g.lineTo(26, -2);
        g.lineTo(20, 6);
        g.lineTo(9, 6);
        g.closePath();
        g.fill();
        g.stroke();
        g.beginPath();
        g.moveTo(10, -6);
        g.lineTo(14, -17);
        g.lineTo(18, -5);
        g.closePath();
        g.fill();
        g.stroke();
        // Glowing cyan Ten Shadows eye
        g.fillStyle = '#38d2ff';
        g.beginPath();
        g.arc(18, -2, 2.2, 0, Math.PI * 2);
        g.fill();
        g.restore();
        return;
      }

      if (t === 'hawk') {
        const dir = p.vx >= 0 ? 1 : -1;
        const flap = Math.sin(this.F * 0.42) * 14;
        const sc = p.m.big ? 1.45 : 1.15;
        g.scale(dir * sc, sc);
        // Crackling Nue lightning halo
        const gr = g.createRadialGradient(0, 0, 4, 0, 0, 46);
        gr.addColorStop(0, 'rgba(56, 210, 255, 0.55)');
        gr.addColorStop(0.6, 'rgba(20, 40, 80, 0.25)');
        gr.addColorStop(1, 'rgba(0, 0, 0, 0)');
        g.fillStyle = gr;
        g.beginPath();
        g.arc(0, 0, 46, 0, Math.PI * 2);
        g.fill();
        // Broad sweeping Nue falcon wings
        g.fillStyle = '#1b2030';
        g.strokeStyle = '#38d2ff';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(-4, -2);
        g.quadraticCurveTo(-24, -28 + flap, -42, -16 + flap);
        g.lineTo(-14, 4);
        g.lineTo(-42, 18 - flap * 0.7);
        g.quadraticCurveTo(-18, 22 - flap * 0.7, 6, 4);
        g.closePath();
        g.fill();
        g.stroke();
        // Falcon body & pale owl mask head
        g.fillStyle = '#f2f5fc';
        g.beginPath();
        g.ellipse(4, 0, 14, 8, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#ff9d3b';
        g.beginPath();
        g.moveTo(14, -4);
        g.lineTo(26, 0);
        g.lineTo(14, 4);
        g.closePath();
        g.fill();
        g.restore();
        return;
      }

      g.rotate(Math.atan2(p.vy, p.vx));
      if (t === 'shadow_spear') {
        g.fillStyle = '#060812';
        g.strokeStyle = '#38d2ff';
        g.lineWidth = 2.4;
        g.beginPath();
        g.moveTo(30, 0);
        g.lineTo(8, -8);
        g.lineTo(11, -3);
        g.lineTo(-42, -2);
        g.lineTo(-42, 2);
        g.lineTo(11, 3);
        g.lineTo(8, 8);
        g.closePath();
        g.fill();
        g.stroke();
        g.restore();
        return;
      }
      if (t === 'todo_stone') {
        const spin = this.F * 0.25;
        const gr = g.createRadialGradient(0, 0, 2, 0, 0, 26);
        gr.addColorStop(0, '#ffffff');
        gr.addColorStop(0.45, '#47f3ff');
        gr.addColorStop(1, 'rgba(109,48,232,0)');
        g.fillStyle = gr;
        g.beginPath();
        g.arc(0, 0, 26, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = '#6d30e8';
        g.lineWidth = 2.4;
        g.beginPath();
        g.arc(0, 0, 15, spin, spin + 4.4);
        g.stroke();
        g.fillStyle = '#d9fbff';
        g.beginPath();
        g.arc(0, 0, 7, 0, Math.PI * 2);
        g.fill();
        g.restore();
        return;
      }
      if (t === 'love_beam' || t === 'kamehameha') {
        const isKmh = t === 'kamehameha';
        const beamLen = Math.min(460, Math.max(85, (p.l0 - p.l + alpha) * Math.abs(p.vx) + 40));
        g.lineCap = 'round';
        // Outer soft beam glow
        g.strokeStyle = isKmh ? 'rgba(61, 224, 255, 0.55)' : 'rgba(255, 72, 165, 0.55)';
        g.lineWidth = 44;
        g.beginPath();
        g.moveTo(-beamLen, 0);
        g.lineTo(14, 0);
        g.stroke();
        // Mid vibrant beam
        g.strokeStyle = isKmh ? '#1daeff' : '#ff3d9a';
        g.lineWidth = 24;
        g.beginPath();
        g.moveTo(-beamLen, 0);
        g.lineTo(18, 0);
        g.stroke();
        // White hot laser core
        g.strokeStyle = isKmh ? '#f0fcff' : '#fff0f8';
        g.lineWidth = 10;
        g.beginPath();
        g.moveTo(-beamLen, 0);
        g.lineTo(22, 0);
        g.stroke();
        // Pulse rings along the beam
        g.strokeStyle = isKmh ? 'rgba(210, 250, 255, 0.8)' : 'rgba(255, 220, 240, 0.78)';
        g.lineWidth = 2.4;
        for (let k = 0; k < 3; k++) {
          const rxOff = -((this.F * 18 + k * 90) % beamLen);
          g.beginPath();
          g.ellipse(rxOff, 0, 7, 20, 0, 0, Math.PI * 2);
          g.stroke();
        }
        // Bright flare tip
        const gr = g.createRadialGradient(14, 0, 2, 14, 0, 42);
        gr.addColorStop(0, '#ffffff');
        gr.addColorStop(0.4, isKmh ? '#3de0ff' : '#ff69b4');
        gr.addColorStop(1, isKmh ? 'rgba(30,180,255,0)' : 'rgba(255,30,120,0)');
        g.fillStyle = gr;
        g.beginPath();
        g.arc(14, 0, 42, 0, Math.PI * 2);
        g.fill();
        g.restore();
        return;
      }

      const pal = ({
        red: ['#ff5a5a', '#7a0010'],
        blue: ['#6fb4ff', '#0a2a9a'],
        purple: ['#d9a0ff', '#4a0a8a'],
        fuga: ['#ffe08a', '#e0300a'],
        blood: ['#ff3030', '#4a0008'],
        ki: ['#ffe866', '#ff8800'],
      }[t] ?? ['#38d2ff', '#071226']) as [string, string];
      const gr = g.createRadialGradient(0, 0, 2, 0, 0, r * 1.7);
      gr.addColorStop(0, '#ffffff');
      gr.addColorStop(0.3, pal[0]);
      gr.addColorStop(1, pal[1] + '00');
      g.fillStyle = gr;
      g.beginPath();
      g.ellipse(long ? -r : 0, 0, r * (long ? 2.8 : 1.6), r * 1.5, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = pal[0];
      g.beginPath();
      g.arc(0, 0, r * 0.55, 0, Math.PI * 2);
      g.fill();
      if (t === 'blue') {
        g.strokeStyle = '#ffffff';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(0, 0, r * 0.9, this.F * 0.3, this.F * 0.3 + 4);
        g.stroke();
      }
      if (t === 'purple') {
        g.fillStyle = '#14002a';
        g.beginPath();
        g.arc(0, 0, r * 0.35, 0, Math.PI * 2);
        g.fill();
      }
      if (t === 'fuga') {
        g.lineCap = 'round';
        g.strokeStyle = '#ffd27a';
        g.lineWidth = 6;
        g.beginPath();
        g.moveTo(-80, 0);
        g.lineTo(14, 0);
        g.stroke();
        g.fillStyle = '#fff3c0';
        g.beginPath();
        g.moveTo(44, 0);
        g.lineTo(10, -15);
        g.lineTo(10, 15);
        g.fill();
        g.strokeStyle = '#ff6a1a';
        g.lineWidth = 3;
        [-1, 1].forEach((q) => {
          g.beginPath();
          g.moveTo(-80, 0);
          g.lineTo(-96, q * 12);
          g.stroke();
        });
      }
      g.restore();
    });
  }

  private drawOrbs(g: CanvasRenderingContext2D) {
    const OC: Record<number, [string, string]> = {
      0: ['#ff5a5a', '#7a0010'],
      1: ['#6fb4ff', '#0a2a9a'],
      2: ['#d9a0ff', '#4a0a8a'],
    };
    this.P.forEach((p) => {
      if (p.st !== 'purple') return;
      this.orbs(p).forEach((o) => {
        const C = OC[o.m];
        const pt = this.scene3d.projectWorld(o.x, o.y, this.pA);
        const r = o.r * pt.scale;
        const gr = g.createRadialGradient(pt.x, pt.y, 2, pt.x, pt.y, r * 1.9);
        gr.addColorStop(0, '#ffffff');
        gr.addColorStop(0.3, C[0]);
        gr.addColorStop(1, C[1] + '00');
        g.fillStyle = gr;
        g.beginPath();
        g.arc(pt.x, pt.y, r * 1.9, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = C[0];
        g.beginPath();
        g.arc(pt.x, pt.y, r * 0.6, 0, Math.PI * 2);
        g.fill();
        if (o.m === 1) {
          g.strokeStyle = '#ffffff';
          g.lineWidth = 2;
          g.beginPath();
          g.arc(pt.x, pt.y, r * 0.9, this.F * 0.3, this.F * 0.3 + 4);
          g.stroke();
        }
        if (o.m === 2) {
          g.fillStyle = '#14002a';
          g.beginPath();
          g.arc(pt.x, pt.y, r * 0.38, 0, Math.PI * 2);
          g.fill();
          g.strokeStyle = '#ffffff';
          g.lineWidth = 2;
          g.beginPath();
          g.arc(pt.x, pt.y, r * 0.85, this.F * 0.4, this.F * 0.4 + 4);
          g.stroke();
        }
      });
    });
  }

  private drawSp(g: CanvasRenderingContext2D) {
    this.sp.forEach((s) => {
      if (s.dl && s.dl > 0) return;
      const k = s.l / s.l0;
      g.globalAlpha = Math.max(0, k);
      if (s.t === 'bolt' && s.pts && s.pts.length >= 2) {
        g.lineCap = 'round';
        g.lineJoin = 'round';
        const projPts = s.pts.map((q) => {
          const p = this.scene3d.projectWorld(q[0], q[1], this.pA);
          return [p.x, p.y] as [number, number];
        });
        const scale0 = this.scene3d.projectWorld(s.pts[0][0], s.pts[0][1], this.pA).scale;
        // Crimson / dark outer aura
        g.globalAlpha = k * 0.85;
        g.strokeStyle = s.c;
        g.lineWidth = (s.w || 2.5) * 3.2 * scale0;
        g.beginPath();
        projPts.forEach(([px, py], idx) => (idx ? g.lineTo(px, py) : g.moveTo(px, py)));
        g.stroke();
        // Crisp bright core
        g.globalAlpha = k;
        g.strokeStyle =
          s.c === '#120308'
            ? '#ff3a5a'
            : s.c === '#091e4a'
              ? '#37a8ff'
              : s.c === '#37a8ff' || s.c === '#00e5ff'
                ? '#e8f7ff'
                : '#fff0f2';
        g.lineWidth = (s.w || 2.5) * 1.1 * scale0;
        g.beginPath();
        projPts.forEach(([px, py], idx) => (idx ? g.lineTo(px, py) : g.moveTo(px, py)));
        g.stroke();
        return;
      }
      if (s.t === 'arc') {
        const pt = this.scene3d.projectWorld(s.x, s.y, this.pA);
        const rad = s.r * pt.scale;
        g.strokeStyle = s.c;
        g.lineWidth = 10 * k * pt.scale;
        g.lineCap = 'round';
        g.beginPath();
        g.arc(pt.x, pt.y, rad, s.a0 || -1, s.a1 || 1);
        g.stroke();
        g.strokeStyle = '#ffffff';
        g.lineWidth = 4 * k * pt.scale;
        g.beginPath();
        g.arc(pt.x, pt.y, rad + 3 * pt.scale, s.a0 || -1, s.a1 || 1);
        g.stroke();
        return;
      }
      if (s.t === 'sz') {
        const vx = s.vx || 0;
        const vy = s.vy || 0;
        const L = Math.hypot(vx, vy) || 1;
        const p1 = this.scene3d.projectWorld(s.x - (vx / L) * s.r, s.y - (vy / L) * s.r, this.pA);
        const p2 = this.scene3d.projectWorld(s.x, s.y, this.pB);
        g.lineCap = 'round';
        g.globalAlpha = Math.min(1, k * 2) * 0.35;
        g.strokeStyle = s.c;
        g.lineWidth = (s.w || 1) * 3 * p2.scale;
        g.beginPath();
        g.moveTo(p1.x, p1.y);
        g.lineTo(p2.x, p2.y);
        g.stroke();
        g.globalAlpha = Math.min(1, k * 2);
        g.strokeStyle = s.c === '#ffffff' ? '#ffffff' : '#ffdede';
        g.lineWidth = (s.w || 1) * p2.scale;
        g.beginPath();
        g.moveTo(p1.x, p1.y);
        g.lineTo(p2.x, p2.y);
        g.stroke();
        return;
      }
      if (s.t === 'sl' && s.x1 !== undefined && s.y1 !== undefined && s.x2 !== undefined && s.y2 !== undefined) {
        const u = Math.min(1, (1 - k) * 4 + 0.3);
        const ex = s.x1 + (s.x2 - s.x1) * u;
        const ey = s.y1 + (s.y2 - s.y1) * u;
        const p1 = this.scene3d.projectWorld(s.x1, s.y1, this.pA);
        const p2 = this.scene3d.projectWorld(ex, ey, this.pB);
        g.lineCap = 'round';
        g.globalAlpha = k * 0.38;
        g.strokeStyle = s.c;
        g.lineWidth = (s.w || 1) * 3 * p1.scale;
        g.beginPath();
        g.moveTo(p1.x, p1.y);
        g.lineTo(p2.x, p2.y);
        g.stroke();
        g.globalAlpha = k;
        g.strokeStyle = s.c === '#ffffff' ? '#ffffff' : '#ffdede';
        g.lineWidth = (s.w || 1) * p1.scale;
        g.beginPath();
        g.moveTo(p1.x, p1.y);
        g.lineTo(p2.x, p2.y);
        g.stroke();
      } else if (s.t === 'r') {
        const pt = this.scene3d.projectWorld(s.x, s.y, this.pA);
        const rad = Math.max(0.5, s.r) * pt.scale;
        g.strokeStyle = s.c;
        g.lineWidth = (3 * k + 1) * pt.scale;
        g.beginPath();
        g.arc(pt.x, pt.y, rad, 0, Math.PI * 2);
        g.stroke();
        if (s.c === '#ffffff' || s.c === '#000000') {
          for (let j = 0; j < 8; j++) {
            const an = (j * Math.PI) / 4 + 0.4;
            const ca = Math.cos(an);
            const sa = Math.sin(an);
            g.beginPath();
            g.moveTo(pt.x + ca * rad * 0.5, pt.y + sa * rad * 0.5);
            g.lineTo(pt.x + ca * rad * 1.4, pt.y + sa * rad * 1.4);
            g.stroke();
          }
        }
      } else if (s.t === 'm') {
        const pt = this.scene3d.projectWorld(s.x, s.y, this.pA);
        g.globalAlpha = k * 0.4;
        g.fillStyle = s.c;
        g.beginPath();
        g.arc(pt.x, pt.y, Math.max(0.5, s.r) * pt.scale, 0, Math.PI * 2);
        g.fill();
      } else {
        const pt = this.scene3d.projectWorld(s.x, s.y, this.pA);
        g.fillStyle = s.c;
        g.beginPath();
        g.arc(pt.x, pt.y, Math.max(0.5, s.r) * pt.scale, 0, Math.PI * 2);
        g.fill();
      }
    });
    g.globalAlpha = 1;
  }

  private planet(c: CanvasRenderingContext2D, x: number, y: number, r: number, c1: string, c2: string, bands?: number, ring?: string) {
    if (ring) {
      c.save();
      c.translate(x, y);
      c.rotate(-0.35);
      c.strokeStyle = ring;
      c.lineWidth = r * 0.28;
      c.beginPath();
      c.ellipse(0, 0, r * 1.9, r * 0.5, 0, 0, Math.PI * 2);
      c.stroke();
      c.restore();
    }
    const gr = c.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.1, x, y, r);
    gr.addColorStop(0, c1);
    gr.addColorStop(1, c2);
    c.fillStyle = gr;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
    if (bands) {
      c.save();
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.clip();
      c.globalAlpha *= 0.25;
      c.fillStyle = '#000000';
      for (let i = -3; i < 4; i++) c.fillRect(x - r, y + i * r * 0.28, 2 * r, r * 0.1);
      c.restore();
    }
    if (ring) {
      c.save();
      c.translate(x, y);
      c.rotate(-0.35);
      c.strokeStyle = ring;
      c.lineWidth = r * 0.28;
      c.beginPath();
      c.ellipse(0, 0, r * 1.9, r * 0.5, 0, 0, Math.PI);
      c.stroke();
      c.restore();
    }
  }

  private drawDom(c: CanvasRenderingContext2D) {
    const d = this.dom!;
    const k = Math.min(1, d.t / 20);
    c.globalAlpha = k;
    c.fillStyle = d.o.ch === 4 ? '#380822' : d.o.ch ? '#16000a' : '#02010f';
    c.fillRect(0, 0, W, H);
    if (d.o.ch === 0) {
      (
        [
          [150, 70, 'rgba(120,60,220,.38)', 230],
          [640, 300, 'rgba(40,160,200,.28)', 230],
          [420, 150, 'rgba(200,60,160,.2)', 200],
        ] as [number, number, string, number][]
      ).forEach(([nx, ny, col, nr]) => {
        const gr = c.createRadialGradient(nx, ny, 0, nx, ny, nr);
        gr.addColorStop(0, col);
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = gr;
        c.fillRect(0, 0, W, H);
      });
      for (let i = 0; i < 150; i++) {
        c.globalAlpha = k * (0.35 + 0.65 * Math.abs(Math.sin(this.F * 0.05 + i)));
        c.fillStyle = i % 6 ? '#cfe6ff' : '#ffffff';
        const s = i % 9 ? 1.5 : 2.5;
        c.fillRect((i * 97.7 + this.F * (0.15 + (i % 3) * 0.1)) % W, (i * 53.3) % (H - 60), s, s);
      }
      c.globalAlpha = k * 0.8;
      c.fillStyle = '#e8dcff';
      for (let i = 0; i < 260; i++) {
        const a = i * 0.11 + (i % 2) * Math.PI + this.F * 0.003;
        const rr = i * 0.7;
        c.fillRect(610 + Math.cos(a) * rr * 1.1, 110 + Math.sin(a) * rr * 0.4, 1.6, 1.6);
      }
      c.globalAlpha = k;
      this.planet(c, 170 + Math.sin(this.F * 0.01) * 10, 125, 48, '#f6d9a6', '#7a5a3a', 1, 'rgba(235,205,150,.8)');
      this.planet(c, 650 + Math.cos(this.F * 0.012) * 8, 85, 34, '#ffb06a', '#8a3a14', 1);
      this.planet(c, 470, 185 + Math.sin(this.F * 0.02) * 6, 15, '#ff7a6a', '#6a1010');
      this.planet(c, 85, 265, 21, '#8fd2ff', '#14346a');
      this.planet(c, 735, 255, 17, '#d8dce8', '#4a4e60');
      c.strokeStyle = 'rgba(160,140,255,.35)';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(400, 230, 150 + Math.sin(this.F * 0.1) * 8, 0, Math.PI * 2);
      c.stroke();
    } else if (d.o.ch === 4) {
      const bg = c.createRadialGradient(400, 190, 20, 400, 225, 480);
      bg.addColorStop(0, 'rgba(255,112,184,0.52)');
      bg.addColorStop(0.55, 'rgba(176,34,104,0.65)');
      bg.addColorStop(1, 'rgba(42,6,26,0.95)');
      c.fillStyle = bg;
      c.fillRect(0, 0, W, H);
      for (let i = 0; i < 28; i++) {
        const hx = ((i * 113 + Math.sin(this.F * 0.03 + i) * 28) % (W + 40)) - 20;
        const hy = (H + 40 - ((this.F * (0.9 + (i % 4) * 0.35) + i * 47) % (H + 80))) % (H + 60);
        const hsz = 9 + (i % 5) * 5;
        c.globalAlpha = k * (0.28 + 0.35 * Math.abs(Math.sin(this.F * 0.05 + i)));
        c.fillStyle = i % 3 === 0 ? '#ffd1e8' : i % 2 === 0 ? '#ff69b4' : '#ff3d8b';
        this.drawHeart2D(c, hx, hy, hsz);
        c.fill();
      }
      c.globalAlpha = k * 0.25;
      c.fillStyle = '#ff88c8';
      c.beginPath();
      c.arc(400, 200, 165 + Math.sin(this.F * 0.12) * 8, 0, Math.PI * 2);
      c.fill();
    } else if (d.o.ch === 7) {
      const bg = c.createRadialGradient(400, 190, 20, 400, 225, 500);
      bg.addColorStop(0, 'rgba(71, 243, 255, 0.42)');
      bg.addColorStop(0.5, 'rgba(109, 48, 232, 0.58)');
      bg.addColorStop(1, 'rgba(12, 8, 36, 0.96)');
      c.fillStyle = bg;
      c.fillRect(0, 0, W, H);
      c.strokeStyle = 'rgba(71, 243, 255, 0.45)';
      c.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        c.beginPath();
        c.arc(400, 210, 60 + i * 48 + Math.sin(this.F * 0.14 + i) * 10, 0, Math.PI * 2);
        c.stroke();
      }
    } else if (d.o.ch === 8) {
      const bg = c.createRadialGradient(400, 140, 20, 400, 225, 520);
      bg.addColorStop(0, 'rgba(61, 224, 255, 0.55)');
      bg.addColorStop(0.5, 'rgba(29, 78, 216, 0.65)');
      bg.addColorStop(1, 'rgba(8, 16, 40, 0.96)');
      c.fillStyle = bg;
      c.fillRect(0, 0, W, H);
      for (let i = 0; i < 36; i++) {
        const yOff = ((i * 29 - this.F * 3.5) % H + H) % H;
        c.fillStyle = i % 2 === 0 ? 'rgba(255, 216, 59, 0.55)' : 'rgba(61, 224, 255, 0.6)';
        c.fillRect((i * 73) % W, yOff, 3, 28);
      }
    } else {
      const dir = d.o.f;
      c.strokeStyle = 'rgba(255,70,70,.7)';
      c.lineCap = 'round';
      for (let i = 0; i < 30; i++) {
        const sp2 = 18 + (i % 5) * 7;
        const b = this.F * sp2 + i * 131;
        const x = dir > 0 ? (b % (W + 260)) - 130 : W + 130 - (b % (W + 260));
        const y = (i * 37.7) % H;
        const l = 70 + (i % 4) * 45;
        c.lineWidth = 1 + (i % 3) * 0.7;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x - dir * l, y + ((i % 3) - 1) * 6);
        c.stroke();
      }
      c.fillStyle = 'rgba(255,58,58,.22)';
      c.beginPath();
      c.arc(400, 200, 170, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = k * 0.5;
    c.fillStyle = d.o.ch === 4 ? '#ff70b8' : d.o.ch === 7 ? '#47f3ff' : d.o.ch === 8 ? '#ffd83b' : d.o.ch ? '#ff3a3a' : '#8a6cff';
    c.beginPath();
    c.ellipse(400, GY + 6, 320, 24, 0, 0, Math.PI * 2);
    c.fill();
    c.globalAlpha = 1;
  }

  private drawDomFx(g: CanvasRenderingContext2D) {
    if (!this.dom) return;
    if (this.dom.o.ch === 8) {
      const d = this.dom;
      const t = d.t;
      if (t < 118) {
        const kDrop = t < 96 ? 0 : Math.min(1, (t - 96) / 19);
        const sx = d.o.x + (d.v.x - d.o.x) * kDrop;
        const sy = d.o.y - 190 + (d.v.y - 72 - (d.o.y - 190)) * kDrop;
        const pt = this.scene3d.projectWorld(sx, sy, this.pA);
        const rad = (24 + Math.min(96, t) * 0.85) * pt.scale;
        const gr = g.createRadialGradient(pt.x, pt.y, 4, pt.x, pt.y, rad * 1.5);
        gr.addColorStop(0, '#ffffff');
        gr.addColorStop(0.4, '#3de0ff');
        gr.addColorStop(0.75, 'rgba(29, 78, 216, 0.55)');
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr;
        g.beginPath();
        g.arc(pt.x, pt.y, rad * 1.5, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#e8fbff';
        g.beginPath();
        g.arc(pt.x, pt.y, rad * 0.68, 0, Math.PI * 2);
        g.fill();
      }
      return;
    }
    if (this.dom.o.ch === 6) {
      const centerX = (this.dom.o.x + this.dom.v.x) * 0.5;
      const pt = this.scene3d.projectWorld(centerX, GY + 3, this.pA);
      g.save();
      for (let i = 0; i < 4; i++) {
        const wave = ((this.F * 1.4 + i * 32) % 128) / 128;
        const rx = (45 + wave * 185) * pt.scale;
        const ry = (11 + wave * 42) * pt.scale;
        g.globalAlpha = (1 - wave) * 0.45;
        g.strokeStyle = i % 2 === 0 ? '#38d2ff' : '#10243d';
        g.lineWidth = 2.2 * pt.scale;
        g.beginPath();
        g.ellipse(pt.x, pt.y, rx, ry, 0, 0, Math.PI * 2);
        g.stroke();
      }
      g.restore();
      return;
    }
    if (this.dom.o.ch !== 0) return;
    const d = this.dom;
    const t = d.t;
    const o = d.o;
    const r = this.domR(t);
    const A = this.domA(t);
    if (r > 0) {
      const pt = this.scene3d.projectWorld(o.x + o.f * 3, o.y - 152 - Math.min(r, 70) * 0.7, this.pA);
      const rs = r * pt.scale;
      const gr = g.createRadialGradient(pt.x, pt.y, 2, pt.x, pt.y, rs * 1.7);
      gr.addColorStop(0, '#ffffff');
      gr.addColorStop(0.25, '#e2b8ff');
      gr.addColorStop(0.55, '#7a2cff');
      gr.addColorStop(1, 'rgba(74,10,138,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.arc(pt.x, pt.y, rs * 1.7, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#14002a';
      g.beginPath();
      g.arc(pt.x, pt.y, rs * 0.4, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#ffffff';
      g.lineWidth = 3;
      g.beginPath();
      g.arc(pt.x, pt.y, rs * 0.85, this.F * 0.4, this.F * 0.4 + 4);
      g.stroke();
      g.strokeStyle = '#d9a0ff';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(pt.x, pt.y, rs * 1.05, -this.F * 0.3, -this.F * 0.3 + 3);
      g.stroke();
    }
    if (A > 0) {
      g.globalAlpha = A;
      const gr = g.createRadialGradient(400, 110, 10, 400, 225, 520);
      gr.addColorStop(0, '#f4e4ff');
      gr.addColorStop(0.35, '#a85cff');
      gr.addColorStop(1, '#3a0a7a');
      g.fillStyle = gr;
      g.fillRect(-30, -30, W + 60, H + 60);
      g.strokeStyle = 'rgba(255,255,255,.35)';
      g.lineWidth = 2;
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * 6.283 + this.F * 0.02;
        g.beginPath();
        g.moveTo(400 + Math.cos(a) * 40, 110 + Math.sin(a) * 40);
        g.lineTo(400 + Math.cos(a) * 900, 110 + Math.sin(a) * 900);
        g.stroke();
      }
      g.globalAlpha = 1;
    }
    if (t >= 150 && t < 160) {
      g.fillStyle = `rgba(255,255,255,${(1 - (t - 150) / 10) * 0.85})`;
      g.fillRect(-30, -30, W + 60, H + 60);
    }
  }

  private drawClash(c: CanvasRenderingContext2D) {
    const gr = c.createRadialGradient(400, 190, 10, 400, 225, 540);
    gr.addColorStop(0, '#9a3cff');
    gr.addColorStop(0.45, '#47108f');
    gr.addColorStop(1, '#14002e');
    c.globalAlpha = 1;
    c.fillStyle = gr;
    c.fillRect(0, 0, W, H);
    c.lineCap = 'round';
    for (let i = 0; i < 120; i++) {
      const dx = i % 2 ? 1 : -1;
      const b = this.F * (12 + (i % 7) * 6) + i * 173;
      const x = dx > 0 ? (b % (W + 440)) - 220 : W + 220 - (b % (W + 440));
      const y = (i * 41.3) % H;
      const L = 50 + (i % 5) * 38;
      const sl = ((i % 9) - 4) * 0.05;
      c.strokeStyle = `rgba(255,${30 + (i % 4) * 25},${55 + (i % 3) * 20},${0.3 + (i % 4) * 0.15})`;
      c.lineWidth = 0.8 + (i % 4) * 0.6;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x - dx * L, y - dx * L * sl);
      c.stroke();
    }
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * 6.283 + this.F * 0.008;
      const r0 = 50 + ((i * 37 + this.F * 3) % 220);
      const r1 = r0 + 70 + (i % 5) * 30;
      c.strokeStyle = 'rgba(255,40,70,.45)';
      c.lineWidth = 1 + (i % 3) * 0.5;
      c.beginPath();
      c.moveTo(400 + Math.cos(a) * r0, 225 + Math.sin(a) * r0 * 0.7);
      c.lineTo(400 + Math.cos(a) * r1, 225 + Math.sin(a) * r1 * 0.7);
      c.stroke();
    }
    c.fillStyle = `rgba(255,40,80,${0.14 + 0.06 * Math.sin(this.F * 0.2)})`;
    c.beginPath();
    c.arc(400, 210, 190 + Math.sin(this.F * 0.12) * 10, 0, Math.PI * 2);
    c.fill();
    c.globalAlpha = 0.6;
    c.fillStyle = '#a04cff';
    c.beginPath();
    c.ellipse(400, GY + 6, 330, 24, 0, 0, Math.PI * 2);
    c.fill();
    c.globalAlpha = 0.5;
    c.fillStyle = '#ff2d55';
    c.beginPath();
    c.ellipse(400, GY + 6, 220, 14, 0, 0, Math.PI * 2);
    c.fill();
    c.globalAlpha = 1;
  }

  private drawClashFx(g: CanvasRenderingContext2D) {
    if (!this.cl) return;
    this.P.forEach((p, idx) => {
      if (p.st === 'ko' || p.bz > 0) return;
      const pt = this.scene3d.projectWorld(p.x, p.y - 85, this.pA);
      const r = (95 + Math.sin(this.F * 0.25 + idx) * 10) * pt.scale;
      const gr = g.createRadialGradient(pt.x, pt.y, 10 * pt.scale, pt.x, pt.y, r);
      gr.addColorStop(0, 'rgba(255,60,90,0)');
      gr.addColorStop(0.7, 'rgba(255,60,90,.28)');
      gr.addColorStop(1, 'rgba(180,80,255,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.arc(pt.x, pt.y, r, 0, Math.PI * 2);
      g.fill();
    });
    if (this.cl.t < 12) {
      g.fillStyle = `rgba(255,255,255,${(1 - this.cl.t / 12) * 0.9})`;
      g.fillRect(-30, -30, W + 60, H + 60);
    }
  }

  private tx(g: CanvasRenderingContext2D, t: string, x: number, y: number) {
    g.lineWidth = 5;
    g.strokeStyle = '#120b24';
    g.lineJoin = 'round';
    g.strokeText(t, x, y);
    g.fillText(t, x, y);
  }

  private bar(g: CanvasRenderingContext2D, p: Fighter, right: boolean, rowOffset = 0, compact = false) {
    const BX = 366;
    const BWd = compact ? 316 : 336;
    const BT = compact ? 10 + rowOffset * 48 : 14;
    const BH = compact ? 18 : 30;
    const BS = compact ? 10 : 16;
    const pgm = (f0: number, f1: number, T: number, Hh: number, sc: number) => {
      const e = (f: number, y: number) => BX - BWd * sc * f - ((y - BT) * BS) / BH;
      g.beginPath();
      g.moveTo(e(f0, T), T);
      g.lineTo(e(f1, T), T);
      g.lineTo(e(f1, T + Hh), T + Hh);
      g.lineTo(e(f0, T + Hh), T + Hh);
      g.closePath();
    };

    g.save();
    if (right) {
      g.translate(W, 0);
      g.scale(-1, 1);
    }
    const k = Math.max(0, p.hp) / 100;
    const kv = Math.max(0, p.vis) / 100;
    const low = k < 0.25;

    pgm(0, 1, BT, BH, 1);
    g.fillStyle = 'rgba(8,4,20,.88)';
    g.fill();
    g.lineJoin = 'round';
    g.lineWidth = compact ? 5 : 7;
    g.strokeStyle = '#120b24';
    g.stroke();
    g.fill();

    if (kv > 0) {
      pgm(0, kv, BT, BH, 1);
      g.fillStyle = '#f3f0ff';
      g.fill();
    }
    (
      [
        [0, 0.25, '#ff2d3d'],
        [0.25, 0.5, '#ff9a1f'],
        [0.5, 1, '#3fdc58'],
      ] as [number, number, string][]
    ).forEach(([z0, z1, c]) => {
      const hi = Math.min(z1, k);
      if (hi > z0) {
        pgm(z0, hi, BT, BH, 1);
        g.fillStyle = low && this.F % 14 < 7 ? '#ffd0d4' : c;
        g.fill();
      }
    });

    g.save();
    pgm(0, k, BT, BH, 1);
    g.clip();
    g.fillStyle = 'rgba(255,255,255,.28)';
    g.fillRect(0, BT, W, BH * 0.35);
    g.restore();

    g.strokeStyle = 'rgba(10,5,25,.75)';
    g.lineWidth = 2;
    for (let i = 1; i < 10; i++) {
      const x = BX - (BWd * i) / 10;
      g.beginPath();
      g.moveTo(x, BT);
      g.lineTo(x - BS, BT + BH);
      g.stroke();
    }
    pgm(0, 1, BT, BH, 1);
    g.strokeStyle = '#f6efff';
    g.lineWidth = 2;
    g.stroke();

    const T2 = BT + BH + (compact ? 4 : 6);
    const H2 = compact ? 5 : 8;
    pgm(0, 1, T2, H2, 0.6);
    g.fillStyle = 'rgba(8,4,20,.88)';
    g.fill();
    if (p.m > 0) {
      const bfWindow = (p.ch === 0 || p.ch === 1) && !p.bfUsed && p.m >= BF_MIN && p.m < 100;
      pgm(0, p.m / 100, T2, H2, 0.6);
      g.fillStyle =
        p.m >= 100
          ? this.F % 20 < 10
            ? '#ffc83d'
            : '#fff1b8'
          : bfWindow
            ? this.F % 14 < 7
              ? '#ff3a5a'
              : '#ff8a9a'
            : '#8b7bd0';
      g.fill();
    }
    if ((p.ch === 0 || p.ch === 1) && !p.bfUsed) {
      // Mark the "شبه ممتلئ" Black Flash activation threshold
      const mark = BF_MIN / 100;
      const mx = BX - BWd * 0.6 * mark;
      g.strokeStyle = '#ff6a80';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(mx, T2);
      g.lineTo(mx - (H2 * BS) / BH, T2 + H2);
      g.stroke();
    }
    pgm(0, 1, T2, H2, 0.6);
    g.strokeStyle = '#f6efff';
    g.lineWidth = 1.5;
    g.stroke();
    g.restore();
  }

  private drawHud(g: CanvasRenderingContext2D) {
    const [a, b, c] = this.P;
    if (!a || !b) return;

    if (this.mode === '1v2' && c) {
      this.bar(g, a, false);
      g.fillStyle = '#47f3ff';
      g.font = '800 20px Cairo, sans-serif';
      g.textAlign = 'left';
      this.tx(g, `${a.name} ★`, 14, 94);
      if (a.cbT > 0 && a.cb > 1) {
        g.fillStyle = '#ffc83d';
        g.font = '400 30px Lalezar, Cairo, sans-serif';
        this.tx(g, 'كومبو ×' + a.cb, 14, 154);
      }

      [b, c].forEach((bot, rIdx) => {
        this.bar(g, bot, true, rIdx, true);
        g.fillStyle = bot.hp <= 0 ? '#9c8fb5' : '#ff9ab8';
        g.font = '800 13px Cairo, sans-serif';
        g.textAlign = 'right';
        this.tx(g, bot.hp <= 0 ? `${bot.name} (خارج القتال)` : bot.name, W - 14, 51 + rIdx * 48);
      });
    } else {
      (
        [
          [a, false, 0],
          [b, true, 1],
        ] as [Fighter, boolean, number][]
      ).forEach(([p, right, idx]) => {
        this.bar(g, p, right);
        const nx = right ? W - 14 : 14;
        const isMeOnline = this.mode === 'online' && idx === this.onlineSlot;
        g.fillStyle = isMeOnline ? '#47f3ff' : '#f6efff';
        g.font = '800 20px Cairo, sans-serif';
        g.textAlign = right ? 'right' : 'left';
        this.tx(g, isMeOnline ? `${p.name} ★` : p.name, nx, 94);
        if (p.cbT > 0 && p.cb > 1) {
          g.fillStyle = '#ffc83d';
          g.font = '400 30px Lalezar, Cairo, sans-serif';
          this.tx(g, 'كومبو ×' + p.cb, nx, 154);
        }
      });
    }

    g.fillStyle = 'rgba(10,5,25,.82)';
    g.beginPath();
    g.arc(400, 30, 26, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(255,200,61,0.45)';
    g.lineWidth = 2;
    g.stroke();

    g.fillStyle = '#ffc83d';
    g.font = '400 30px Lalezar, Cairo, sans-serif';
    g.textAlign = 'center';
    g.fillText(String(Math.max(0, this.tm)), 400, 41);

    for (let i = 0; i < 2; i++) {
      (
        [
          [372 - i * 14, 0],
          [428 + i * 14, 1],
        ] as [number, number][]
      ).forEach(([x, w]) => {
        g.beginPath();
        g.arc(x, 66, 5, 0, Math.PI * 2);
        g.fillStyle = this.wins[w] > i ? '#ffc83d' : 'rgba(255,255,255,.22)';
        g.fill();
      });
    }

    if (this.G === 'intro' || this.G === 'end') {
      const t = this.G === 'intro' ? (this.ic > 45 ? 'الجولة ' + this.round : 'قاتل!') : this.msg;
      g.font = '400 68px Lalezar, Cairo, sans-serif';
      g.textAlign = 'center';
      g.lineWidth = 8;
      g.strokeStyle = '#120b24';
      g.strokeText(t, 400, 200);
      g.fillStyle = '#ffc83d';
      g.fillText(t, 400, 200);
      if (this.G === 'end') {
        g.font = '800 22px Cairo, sans-serif';
        g.fillStyle = '#f6efff';
        this.tx(g, this.sub, 400, 238);
      }
    }

    this.P.forEach((p, idx) => {
      const opp = this.sim.nearestEnemy(p);
      const localCtrl = this.isLocalControl(idx);
      if (p.m >= 100 && p.ch !== 2 && p.ch !== 5 && !this.dom && !this.cl && this.G === 'fight' && localCtrl) {
        g.font = '800 16px Cairo, sans-serif';
        g.textAlign = idx ? 'right' : 'left';
        g.fillStyle = '#ffc83d';
        this.tx(g, 'المجال جاهز!', idx ? 786 : 14, 126);
      } else if (
        (p.ch === 0 || p.ch === 1) &&
        !p.bfUsed &&
        p.m >= BF_MIN &&
        p.m < 100 &&
        !this.dom &&
        !this.cl &&
        this.G === 'fight' &&
        localCtrl
      ) {
        g.font = '800 15px Cairo, sans-serif';
        g.textAlign = idx ? 'right' : 'left';
        g.fillStyle = '#ff5a6e';
        this.tx(g, 'بلاك فلاش جاهز!', idx ? 786 : 14, 126);
      }
      if (p.ch === 3 && this.G === 'fight' && localCtrl) {
        g.font = '800 14px Cairo, sans-serif';
        g.textAlign = idx ? 'right' : 'left';
        if (this.hasFreeBlackFlash(p)) {
          g.fillStyle = '#ff3a5a';
          this.tx(g, 'بلاك فلاش: بلا تبريد!', idx ? 786 : 14, 182);
        } else if (p.bfcd > 0) {
          g.fillStyle = '#c9b8ff';
          this.tx(g, `بلاك فلاش: ${(p.bfcd / 60).toFixed(1)}ث`, idx ? 786 : 14, 182);
        } else {
          g.fillStyle = '#ff6a80';
          this.tx(g, 'بلاك فلاش: جاهز', idx ? 786 : 14, 182);
        }
      }
      if (p.ch === 4 && this.G === 'fight' && localCtrl) {
        g.font = '800 14px Cairo, sans-serif';
        g.textAlign = idx ? 'right' : 'left';
        if (p.healcd > 0) {
          g.fillStyle = '#f8c8e2';
          this.tx(g, `شفاء: ${(p.healcd / 60).toFixed(1)}ث`, idx ? 786 : 14, 182);
        } else {
          g.fillStyle = '#ff70b8';
          this.tx(g, 'شفاء: جاهز', idx ? 786 : 14, 182);
        }
        const hasHeart = p.kittyHeartT > 0 || this.pr.some((pr) => pr.o === p && pr.m.pt === 'heart' && pr.l > 0);
        if (hasHeart && p.bc <= 0) {
          g.font = '800 13px Cairo, sans-serif';
          g.fillStyle = '#ffd8eb';
          this.tx(g, 'تنقّل القلوب: جاهز (◀◀/▶▶ أو S+J)!', idx ? 786 : 14, 204);
        }
      }
      if (p.ch === 5 && this.G === 'fight' && localCtrl) {
        g.font = '800 14px Cairo, sans-serif';
        g.textAlign = idx ? 'right' : 'left';
        if (p.wingT > 0) {
          g.fillStyle = '#ffffff';
          this.tx(g, `طيران: ${(p.wingT / 60).toFixed(1)}ث`, idx ? 786 : 14, 182);
        } else if (p.skycd > 0) {
          g.fillStyle = '#c8d6f0';
          this.tx(g, `رفع السماء: ${(p.skycd / 60).toFixed(1)}ث`, idx ? 786 : 14, 182);
        } else {
          g.fillStyle = '#f3cc5c';
          this.tx(g, 'رفع السماء: جاهز', idx ? 786 : 14, 182);
        }
        g.font = '800 13px Cairo, sans-serif';
        if (p.mahAtkCd > 0) {
          g.fillStyle = '#c8d6f0';
          this.tx(g, `الضرب: ${(p.mahAtkCd / 60).toFixed(1)}ث`, idx ? 786 : 14, 204);
        } else {
          g.fillStyle = '#f3cc5c';
          this.tx(g, 'الضرب: جاهز', idx ? 786 : 14, 204);
        }
        if (opp && opp.ch === 2) {
          g.fillStyle = '#7cffa0';
          this.tx(g, 'سرعة توجي متكيّفة', idx ? 786 : 14, 224);
        }
      }
      if (p.ch === 6 && this.G === 'fight' && localCtrl) {
        g.font = '800 14px Cairo, sans-serif';
        g.textAlign = idx ? 'right' : 'left';
        if (p.dogCd > 0) {
          g.fillStyle = '#9fd8f0';
          this.tx(g, `كلاب بيضاء: ${(p.dogCd / 60).toFixed(1)}ث`, idx ? 786 : 14, 182);
        } else {
          g.fillStyle = '#38d2ff';
          this.tx(g, 'كلاب بيضاء: جاهزة', idx ? 786 : 14, 182);
        }
        if (this.dom?.o === p && !this.sim.megumiSummonedInDom) {
          g.fillStyle = '#f3cc5c';
          this.tx(g, 'اضغط (I/4) لاستدعاء ماهوراغا (1v2)!', idx ? 786 : 14, 126);
        }
      }
      if (p.ch === 7 && this.G === 'fight' && localCtrl) {
        g.font = '800 13px Cairo, sans-serif';
        g.textAlign = idx ? 'right' : 'left';
        const hasStone = this.pr.some((pr) => pr.o === p && pr.m.pt === 'todo_stone' && pr.l > 0);
        if (hasStone) {
          g.fillStyle = '#47f3ff';
          this.tx(g, 'تبديل الحصاة: متاح (L/3) أو 1.5ث!', idx ? 786 : 14, 182);
        } else if (p.todoStoneCd > 0) {
          g.fillStyle = '#a4c8e8';
          this.tx(g, `حصاة بوغي: ${(p.todoStoneCd / 60).toFixed(1)}ث`, idx ? 786 : 14, 182);
        } else {
          g.fillStyle = '#47f3ff';
          this.tx(g, 'حصاة بوغي: جاهزة (L/3)', idx ? 786 : 14, 182);
        }
        g.fillStyle = p.bc > 0 ? '#a4c8e8' : '#d2b4ff';
        this.tx(
          g,
          p.bc > 0 ? `تبديل الخصم: ${(p.bc / 60).toFixed(1)}ث` : 'تبديل الخصم: جاهز (◀◀/▶▶ أو S+L)',
          idx ? 786 : 14,
          204,
        );
      }
      if (p.ch === 1 && !p.sh && !this.dom && !this.cl && (this.G === 'fight' || this.G === 'intro') && localCtrl) {
        g.font = '800 14px Cairo, sans-serif';
        g.textAlign = idx ? 'right' : 'left';
        g.fillStyle = '#c9b8ff';
        this.tx(g, 'ماهوراغا: صدّ + الدم', idx ? 786 : 14, 182);
      }
      if (this.dom && this.dom.v === p && this.G === 'fight' && localCtrl) {
        if (p.ch === 5) {
          g.font = '800 14px Cairo, sans-serif';
          g.textAlign = idx ? 'right' : 'left';
          g.fillStyle = '#f3cc5c';
          this.tx(g, 'كسر المجال (I/4) | صدّ (S/▼)', idx ? 786 : 14, 126);
        } else if (p.ch === 2 && this.dom.o.ch === 3) {
          g.font = '800 14px Cairo, sans-serif';
          g.textAlign = idx ? 'right' : 'left';
          g.fillStyle = '#7cffa0';
          this.tx(g, 'صدّ (S/▼) أو (I/4) لكسر المجال', idx ? 786 : 14, 126);
        }
      }
    });

    if (this.pop) {
      g.font = '400 58px Lalezar, Cairo, sans-serif';
      g.textAlign = 'center';
      g.fillStyle = this.pop.col || '#ffc83d';
      this.tx(g, this.pop.t, 400, 150);
    }
    if (
      this.dom &&
      this.G === 'fight' &&
      this.dom.t < 30 &&
      this.dom.v.m >= 100 &&
      (this.dom.v === this.P[0] || this.mode === 2 || (this.mode === 'online' && this.dom.v === this.P[this.onlineSlot]))
    ) {
      g.font = '800 22px Cairo, sans-serif';
      g.textAlign = 'center';
      g.fillStyle = '#ffc83d';
      this.tx(g, 'فعّل المجال الآن!', 400, 262);
    }
    if (this.dom && this.dom.o.ch === 3) {
      const rem = Math.max(0, (YUJI_DOM_DURATION - this.dom.t) / 60).toFixed(1);
      g.font = '800 18px Cairo, sans-serif';
      g.textAlign = 'center';
      g.fillStyle = '#ff9a3c';
      this.tx(g, `مجال المستشفى: ${rem}ث`, 400, 100);
    }
    if (this.dom && this.dom.o.ch === 6) {
      const rem = Math.max(0, (MEGUMI_DOM_DURATION - this.dom.t) / 60).toFixed(1);
      g.font = '800 18px Cairo, sans-serif';
      g.textAlign = 'center';
      g.fillStyle = '#38d2ff';
      this.tx(g, `مجال الظلال: ${rem}ث${this.allyMah ? ' (1v2)' : ''}`, 400, 100);
    }
    if (this.cl) {
      g.font = '800 18px Cairo, sans-serif';
      g.textAlign = 'center';
      g.fillStyle = '#ff6a8a';
      this.tx(g, 'مجال مختلط', 400, 100);
    }
  }

  private scheduleNextTick() {
    if (this.destroyed) return;
    this.rafId = requestAnimationFrame(this.loop);
  }

  private loop = (ts: number) => {
    if (this.destroyed) return;
    this.pollGamepad();
    const rawDt = Math.min(50, Math.max(0, ts - this.lastTs));
    this.lastTs = ts;
    this.acc += rawDt;
    while (this.acc >= 16.67) {
      this.step();
      this.acc -= 16.67;
    }
    const alpha = Math.min(1, this.acc / 16.67);
    this.render(Math.max(0.004, rawDt / 1000), alpha);
    this.scheduleNextTick();
  };

  public destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('gamepadconnected', this.onGamepadConnected);
    window.removeEventListener('gamepaddisconnected', this.onGamepadDisconnected);
    document.removeEventListener('fullscreenchange', this.handleResize);
    this.fxCanvas.removeEventListener('mousedown', this.onMouseDown);
    this.glCanvas.removeEventListener('webglcontextlost', this.onContextLost);
    audioEngine.setInFight(false);
    this.scene3d.dispose();
  }
}
