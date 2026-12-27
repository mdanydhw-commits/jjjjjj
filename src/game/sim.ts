import {
  AA,
  ARENA_PAD,
  AW,
  AW_HALF,
  BF_MIN,
  BF_MOVE,
  CH,
  GY,
  H,
  HPS,
  KITTY_HEAL_AMOUNT,
  KITTY_HEAL_CD,
  KITTY_HEART_STEP_DIST,
  KITTY_TP_CD,
  MAHORAGA_ATK_CD,
  MAHORAGA_SKY_CD,
  MAHORAGA_WING_DURATION,
  MAX_SEP,
  MEGUMI_DOG_CD,
  MEGUMI_DOM_DURATION,
  MEGUMI_PORTAL_DIST,
  MEGUMI_TP_CD,
  MHM,
  MHO,
  PC,
  PT,
  SUKUNA_PORTAL_DIST,
  TELEPORT_CD,
  TODO_STONE_CD,
  TODO_STONE_LIFE,
  TODO_SWAP_CD,
  W,
  YUJI_BF_CD,
  YUJI_DOM_DURATION,
} from './constants';
import type {
  Afterimage,
  ArenaId,
  CharId,
  ClashState,
  CombatSfxKind,
  DomainState,
  Fighter,
  GameMode,
  GamePhase,
  InputKey,
  InputState,
  MahoragaState,
  MenuOverlayInfo,
  MoveSpec,
  NetBroadcastEvents,
  NetFighterSnapshot,
  NetSfxEvent,
  NetStateSnapshot,
  NetVoiceEvent,
  Particle,
  PopupBanner,
  Projectile,
  ShadowPortal,
  ShatterShard,
  ShatterState,
} from './types';

export interface SimHooks {
  onPhaseChange?: (phase: GamePhase) => void;
  onMenuUpdate?: (info: MenuOverlayInfo) => void;
  onMatchEndOnline?: (winnerSlot: 0 | 1 | -1, wins: [number, number]) => void;
  onSfx?: (kind: CombatSfxKind, x: number, camCenterX: number) => void;
  onVoice?: (ev: NetVoiceEvent) => void;
}

export class CombatSim {
  public sel: CharId = 0;
  public op: CharId = 1;
  public op2: CharId = 2;
  public arena: ArenaId = 'rooftop';
  public mode: GameMode = 1;
  public G: GamePhase = 'menu';
  public paused = false;

  public P: Fighter[] = [];
  public allyMah: Fighter | null = null;
  public megumiSummonedInDom = false;
  public dom: DomainState | null = null;
  public cl: ClashState | null = null;
  private clashFighters: [Fighter, Fighter] | null = null;
  public mh: MahoragaState | null = null;
  public pr: Projectile[] = [];
  public sp: Particle[] = [];
  public ghosts: Afterimage[] = [];
  public portals: ShadowPortal[] = [];
  public shat: ShatterState | null = null;
  public pop: PopupBanner | null = null;

  public F = 0;
  public shake = 0;
  public flash = 0;
  public impactFrame = 0;
  public hitstop = 0;
  public round = 1;
  public tm = 99;
  public ic = 0;
  public wins: [number, number] = [0, 0];
  public msg = '';
  public sub = '';
  public campaignOpps: CharId[] = [];
  public campaignPos = 0;
  public domSeq = 0;

  public recordEvents = false;
  private evSfx: NetSfxEvent[] = [];
  private evVoices: NetVoiceEvent[] = [];
  private evSp: Particle[] = [];
  private evGhosts: Afterimage[] = [];
  private evPortals: ShadowPortal[] = [];
  private evShat: ShatterState | null = null;

  private hooks: SimHooks;
  private customNames: [string, string] | null = null;

  constructor(hooks: SimHooks = {}, recordEvents = false) {
    this.hooks = hooks;
    this.recordEvents = recordEvents;
    this.P = this.createPlayers();
  }

  public camCenterX(): number {
    if (this.P.length >= 2) {
      let minX = AW;
      let maxX = 0;
      let count = 0;
      for (const p of this.P) {
        if (p.st !== 'ko') {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          count++;
        }
      }
      if (count >= 1) return (minX + maxX) * 0.5;
      return (this.P[0].x + this.P[1].x) * 0.5;
    }
    return AW_HALF;
  }

  public teamOf(f: Fighter): 0 | 1 {
    if (f === this.P[0] || (this.allyMah && f === this.allyMah)) return 0;
    return 1;
  }

  public getEnemies(a: Fighter): Fighter[] {
    const myTeam = this.teamOf(a);
    const out: Fighter[] = [];
    for (const f of this.P) {
      if (this.teamOf(f) !== myTeam && f.st !== 'ko' && f.hp > 0) {
        out.push(f);
      }
    }
    if (myTeam === 1 && this.allyMah && this.allyMah.st !== 'ko' && this.allyMah.hp > 0) {
      out.push(this.allyMah);
    }
    return out;
  }

  public nearestEnemy(a: Fighter): Fighter {
    const enemies = this.getEnemies(a);
    if (enemies.length > 0) {
      let best = enemies[0]!;
      let bestDist = Math.abs(best.x - a.x);
      for (let idx = 1; idx < enemies.length; idx++) {
        const cand = enemies[idx]!;
        const d = Math.abs(cand.x - a.x);
        if (d < bestDist) {
          best = cand;
          bestDist = d;
        }
      }
      return best;
    }
    const myTeam = this.teamOf(a);
    return myTeam === 0 ? (this.P[1] ?? this.P[0]) : this.P[0];
  }

  private pushSp(...items: Particle[]) {
    this.sp.push(...items);
    if (this.recordEvents) {
      this.evSp.push(...items);
    }
  }

  private pushGhost(gh: Afterimage) {
    this.ghosts.push(gh);
    if (this.recordEvents) {
      this.evGhosts.push(gh);
    }
  }

  private pushPortal(...items: ShadowPortal[]) {
    this.portals.push(...items);
    if (this.recordEvents) {
      this.evPortals.push(...items);
    }
  }

  private setShat(s: ShatterState | null) {
    this.shat = s;
    if (this.recordEvents && s) {
      this.evShat = s;
    }
  }

  private emitSfx(kind: CombatSfxKind, x: number) {
    this.hooks.onSfx?.(kind, x, this.camCenterX());
    if (this.recordEvents) {
      this.evSfx.push({ kind, x });
    }
  }

  private emitVoice(ev: NetVoiceEvent) {
    this.hooks.onVoice?.(ev);
    if (this.recordEvents) {
      this.evVoices.push(ev);
    }
  }

  public flushEvents(): NetBroadcastEvents {
    const out: NetBroadcastEvents = {
      sfx: this.evSfx,
      voices: this.evVoices,
      sp: this.evSp,
      ghosts: this.evGhosts,
      portals: this.evPortals,
      shat: this.evShat,
    };
    this.evSfx = [];
    this.evVoices = [];
    this.evSp = [];
    this.evGhosts = [];
    this.evPortals = [];
    this.evShat = null;
    return out;
  }

  public hasPendingCriticalEvents(): boolean {
    return this.evSfx.length > 0 || this.evVoices.length > 0 || this.evShat !== null;
  }

  private fighterIdx(f: Fighter): number {
    if (f === this.P[0]) return 0;
    if (f === this.P[1]) return 1;
    if (this.allyMah && f === this.allyMah) return 2;
    return 0;
  }

  private resolveFighter(idx: number): Fighter {
    if (idx === 2 && this.allyMah) return this.allyMah;
    return this.P[idx] ?? this.P[0];
  }

  private snapFighter(f: Fighter): NetFighterSnapshot {
    return {
      ch: f.ch,
      x: Math.round(f.x * 100) / 100,
      y: Math.round(f.y * 100) / 100,
      vx: Math.round(f.vx * 100) / 100,
      vy: Math.round(f.vy * 100) / 100,
      f: f.f,
      hp: Math.round(f.hp * 100) / 100,
      m: Math.round(f.m * 100) / 100,
      st: f.st,
      t: f.t,
      hit: f.hit,
      col: f.col,
      name: f.name,
      bleed: f.bleed,
      cb: f.cb,
      cbT: f.cbT,
      pcd: f.pcd,
      pt: f.pt,
      bz: f.bz,
      bc: f.bc,
      inv: f.inv,
      bnx: f.bnx,
      zx: Math.round(f.zx * 100) / 100,
      aj: f.aj,
      sx: Math.round(f.sx * 100) / 100,
      swcd: f.swcd,
      kickcd: f.kickcd,
      bfcd: f.bfcd,
      healcd: f.healcd,
      skycd: f.skycd,
      wingT: f.wingT,
      mahAtkCd: f.mahAtkCd,
      dogCd: f.dogCd,
      kittyHeartT: f.kittyHeartT,
      todoStoneCd: f.todoStoneCd,
      atkSeq: f.atkSeq,
      wheelAngle: Math.round(f.wheelAngle * 1000) / 1000,
      isAlly: f.isAlly,
      fall: Math.round(f.fall * 1000) / 1000,
      hitFlash: f.hitFlash,
      bfUsed: f.bfUsed,
      sh: f.sh,
      sht: f.sht,
    };
  }

  public exportSnapshot(): NetStateSnapshot {
    return {
      F: this.F,
      G: this.G,
      ic: this.ic,
      tm: this.tm,
      round: this.round,
      wins: [this.wins[0], this.wins[1]],
      msg: this.msg,
      sub: this.sub,
      shake: Math.round(this.shake * 100) / 100,
      flash: this.flash,
      impactFrame: this.impactFrame,
      hitstop: this.hitstop,
      megumiSummonedInDom: this.megumiSummonedInDom,
      P: [this.snapFighter(this.P[0]), this.snapFighter(this.P[1])],
      allyMah: this.allyMah ? this.snapFighter(this.allyMah) : null,
      dom: this.dom
        ? {
            oIdx: this.fighterIdx(this.dom.o),
            vIdx: this.fighterIdx(this.dom.v),
            t: this.dom.t,
          }
        : null,
      cl: this.cl ? { t: this.cl.t, h: [this.cl.h[0], this.cl.h[1]] } : null,
      mh: this.mh
        ? {
            oIdx: this.fighterIdx(this.mh.o),
            bIdx: this.fighterIdx(this.mh.b),
            side: this.mh.side,
            t: this.mh.t,
            x: Math.round(this.mh.x * 100) / 100,
          }
        : null,
      pr: this.pr.map((p) => ({
        x: Math.round(p.x * 100) / 100,
        y: Math.round(p.y * 100) / 100,
        px: Math.round(p.px * 100) / 100,
        py: Math.round(p.py * 100) / 100,
        f: p.f,
        oIdx: this.fighterIdx(p.o),
        bIdx: this.fighterIdx(p.b),
        m: p.m,
        l: p.l,
        l0: p.l0,
        vx: Math.round(p.vx * 100) / 100,
        vy: Math.round(p.vy * 100) / 100,
        atkSeq: p.atkSeq,
        swappedHit: p.swappedHit,
      })),
      pop: this.pop ? { ...this.pop } : null,
    };
  }

  private applyFighterSnap(target: Fighter, s: NetFighterSnapshot) {
    target.prevX = target.x;
    target.prevY = target.y;
    target.ch = s.ch;
    target.x = s.x;
    target.y = s.y;
    target.vx = s.vx;
    target.vy = s.vy;
    target.f = s.f;
    target.hp = s.hp;
    target.m = s.m;
    target.st = s.st;
    target.t = s.t;
    target.hit = s.hit;
    target.col = s.col;
    target.name = s.name;
    target.bleed = s.bleed;
    target.cb = s.cb;
    target.cbT = s.cbT;
    target.pcd = s.pcd;
    target.pt = s.pt;
    target.bz = s.bz;
    target.bc = s.bc;
    target.inv = s.inv;
    target.bnx = s.bnx;
    target.zx = s.zx;
    target.aj = s.aj;
    target.sx = s.sx;
    target.swcd = s.swcd;
    target.kickcd = s.kickcd;
    target.bfcd = s.bfcd;
    target.healcd = s.healcd;
    target.skycd = s.skycd;
    target.wingT = s.wingT;
    target.mahAtkCd = s.mahAtkCd;
    target.dogCd = s.dogCd;
    target.kittyHeartT = s.kittyHeartT;
    target.todoStoneCd = s.todoStoneCd;
    target.atkSeq = s.atkSeq;
    target.wheelAngle = s.wheelAngle;
    target.isAlly = s.isAlly;
    target.fall = s.fall;
    target.hitFlash = s.hitFlash;
    target.bfUsed = s.bfUsed;
    target.sh = s.sh;
    target.sht = s.sht;
  }

  public applyRemoteSnapshot(snap: NetStateSnapshot, events?: NetBroadcastEvents) {
    const prevG = this.G;
    if (this.P.length < 2) {
      this.P = this.createPlayers();
    }
    this.applyFighterSnap(this.P[0], snap.P[0]);
    this.applyFighterSnap(this.P[1], snap.P[1]);
    this.sel = snap.P[0].ch;
    this.op = snap.P[1].ch;

    if (snap.allyMah) {
      if (!this.allyMah) {
        this.allyMah = this.mkFighter(snap.allyMah.x, snap.allyMah.f, snap.allyMah.col, snap.allyMah.name, snap.allyMah.ch);
      }
      this.applyFighterSnap(this.allyMah, snap.allyMah);
    } else {
      this.allyMah = null;
    }

    this.F = snap.F;
    this.G = snap.G;
    this.ic = snap.ic;
    this.tm = snap.tm;
    this.round = snap.round;
    this.wins = [snap.wins[0], snap.wins[1]];
    this.msg = snap.msg;
    this.sub = snap.sub;
    this.shake = Math.max(this.shake, snap.shake);
    this.flash = Math.max(this.flash, snap.flash);
    this.impactFrame = Math.max(this.impactFrame, snap.impactFrame);
    this.hitstop = snap.hitstop;
    this.megumiSummonedInDom = snap.megumiSummonedInDom;
    this.pop = snap.pop ? { ...snap.pop } : null;

    this.dom = snap.dom
      ? {
          o: this.resolveFighter(snap.dom.oIdx),
          v: this.resolveFighter(snap.dom.vIdx),
          t: snap.dom.t,
        }
      : null;
    this.cl = snap.cl ? { t: snap.cl.t, h: [snap.cl.h[0], snap.cl.h[1]] } : null;
    this.mh = snap.mh
      ? {
          o: this.resolveFighter(snap.mh.oIdx),
          b: this.resolveFighter(snap.mh.bIdx),
          side: snap.mh.side,
          t: snap.mh.t,
          x: snap.mh.x,
        }
      : null;
    this.pr = snap.pr.map((p) => ({
      x: p.x,
      y: p.y,
      px: p.px,
      py: p.py,
      f: p.f,
      o: this.resolveFighter(p.oIdx),
      b: this.resolveFighter(p.bIdx),
      m: p.m,
      l: p.l,
      l0: p.l0,
      vx: p.vx,
      vy: p.vy,
      atkSeq: p.atkSeq,
      swappedHit: p.swappedHit,
    }));

    if (events) {
      if (events.sp.length) this.sp.push(...events.sp);
      if (events.ghosts.length) this.ghosts.push(...events.ghosts);
      if (events.portals.length) this.portals.push(...events.portals);
      if (events.shat) this.shat = events.shat;
      const cx = this.camCenterX();
      events.sfx.forEach((ev) => this.hooks.onSfx?.(ev.kind, ev.x, cx));
      events.voices.forEach((ev) => this.hooks.onVoice?.(ev));
    }

    if (this.G !== prevG) {
      this.hooks.onPhaseChange?.(this.G);
    }
  }

  public stepOnlineClientVisuals() {
    this.F++;
    this.shake *= 0.85;
    if (this.flash > 0) this.flash--;
    if (this.impactFrame > 0) this.impactFrame--;
    if (this.shat && ++this.shat.t > 60) this.shat = null;
    if (this.pop && --this.pop.l <= 0) this.pop = null;

    this.sp.forEach((s) => {
      if (s.dl && s.dl > 0) {
        s.dl--;
        return;
      }
      s.x += s.vx || 0;
      s.y += s.vy || 0;
      if (s.t === 'd') s.vy = (s.vy || 0) + 0.3;
      s.r += s.g;
      s.l--;
    });
    this.sp = this.sp.filter((s) => s.l > 0);

    this.ghosts.forEach((gh) => gh.l--);
    this.ghosts = this.ghosts.filter((gh) => gh.l > 0);

    this.portals.forEach((pt) => pt.l--);
    this.portals = this.portals.filter((pt) => pt.l > 0);

    this.P.forEach((p) => {
      p.vis = p.vis > p.hp ? p.vis + (p.hp - p.vis) * 0.08 : p.hp;
    });
    if (this.allyMah) {
      this.allyMah.vis = this.allyMah.vis > this.allyMah.hp ? this.allyMah.vis + (this.allyMah.hp - this.allyMah.vis) * 0.08 : this.allyMah.hp;
    }
  }

  public setSelectedChar(ch: CharId) {
    this.sel = ch;
    this.op = ((ch + 1) % CH.length) as CharId;
    if (this.G === 'menu') {
      this.P = this.createPlayers();
    }
  }

  public startMatch(
    m: GameMode,
    opts?: {
      randomChars?: boolean;
      chars?: [CharId, CharId];
      names?: [string, string];
    },
  ) {
    this.mode = m;
    this.customNames = opts?.names ?? null;

    if (opts?.chars) {
      this.sel = opts.chars[0];
      this.op = opts.chars[1];
      this.campaignOpps = [this.op];
      this.campaignPos = 0;
    } else if (m === '1v2') {
      const ids = CH.map((c) => c.id);
      if (opts?.randomChars) {
        this.sel = ids[Math.floor(Math.random() * ids.length)]!;
      }
      const others = ids.filter((i) => i !== this.sel);
      for (let i = others.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [others[i], others[j]] = [others[j]!, others[i]!];
      }
      this.op = others[0] ?? (((this.sel + 1) % CH.length) as CharId);
      this.op2 = others[1] ?? (((this.sel + 2) % CH.length) as CharId);
      this.campaignOpps = [this.op];
      this.campaignPos = 0;
    } else if (opts?.randomChars) {
      const ids = CH.map((c) => c.id);
      this.sel = ids[Math.floor(Math.random() * ids.length)]!;
      const others = ids.filter((i) => i !== this.sel);
      for (let i = others.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [others[i], others[j]] = [others[j]!, others[i]!];
      }
      this.campaignOpps = others;
      this.campaignPos = 0;
      this.op = this.campaignOpps[0] ?? (((this.sel + 1) % CH.length) as CharId);
    } else {
      this.campaignOpps = CH.map((c) => c.id).filter((i) => i !== this.sel);
      this.campaignPos = 0;
      this.op = this.campaignOpps[0] ?? (((this.sel + 1) % CH.length) as CharId);
    }

    this.wins = [0, 0];
    this.round = 1;
    this.newRound();
    if (m === '1v2') {
      this.pop = {
        t: `${CH[this.sel].n} ضد ${CH[this.op].n} و${CH[this.op2].n}`,
        col: '#ffc83d',
        l: 105,
        l0: 105,
      };
    } else if (opts?.randomChars || m === 'online') {
      this.pop = {
        t: `${CH[this.sel].n} × ${CH[this.op].n}`,
        col: '#ffc83d',
        l: 95,
        l0: 95,
      };
    }
  }

  public exitToMenu() {
    this.emitVoice({ kind: 'stopVoices' });
    this.G = 'menu';
    this.paused = false;
    this.customNames = null;
    this.dom = null;
    this.allyMah = null;
    this.megumiSummonedInDom = false;
    this.cl = null;
    this.mh = null;
    this.pr = [];
    this.sp = [];
    this.ghosts = [];
    this.portals = [];
    this.P = this.createPlayers();
    this.hooks.onPhaseChange?.('menu');
    this.hooks.onMenuUpdate?.({
      visible: true,
      title: 'حلبة الليل',
      subtitle: 'اختر مقاتلك أو ابدأ قتالاً عشوائياً، أو ادخل غرفة قتال لشخصين أونلاين.',
      btn1Label: 'ابدأ التحدي',
      btn2Label: 'لاعبان على الكيبورد',
    });
  }

  private mkFighter(x: number, f: 1 | -1, col: string, name: string, ch: CharId): Fighter {
    return {
      ch,
      x,
      y: GY,
      prevX: x,
      prevY: GY,
      vx: 0,
      vy: 0,
      f,
      hp: 100,
      vis: 100,
      m: 0,
      st: 'idle',
      t: 0,
      hit: 0,
      col,
      name,
      bleed: 0,
      ab: 0,
      cd: 30,
      cb: 0,
      cbT: 0,
      pcd: 0,
      pt: 0,
      bz: 0,
      bc: 0,
      dtp: 0,
      tpd: 0,
      lr: 0,
      ll: 0,
      aiz: 0,
      sh: 0,
      sht: 0,
      inv: 0,
      bdir: 0,
      bnx: 0,
      zx: 0,
      aj: 0,
      lu: 0,
      sx: 0,
      swcd: 0,
      kickcd: 0,
      fall: 0,
      hitFlash: 0,
      bufKey: null,
      bufT: 0,
      wasAir: false,
      bfUsed: false,
      bfcd: 0,
      healcd: 0,
      skycd: 0,
      mahAtkCd: 0,
      dogCd: 0,
      kittyHeartT: 0,
      todoStoneCd: 0,
      wingT: 0,
      atkSeq: 0,
      lastHitMove: null,
      lastHitAtkSeq: -1,
      wheelAngle: 0,
      inp: { l: 0, r: 0, u: 0, b: 0, p: 0, k: 0, s: 0, x: 0 },
    };
  }

  public createPlayers(): Fighter[] {
    if (this.mode === '1v2') {
      const bot2 = this.mkFighter(AW_HALF + 310, -1, CH[this.op2].fx, `${CH[this.op2].n} (2)`, this.op2);
      bot2.cd = 48;
      return [
        this.mkFighter(AW_HALF - 210, 1, CH[this.sel].fx, CH[this.sel].n, this.sel),
        this.mkFighter(AW_HALF + 145, -1, CH[this.op].fx, `${CH[this.op].n} (1)`, this.op),
        bot2,
      ];
    }
    const n0 = this.customNames?.[0] ? `${CH[this.sel].n} (${this.customNames[0]})` : CH[this.sel].n;
    const n1 = this.customNames?.[1] ? `${CH[this.op].n} (${this.customNames[1]})` : CH[this.op].n;
    return [
      this.mkFighter(AW_HALF - 180, 1, CH[this.sel].fx, n0, this.sel),
      this.mkFighter(AW_HALF + 180, -1, CH[this.op].fx, n1, this.op),
    ];
  }

  private newRound() {
    this.dom = null;
    this.allyMah = null;
    this.megumiSummonedInDom = false;
    this.cl = null;
    this.mh = null;
    this.pr = [];
    this.sp = [];
    this.ghosts = [];
    this.portals = [];
    this.shat = null;
    this.hitstop = 0;
    this.impactFrame = 0;
    this.P = this.createPlayers();
    this.tm = 99;
    this.G = 'intro';
    this.ic = 105;
    this.msg = '';
    this.sub = '';
    this.hooks.onPhaseChange?.('intro');
    this.emitVoice({ kind: 'stopVoices' });
    if (this.P.some((p) => p.ch === 2)) {
      this.emitVoice({ kind: 'toji' });
    }
  }

  private dealt(b: Fighter, d: number, a: Fighter) {
    if (b.st === 'purple') return;
    if (b.ch === 5) {
      const hpRatio = Math.max(0, Math.min(1, b.hp / 100));
      const dmgScale = 0.22 + 0.36 * hpRatio;
      d *= dmgScale;
      b.wheelAngle += 0.22;
    }
    b.hp = Math.max(0, b.hp - d * HPS);
    if (b.hp <= 0 && b.st !== 'ko') {
      b.st = 'ko';
      b.vx = a.f * 7.5;
      b.vy = -8.5;
      b.t = 999;
      this.hitstop = 6;
      this.impactFrame = 3;
      this.emitVoice({ kind: 'stopBlade' });
      this.emitSfx('ko', b.x);
    }
  }

  public hasFreeBlackFlash(p: Fighter): boolean {
    return p.ch === 3 && (Boolean(this.cl) || this.dom?.o === p);
  }

  private hitByDomain(o: Fighter, v: Fighter, dmg: number, domId: string): boolean {
    if (v.st === 'ko') return false;
    if (v.ch === 5) {
      if (v.st === 'block') {
        v.wheelAngle += Math.PI / 6;
        this.emitSfx('block', v.x);
        if (!this.pop || this.pop.l < 20) {
          this.pop = { t: 'صدّ ضربة المجال!', col: '#f2f6ff', l: 34, l0: 34 };
        }
        this.pushSp({ t: 'r', x: v.x, y: v.y - 76, r: 8, g: 7, l: 14, l0: 14, c: '#ffffff' });
        return false;
      }
      if (v.lastHitMove === domId && v.lastHitAtkSeq !== this.domSeq) {
        v.wheelAngle += Math.PI / 4;
        this.emitSfx('adapt', v.x);
        this.pop = { t: 'تكيّف مع المجال!', col: '#f3cc5c', l: 42, l0: 42 };
        this.pushSp(
          { t: 'r', x: v.x, y: v.y - 84, r: 10, g: 11, l: 16, l0: 16, c: '#f3cc5c' },
          { t: 'r', x: v.x, y: v.y - 84, r: 5, g: 8, l: 20, l0: 20, c: '#ffffff' },
        );
        return false;
      }
      v.lastHitMove = domId;
      v.lastHitAtkSeq = this.domSeq;
      v.wheelAngle += Math.PI / 4;
    }
    this.dealt(v, dmg, o);
    return true;
  }

  private hit(a: Fighter, b: Fighter, m: MoveSpec, customSeq?: number) {
    if (b.st === 'ko' || b.st === 'purple' || b.bz > 0 || b.inv > 0 || (this.dom && this.dom.o.ch !== 3 && this.dom.o.ch !== 6 && a.ch !== 5 && b.ch !== 5)) {
      return;
    }

    const blk = b.st === 'block' && (b.ch === 3 || b.ch === 5 || b.f === -a.f);
    let dmg = (m.dmg || 0) * (this.cl ? 1.7 : 1);
    let bf = false;
    const isYujiBlue = a.ch === 3 && a.st === 'k';
    const isMahoraga = a.ch === 5;

    if (blk) {
      if (b.ch === 3 || b.ch === 5) {
        dmg = 0;
        b.x = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, b.x + a.f * (m.kb || 6) * 0.35));
        if (b.ch === 5) b.wheelAngle += Math.PI / 6;
      } else {
        dmg *= m.pierce ? 0.58 : 0.18;
        b.x = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, b.x + a.f * (m.kb || 6)));
      }
      this.emitSfx('block', b.x);
    } else {
      if (b.ch === 5) {
        const moveId = `${a.ch}:${m.lab}`;
        const seq = customSeq ?? a.atkSeq;
        if (b.lastHitMove === moveId && b.lastHitAtkSeq !== seq) {
          b.wheelAngle += Math.PI / 4;
          this.emitSfx('adapt', b.x);
          this.pop = { t: 'تكيّف! بلا تأثير', col: '#f3cc5c', l: 42, l0: 42 };
          this.pushSp(
            { t: 'r', x: b.x, y: b.y - 84, r: 10, g: 11, l: 16, l0: 16, c: '#f3cc5c' },
            { t: 'r', x: b.x, y: b.y - 84, r: 5, g: 8, l: 20, l0: 20, c: '#ffffff' },
          );
          return;
        }
        b.lastHitMove = moveId;
        b.lastHitAtkSeq = seq;
        b.wheelAngle += Math.PI / 4;
      }

      if (b.ch === 2 && b.st === 'p') this.emitVoice({ kind: 'stopBlade' });
      a.cb = a.cbT > 0 ? a.cb + 1 : 1;
      a.cbT = 85;
      if (m === BF_MOVE || (a.ch === 3 && a.st === 'p')) {
        bf = true;
      } else if (a.cb % 3 === 0 && !isYujiBlue && !isMahoraga) {
        bf = true;
        dmg *= 2;
      }

      const hittingDomCaster = Boolean(this.dom && this.dom.o.ch !== 3 && this.dom.o.ch !== 6 && isMahoraga && b === this.dom.o);
      b.hitFlash = bf ? 12 : isYujiBlue ? 9 : 6;
      if (!hittingDomCaster) {
        b.st = 'hit';
        b.t = m.stn || 16;
        b.vx = m.pull ? -a.f * 11.5 : a.f * (m.kb || 6) * 0.85;
        if (b.y < GY) b.vy = -5.5;
      } else {
        b.x = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, b.x + a.f * (m.kb || 6) * 0.45));
      }
      if (m.bleed) b.bleed = 150;

      if (bf) {
        this.emitSfx('blackflash', b.x);
        this.hitstop = m === BF_MOVE ? 10 : 7;
        this.impactFrame = m === BF_MOVE ? 5 : 4;
        this.spawnLightningBurst(b.x, b.y - 72, '#ff2442', '#120308');
      } else if (isYujiBlue) {
        this.emitSfx(m.big ? 'hit_heavy' : 'punch', b.x);
        this.hitstop = m.big ? 5 : 2;
        this.spawnLightningBurst(b.x, b.y - 72, '#37a8ff', '#091e4a');
      } else if (m.kick || m.big || m.pt === 'purple' || m === MHM) {
        this.emitSfx('hit_heavy', b.x);
        this.hitstop = 4;
      } else {
        this.emitSfx('hit', b.x);
        this.hitstop = 2;
      }
    }

    this.dealt(b, dmg, a);
    if (!m.noMeter) {
      if (a.ch !== 2) a.m = Math.min(100, a.m + (blk ? 5 : 16));
      if (b.ch !== 2) b.m = Math.min(100, b.m + (blk && (b.ch === 3 || b.ch === 5) ? 4 : dmg * 0.8));
    } else {
      a.m = 0;
      if (b.ch !== 2) b.m = Math.min(100, b.m + dmg * 0.5);
    }

    this.burst(a, b, blk, bf);
    if (isYujiBlue && !blk) {
      this.pushSp(
        { t: 'r', x: b.x, y: b.y - 72, r: 8, g: 12, l: 16, l0: 16, c: '#37a8ff' },
        { t: 'r', x: b.x, y: b.y - 72, r: 4, g: 9, l: 18, l0: 18, c: '#d8f4ff' },
      );
    }
    if (isMahoraga && !blk) {
      this.pushSp(
        { t: 'r', x: b.x, y: b.y - 72, r: 9, g: 10, l: 14, l0: 14, c: '#ffffff' },
        { t: 'r', x: b.x, y: b.y - 72, r: 4, g: 7, l: 16, l0: 16, c: '#e6eeff' },
      );
    }
    if (m.pt === 'purple' && !blk) {
      this.clashBurst(b.x, b.y - 70);
    }
    if (m.bleed && !blk) {
      for (let i = 0; i < 28; i++) {
        this.pushSp({
          t: 'd',
          x: b.x,
          y: b.y - 60 - Math.random() * 50,
          vx: a.f * (2 + Math.random() * 8) + Math.random() * 4 - 2,
          vy: -Math.random() * 7,
          r: 2.5 + Math.random() * 4.5,
          g: 0,
          l: 28 + Math.random() * 20,
          l0: 48,
          c: '#b0101c',
        });
      }
    }

    this.shake = blk ? 3 : m === BF_MOVE ? 24 : bf ? 18 : isYujiBlue ? 12 : m.big || m.kick ? 12 : 8;
    if (bf) {
      this.flash = m === BF_MOVE ? 14 : 10;
      this.pop = { t: 'بلاك فلاش!', col: '#ff3a5a', l: 60, l0: 60 };
    }
  }

  private spawnLightningBurst(x: number, y: number, primary: string, secondary: string) {
    const R = Math.random;
    for (let i = 0; i < 9; i++) {
      const ang = (i / 9) * Math.PI * 2 + (R() - 0.5) * 0.4;
      const pts: [number, number][] = [[x, y]];
      let cx = x;
      let cy = y;
      for (let s = 1; s <= 4; s++) {
        const segLen = 22 + R() * 28;
        const jit = (R() - 0.5) * 0.95;
        cx += Math.cos(ang + jit) * segLen;
        cy += Math.sin(ang + jit) * segLen;
        pts.push([cx, cy]);
      }
      this.pushSp({
        t: 'bolt',
        x,
        y,
        r: 0,
        g: 0,
        w: 2.4 + R() * 2.2,
        l: 14,
        l0: 14,
        c: i % 3 === 0 ? secondary : primary,
        pts,
      });
    }
  }

  private slash(a: Fighter, b: Fighter, m: MoveSpec) {
    const reach = m.r || 240;
    const cx = Math.abs(b.x - a.x) < reach ? b.x : a.x + a.f * reach;
    const big = reach > 250;
    const n = big ? 34 : 26;
    const R = Math.random;
    const sx = big ? 300 : 115;

    this.pushSp({
      t: 'arc',
      x: a.x + a.f * 36,
      y: a.y - 82,
      vx: 0,
      vy: 0,
      r: big ? 110 : 68,
      g: 2.5,
      l: 10,
      l0: 10,
      c: a.ch === 5 ? '#f2f6ff' : a.ch === 2 ? '#7cffa0' : a.ch === 1 ? '#ff3a3a' : '#59c8ff',
      a0: a.f > 0 ? -1.1 : Math.PI - 1.1,
      a1: a.f > 0 ? 1.1 : Math.PI + 1.1,
    });

    for (let i = 0; i < n; i++) {
      const an = R() * Math.PI;
      const len = 50 + R() * (big ? 170 : 120);
      const mx = cx + (R() - 0.5) * sx * 2;
      const my = a.y - 85 + (R() - 0.5) * (big ? 260 : 150);
      const c = (Math.cos(an) * len) / 2;
      const s = (Math.sin(an) * len) / 2;
      const l = 8 + ((R() * 10) | 0);
      this.pushSp({
        t: 'sl',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        r: 0,
        g: 0,
        x1: mx - c,
        y1: my - s,
        x2: mx + c,
        y2: my + s,
        w: 0.9 + R() * 2.4,
        dl: (R() * 5) | 0,
        l,
        l0: l,
        c: a.ch === 5 ? (R() < 0.6 ? '#ffffff' : '#e4edff') : R() < 0.4 ? '#ffffff' : a.ch === 2 ? '#7cffa0' : R() < 0.5 ? '#ff3a3a' : '#ff7a7a',
      });
    }
  }

  private spawnAfterimage(a: Fighter, lean = 0) {
    this.pushGhost({
      x: a.x,
      y: a.y,
      f: a.f,
      ch: a.ch,
      color: CH[a.ch].fx,
      l: 16,
      l0: 16,
      lean,
    });
  }

  private updateFighter(a: Fighter, b: Fighter) {
    const i = a.inp;
    const M = AA[a.ch];

    if (a.hitFlash > 0) a.hitFlash--;

    const wasTojiSlash = a.ch === 2 && a.st === 'p';

    if (a.st === 'ko') {
      if (wasTojiSlash) this.emitVoice({ kind: 'stopBlade' });
      a.vy += 0.85;
      a.y = Math.min(GY, a.y + a.vy);
      if (a.y >= GY) a.vy = 0;
      a.x += a.vx;
      a.vx *= 0.92;
      return;
    }

    if (a.bleed > 0) {
      a.bleed--;
      this.dealt(a, 0.03, b);
    }
    if (a.ch !== 2) a.m = Math.min(100, a.m + 0.05);
    if (a.pcd > 0) a.pcd--;
    if (a.swcd > 0) a.swcd--;
    if (a.kickcd > 0) a.kickcd--;
    if (a.healcd > 0) a.healcd--;
    if (a.skycd > 0) a.skycd--;
    if (a.mahAtkCd > 0) a.mahAtkCd--;
    if (a.dogCd > 0) a.dogCd--;
    if (a.kittyHeartT > 0) a.kittyHeartT--;
    if (a.todoStoneCd > 0) a.todoStoneCd--;
    if (a.wingT > 0) {
      a.wingT--;
      if (this.F % 6 === 0) {
        this.pushSp({
          t: 'd',
          x: a.x + (Math.random() - 0.5) * 44,
          y: a.y - 84 + (Math.random() - 0.5) * 18,
          vx: (Math.random() - 0.5) * 1.4,
          vy: 0.6 + Math.random() * 1.2,
          r: 2.5 + Math.random() * 2,
          g: 0,
          l: 22,
          l0: 22,
          c: '#f2f6ff',
        });
      }
    }
    if (this.hasFreeBlackFlash(a)) a.bfcd = 0;
    else if (a.bfcd > 0) a.bfcd--;
    if (a.inv > 0) a.inv--;
    if (a.bufT > 0) {
      a.bufT--;
      if (a.bufT === 0) a.bufKey = null;
    }

    if (a.st === 'purple') {
      if (a.pt <= 4 && i.k && i.s) {
        a.st = 'c2';
        a.t = M.c2.d;
        a.hit = 0;
        a.pt = 0;
        a.atkSeq++;
        a.y = Math.min(GY, a.y);
      } else {
        this.purpleStep(a, b);
        return;
      }
    }
    if (a.st === 'bf') {
      this.blackFlashStep(a, b);
      return;
    }
    if (a.st === 'shadow') {
      a.sht++;
      a.vx = 0;
      a.vy = 0;
      a.f = b.x > a.x ? 1 : -1;
      if (a.sht >= 40) {
        a.st = 'idle';
        a.t = 0;
      }
      return;
    }

    if (a.bc > 0) a.bc--;
    if (a.bz > 0) {
      if (a.ch === 2 && a.bz >= 1 && ((i.p && i.k) || (i.k && i.s))) {
        const chord: 'c1' | 'c2' = i.p && i.k ? 'c1' : 'c2';
        a.bz = 0;
        a.bnx = 0;
        a.bc = 0;
        a.st = chord;
        a.t = M[chord].d;
        a.hit = 0;
        a.atkSeq++;
        a.vx = 0;
        this.pop = { t: M[chord].lab + '!', col: CH[a.ch].fx, l: 38, l0: 38 };
        return;
      }
      a.bz--;
      a.vx = 0;
      a.vy = 0;
      a.lr = i.r;
      a.ll = i.l;
      if (a.bz === 0 && a.ch === 2 && a.bnx) {
        this.tojiLand(a, b);
      } else if (a.bz === 0 && a.ch === 1) {
        const destX = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, a.zx + a.bdir * SUKUNA_PORTAL_DIST));
        a.x = destX;
        a.f = b.x >= a.x ? 1 : -1;
        a.bnx = 0;
        a.prevX = a.x;
        a.prevY = a.y;
        a.inv = 7;
        this.spawnAfterimage(a, a.bdir * 0.25);
        this.emitSfx('dash', a.x);
        for (let k = 0; k < 14; k++) {
          const an = (k / 14) * Math.PI * 2;
          this.pushSp({
            t: 'm',
            x: a.x + Math.cos(an) * 18,
            y: GY - 65 + Math.sin(an) * 32,
            vx: Math.cos(an) * 4.5,
            vy: Math.sin(an) * 3.5,
            r: 8 + Math.random() * 6,
            g: -0.3,
            l: 18,
            l0: 18,
            c: k % 2 ? '#ff2a4a' : '#120318',
          });
        }
      } else if (a.bz === 0 && a.ch === 6) {
        const destX = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, a.zx + a.bdir * MEGUMI_PORTAL_DIST));
        a.x = destX;
        a.f = b.x >= a.x ? 1 : -1;
        a.bnx = 0;
        a.prevX = a.x;
        a.prevY = a.y;
        a.inv = 7;
        this.spawnAfterimage(a, a.bdir * 0.28);
        this.emitSfx('dash', a.x);
        for (let k = 0; k < 14; k++) {
          this.pushSp({
            t: 'm',
            x: a.x + (Math.random() - 0.5) * 38,
            y: GY - 4,
            vx: (Math.random() - 0.5) * 4.5,
            vy: -2.2 - Math.random() * 4.2,
            r: 7 + Math.random() * 5,
            g: -0.25,
            l: 16,
            l0: 16,
            c: k % 3 === 0 ? '#38d2ff' : '#05060c',
          });
        }
      } else if (a.bz === 0 && a.ch === 4) {
        const destX = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, a.sx || a.x + a.bdir * KITTY_HEART_STEP_DIST));
        a.x = destX;
        a.f = b.x >= a.x ? 1 : -1;
        a.bnx = 0;
        a.sx = 0;
        a.prevX = a.x;
        a.prevY = a.y;
        a.inv = 7;
        this.spawnAfterimage(a, a.bdir * 0.25);
        this.emitSfx('dash', a.x);
        this.pushSp(
          { t: 'r', x: a.x, y: a.y - 70, r: 10, g: 10, l: 16, l0: 16, c: '#ff70b8' },
          { t: 'r', x: a.x, y: a.y - 70, r: 6, g: 7, l: 18, l0: 18, c: '#ffd8eb' },
        );
        for (let k = 0; k < 6; k++) {
          const yy = a.y - 26 - Math.random() * 88;
          this.pushSp({
            t: 'sl',
            x: 0,
            y: 0,
            vx: 0,
            vy: 0,
            r: 0,
            g: 0,
            x1: a.zx,
            y1: yy,
            x2: a.x,
            y2: yy,
            w: 1.5 + Math.random() * 2,
            dl: 0,
            l: 12,
            l0: 12,
            c: k % 2 === 0 ? '#ff70b8' : '#ffffff',
          });
        }
        for (let k = 0; k < 12; k++) {
          const an = (k / 12) * Math.PI * 2;
          this.pushSp({
            t: 'd',
            x: a.x + Math.cos(an) * 14,
            y: a.y - 68 + Math.sin(an) * 20,
            vx: Math.cos(an) * 3.5,
            vy: Math.sin(an) * 2.5 - 1,
            r: 3 + Math.random() * 2.5,
            g: 0,
            l: 22,
            l0: 22,
            c: k % 2 === 0 ? '#ff5ca8' : '#ffd8eb',
          });
        }
      } else if (a.bz === 0 && a.ch === 7) {
        const oldAx = a.x;
        const oldAy = a.y;
        a.x = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, b.x));
        a.y = b.y;
        b.x = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, oldAx));
        b.y = oldAy;
        a.f = b.x >= a.x ? 1 : -1;
        b.f = a.x >= b.x ? 1 : -1;
        a.bnx = 0;
        a.prevX = a.x;
        a.prevY = a.y;
        b.prevX = b.x;
        b.prevY = b.y;
        a.inv = 8;
        this.spawnAfterimage(a, -a.f * 0.25);
        this.spawnAfterimage(b, -b.f * 0.25);
        this.pushSp(
          { t: 'r', x: a.x, y: a.y - 70, r: 10, g: 11, l: 16, l0: 16, c: '#47f3ff' },
          { t: 'r', x: b.x, y: b.y - 70, r: 10, g: 11, l: 16, l0: 16, c: '#b45cff' },
        );
        for (let k = 0; k < 6; k++) {
          const yy = Math.min(a.y, b.y) - 30 - Math.random() * 84;
          this.pushSp({
            t: 'sl',
            x: 0,
            y: 0,
            vx: 0,
            vy: 0,
            r: 0,
            g: 0,
            x1: a.x,
            y1: yy,
            x2: b.x,
            y2: yy,
            w: 1.6 + Math.random() * 1.8,
            dl: 0,
            l: 12,
            l0: 12,
            c: k % 2 === 0 ? '#47f3ff' : '#ffffff',
          });
        }
        this.emitSfx('clap', a.x);
        this.pop = { t: 'بوغي ووغي!', col: '#47f3ff', l: 34, l0: 34 };
      } else if (a.bz === 0 && a.ch === 5) {
        if (a.bnx === 'back') {
          a.x = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, a.zx + a.bdir * 250));
        } else {
          a.x = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, b.x + a.bdir * 58));
        }
        a.f = b.x >= a.x ? 1 : -1;
        a.bnx = 0;
        a.prevX = a.x;
        a.prevY = a.y;
        a.inv = 7;
        this.emitSfx('dash', a.x);
        this.blinkFx(a);
        this.spawnAfterimage(a, -a.f * 0.18);
      } else if (a.bz === 0) {
        if (a.bnx === 'back') {
          a.x = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, a.zx + a.bdir * 230));
        } else {
          const bx = b.x + a.bdir * 68;
          if (bx >= ARENA_PAD && bx <= AW - ARENA_PAD) {
            a.x = bx;
          } else {
            a.x = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, b.x - a.bdir * 64));
          }
        }
        a.f = b.x >= a.x ? 1 : -1;
        a.bnx = 0;
        a.prevX = a.x;
        a.prevY = a.y;
        a.inv = 6;
        this.blinkFx(a);
        this.spawnAfterimage(a, -a.f * 0.15);
      }
      return;
    }

    if (a.t > 0) a.t--;
    const air = a.y < GY;
    const atk = a.st === 'p' || a.st === 'k' || a.st === 's' || a.st === 'c1' || a.st === 'c2';
    const busy = (atk || a.st === 'hit') && a.t > 0;
    const mahTojiSpeed = a.ch === 5 && b.ch === 2;
    const hasTojiAgility = a.ch === 2 || mahTojiSpeed;

    if (atk && a.t > 0 && !a.hit) {
      const elapsed = M[a.st as 'p' | 'k' | 's' | 'c1' | 'c2'].d - a.t;
      if (elapsed <= 4) {
        if ((a.st === 'p' && i.k) || (a.st === 'k' && i.p)) {
          a.st = 'c1';
          a.t = M.c1.d;
          a.hit = 0;
          a.swcd = 0;
          a.atkSeq++;
          this.pop = { t: M.c1.lab + '!', col: CH[a.ch].fx, l: 36, l0: 36 };
        } else if ((a.st === 'k' && i.s) || (a.st === 's' && i.k)) {
          a.st = 'c2';
          a.t = M.c2.d;
          a.hit = 0;
          a.atkSeq++;
          this.pop = { t: M.c2.lab + '!', col: CH[a.ch].fx, l: 36, l0: 36 };
        }
      }
    }

    if (busy) {
      const want: InputKey | null = i.s ? 's' : i.k ? 'k' : i.p ? 'p' : null;
      if (want) {
        a.bufKey = want;
        a.bufT = 8;
      }
    }

    const rE = Boolean(i.r && !a.lr);
    const lE = Boolean(i.l && !a.ll);
    const tapDir: 1 | -1 | 0 = rE ? 1 : lE ? -1 : 0;
    const wz = a.aiz;
    a.lr = i.r;
    a.ll = i.l;
    a.aiz = 0;
    if (a.dtp > 0) a.dtp--;

    const kittyHeartReady =
      a.ch === 4 &&
      a.bc <= 0 &&
      (a.kittyHeartT > 0 || this.pr.some((pr) => pr.o === a && pr.m.pt === 'heart' && pr.l > 0));
    const kittyCanCancel =
      kittyHeartReady && (!busy || ((a.st === 'p' || a.st === 'c1') && a.hit === 1));

    if (
      kittyCanCancel &&
      (wz !== 0 || (i.b && i.p) || (tapDir !== 0 && a.dtp > 0 && a.tpd === tapDir))
    ) {
      const forcedDir: 1 | -1 | undefined = wz !== 0 ? (wz > 0 ? 1 : -1) : tapDir !== 0 ? (tapDir as 1 | -1) : undefined;
      this.kittyHeartWarp(a, forcedDir);
      return;
    }

    if (
      a.ch === 7 &&
      !busy &&
      !air &&
      a.bc <= 0 &&
      b.st !== 'ko' &&
      b.st !== 'purple' &&
      (wz !== 0 || (i.b && i.s) || (tapDir !== 0 && a.dtp > 0 && a.tpd === tapDir))
    ) {
      a.dtp = 0;
      a.vx = 0;
      a.vy = 0;
      a.st = 'idle';
      a.t = 0;
      a.bz = 3;
      a.bc = TODO_SWAP_CD;
      a.inv = 10;
      b.inv = Math.max(b.inv, 4);
      this.pushSp({ t: 'r', x: a.x, y: a.y - 76, r: 8, g: 9, l: 12, l0: 12, c: '#47f3ff' });
      this.emitSfx('clap', a.x);
      return;
    }

    if ((a.ch === 0 || a.ch === 1 || a.ch === 6 || a.ch === 8 || mahTojiSpeed) && !busy && !air && a.bc <= 0 && (wz !== 0 || (tapDir !== 0 && a.dtp > 0 && a.tpd === tapDir))) {
      const dir: 1 | -1 = wz !== 0 ? (wz > 0 ? 1 : -1) : (tapDir as 1 | -1);
      a.bdir = dir;
      a.dtp = 0;
      a.zx = a.x;
      a.vx = 0;
      a.st = 'idle';
      a.t = 0;
      a.bc = a.ch === 6 ? MEGUMI_TP_CD : mahTojiSpeed ? 20 : TELEPORT_CD;

      if (a.ch === 0 || a.ch === 8) {
        this.spawnAfterimage(a, dir * 0.25);
        a.bz = a.ch === 8 ? 5 : 7;
        a.bnx = dir === a.f ? 'behind' : 'back';
        this.emitSfx('dash', a.x);
        this.blinkFx(a);
      } else if (a.ch === 6) {
        const destX = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, a.x + dir * MEGUMI_PORTAL_DIST));
        this.spawnAfterimage(a, dir * 0.25);
        a.bz = 4;
        a.inv = 8;
        a.bnx = dir === a.f ? 'behind' : 'back';
        this.pushPortal(
          { x: a.x, y: GY + 4, l: 20, l0: 20, col: '#38d2ff', dir, ground: true },
          { x: destX, y: GY + 4, l: 24, l0: 24, col: '#38d2ff', dir, ground: true },
        );
        for (let t = 1; t <= 4; t++) {
          this.pushSp({
            t: 'm',
            x: a.x + (destX - a.x) * (t / 5),
            y: GY + 2,
            vx: dir * 2.5,
            vy: -0.6,
            r: 10,
            g: -0.35,
            l: 14,
            l0: 14,
            c: t % 2 === 0 ? '#38d2ff' : '#05060c',
          });
        }
        this.emitSfx('shadow', a.x);
      } else if (a.ch === 5) {
        this.spawnAfterimage(a, dir * 0.25);
        a.bz = 4;
        a.bnx = dir === a.f ? 'behind' : 'back';
        this.emitSfx('dash', a.x);
        this.blinkFx(a);
      } else {
        const destX = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, a.x + dir * SUKUNA_PORTAL_DIST));
        this.spawnAfterimage(a, dir * 0.25);
        a.bz = 9;
        a.inv = 11;
        a.bnx = dir === a.f ? 'behind' : 'back';
        this.pushPortal(
          { x: a.x, y: GY - 68, l: 24, l0: 24, col: '#ff2a4a', dir },
          { x: destX, y: GY - 68, l: 28, l0: 28, col: '#ff2a4a', dir },
        );
        this.emitSfx('shadow', a.x);
      }
      return;
    }
    if (tapDir !== 0) {
      a.dtp = 16;
      a.tpd = tapDir;
    }

    if (!busy) {
      if (wasTojiSlash) this.emitVoice({ kind: 'stopBlade' });
      if (!air || (a.ch === 5 && a.wingT > 0)) a.f = b.x > a.x ? 1 : -1;
      a.st = air ? 'jump' : 'idle';

      if (a.ch === 1 && !a.sh && !air && i.b && i.s && b.st !== 'ko' && b.st !== 'purple' && !this.dom && !this.cl) {
        this.shadowStart(a, b);
        return;
      }

      if (this.dom && this.dom.o === a && a.ch === 6 && !this.megumiSummonedInDom && this.dom.t >= 10 && (i.x || (i.b && i.s))) {
        this.summonAllyMahoraga(a, b);
        return;
      }

      if (i.x && a.ch !== 2 && a.ch !== 5 && !a.isAlly && (!this.dom || this.dom.o.ch === 3 || this.dom.o.ch === 6) && !this.cl && b.st !== 'purple') {
        if (a.m >= 100 && !this.dom) {
          this.dom = { o: a, v: b, t: 0 };
          this.domSeq++;
          b.bz = 0;
          a.m = 0;
          a.vx = 0;
          if (a.ch === 3) {
            a.bfcd = 0;
            a.st = 'idle';
            a.t = 0;
            this.emitSfx('domain', a.x);
            this.pop = { t: 'حلبة بجانب المستشفى!', col: '#ff9a3c', l: 80, l0: 80 };
          } else if (a.ch === 6) {
            a.st = 'idle';
            a.t = 0;
            this.megumiSummonedInDom = false;
            this.emitSfx('domain', a.x);
            this.pop = { t: 'حديقة الظلال الخيالية!', col: '#38d2ff', l: 80, l0: 80 };
          } else if (a.ch === 4) {
            a.st = 'x';
            this.pop = { t: 'منطقة القلوب الوردية!', col: '#ff70b8', l: 80, l0: 80 };
            return;
          } else if (a.ch === 7) {
            a.st = 'x';
            this.pop = { t: 'تصفيق الفوضى!', col: '#47f3ff', l: 80, l0: 80 };
            return;
          } else if (a.ch === 8) {
            a.st = 'x';
            this.pop = { t: 'قنبلة الروح الخارقة!', col: '#ffd83b', l: 80, l0: 80 };
            return;
          } else {
            a.st = 'x';
            this.pop = { t: a.ch ? 'الضريح الشرير' : 'الفراغ اللامحدود', col: CH[a.ch].fx, l: 80, l0: 80 };
            return;
          }
        }
        if ((a.ch === 0 || a.ch === 1) && a.m >= BF_MIN && !a.bfUsed && !this.dom) {
          a.m = 0;
          a.bfUsed = true;
          a.st = 'bf';
          a.t = BF_MOVE.d;
          a.hit = 0;
          a.atkSeq++;
          a.inv = 18;
          a.f = b.x >= a.x ? 1 : -1;
          a.vx = 0;
          a.vy = 0;
          this.emitSfx('dash', a.x);
          this.pop = { t: 'اندفاع بلاك فلاش!', col: '#ff3a5a', l: 38, l0: 38 };
          return;
        }
      }

      let key: 'p' | 'k' | 's' | 'c1' | 'c2' | null =
        i.p && i.k
          ? 'c1'
          : i.k && i.s
            ? 'c2'
            : i.s
              ? 's'
              : i.k
                ? 'k'
                : i.p
                  ? 'p'
                  : a.bufKey === 'p' || a.bufKey === 'k' || a.bufKey === 's'
                    ? a.bufKey
                    : null;
      a.bufKey = null;
      a.bufT = 0;

      if (a.ch === 2 && key === 'p' && a.swcd > 0) key = null;
      if (a.ch === 2 && key === 'k' && a.kickcd > 0) key = null;
      if (a.ch === 3 && key === 'p' && a.bfcd > 0 && !this.hasFreeBlackFlash(a)) {
        key = null;
      }
      if (a.ch === 4 && key === 's' && (a.healcd > 0 || a.hp >= 100)) {
        key = null;
      }
      if (a.ch === 5 && (key === 'p' || key === 'k' || key === 'c1' || key === 'c2') && a.mahAtkCd > 0) {
        key = null;
      }
      if (a.ch === 5 && key === 'k' && a.skycd > 0) {
        key = null;
      }
      if (a.ch === 6 && key === 'p' && a.dogCd > 0) {
        key = null;
      }
      if (a.ch === 7 && key === 's') {
        const activeStone = this.pr.find((pr) => pr.o === a && pr.m.pt === 'todo_stone' && pr.l > 0);
        if (activeStone) {
          this.todoSwapStone(a, b, activeStone);
          return;
        }
        if (a.todoStoneCd > 0) key = null;
      }

      if (a.ch === 2 && (key === 'k' || key === 's')) {
        if (a.bc > 0) key = null;
        else {
          this.tojiBlink(a, key, i);
          return;
        }
      }

      if (key === 's' && a.ch === 0) {
        if (air || a.pcd > 0) key = i.k ? 'k' : i.p ? 'p' : null;
        else {
          a.st = 'purple';
          a.pt = 0;
          a.vx = 0;
          a.vy = 0;
          a.t = 0;
          a.atkSeq++;
          return;
        }
      }

      if (key) {
        a.st = key;
        a.t = M[key].d;
        a.hit = 0;
        a.atkSeq++;
        a.vx *= 0.3;
        if (a.ch === 2 && key === 'p') a.swcd = 180;
        if (a.ch === 3 && key === 'p' && !this.hasFreeBlackFlash(a)) {
          a.bfcd = YUJI_BF_CD;
        }
        if (a.ch === 3 && key === 'k') {
          a.zx = a.x;
        }
        if (a.ch === 5 && (key === 'p' || key === 'k' || key === 'c1' || key === 'c2')) {
          a.mahAtkCd = MAHORAGA_ATK_CD;
        }
        if (a.ch === 5 && key === 'k') {
          a.skycd = MAHORAGA_SKY_CD;
          a.zx = 0;
        }
        if (a.ch === 6 && key === 'p') {
          a.dogCd = MEGUMI_DOG_CD;
        }
        if (a.ch === 7 && key === 's') {
          a.todoStoneCd = TODO_STONE_CD;
        }
        if (a.ch === 8 && key === 'c2') {
          a.inv = 14;
        }
        if (key === 'c1' || key === 'c2') {
          this.pop = { t: M[key].lab + '!', col: CH[a.ch].fx, l: 36, l0: 36 };
        }
      } else if (a.ch === 5 && a.wingT > 0) {
        const flySpeed = 24.0;
        a.vx = (i.r - i.l) * (this.cl ? flySpeed * 1.3 : flySpeed);
        if (i.b) {
          a.st = 'block';
          a.vx = 0;
          a.vy = air ? 7.5 : 0;
        } else {
          if (i.u) a.vy = -12.5;
          else a.vy *= 0.72;
          if (!air && a.vx) a.st = 'walk';
          else if (air) a.st = 'jump';
        }
      } else if ((!air || (a.ch === 5 && Boolean(this.dom))) && i.b) {
        a.st = 'block';
        a.vx = 0;
      } else {
        const sv = a.ch === 3 || a.ch === 5 ? 24.0 : a.ch === 2 ? 8.2 : 4.8;
        a.vx = (i.r - i.l) * (this.cl ? sv * 1.3 : sv);
        if (!air && a.vx) {
          a.st = 'walk';
          if ((a.ch === 3 || a.ch === 5) && this.F % 3 === 0) {
            this.spawnAfterimage(a, Math.sign(a.vx * a.f) * 0.25);
          }
        }
        if (i.u && !air) {
          a.vy = hasTojiAgility ? -19 : -15.5;
          a.st = 'jump';
          a.aj = 0;
          this.emitSfx('jump', a.x);
          this.pushSp({ t: 'r', x: a.x, y: GY, r: 8, g: 5, l: 12, l0: 12, c: '#ffffff' });
        } else if (hasTojiAgility && air && i.u && !a.lu && a.aj < 2) {
          a.aj++;
          a.vy = -13;
          a.st = 'jump';
          this.emitSfx('double_jump', a.x);
          this.pushSp({ t: 'r', x: a.x, y: a.y, r: 6, g: 7, l: 14, l0: 14, c: a.ch === 5 ? '#f2f6ff' : '#9bffb0' });
        }
      }
    } else {
      const curMove = a.st === 'p' || a.st === 'k' || a.st === 's' || a.st === 'c1' || a.st === 'c2' ? M[a.st] : null;
      if (curMove?.dash && !a.hit) {
        a.vx = a.f * curMove.dash;
        if (a.t % 3 === 0) this.spawnAfterimage(a, 0.2);
      } else {
        a.vx *= 0.84;
      }
    }

    a.lu = i.u;

    if (a.ch === 2 && a.st === 'p' && a.t > 0) {
      this.tojiSword(a, b);
      return;
    }
    if (wasTojiSlash && a.st !== 'p') {
      this.emitVoice({ kind: 'stopBlade' });
    }

    if (a.ch === 3 && a.st === 'k' && a.t > 0) {
      this.yujiBlueDoubleStrike(a, b);
    } else if (a.ch === 5 && a.st === 'k' && a.t > 0) {
      this.mahoragaSkyGrab(a, b);
    } else if (
      (a.st === 'p' || a.st === 'k' || a.st === 's' || a.st === 'c1' || a.st === 'c2') &&
      !a.hit &&
      a.t === M[a.st].d - M[a.st].s
    ) {
      a.hit = 1;
      const m = M[a.st];
      if (a.ch === 5 && a.st === 's') {
        a.wingT = MAHORAGA_WING_DURATION;
        a.vy = -10.5;
        this.emitSfx('wings', a.x);
        this.pop = { t: 'أجنحة السماء (4ث)!', col: '#f2f6ff', l: 44, l0: 44 };
        this.pushSp(
          { t: 'r', x: a.x, y: a.y - 84, r: 10, g: 12, l: 18, l0: 18, c: '#ffffff' },
          { t: 'r', x: a.x, y: a.y - 84, r: 6, g: 9, l: 22, l0: 22, c: '#e4edff' },
        );
      } else if (a.ch === 4 && a.st === 's') {
        a.hp = Math.min(100, a.hp + KITTY_HEAL_AMOUNT);
        a.healcd = KITTY_HEAL_CD;
        this.emitSfx('heal', a.x);
        this.pop = { t: `تعافي +${KITTY_HEAL_AMOUNT}`, col: '#ff70b8', l: 42, l0: 42 };
        this.pushSp(
          { t: 'r', x: a.x, y: a.y - 72, r: 8, g: 8, l: 18, l0: 18, c: '#ff70b8' },
          { t: 'r', x: a.x, y: a.y - 72, r: 5, g: 6, l: 22, l0: 22, c: '#ffe8f5' },
        );
        for (let hi = 0; hi < 14; hi++) {
          const an = (hi / 14) * Math.PI * 2;
          this.pushSp({
            t: 'd',
            x: a.x + Math.cos(an) * 20,
            y: a.y - 72 + Math.sin(an) * 28,
            vx: Math.cos(an) * 2.5,
            vy: -1.8 - Math.random() * 2.5,
            r: 3 + Math.random() * 3,
            g: 0,
            l: 28,
            l0: 28,
            c: hi % 2 === 0 ? '#ff70b8' : '#ffd8eb',
          });
        }
      } else if (m.ty === 'proj') {
        const sfxName: CombatSfxKind =
          m.pt === 'red'
            ? 'proj_red'
            : m.pt === 'blue'
              ? 'proj_blue'
              : m.pt === 'fuga'
                ? 'proj_fuga'
                : m.pt === 'blood'
                  ? 'proj_blood'
                  : m.pt === 'heart'
                    ? 'proj_heart'
                    : m.pt === 'love_beam'
                      ? 'love_beam'
                      : m.pt === 'dog'
                        ? 'dog_howl'
                        : m.pt === 'hawk'
                          ? 'hawk_cry'
                          : m.pt === 'shadow_spear'
                            ? 'shadow_spear'
                            : m.pt === 'todo_stone'
                              ? 'clap'
                              : m.pt === 'ki'
                                ? 'ki_blast'
                                : m.pt === 'kamehameha'
                                  ? 'kamehameha'
                                  : 'projectile';
        this.emitSfx(sfxName, a.x);
        const x0 = a.x + a.f * 40;
        const y0 = m.pt === 'dog' ? GY - 34 : m.pt === 'hawk' ? a.y - 108 : a.y - 72;
        const dx = a.f * Math.max(30, (b.x - x0) * a.f);
        const dy = b.y - 70 - y0;
        const L = Math.hypot(dx, dy) || 1;
        const am = m.aim || m.home;
        const spd = m.spd || 10;

        if (m.pt === 'dog') {
          [0, 1].forEach((idx) => {
            this.pushSp({
              t: 'm',
              x: x0 + a.f * idx * 14,
              y: GY - 12,
              vx: a.f * 2,
              vy: -1.5,
              r: 12,
              g: -0.3,
              l: 14,
              l0: 14,
              c: idx === 1 && a.st === 'c1' ? '#080b14' : '#38d2ff',
            });
            this.pr.push({
              x: x0 - a.f * idx * 24,
              y: GY - 32 - idx * 8,
              px: x0 - a.f * idx * 24,
              py: GY - 32 - idx * 8,
              f: a.f,
              o: a,
              b,
              m,
              l: 125,
              l0: 125,
              vx: a.f * (spd + idx * 1.4),
              vy: 0,
              atkSeq: a.atkSeq,
            });
          });
        } else if (m.pt === 'shadow_spear') {
          [-1.5, 0, 1.5].forEach((vyOff, idx) => {
            this.pr.push({
              x: x0 + a.f * idx * 12,
              y: y0 + vyOff * 7,
              px: x0,
              py: y0 + vyOff * 7,
              f: a.f,
              o: a,
              b,
              m,
              l: 95,
              l0: 95,
              vx: a.f * spd,
              vy: vyOff,
              atkSeq: a.atkSeq,
            });
          });
        } else if (a.ch === 4 && (a.st === 'p' || a.st === 'c1')) {
          a.kittyHeartT = 95;
          const offsets = a.st === 'c1' ? [-3.4, -1.7, 0, 1.7, 3.4] : [-2.0, 0, 2.0];
          offsets.forEach((vyOff, idx) => {
            this.pr.push({
              x: x0 + a.f * (idx % 2) * 8,
              y: y0 + vyOff * 6,
              px: x0,
              py: y0 + vyOff * 6,
              f: a.f,
              o: a,
              b,
              m,
              l: 110,
              l0: 110,
              vx: a.f * spd,
              vy: vyOff,
              atkSeq: a.atkSeq,
            });
          });
        } else if (m.pt === 'todo_stone') {
          this.pushSp({ t: 'r', x: x0, y: y0, r: 7, g: 8, l: 12, l0: 12, c: '#47f3ff' });
          this.pr.push({
            x: x0,
            y: y0,
            px: x0,
            py: y0,
            f: a.f,
            o: a,
            b,
            m,
            l: TODO_STONE_LIFE,
            l0: TODO_STONE_LIFE,
            vx: a.f * spd,
            vy: 0,
            atkSeq: a.atkSeq,
            swappedHit: false,
          });
        } else if (m.pt === 'ki') {
          [-2.2, 0, 2.2].forEach((vyOff, idx) => {
            this.pr.push({
              x: x0 + a.f * idx * 10,
              y: y0 + vyOff * 6,
              px: x0,
              py: y0 + vyOff * 6,
              f: a.f,
              o: a,
              b,
              m,
              l: 95,
              l0: 95,
              vx: a.f * spd,
              vy: vyOff,
              atkSeq: a.atkSeq,
            });
          });
        } else if (m.pt === 'love_beam' || m.pt === 'kamehameha') {
          const beamCol = m.pt === 'kamehameha' ? '#3de0ff' : '#ff70b8';
          this.pushSp(
            { t: 'r', x: x0, y: y0, r: 8, g: 11, l: 16, l0: 16, c: beamCol },
            { t: 'r', x: x0, y: y0, r: 4, g: 8, l: 18, l0: 18, c: '#ffffff' },
          );
          this.shake = Math.max(this.shake, 7);
          this.pr.push({
            x: x0,
            y: y0,
            px: x0,
            py: y0,
            f: a.f,
            o: a,
            b,
            m,
            l: 48,
            l0: 48,
            vx: a.f * spd,
            vy: 0,
            atkSeq: a.atkSeq,
          });
        } else {
          this.pr.push({
            x: x0,
            y: y0,
            px: x0,
            py: y0,
            f: a.f,
            o: a,
            b,
            m,
            l: 120,
            l0: 120,
            vx: am ? (dx / L) * spd : a.f * spd,
            vy: am ? (dy / L) * spd : 0,
            atkSeq: a.atkSeq,
          });
        }
      } else {
        if (m.kick) this.kickFx(a, b);
        else this.slash(a, b, m);

        if (m.kick || a.st === 'c1' || a.st === 'c2') this.emitSfx('heavy', a.x);
        else if (a.ch === 1 && a.st === 'p') this.emitSfx('cleave', a.x);
        else if (a.ch !== 2) this.emitSfx('punch', a.x);

        const reach = m.r || 100;
        const aoe = a.st === 'c1' && a.ch === 1 ? true : a.st === 'c2' && (a.ch === 0 || a.ch === 3 || a.ch === 5) ? true : false;
        const targets = this.getEnemies(a);
        for (const t of targets) {
          const tdx = (t.x - a.x) * a.f;
          if ((aoe ? Math.abs(tdx) < reach : tdx > -10 && tdx < reach) && Math.abs(a.y - t.y) < 88) {
            this.hit(a, t, m);
          }
        }
      }
    }

    a.wasAir = a.y < GY;
    const mahSkyCarry = a.ch === 5 && a.st === 'k' && a.hit === 1 && AA[5].k.d - a.t < 27;
    if (a.ch === 5 && a.wingT > 0) {
      a.y += a.vy;
    } else if (!mahSkyCarry) {
      a.vy += 0.85;
      a.y += a.vy;
    }
    if (a.y >= GY) {
      if (a.wasAir && a.vy > 7) {
        this.emitSfx('land', a.x);
        for (let k = -1; k <= 1; k += 2) {
          this.pushSp({ t: 'm', x: a.x + k * 14, y: GY, vx: k * 2.5, vy: -0.6, r: 8, g: 0.4, l: 12, l0: 12, c: '#dce6f5' });
        }
      }
      a.y = GY;
      a.vy = 0;
      a.aj = 0;
    }
    if ((a.ch === 2 || a.ch === 5) && a.y < 120) {
      a.y = 120;
      if (a.vy < 0) a.vy = 0;
    }
    a.x = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, a.x + a.vx));
  }

  private yujiBlueDoubleStrike(a: Fighter, b: Fighter) {
    const M = AA[3].k;
    const e = M.d - a.t;
    const dx = (b.x - a.x) * a.f;
    if (e < 16) {
      if (e <= 12 && Math.abs(b.x - a.x) > 58) {
        a.vx = a.f * 20;
      } else {
        a.vx *= 0.45;
      }
      if (e === 5 && a.hit < 1) {
        a.hit = 1;
        this.spawnLightningBurst(a.x + a.f * 45, a.y - 78, '#37a8ff', '#091e4a');
        this.emitSfx('punch', a.x);
        for (const t of this.getEnemies(a)) {
          const tdx = (t.x - a.x) * a.f;
          if (tdx > -18 && tdx < M.r! && Math.abs(a.y - t.y) < 82) {
            this.hit(a, t, { ...M, dmg: 11, kb: 4, stn: 18 });
          }
        }
      } else if (e === 12 && a.hit < 2) {
        a.hit = 2;
        this.spawnLightningBurst(a.x + a.f * 50, a.y - 80, '#00e5ff', '#091e4a');
        this.emitSfx('heavy', a.x);
        for (const t of this.getEnemies(a)) {
          const tdx = (t.x - a.x) * a.f;
          if (tdx > -18 && tdx < M.r! && Math.abs(a.y - t.y) < 85) {
            this.hit(a, t, { ...M, dmg: 12, kb: 18, big: 1, stn: 24 });
          }
        }
      }
    } else {
      a.hit = 3;
      a.vx = 0;
      const dist = a.zx - a.x;
      if (a.t <= 1 || Math.abs(dist) < 12) {
        a.x = a.zx;
      } else {
        a.x = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, a.x + dist * 0.46));
      }
      if (e % 2 === 0) {
        this.spawnAfterimage(a, -a.f * 0.25);
        this.pushSp({
          t: 'm',
          x: a.x,
          y: a.y - 72,
          vx: 0,
          vy: 0,
          r: 12,
          g: -0.5,
          l: 10,
          l0: 10,
          c: '#37a8ff',
        });
      }
    }
  }

  private mahoragaSkyGrab(a: Fighter, b: Fighter) {
    const M = AA[5].k;
    const e = M.d - a.t;
    if (e <= 12 && !a.hit) {
      a.vx = a.f * 18;
      if (
        Math.abs(b.x - a.x) <= 135 &&
        Math.abs(b.y - a.y) < 105 &&
        b.st !== 'ko' &&
        b.st !== 'purple' &&
        b.bz <= 0 &&
        b.inv <= 0
      ) {
        if (b.st === 'block' && (b.ch === 3 || b.ch === 5 || b.f === -a.f)) {
          a.hit = 2;
          a.t = Math.min(a.t, 8);
          this.emitSfx('block', b.x);
          this.pushSp({ t: 'r', x: b.x, y: b.y - 72, r: 8, g: 6, l: 12, l0: 12, c: '#64d2ff' });
          return;
        }
        a.hit = 1;
        a.vx = 0;
        this.emitSfx('punch', b.x);
        this.pushSp({ t: 'r', x: b.x, y: b.y - 72, r: 8, g: 10, l: 14, l0: 14, c: '#ffffff' });
      }
      return;
    }

    if (a.hit === 1) {
      if (e < 26) {
        a.y += (GY - 210 - a.y) * 0.28;
        a.vy = 0;
        a.vx = 0;
        b.x = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, a.x + a.f * 44));
        b.y = a.y - 16;
        b.vx = 0;
        b.vy = 0;
        if (b.st !== 'ko') {
          b.st = 'hit';
          b.t = 24;
        }
        if (e % 4 === 0) {
          this.pushSp({ t: 'r', x: a.x, y: a.y - 60, r: 8, g: 9, l: 14, l0: 14, c: '#f2f6ff' });
        }
      } else if (e === 26) {
        this.hit(a, b, M);
        b.vx = a.f * 56;
        b.vy = -5;
        this.emitSfx('hit_heavy', b.x);
        this.pop = { t: 'إسقاط السماء 7 خطوات!', col: '#f2f6ff', l: 44, l0: 44 };
        this.pushSp(
          { t: 'r', x: b.x, y: b.y - 72, r: 12, g: 16, l: 18, l0: 18, c: '#ffffff' },
          { t: 'r', x: b.x, y: b.y - 72, r: 6, g: 11, l: 22, l0: 22, c: '#e4edff' },
        );
      }
    }
  }

  private blackFlashStep(a: Fighter, b: Fighter) {
    a.t--;
    const e = BF_MOVE.d - a.t;
    if (!a.hit) {
      a.f = b.x >= a.x ? 1 : -1;
      const tx = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, b.x - a.f * 54));
      const dist = tx - a.x;
      const stepSpd = 38;
      a.x = Math.abs(dist) <= stepSpd ? tx : a.x + Math.sign(dist) * stepSpd;
      a.y += (Math.min(GY, b.y) - a.y) * 0.45;
      if (e % 2 === 0) {
        this.spawnAfterimage(a, 0.35);
        this.pushSp({
          t: 'm',
          x: a.x - a.f * 16,
          y: a.y - 72 + (Math.random() - 0.5) * 32,
          vx: -a.f * 3,
          vy: (Math.random() - 0.5) * 2,
          r: 10,
          g: -0.4,
          l: 10,
          l0: 10,
          c: e % 4 === 0 ? '#120308' : '#ff2442',
        });
      }
      if ((Math.abs(b.x - a.x) <= 78 && Math.abs(b.y - a.y) < 88) || e >= 15) {
        a.hit = 1;
        a.vx = 0;
        this.spawnLightningBurst(b.x, b.y - 72, '#ff2442', '#120308');
        let anyHit = false;
        for (const t of this.getEnemies(a)) {
          if (Math.abs(t.x - a.x) <= 105 && Math.abs(t.y - a.y) < 95) {
            this.hit(a, t, BF_MOVE);
            anyHit = true;
          }
        }
        if (!anyHit) {
          this.emitSfx('blackflash', a.x);
          this.shake = Math.max(this.shake, 10);
        }
      }
    } else {
      a.vx *= 0.78;
      a.y = Math.min(GY, a.y + 5);
    }
    if (a.t <= 0) {
      a.y = Math.min(GY, a.y);
      a.st = a.y < GY ? 'jump' : 'idle';
      a.t = 0;
      a.vx = 0;
    }
  }

  private tojiBlink(a: Fighter, k: 'k' | 's', i: Partial<Record<InputKey, number>>) {
    this.emitVoice({ kind: 'stopBlade' });
    this.spawnAfterimage(a, 0.2);
    if (k === 'k') a.kickcd = 90;
    a.bz = k === 's' ? 3 : 4;
    a.bnx = k === 'k' ? 'kick' : (a.f > 0 ? i.l : i.r) ? 'back' : 'behind';
    a.bdir = a.f;
    a.zx = a.x;
    a.bc = k === 'k' ? 24 : 16;
    a.vx = 0;
    a.st = 'idle';
    a.t = 0;
    this.emitSfx('dash', a.x);
    this.blinkFx(a);
  }

  private tojiLand(a: Fighter, b: Fighter) {
    const k = a.bnx;
    const cp = (x: number) => Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, x));
    a.bnx = 0;
    if (k === 'back') a.x = cp(a.x - a.bdir * 270);
    else {
      a.x = cp(b.x + a.bdir * 56);
      a.f = -a.bdir as 1 | -1;
    }
    a.prevX = a.x;
    a.prevY = a.y;
    a.inv = 8;
    this.blinkFx(a);
    this.spawnAfterimage(a, -0.15);
    if (k === 'kick') {
      a.st = 'k';
      a.t = AA[2].k.d;
      a.hit = 0;
    } else {
      a.st = 'idle';
      a.t = 0;
    }
  }

  private dashFx(a: Fighter, x0: number, x1: number) {
    const R = Math.random;
    this.spawnAfterimage(a, 0.25);
    for (let i = 0; i < 6; i++) {
      const yy = a.y - 20 - R() * 110;
      this.pushSp({
        t: 'sl',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        r: 0,
        g: 0,
        x1: x0,
        y1: yy,
        x2: x1,
        y2: yy,
        w: 1 + R() * 2.5,
        dl: 0,
        l: 9,
        l0: 9,
        c: R() < 0.5 ? '#ffffff' : '#7cffa0',
      });
    }
    this.pushSp({ t: 'm', x: x0, y: a.y - 70, vx: 0, vy: 0, r: 26, g: -1.5, l: 10, l0: 10, c: '#7cffa0' });
  }

  private kickFx(a: Fighter, b: Fighter) {
    const R = Math.random;
    const x = b.x;
    const y = b.y - 70;
    this.pushSp(
      { t: 'r', x, y, r: 8, g: 13, l: 16, l0: 16, c: '#ffffff' },
      { t: 'r', x, y, r: 5, g: 9, l: 20, l0: 20, c: '#7cffa0' },
    );
    for (let i = 0; i < 12; i++) {
      this.pushSp({
        t: 'sl',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        r: 0,
        g: 0,
        x1: x,
        y1: y + (R() - 0.5) * 60,
        x2: x + a.f * (80 + R() * 160),
        y2: y + (R() - 0.5) * 60,
        w: 1 + R() * 2,
        dl: 0,
        l: 10,
        l0: 10,
        c: '#ffffff',
      });
    }
  }

  private tojiSword(a: Fighter, b: Fighter) {
    const M = AA[2].p;
    const e = M.d - a.t;
    a.vx = 0;
    if (e < 4) {
      a.vy = 0;
      return;
    }
    if (!a.hit) {
      a.inv = 3;
      a.vy = 0;
      const x0 = a.x;
      const tx = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, b.x - a.f * 58));
      a.x = Math.abs(tx - a.x) <= 130 ? tx : a.x + Math.sign(tx - a.x) * 130;
      a.y += (Math.min(GY, b.y) - a.y) * 0.5;
      this.dashFx(a, x0, a.x);
      if (Math.abs(tx - a.x) < 1 || e > 12) {
        if (Math.abs(b.x - a.x) <= 72) {
          a.hit = 1;
          a.sx = e;
          this.emitSfx('blade', a.x);
          this.slash(a, b, M);
          this.slash(a, b, M);
          this.hit(a, b, M);
          this.shake = Math.max(this.shake, 11);
        } else {
          a.t = Math.min(a.t, 6);
          a.hit = 2;
          this.emitVoice({ kind: 'stopBlade' });
        }
      }
      return;
    }
    if (a.hit === 1 && e >= a.sx + 5) {
      this.emitVoice({ kind: 'stopBlade' });
      this.tojiBlink(a, 's', {});
    }
  }

  private breakDom(o: Fighter, v: Fighter) {
    const pal =
      o.ch === 0
        ? ['#02010f', '#1a0b4a', '#3b1a8a', '#7a5cff', '#d9a0ff']
        : o.ch === 3
          ? ['#1d2838', '#425b78', '#8aa8c8', '#ff9a3c', '#ffffff']
          : o.ch === 6
            ? ['#04050a', '#0c182c', '#183c5e', '#38d2ff', '#bfefff']
            : o.ch === 4
              ? ['#380822', '#8c1a54', '#ff4d9e', '#ff88c8', '#ffffff']
              : o.ch === 7
                ? ['#0c0824', '#2a1866', '#6d30e8', '#47f3ff', '#ffffff']
                : o.ch === 8
                  ? ['#08182e', '#1d4ed8', '#3de0ff', '#ffd83b', '#ffffff']
                  : ['#16000a', '#4a0008', '#8a1020', '#ff3a3a', '#ffb0b0'];
    const R = Math.random;
    const NX = 10;
    const NY = 6;
    const w = W / NX;
    const h = H / NY;
    const V: [number, number][][] = [];
    const sh: ShatterShard[] = [];

    for (let i = 0; i <= NX; i++) {
      V[i] = [];
      for (let j = 0; j <= NY; j++) {
        V[i][j] = [
          i * w + (i && i < NX ? (R() - 0.5) * w * 0.6 : 0),
          j * h + (j && j < NY ? (R() - 0.5) * h * 0.6 : 0),
        ];
      }
    }
    for (let i = 0; i < NX; i++) {
      for (let j = 0; j < NY; j++) {
        [
          [V[i][j], V[i + 1][j], V[i + 1][j + 1]],
          [V[i][j], V[i + 1][j + 1], V[i][j + 1]],
        ].forEach((t) => {
          const cx = (t[0][0] + t[1][0] + t[2][0]) / 3;
          const cy = (t[0][1] + t[1][1] + t[2][1]) / 3;
          const dx = cx - 400;
          const dy = cy - 225;
          const L = Math.hypot(dx, dy) || 1;
          const spd = 5 + R() * 9;
          sh.push({
            x: cx,
            y: cy,
            v: t.map((p) => [p[0] - cx, p[1] - cy] as [number, number]),
            vx: (dx / L) * spd,
            vy: (dy / L) * spd - 3,
            sp: (R() - 0.5) * 0.3,
            c: pal[(R() * pal.length) | 0],
          });
        });
      }
    }

    this.setShat({ t: 0, sh });
    this.dom = null;
    this.allyMah = null;
    this.megumiSummonedInDom = false;
    this.pr = [];
    this.shake = 36;
    this.impactFrame = 4;
    this.hitstop = 6;
    this.emitVoice({ kind: 'stopVoices' });
    this.emitSfx('break', v.x);
    if (v.ch === 5) v.wheelAngle += Math.PI / 2;
    this.pop = {
      t: v.ch === 5 ? 'حطّم ماهوراغا المجال!' : 'انكسر المجال!',
      col: v.ch === 5 ? '#f3cc5c' : '#7cffa0',
      l: 80,
      l0: 80,
    };

    v.st = 'idle';
    v.t = 0;
    v.vx = 0;
    v.vy = 0;
    v.fall = 0;
    v.inv = 20;

    o.st = 'hit';
    o.t = 46;
    o.vx = (o.x > v.x ? 1 : -1) * 9;
    o.vy = -6;
    o.fall = 0;
    this.dealt(o, 14, v);
    for (let i = 0; i < 24; i++) {
      this.pushSp({
        t: 'd',
        x: v.x,
        y: v.y - 70,
        vx: (R() - 0.5) * 20,
        vy: -R() * 12,
        r: 2 + R() * 4,
        g: 0,
        l: 34,
        l0: 34,
        c: i % 2 ? '#7cffa0' : '#ffffff',
      });
    }
  }

  public orbs(p: Fighter) {
    const t = p.pt;
    const f = p.f;
    const x = p.x;
    const y = p.y;
    const R1: [number, number] = [x + f * 60, y - 100];
    const B1: [number, number] = [x - f * 54, y - 104];
    const M: [number, number] = [x + f * 74, y - 112];
    if (t < 28 || t >= PT.rel) return [];
    if (t < PT.split) {
      const r = 4 + ((t - 28) / 34) * 16;
      return [
        { x: R1[0], y: R1[1], r, m: 0 },
        { x: B1[0], y: B1[1], r, m: 1 },
      ];
    }
    if (t < PT.merge) {
      const k = (t - PT.split) / 26;
      const e = k * k * (3 - 2 * k);
      const list = [
        { x: R1[0] + (M[0] - R1[0]) * e, y: R1[1] + (M[1] - R1[1]) * e, r: 20 + e * 4, m: 0 },
        { x: B1[0] + (M[0] - B1[0]) * e, y: B1[1] + (M[1] - B1[1]) * e, r: 20 + e * 4, m: 1 },
      ];
      if (k > 0.6) list.push({ x: M[0], y: M[1], r: ((k - 0.6) / 0.4) * 26, m: 2 });
      return list;
    }
    return [{ x: M[0], y: M[1], r: Math.min(56, 26 + (t - PT.merge) * 1.2), m: 2 }];
  }

  private clashBurst(x: number, y: number) {
    this.shake = 15;
    const R = Math.random;
    this.pushSp(
      { t: 'r', x, y, r: 10, g: 13, l: 20, l0: 20, c: '#ffffff' },
      { t: 'r', x, y, r: 6, g: 9, l: 24, l0: 24, c: '#b45cff' },
    );
    for (let i = 0; i < 22; i++) {
      this.pushSp({
        t: 'd',
        x,
        y,
        vx: (R() - 0.5) * 15,
        vy: (R() - 0.5) * 15,
        r: 2 + R() * 3,
        g: 0,
        l: 26,
        l0: 26,
        c: i % 2 ? '#ffb35a' : '#d9a0ff',
      });
    }
  }

  private purpleStep(a: Fighter, b: Fighter) {
    const t = ++a.pt;
    const R = Math.random;
    a.vx = 0;
    a.vy = 0;
    a.f = b.x > a.x ? 1 : -1;
    a.y += (GY - 175 - a.y) * (t < 30 ? 0.12 : 0.2);

    if (t === 1) {
      this.pushSp({ t: 'r', x: a.x, y: GY, r: 10, g: 7, l: 22, l0: 22, c: '#d9a0ff' });
      this.shake = 6;
      this.emitSfx('purple_charge', a.x);
    }
    if (t === PT.merge) {
      const o = this.orbs(a)[0];
      if (o) {
        this.pushSp(
          { t: 'r', x: o.x, y: o.y, r: 10, g: 9, l: 20, l0: 20, c: '#ffffff' },
          { t: 'r', x: o.x, y: o.y, r: 6, g: 6, l: 24, l0: 24, c: '#b45cff' },
        );
        this.shake = 8;
        this.emitSfx('clash', a.x);
      }
    }
    this.orbs(a).forEach((o) => {
      if (this.F % 2 === 0) {
        this.pushSp({
          t: 'm',
          x: o.x + (R() - 0.5) * o.r,
          y: o.y + (R() - 0.5) * o.r,
          vx: (R() - 0.5) * 3,
          vy: (R() - 0.5) * 3,
          r: o.r * 0.6 + 3,
          g: -0.1,
          l: 12,
          l0: 12,
          c: o.m === 0 ? '#ff3b3b' : o.m === 1 ? '#3b8bff' : '#b45cff',
        });
      }
    });
    if (t === PT.rel) {
      const m = AA[0].s;
      const x0 = a.x + a.f * 70;
      const y0 = a.y - 112;
      const dx = b.x - x0;
      const dy = b.y - 70 - y0;
      const L = Math.hypot(dx, dy) || 1;
      const spd = m.spd || 16;
      this.pr.push({
        x: x0,
        y: y0,
        px: x0,
        py: y0,
        f: a.f,
        o: a,
        b,
        m,
        l: 120,
        l0: 120,
        vx: (dx / L) * spd,
        vy: (dy / L) * spd,
        atkSeq: a.atkSeq,
      });
      this.shake = 14;
      this.pop = { t: 'البنفسجي!', col: '#d9a0ff', l: 55, l0: 55 };
      this.emitSfx('purple_release', a.x);
      if (b.ch === 1 && b.st !== 'ko' && !this.dom) {
        b.atkSeq++;
        const fm: MoveSpec = { ...AA[1].k, dmg: 0, clash: 1 };
        const bx = b.x + b.f * 40;
        const by = b.y - 72;
        const ex = a.x - bx;
        const ey = a.y - 80 - by;
        const EL = Math.hypot(ex, ey) || 1;
        const fspd = fm.spd || 12;
        this.pr.push({
          x: bx,
          y: by,
          px: bx,
          py: by,
          f: b.f,
          o: b,
          b: a,
          m: fm,
          l: 120,
          l0: 120,
          vx: (ex / EL) * fspd,
          vy: (ey / EL) * fspd,
          atkSeq: b.atkSeq,
        });
        b.st = 'k';
        b.t = AA[1].k.d;
        b.hit = 1;
        b.vx = 0;
        this.emitSfx('proj_fuga', b.x);
      }
    }
    if (t >= PT.end) {
      a.st = 'jump';
      a.t = 0;
      a.pcd = 420;
    }
  }

  private domStep() {
    const d = this.dom!;
    const o = d.o;
    const v = d.v;
    if (o.st === 'ko' || o.hp <= 0) {
      this.dom = null;
      return;
    }
    if (v.ch === 2 && v.st !== 'ko' && d.t >= 3 && (v.inp.b || v.inp.x)) {
      this.breakDom(o, v);
      return;
    }
    if (v.ch === 5 && v.st !== 'ko' && d.t >= 3 && v.inp.x) {
      this.breakDom(o, v);
      return;
    }
    if (d.t < 30 && v.st !== 'ko' && v.inp.x && v.m >= 100) {
      this.startClash(o, v);
      return;
    }
    d.t++;
    o.st = 'x';
    o.vx = 0;
    o.vy = 0;
    o.f = v.x > o.x ? 1 : -1;
    const enemies = this.getEnemies(o);
    for (const ev of enemies) {
      if (ev.ch !== 5 && ev.st !== 'ko' && !(o.ch === 0 && d.t >= 150 && d.t < 236) && !(o.ch === 4 && d.t >= 108) && !(o.ch === 7 && d.t >= 118) && !(o.ch === 8 && d.t >= 115)) {
        ev.st = 'hit';
        ev.t = 99;
        ev.vx = 0;
        ev.f = ev.x > o.x ? -1 : 1;
      }
    }
    if (d.t === 1) {
      this.emitSfx('domain', o.x);
      if (o.ch === 1) this.emitVoice({ kind: 'domain', ch: 1 });
    }
    if (o.ch === 0 && d.t === 20) {
      this.emitVoice({ kind: 'domain', ch: 0 });
    }
    if (o.ch === 0) this.gojoDom(d, o, v);
    else if (o.ch === 4) this.kittyDom(d, o, v);
    else if (o.ch === 7) this.todoDom(d, o, v);
    else if (o.ch === 8) this.gokuDom(d, o, v);
    else this.sukunaDom(d, o, v);
  }

  private domEnd(o: Fighter, v: Fighter) {
    this.dom = null;
    o.st = 'jump';
    o.t = 0;
    o.vx = 0;
    const victims = this.getEnemies(o);
    const list = victims.length > 0 ? victims : [v];
    for (const ev of list) {
      if (ev.st !== 'ko' && ev.ch !== 5) {
        ev.fall = 0;
        ev.st = 'hit';
        ev.t = 22;
        if (o.ch !== 4) ev.vx = o.f * 8;
      }
    }
  }

  private blinkFx(a: Fighter) {
    const R = Math.random;
    const x = a.x;
    const y = a.y;
    const Z = a.ch === 2 ? '#7cffa0' : '#59c8ff';
    this.pushSp({ t: 'r', x, y: y - 80, r: 10, g: 8, l: 12, l0: 12, c: Z });
    for (let i = 0; i < 9; i++) {
      this.pushSp({
        t: 'm',
        x: x + (R() - 0.5) * 34,
        y: y - 20 - i * 14,
        vx: (R() - 0.5) * 2,
        vy: -R() * 2,
        r: 12 + R() * 8,
        g: -0.5,
        l: 16,
        l0: 16,
        c: i % 2 ? Z : '#e8f7ff',
      });
    }
    if (a.bz === 0 && a.zx !== undefined) {
      for (let i = 0; i < 6; i++) {
        const yy = y - 30 - R() * 110;
        this.pushSp({
          t: 'sl',
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          r: 0,
          g: 0,
          x1: a.zx,
          y1: yy,
          x2: x,
          y2: yy,
          w: 1 + R() * 2,
          dl: 0,
          l: 10,
          l0: 10,
          c: '#ffffff',
        });
      }
    }
  }

  private kittyHeartWarp(a: Fighter, forcedDir?: 1 | -1) {
    const activeHeart = this.pr.find((pr) => pr.o === a && pr.m.pt === 'heart' && pr.l > 0);
    let destX: number;
    if (activeHeart && forcedDir !== -a.f) {
      const toHeart = activeHeart.x - a.x;
      const stepDir: 1 | -1 = toHeart >= 0 ? 1 : -1;
      const dist = Math.min(KITTY_HEART_STEP_DIST, Math.max(70, Math.abs(toHeart)));
      destX = a.x + stepDir * dist;
    } else {
      const stepDir: 1 | -1 = forcedDir ?? a.f;
      destX = a.x + stepDir * KITTY_HEART_STEP_DIST;
    }
    destX = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, destX));

    const dir: 1 | -1 = destX >= a.x ? 1 : -1;
    a.bdir = dir;
    a.dtp = 0;
    a.zx = a.x;
    a.sx = destX;
    a.vx = 0;
    a.vy = 0;
    a.st = 'idle';
    a.t = 0;
    a.bz = 4;
    a.bc = KITTY_TP_CD;
    a.inv = 9;
    a.kittyHeartT = 0;
    this.spawnAfterimage(a, dir * 0.25);
    this.pushSp(
      { t: 'r', x: a.x, y: a.y - 70, r: 9, g: 9, l: 14, l0: 14, c: '#ff70b8' },
      { t: 'r', x: a.x, y: a.y - 70, r: 5, g: 6, l: 16, l0: 16, c: '#ffd8eb' },
    );
    for (let k = 0; k < 8; k++) {
      this.pushSp({
        t: 'm',
        x: a.x + (Math.random() - 0.5) * 28,
        y: a.y - 35 - Math.random() * 55,
        vx: (Math.random() - 0.5) * 2.5,
        vy: -1 - Math.random() * 2,
        r: 10 + Math.random() * 6,
        g: -0.4,
        l: 14,
        l0: 14,
        c: k % 2 === 0 ? '#ff5ca8' : '#ffd8eb',
      });
    }
    this.emitSfx('proj_heart', a.x);
    this.emitSfx('dash', a.x);
  }

  private todoSwapStone(a: Fighter, b: Fighter, stone: Projectile) {
    const oldX = a.x;
    stone.l = 0;
    a.x = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, stone.x));
    a.f = b.x >= a.x ? 1 : -1;
    a.prevX = a.x;
    a.prevY = a.y;
    a.inv = 8;
    a.vx = 0;
    this.spawnAfterimage(a, a.f * 0.2);
    this.pushSp(
      { t: 'r', x: oldX, y: GY - 70, r: 9, g: 10, l: 15, l0: 15, c: '#b45cff' },
      { t: 'r', x: a.x, y: a.y - 70, r: 10, g: 11, l: 16, l0: 16, c: '#47f3ff' },
    );
    for (let k = 0; k < 6; k++) {
      const yy = GY - 30 - Math.random() * 82;
      this.pushSp({
        t: 'sl',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        r: 0,
        g: 0,
        x1: oldX,
        y1: yy,
        x2: a.x,
        y2: yy,
        w: 1.5 + Math.random() * 1.8,
        dl: 0,
        l: 12,
        l0: 12,
        c: k % 2 === 0 ? '#47f3ff' : '#ffffff',
      });
    }
    this.emitSfx('clap', a.x);
    this.pop = { t: 'تبديل الحصاة!', col: '#47f3ff', l: 34, l0: 34 };
  }

  private summonAllyMahoraga(megumi: Fighter, enemy: Fighter) {
    if (this.megumiSummonedInDom) return;
    this.megumiSummonedInDom = true;
    const spawnX = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, enemy.x + (megumi.x < enemy.x ? 135 : -135)));
    const mah = this.mkFighter(spawnX, enemy.x >= spawnX ? 1 : -1, CH[5].fx, 'ماهوراغا', 5);
    mah.isAlly = true;
    mah.inv = 10;
    mah.cd = 12;
    this.allyMah = mah;

    this.pushPortal({ x: spawnX, y: GY + 4, l: 28, l0: 28, col: '#38d2ff', dir: mah.f, ground: true });
    this.emitSfx('mahoraga_slash', spawnX);
    this.shake = Math.max(this.shake, 14);
    this.pop = { t: '1v2: استدعاء ماهوراغا!', col: '#f3cc5c', l: 64, l0: 64 };
    this.pushSp(
      { t: 'r', x: spawnX, y: GY - 48, r: 14, g: 12, l: 20, l0: 20, c: '#38d2ff' },
      { t: 'r', x: spawnX, y: GY - 48, r: 8, g: 9, l: 24, l0: 24, c: '#05060c' },
    );
    for (let i = 0; i < 18; i++) {
      this.pushSp({
        t: 'm',
        x: spawnX + (Math.random() - 0.5) * 65,
        y: GY - 10,
        vx: (Math.random() - 0.5) * 4,
        vy: -2 - Math.random() * 5,
        r: 9 + Math.random() * 6,
        g: -0.25,
        l: 22,
        l0: 22,
        c: i % 3 === 0 ? '#38d2ff' : '#05060c',
      });
    }
  }

  private shatterMegumiDom(o: Fighter) {
    const pal = ['#04050a', '#0c182c', '#183c5e', '#38d2ff', '#bfefff'];
    const R = Math.random;
    const NX = 10;
    const NY = 6;
    const w = W / NX;
    const h = H / NY;
    const V: [number, number][][] = [];
    const sh: ShatterShard[] = [];
    for (let i = 0; i <= NX; i++) {
      V[i] = [];
      for (let j = 0; j <= NY; j++) {
        V[i][j] = [
          i * w + (i && i < NX ? (R() - 0.5) * w * 0.6 : 0),
          j * h + (j && j < NY ? (R() - 0.5) * h * 0.6 : 0),
        ];
      }
    }
    for (let i = 0; i < NX; i++) {
      for (let j = 0; j < NY; j++) {
        [
          [V[i][j], V[i + 1][j], V[i + 1][j + 1]],
          [V[i][j], V[i + 1][j + 1], V[i][j + 1]],
        ].forEach((t) => {
          const cx = (t[0][0] + t[1][0] + t[2][0]) / 3;
          const cy = (t[0][1] + t[1][1] + t[2][1]) / 3;
          const dx = cx - 400;
          const dy = cy - 225;
          const L = Math.hypot(dx, dy) || 1;
          const spd = 4.5 + R() * 8;
          sh.push({
            x: cx,
            y: cy,
            v: t.map((p) => [p[0] - cx, p[1] - cy] as [number, number]),
            vx: (dx / L) * spd,
            vy: (dy / L) * spd - 2.5,
            sp: (R() - 0.5) * 0.25,
            c: pal[(R() * pal.length) | 0],
          });
        });
      }
    }
    this.setShat({ t: 0, sh });
    this.dom = null;
    this.allyMah = null;
    this.megumiSummonedInDom = false;
    this.shake = 18;
    this.emitSfx('break', o.x);
    this.pop = { t: 'انكسر مجال الظلال!', col: '#38d2ff', l: 60, l0: 60 };
  }

  private startClash(a: Fighter, b: Fighter) {
    this.dom = null;
    this.allyMah = null;
    this.megumiSummonedInDom = false;
    this.mh = null;
    this.pr = [];
    this.sp = [];
    this.clashFighters = [a, b];
    this.cl = { t: 0, h: [a.hp, b.hp] };
    [a, b].forEach((p) => {
      p.hp = 100;
      p.vis = 100;
      p.m = 0;
      p.bleed = 0;
      p.st = 'idle';
      p.t = 0;
      p.hit = 0;
      p.vx = 0;
      p.vy = 0;
      p.cb = 0;
      p.cbT = 0;
      p.pcd = 0;
      p.bz = 0;
      p.fall = 0;
      this.pushSp(
        { t: 'r', x: p.x, y: p.y - 80, r: 12, g: 14, l: 20, l0: 20, c: '#ff3a5a' },
        { t: 'r', x: p.x, y: p.y - 80, r: 8, g: 10, l: 24, l0: 24, c: '#b45cff' },
      );
    });
    this.emitSfx('clash', 400);
    this.pop = { t: 'مجال مختلط!', col: '#ff6a8a', l: 90, l0: 90 };
    this.shake = 26;
  }

  private endClash() {
    const [a, b] = this.clashFighters ?? [this.P[0], this.P[1]];
    const w = a.hp < b.hp ? b : a.hp > b.hp ? a : Math.random() < 0.5 ? a : b;
    const l = w === a ? b : a;
    [a, b].forEach((p, idx) => {
      p.hp = this.cl!.h[idx];
      p.m = 0;
      p.cb = 0;
      p.cbT = 0;
      p.bleed = 0;
    });
    this.cl = null;
    this.clashFighters = null;
    l.st = 'hit';
    l.t = 50;
    l.vx = (l.x > w.x ? 1 : -1) * 10;
    l.vy = -8;
    w.st = 'idle';
    w.t = 0;
    this.shake = 20;
    this.emitSfx('hit_heavy', l.x);
    this.pop = { t: 'فاز ' + w.name + ' بالمجال', col: '#ffc83d', l: 80, l0: 80 };
  }

  public domR(t: number) {
    return t < 60 ? 0 : t < 125 ? 8 + ((t - 60) / 65) * 62 : t < 158 ? 70 + Math.pow((t - 125) / 33, 2.4) * 1100 : 0;
  }

  public domA(t: number) {
    return t < 135 ? 0 : t < 155 ? (t - 135) / 20 : t < 170 ? 1 : t < 200 ? 1 - (t - 170) / 30 : 0;
  }

  private gojoDom(d: DomainState, o: Fighter, v: Fighter) {
    const t = d.t;
    const UP = GY - 100;
    const R = Math.random;
    if (t === 1) this.shake = 10;
    const ty = t < 20 ? GY : t < 175 ? UP : GY;
    o.y += (ty - o.y) * (t < 175 ? 0.1 : 0.07);
    const r = this.domR(t);
    const cx = o.x + o.f * 3;
    const cy = o.y - 152 - Math.min(r, 70) * 0.7;

    if (t >= 60 && t < 150) {
      this.shake = Math.max(this.shake, 2 + Math.min(r, 100) / 14);
      for (let i = 0; i < 3; i++) {
        const a = R() * 6.28;
        const rr = Math.min(r, 90) * (1 + R() * 0.5);
        this.pushSp({
          t: 'm',
          x: cx + Math.cos(a) * rr,
          y: cy + Math.sin(a) * rr,
          vx: -Math.cos(a) * 4,
          vy: -Math.sin(a) * 4,
          r: 6,
          g: -0.2,
          l: 14,
          l0: 14,
          c: R() < 0.5 ? '#d9a0ff' : '#7a2cff',
        });
      }
    }
    if (t === 150) {
      for (const ev of this.getEnemies(o)) {
        const landed = this.hitByDomain(o, ev, 40, '0:dom_void');
        if (landed) {
          this.shake = 30;
          this.impactFrame = 4;
          this.emitSfx('purple_release', ev.x);
          if (ev.st !== 'ko' && ev.ch !== 5) ev.fall = 1;
          this.burst(o, ev, false, true);
          for (let i = 0; i < 30; i++) {
            this.pushSp({
              t: 'd',
              x: ev.x,
              y: ev.y - 60,
              vx: (R() - 0.5) * 18,
              vy: -R() * 12,
              r: 2 + R() * 4,
              g: 0,
              l: 34,
              l0: 34,
              c: i % 2 ? '#d9a0ff' : '#ffffff',
            });
          }
        }
      }
    }
    for (const ev of this.getEnemies(o)) {
      if (ev.ch !== 5 && ev.st !== 'ko') {
        if (t >= 150 && t < 200) ev.fall = 1;
        else if (t >= 200 && t < 236) {
          const k = (t - 200) / 36;
          ev.fall = Math.max(0, 1 - k * k * (3 - 2 * k));
        }
        if (t >= 150 && t < 236) {
          ev.st = 'hit';
          ev.t = 99;
        }
      }
    }
    if (t >= 240) this.domEnd(o, v);
  }

  private sukunaDom(d: DomainState, o: Fighter, v: Fighter) {
    const t = d.t;
    const R = Math.random;
    if (t >= 30 && t <= 110) {
      const hx = o.x + o.f * 66;
      const hy = o.y - 92;
      const tx = v.x;
      const ty = v.y - 70;
      for (let i = 0; i < 6; i++) {
        const ang = Math.atan2(ty - hy, tx - hx) + (R() - 0.5) * 0.55;
        const spd = 26 + R() * 18;
        const l = Math.max(6, Math.ceil(Math.hypot(tx - hx, ty - hy) / spd) + ((R() * 4) | 0));
        this.pushSp({
          t: 'sz',
          x: hx + (R() - 0.5) * 14,
          y: hy + (R() - 0.5) * 34,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          r: 30 + R() * 80,
          g: 0,
          w: 0.7 + R() * 2,
          l,
          l0: l,
          c: R() < 0.45 ? '#ffffff' : R() < 0.5 ? '#ff3a3a' : '#ff8a8a',
        });
      }
      if (t % 6 === 0) {
        for (const ev of this.getEnemies(o)) {
          if (this.hitByDomain(o, ev, 1.8, '1:dom_slash')) {
            this.shake = Math.max(this.shake, 5);
            this.burst(o, ev, false, false);
            this.emitSfx('cleave', ev.x);
          }
        }
      }
      if (t % 12 === 0) {
        this.slash(o, v, { lab: 'القطع', d: 20, s: 7, r: 300 });
      }
    }
    if (t === 112) {
      for (const ev of this.getEnemies(o)) {
        if (this.hitByDomain(o, ev, 20, '1:dom_bf')) {
          this.shake = 20;
          this.flash = 12;
          this.impactFrame = 4;
          this.emitSfx('blackflash', ev.x);
          this.pop = { t: 'بلاك فلاش!', col: '#ff3a5a', l: 50, l0: 50 };
          this.burst(o, ev, false, true);
          this.slash(o, ev, { lab: 'القطع', d: 20, s: 7, r: 300 });
        }
      }
    }
    if (t >= 135) this.domEnd(o, v);
  }

  private kittyDom(d: DomainState, o: Fighter, v: Fighter) {
    const t = d.t;
    const R = Math.random;
    if (t === 1) {
      this.shake = 8;
    }
    if (t < 45) {
      const targetX = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, v.x - o.f * 36));
      o.x += (targetX - o.x) * 0.24;
      o.y += (GY - o.y) * 0.2;
      if (t % 3 === 0) {
        this.spawnAfterimage(o, 0.2);
        this.pushSp({
          t: 'm',
          x: o.x + (R() - 0.5) * 34,
          y: o.y - 68 + (R() - 0.5) * 32,
          vx: (R() - 0.5) * 2,
          vy: -1.6 - R() * 2,
          r: 10,
          g: -0.2,
          l: 18,
          l0: 18,
          c: '#ff70b8',
        });
      }
    } else if (t < 108) {
      const hugX = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, v.x - o.f * 28));
      o.x += (hugX - o.x) * 0.35;
      o.y += (GY - o.y) * 0.3;
      if (t === 46) {
        this.pop = { t: 'عناق القلوب!', col: '#ff70b8', l: 55, l0: 55 };
        this.emitSfx('heal', v.x);
      }
      if (t % 12 === 0) {
        for (const ev of this.getEnemies(o)) {
          if (this.hitByDomain(o, ev, 2.0, '4:dom_hug')) {
            this.shake = Math.max(this.shake, 4);
            this.emitSfx('proj_heart', ev.x);
            this.pushSp({ t: 'r', x: ev.x, y: ev.y - 72, r: 8, g: 7, l: 16, l0: 16, c: '#ff70b8' });
            for (let k = 0; k < 5; k++) {
              this.pushSp({
                t: 'd',
                x: ev.x + (R() - 0.5) * 36,
                y: ev.y - 72 + (R() - 0.5) * 30,
                vx: (R() - 0.5) * 4,
                vy: -2 - R() * 3.5,
                r: 3 + R() * 3,
                g: 0,
                l: 24,
                l0: 24,
                c: k % 2 ? '#ffd8eb' : '#ff3d8b',
              });
            }
          }
        }
      }
    } else if (t === 108) {
      for (const ev of this.getEnemies(o)) {
        if (this.hitByDomain(o, ev, 62, '4:dom_launch')) {
          this.shake = 28;
          this.flash = 10;
          this.impactFrame = 4;
          this.emitSfx('hit_heavy', ev.x);
          this.emitSfx('purple_release', ev.x);
          this.pop = { t: 'إطلاق 8 خطوات!', col: '#ff5ca8', l: 55, l0: 55 };
          const dir = ev.x >= o.x ? 1 : -1;
          if (ev.st !== 'ko') {
            ev.st = 'hit';
            ev.t = 42;
            ev.hitFlash = 14;
          }
          ev.vx = dir * 64;
          ev.vy = -12;
          this.pushSp(
            { t: 'r', x: ev.x, y: ev.y - 72, r: 10, g: 16, l: 20, l0: 20, c: '#ffffff' },
            { t: 'r', x: ev.x, y: ev.y - 72, r: 6, g: 12, l: 24, l0: 24, c: '#ff5ca8' },
          );
          for (let i = 0; i < 32; i++) {
            this.pushSp({
              t: 'd',
              x: ev.x,
              y: ev.y - 68,
              vx: dir * (4 + R() * 14) + (R() - 0.5) * 8,
              vy: -2 - R() * 10,
              r: 2.5 + R() * 4.5,
              g: 0,
              l: 34,
              l0: 34,
              c: i % 2 ? '#ff5ca8' : '#ffffff',
            });
          }
        }
      }
    } else {
      for (const ev of this.getEnemies(o)) {
        if (ev.ch !== 5) {
          ev.vy += 0.85;
          ev.y = Math.min(GY, ev.y + ev.vy);
          if (ev.y >= GY) ev.vy = 0;
          ev.x = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, ev.x + ev.vx));
          ev.vx *= 0.85;
          if (t % 2 === 0) {
            this.pushSp({
              t: 'm',
              x: ev.x,
              y: ev.y - 68,
              vx: 0,
              vy: -0.8,
              r: 12,
              g: -0.3,
              l: 14,
              l0: 14,
              c: '#ff70b8',
            });
          }
        }
      }
    }
    if (t >= 145) this.domEnd(o, v);
  }

  private todoDom(d: DomainState, o: Fighter, v: Fighter) {
    const t = d.t;
    const R = Math.random;
    if (t === 1) this.shake = 8;
    if (t === 18 || t === 42 || t === 66 || t === 90) {
      const ox = o.x;
      o.x = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, v.x));
      v.x = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, ox));
      o.prevX = o.x;
      v.prevX = v.x;
      o.f = v.x >= o.x ? 1 : -1;
      v.f = o.x >= v.x ? 1 : -1;
      this.emitSfx('clap', o.x);
      this.pushSp(
        { t: 'r', x: o.x, y: o.y - 72, r: 10, g: 12, l: 16, l0: 16, c: '#47f3ff' },
        { t: 'r', x: v.x, y: v.y - 72, r: 10, g: 12, l: 16, l0: 16, c: '#b45cff' },
      );
      for (let k = 0; k < 5; k++) {
        const yy = GY - 35 - R() * 80;
        this.pushSp({
          t: 'sl',
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          r: 0,
          g: 0,
          x1: o.x,
          y1: yy,
          x2: v.x,
          y2: yy,
          w: 1.8,
          dl: 0,
          l: 12,
          l0: 12,
          c: '#47f3ff',
        });
      }
      this.pop = { t: 'بوغي ووغي!', col: '#47f3ff', l: 24, l0: 24 };
    }
    if (t < 118 && t % 24 >= 8) {
      const targetX = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, v.x - o.f * 48));
      o.x += (targetX - o.x) * 0.35;
      if (t % 24 === 14) {
        for (const ev of this.getEnemies(o)) {
          if (this.hitByDomain(o, ev, 7.5, `7:dom_hit_${(t / 24) | 0}`)) {
            this.shake = 10;
            this.emitSfx(t % 48 < 24 ? 'punch' : 'heavy', ev.x);
            this.burst(o, ev, false, false);
          }
        }
      }
    } else if (t === 118) {
      for (const ev of this.getEnemies(o)) {
        if (this.hitByDomain(o, ev, 26, '7:dom_bf')) {
          this.shake = 26;
          this.flash = 10;
          this.impactFrame = 4;
          this.emitSfx('blackflash', ev.x);
          this.spawnLightningBurst(ev.x, ev.y - 72, '#47f3ff', '#6d30e8');
          this.pop = { t: 'ركلة بوغي ووغي!', col: '#47f3ff', l: 55, l0: 55 };
          if (ev.st !== 'ko') {
            ev.st = 'hit';
            ev.t = 36;
            ev.hitFlash = 14;
          }
          ev.vx = o.f * 32;
          ev.vy = -10;
        }
      }
    } else if (t > 118) {
      for (const ev of this.getEnemies(o)) {
        if (ev.ch !== 5) {
          ev.vy += 0.85;
          ev.y = Math.min(GY, ev.y + ev.vy);
          if (ev.y >= GY) ev.vy = 0;
          ev.x = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, ev.x + ev.vx));
          ev.vx *= 0.86;
        }
      }
    }
    if (t >= 148) this.domEnd(o, v);
  }

  private gokuDom(d: DomainState, o: Fighter, v: Fighter) {
    const t = d.t;
    const R = Math.random;
    if (t === 1) this.shake = 8;
    if (t < 96) {
      o.y += (GY - 135 - o.y) * 0.1;
      if (t % 3 === 0) {
        const ang = R() * Math.PI * 2;
        const dist = 120 + R() * 80;
        this.pushSp({
          t: 'm',
          x: o.x + Math.cos(ang) * dist,
          y: o.y - 190 + Math.sin(ang) * dist,
          vx: -Math.cos(ang) * 7,
          vy: -Math.sin(ang) * 7,
          r: 8,
          g: -0.2,
          l: 16,
          l0: 16,
          c: R() < 0.5 ? '#3de0ff' : '#ffd83b',
        });
      }
    } else if (t === 96) {
      this.pop = { t: 'قنبلة الروح!', col: '#ffd83b', l: 50, l0: 50 };
      this.emitSfx('kamehameha', o.x);
    } else if (t === 115) {
      for (const ev of this.getEnemies(o)) {
        if (this.hitByDomain(o, ev, 48, '8:dom_spirit')) {
          this.shake = 32;
          this.flash = 12;
          this.impactFrame = 5;
          this.emitSfx('purple_release', ev.x);
          if (ev.st !== 'ko') {
            ev.st = 'hit';
            ev.t = 40;
            ev.hitFlash = 14;
          }
          ev.vx = o.f * 36;
          ev.vy = -12;
          this.pushSp(
            { t: 'r', x: ev.x, y: ev.y - 72, r: 12, g: 18, l: 22, l0: 22, c: '#ffffff' },
            { t: 'r', x: ev.x, y: ev.y - 72, r: 8, g: 14, l: 26, l0: 26, c: '#3de0ff' },
          );
          for (let i = 0; i < 32; i++) {
            this.pushSp({
              t: 'd',
              x: ev.x,
              y: ev.y - 70,
              vx: (R() - 0.5) * 20,
              vy: -2 - R() * 11,
              r: 2.5 + R() * 4,
              g: 0,
              l: 34,
              l0: 34,
              c: i % 2 ? '#ffd83b' : '#3de0ff',
            });
          }
        }
      }
    } else {
      o.y += (GY - o.y) * 0.14;
      if (t > 115) {
        for (const ev of this.getEnemies(o)) {
          if (ev.ch !== 5) {
            ev.vy += 0.85;
            ev.y = Math.min(GY, ev.y + ev.vy);
            if (ev.y >= GY) ev.vy = 0;
            ev.x = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, ev.x + ev.vx));
            ev.vx *= 0.86;
          }
        }
      }
    }
    if (t >= 145) this.domEnd(o, v);
  }

  private shadowStart(a: Fighter, b: Fighter) {
    a.sh = 1;
    a.st = 'shadow';
    a.sht = 0;
    a.vx = 0;
    a.vy = 0;
    a.t = 0;
    a.f = b.x > a.x ? 1 : -1;
    this.mh = { o: a, b, side: a.f, t: 0, x: Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, b.x + a.f * MHO)) };
    this.pop = { t: 'تقنية الظلال', col: '#b45cff', l: 55, l0: 55 };
    this.emitSfx('shadow', a.x);
    for (let i = 0; i < 12; i++) {
      this.pushSp({
        t: 'm',
        x: a.x + (Math.random() - 0.5) * 40,
        y: GY,
        vx: (Math.random() - 0.5) * 2,
        vy: -1 - Math.random() * 2,
        r: 8 + Math.random() * 8,
        g: -0.2,
        l: 20,
        l0: 20,
        c: '#2a0a4a',
      });
    }
  }

  private mhStep() {
    const m = this.mh;
    if (!m) return;
    const t = ++m.t;
    const a = m.o;
    const b = m.b;
    const R = Math.random;
    if (t < 50) m.x = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, b.x + m.side * MHO));
    if (t > 3 && t < 114 && t % 3 === 0) {
      this.pushSp({
        t: 'm',
        x: m.x + (R() - 0.5) * 80,
        y: GY + 2,
        vx: (R() - 0.5) * 1.5,
        vy: -1 - R() * 2.5,
        r: 6 + R() * 9,
        g: -0.2,
        l: 24,
        l0: 24,
        c: R() < 0.5 ? '#2a0a4a' : '#0a0412',
      });
    }
    if (t === 24) this.shake = Math.max(this.shake, 6);
    if (t === 75) {
      const pf = -m.side as 1 | -1;
      const pa = { ...a, f: pf, x: m.x, y: GY, ch: 1 as CharId, cb: 0, cbT: 0, m: 0 };
      const ok = b.st !== 'ko' && b.st !== 'purple' && !b.bz && Math.abs(b.x - m.x) < 110 && GY - b.y < 115;
      this.emitSfx('mahoraga_slash', m.x);
      if (ok) {
        this.hit(pa, b, MHM);
        a.m = Math.min(100, a.m + 16);
      }
      this.slash(pa, ok ? b : ({ ...b, x: m.x + pf * 40, y: GY } as Fighter), { ...MHM, r: 300 });
      this.shake = Math.max(this.shake, 16);
      this.pop = { t: 'ماهوراغا!', col: '#f3cc5c', l: 55, l0: 55 };
    }
    if (t >= 136) this.mh = null;
  }

  private prStep() {
    if (this.dom && this.dom.o.ch !== 3 && this.dom.o.ch !== 6 && this.dom.v.ch !== 5) return;
    this.pr.forEach((p) => {
      if (p.m.pt === 'purple') {
        this.pr.forEach((q) => {
          if (q !== p && q.o !== p.o && q.l > 0 && Math.hypot(q.x - p.x, q.y - p.y) < 75) {
            q.l = 0;
            this.emitSfx('clash', q.x);
            this.clashBurst(q.x, q.y);
          }
        });
      }
    });
    this.pr.forEach((p) => {
      if (p.l <= 0) return;
      if (p.m.clash && p.b.st !== 'purple') {
        p.l = 0;
        return;
      }
      if (p.m.home) {
        const dx = p.b.x - p.x;
        const dy = p.b.y - 70 - p.y;
        const L = Math.hypot(dx, dy) || 1;
        const v = p.m.spd || 14;
        p.vx += ((dx / L) * v - p.vx) * 0.14;
        p.vy += ((dy / L) * v - p.vy) * 0.14;
      }
      if (p.m.pt === 'todo_stone') {
        if (p.l <= TODO_STONE_LIFE - 20 || p.x <= ARENA_PAD + 45 || p.x >= AW - ARENA_PAD - 45) {
          p.vx *= 0.82;
          p.vy *= 0.82;
        }
        p.px = p.x;
        p.py = p.y;
        p.x = Math.max(ARENA_PAD + 20, Math.min(AW - ARENA_PAD - 20, p.x + p.vx));
        p.y += p.vy;
        p.l--;
        const col = PC.todo_stone;
        if (this.F % 2 === 0) {
          this.pushSp({ t: 'm', x: p.x, y: p.y, vx: 0, vy: 0, r: 8, g: 0.8, l: 10, l0: 10, c: col });
        }
        const b = p.b;
        const hs = p.m.hb || 1;
        const minX = Math.min(p.px, p.x);
        const maxX = Math.max(p.px, p.x);
        const radX = 32 * hs;
        const radY = 55 * hs;
        if (!p.swappedHit && b.st !== 'ko' && !b.bz && b.x >= minX - radX && b.x <= maxX + radX && Math.abs(p.y - (b.y - 70)) < radY) {
          p.swappedHit = true;
          this.hit(p.o, b, p.m, p.atkSeq);
        }
        if (p.l === 1 && p.o.st !== 'ko' && !this.dom && !this.cl) {
          this.todoSwapStone(p.o, p.b, p);
        }
        return;
      }
      p.px = p.x;
      p.py = p.y;
      p.x += p.vx;
      p.y += p.vy;
      p.l--;
      const b = p.b;
      const bg = p.m.big;
      const hs = p.m.hb || 1;
      const col = p.m.pt ? PC[p.m.pt] : '#ffffff';
      this.pushSp({ t: 'm', x: p.x, y: p.y, vx: 0, vy: 0, r: bg ? 11 : 7, g: 0.9, l: 10, l0: 10, c: col });
      const minX = Math.min(p.px, p.x);
      const maxX = Math.max(p.px, p.x);
      const radX = (bg ? 46 : 32) * hs;
      const radY = (bg ? 70 : 55) * hs;
      const targets = this.getEnemies(p.o);
      for (const tgt of targets) {
        if (tgt.st !== 'ko' && !tgt.bz && tgt.x >= minX - radX && tgt.x <= maxX + radX && Math.abs(p.y - (tgt.y - 70)) < radY) {
          this.hit(p.o, tgt, p.m, p.atkSeq);
          p.l = 0;
          break;
        }
      }
    });
    this.pr = this.pr.filter((p) => p.l > 0 && p.x > -120 && p.x < AW + 120);
  }

  private ai(a: Fighter, b: Fighter) {
    const i = a.inp;
    (Object.keys(i) as InputKey[]).forEach((k) => {
      i[k] = 0;
    });
    const d = Math.abs(b.x - a.x);
    const dir: InputKey = b.x > a.x ? 'r' : 'l';
    const back: InputKey = dir === 'r' ? 'l' : 'r';
    const r = Math.random();

    if (this.dom && this.dom.o.ch !== 3 && this.dom.o.ch !== 6) {
      if (a.ch === 5 && this.dom.v === a) {
        const dt = this.dom.t;
        const oc = this.dom.o.ch;
        const dangerWindow =
          (oc === 0 && dt >= 142 && dt <= 154) ||
          (oc === 1 && dt >= 26 && dt <= 116) ||
          (oc === 4 && dt >= 44 && dt <= 112);
        if (dangerWindow && r < 0.72) {
          i.b = 1;
          return;
        }
        if (dt > 24 && r < 0.025) {
          i.x = 1;
          return;
        }
        a.cd--;
        if (a.cd <= 0 && d < 175 && a.mahAtkCd <= 0) {
          i[a.skycd <= 0 && r < 0.35 ? 'k' : 'p'] = 1;
          a.cd = 26 + ((Math.random() * 18) | 0);
        } else if (d > 95) {
          i[dir] = 1;
        }
      } else if (this.dom.v === a && this.dom.t < 30 && a.m >= 100 && r < 0.05) {
        i.x = 1;
      }
      return;
    }
    if (this.dom && (this.dom.o.ch === 3 || this.dom.o.ch === 6) && this.dom.v === a) {
      if (a.ch === 2 && this.dom.t > 18 && r < 0.025) {
        i.b = 1;
        return;
      }
      if (a.ch === 5 && this.dom.t > 20 && r < 0.025) {
        i.x = 1;
        return;
      }
      if (this.dom.t < 30 && a.m >= 100 && r < 0.05) {
        i.x = 1;
        return;
      }
    }
    if (this.dom && this.dom.o === a && a.ch === 6 && !this.megumiSummonedInDom && this.dom.t >= 16) {
      i.x = 1;
      return;
    }
    if (a.ch === 6 && a.bc <= 0 && d < 155 && r < 0.032) {
      a.aiz = a.x < b.x ? -1 : 1;
      return;
    }
    if (a.ch === 4 && a.kittyHeartT > 0 && a.bc <= 0 && d > 155 && r < 0.04) {
      a.aiz = b.x >= a.x ? 1 : -1;
      return;
    }
    if (a.ch === 7 && a.bc <= 0 && d > 165 && r < 0.022) {
      a.aiz = b.x >= a.x ? 1 : -1;
      return;
    }
    if ((a.ch === 0 || a.ch === 1 || a.ch === 6 || a.ch === 8 || (a.ch === 5 && b.ch === 2)) && a.bc <= 0 && d > 190 && r < 0.009) {
      a.aiz = b.x > a.x ? 1 : -1;
      return;
    }
    if (a.ch === 1 && !a.sh && d > 90 && d < 460 && r < 0.007) {
      i.b = 1;
      i.s = 1;
      return;
    }
    a.cd--;
    if (a.ab > 0) {
      a.ab--;
      i.b = 1;
      return;
    }
    if ((b.st === 'p' || b.st === 'k' || b.st === 's' || b.st === 'c1' || b.st === 'c2') && d < 170 && r < (a.ch === 3 || a.ch === 5 ? 0.045 : 0.025)) {
      a.ab = 24;
      return;
    }
    if ((a.ch === 0 || a.ch === 1) && !a.bfUsed && a.m >= BF_MIN && a.m < 100 && !this.dom && !this.cl && d < 360 && r < 0.014) {
      i.x = 1;
      return;
    }
    if (a.ch !== 5 && a.ch !== 2 && !a.isAlly && a.m >= 100 && !this.dom && !this.cl && r < 0.02) {
      i.x = 1;
      return;
    }
    if (a.ch === 4 && a.hp < 82 && a.healcd <= 0 && r < 0.045) {
      i.s = 1;
      return;
    }
    if (a.ch === 5 && a.wingT <= 0 && r < 0.014) {
      i.s = 1;
      return;
    }
    if (a.cd <= 0) {
      if (a.ch === 5) {
        if (d < 160 && a.mahAtkCd <= 0) {
          if (r < 0.18) {
            i.p = 1;
            i.k = 1;
          } else {
            i[a.skycd <= 0 && r < 0.42 ? 'k' : 'p'] = 1;
          }
        } else {
          i[dir] = 1;
        }
      } else if (a.ch === 6) {
        if (d > 140 && r < 0.2) {
          if (r < 0.1) {
            i.p = 1;
            i.k = 1;
          } else {
            i.k = 1;
            i.s = 1;
          }
        } else if (a.dogCd <= 0 && r < 0.48) {
          i.p = 1;
        } else {
          i[r < 0.56 ? 'k' : 's'] = 1;
        }
      } else if (a.ch === 7) {
        if (d < 155) {
          if (r < 0.2) {
            i.p = 1;
            i.k = 1;
          } else if (r < 0.36) {
            i.k = 1;
            i.s = 1;
          } else {
            i[r < 0.68 ? 'p' : 'k'] = 1;
          }
        } else if (a.todoStoneCd <= 0 && r < 0.52) {
          i.s = 1;
        } else {
          i[dir] = 1;
        }
      } else if (a.ch === 8) {
        if (d < 155) {
          if (r < 0.18) {
            i.p = 1;
            i.k = 1;
          } else if (r < 0.34) {
            i.k = 1;
            i.s = 1;
          } else {
            i.p = 1;
          }
        } else {
          i[r < 0.52 ? 'k' : 's'] = 1;
        }
      } else if (d < 165 && r < 0.22) {
        if (r < 0.11) {
          i.p = 1;
          i.k = 1;
        } else {
          i.k = 1;
          i.s = 1;
        }
      } else if (a.ch === 3) {
        const bfOk = a.bfcd <= 0 || this.hasFreeBlackFlash(a);
        if (d < 145) {
          i[bfOk && r < 0.55 ? 'p' : r < 0.78 ? 'k' : 's'] = 1;
        } else {
          i[dir] = 1;
        }
      } else if (a.ch === 4) {
        if (a.hp < 78 && a.healcd <= 0 && r < 0.45) {
          i.s = 1;
        } else {
          i[r < 0.52 ? 'p' : 'k'] = 1;
        }
      } else if (a.ch === 0) {
        i[d > 200 ? (r < 0.5 ? 'p' : r < 0.8 ? 'k' : 's') : d < 110 ? (r < 0.5 ? 'k' : 'p') : r < 0.6 ? 'p' : 's'] = 1;
      } else {
        i[d < 200 ? (r < 0.5 ? 'p' : r < 0.75 ? 's' : 'k') : r < 0.5 ? 'k' : 's'] = 1;
      }
      a.cd = (a.ch === 3 || a.ch === 5 ? 28 + ((Math.random() * 22) | 0) : a.ch === 6 ? 32 + ((Math.random() * 24) | 0) : 40 + ((Math.random() * 40) | 0)) * (this.cl || this.dom?.o === a ? 0.55 : 1);
    } else if (a.ch === 6) {
      if (d < 210) i[back] = 1;
      else if (d > 520) i[dir] = 1;
    } else if (d > (a.ch === 3 || a.ch === 5 || a.ch === 7 ? 120 : 320)) {
      i[dir] = 1;
    } else if (d < 70) {
      i[back] = 1;
    }
  }

  private endRound() {
    this.emitVoice({ kind: 'stopBlade' });
    this.mh = null;
    this.allyMah = null;
    this.megumiSummonedInDom = false;
    this.G = 'end';
    this.ic = 150;
    const [a, b, c] = this.P;
    if (this.mode === '1v2' && c) {
      const p1Dead = a.hp <= 0;
      const team2Dead = b.hp <= 0 && c.hp <= 0;
      const team2AvgHp = (Math.max(0, b.hp) + Math.max(0, c.hp)) / 2;
      const w = team2Dead ? 0 : p1Dead ? 1 : a.hp === team2AvgHp ? -1 : a.hp > team2AvgHp ? 0 : 1;
      if (w === 0 || w === 1) this.wins[w]++;
      this.msg = p1Dead || team2Dead ? 'ضربة قاضية!' : 'انتهى الوقت';
      this.sub = w < 0 ? 'تعادل' : w === 0 ? 'تفوز الجولة: ' + a.name : 'تفوز الجولة: الخصمان (روبوت)';
    } else {
      const w = a.hp === b.hp ? -1 : a.hp > b.hp ? 0 : 1;
      if (w === 0 || w === 1) this.wins[w]++;
      const ko = a.hp <= 0 || b.hp <= 0;
      this.msg = ko ? 'ضربة قاضية!' : 'انتهى الوقت';
      this.sub = w < 0 ? 'تعادل' : 'تفوز الجولة: ' + this.P[w].name;
    }
    this.hooks.onPhaseChange?.('end');
  }

  private after() {
    if (this.wins[0] >= 2 || this.wins[1] >= 2) {
      if (this.mode === 'online') {
        const winnerSlot: 0 | 1 | -1 = this.wins[0] > this.wins[1] ? 0 : this.wins[1] > this.wins[0] ? 1 : -1;
        this.G = 'menu';
        this.hooks.onPhaseChange?.('menu');
        this.hooks.onMatchEndOnline?.(winnerSlot, [this.wins[0], this.wins[1]]);
        return;
      }

      const playerWon = this.wins[0] >= 2;
      if (this.mode === 1 && playerWon && this.campaignPos < this.campaignOpps.length - 1) {
        this.campaignPos++;
        this.op = this.campaignOpps[this.campaignPos];
        this.wins = [0, 0];
        this.round = 1;
        this.newRound();
        this.pop = { t: 'الخصم التالي: ' + CH[this.op].n, col: '#ffc83d', l: 115, l0: 115 };
        return;
      }
      this.emitVoice({ kind: 'stopVoices' });
      this.G = 'menu';
      const defeatedLabel = this.mode === '1v2' ? `${CH[this.op].n} و${CH[this.op2].n}` : '';
      const p1Name = this.P[0]?.name ?? CH[this.sel].n;
      this.P = this.createPlayers();
      this.hooks.onPhaseChange?.('menu');
      this.hooks.onMenuUpdate?.({
        visible: true,
        title:
          this.mode === '1v2'
            ? playerWon
              ? 'انتصرت 1 ضد 2!'
              : 'هزيمة أمام الخصمين'
            : this.mode === 1 && playerWon
              ? 'أكملت التحدي!'
              : playerWon
                ? 'يفوز ' + p1Name + '!'
                : 'خسرت التحدي',
        subtitle:
          this.mode === '1v2'
            ? playerWon
              ? `تغلبت على ${defeatedLabel} بمفردك! النتيجة ${this.wins[0]} مقابل ${this.wins[1]}.`
              : `تغلب عليك ${defeatedLabel} (${this.wins[0]} مقابل ${this.wins[1]}). اختر مقاتلك وحاول مجدداً.`
            : this.mode === 1
              ? playerWon
                ? 'هزمت جميع المقاتلين المنافسين. بطل الحلبة!'
                : 'انتهى التحدي. اختر مقاتلاً وحاول من جديد.'
              : 'النتيجة ' + this.wins[0] + ' مقابل ' + this.wins[1] + '. ابدأ جولة جديدة.',
        btn1Label: 'إعادة التحدي',
        btn2Label: 'لاعبان على الكيبورد',
      });
    } else {
      this.round++;
      this.newRound();
    }
  }

  private burst(a: Fighter, b: Fighter, blk: boolean, bf: boolean) {
    const x = b.x - a.f * 10;
    const y = b.y - 80;
    const col = CH[a.ch].fx;
    const R = Math.random;

    this.pushSp({ t: 'r', x, y, vx: 0, vy: 0, r: 8, g: blk ? 4 : 9, l: 14, l0: 14, c: blk ? '#64d2ff' : '#ffffff' });
    if (!blk) {
      this.pushSp({ t: 'r', x, y, vx: 0, vy: 0, r: 4, g: 6, l: 18, l0: 18, c: col });
    }
    if (bf) {
      this.pushSp(
        { t: 'r', x, y, vx: 0, vy: 0, r: 6, g: 14, l: 18, l0: 18, c: '#000000' },
        { t: 'r', x, y, vx: 0, vy: 0, r: 4, g: 11, l: 20, l0: 20, c: '#ff2a2a' },
      );
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2 + R() * 0.3;
        const len = 70 + R() * 90;
        this.pushSp({
          t: 'sl',
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          r: 0,
          g: 0,
          x1: x,
          y1: y,
          x2: x + Math.cos(ang) * len,
          y2: y + Math.sin(ang) * len,
          w: 2.5 + R() * 2,
          dl: 0,
          l: 12,
          l0: 12,
          c: i % 2 ? '#ff2442' : '#100814',
        });
      }
    }

    for (let i = 0; i < (blk ? 7 : 16); i++) {
      this.pushSp({
        t: 'd',
        x,
        y: y + (R() - 0.5) * 30,
        vx: a.f * (2 + R() * 8) + R() * 4 - 2,
        vy: -R() * 6.5,
        r: 2 + R() * 3,
        g: 0,
        l: 22 + R() * 14,
        l0: 36,
        c: blk ? '#9ae8ff' : '#e8f7ff',
      });
    }
    for (let i = 0; i < (blk ? 2 : 7); i++) {
      this.pushSp({
        t: 'm',
        x: x + R() * 30 * a.f,
        y: y + R() * 40 - 10,
        vx: a.f * (1 + R() * 3),
        vy: -R(),
        r: 12,
        g: 2.2,
        l: 26,
        l0: 26,
        c: col,
      });
    }
    for (let i = 0; i < 8; i++) {
      this.pushSp({
        t: 'd',
        x: b.x + R() * 50 - 25,
        y: GY,
        vx: R() * 6 - 3,
        vy: -3 - R() * 7,
        r: 2 + R() * 2,
        g: 0,
        l: 30,
        l0: 30,
        c: '#ffffff',
      });
    }
  }

  public step(readInputs?: (a: Fighter, b: Fighter) => void) {
    if (this.paused) return;
    this.F++;
    this.shake *= 0.85;
    if (this.flash > 0) this.flash--;
    if (this.impactFrame > 0) this.impactFrame--;
    if (this.shat && ++this.shat.t > 60) this.shat = null;
    if (this.pop && --this.pop.l <= 0) this.pop = null;

    this.sp.forEach((s) => {
      if (s.dl && s.dl > 0) {
        s.dl--;
        return;
      }
      s.x += s.vx || 0;
      s.y += s.vy || 0;
      if (s.t === 'd') s.vy = (s.vy || 0) + 0.3;
      s.r += s.g;
      s.l--;
    });
    this.sp = this.sp.filter((s) => s.l > 0);

    this.ghosts.forEach((gh) => gh.l--);
    this.ghosts = this.ghosts.filter((gh) => gh.l > 0);

    this.portals.forEach((pt) => pt.l--);
    this.portals = this.portals.filter((pt) => pt.l > 0);

    for (let i = 0; i < this.P.length; i++) {
      this.P[i].prevX = this.P[i].x;
      this.P[i].prevY = this.P[i].y;
    }

    if (this.hitstop > 0) {
      this.hitstop--;
      return;
    }

    if (this.G === 'menu' || this.G === 'intro') {
      if (this.G === 'intro') {
        if (this.ic === 45) {
          this.emitSfx('round_start', 400);
        }
        if (--this.ic <= 0) {
          this.G = 'fight';
          this.hooks.onPhaseChange?.('fight');
        }
      }
      return;
    }

    const [a, b, c] = this.P;
    if (this.G === 'fight') {
      readInputs?.(a, b);
      if (this.mode === 1) this.ai(b, a);
      else if (this.mode === '1v2') {
        if (b && b.st !== 'ko') this.ai(b, a);
        if (c && c.st !== 'ko') this.ai(c, a);
      }
      if (this.F % 60 === 0 && (!this.dom || this.dom.o.ch === 3 || this.dom.o.ch === 6) && !this.cl) this.tm--;
    } else {
      this.P.forEach((p) => {
        (Object.keys(p.inp) as InputKey[]).forEach((k) => {
          p.inp[k] = 0;
        });
      });
    }

    if (this.dom && this.dom.o.ch !== 3 && this.dom.o.ch !== 6) {
      this.domStep();
      if (this.dom && this.dom.v.ch === 5) {
        this.updateFighter(this.dom.v, this.dom.o);
      }
    } else {
      if (this.dom && (this.dom.o.ch === 3 || this.dom.o.ch === 6)) {
        const d = this.dom;
        if (d.t < 30 && d.v.st !== 'ko' && d.v.inp.x && d.v.m >= 100) {
          this.startClash(d.o, d.v);
        } else if (d.v.ch === 2 && d.v.st !== 'ko' && d.t >= 3 && (d.v.inp.b || d.v.inp.x)) {
          this.breakDom(d.o, d.v);
        } else if (d.v.ch === 5 && d.v.st !== 'ko' && d.t >= 3 && d.v.inp.x) {
          this.breakDom(d.o, d.v);
        } else {
          d.t++;
          if (d.o.ch === 3 && d.t >= YUJI_DOM_DURATION) {
            this.dom = null;
          } else if (d.o.ch === 6 && d.t >= MEGUMI_DOM_DURATION) {
            this.shatterMegumiDom(d.o);
          }
        }
      }
      if (!this.dom || this.dom.o.ch === 3 || this.dom.o.ch === 6) {
        for (const p of this.P) {
          this.updateFighter(p, this.nearestEnemy(p));
        }
        if (this.allyMah && this.dom?.o.ch === 6) {
          this.allyMah.prevX = this.allyMah.x;
          this.allyMah.prevY = this.allyMah.y;
          const mahTarget = this.nearestEnemy(this.allyMah);
          if (this.G === 'fight') this.ai(this.allyMah, mahTarget);
          this.updateFighter(this.allyMah, mahTarget);
        }
      }
    }
    this.prStep();
    if ((!this.dom || this.dom.o.ch === 3 || this.dom.o.ch === 6) && !this.cl && this.G === 'fight') {
      this.mhStep();
    }

    if (this.cl) {
      this.cl.t++;
      const pair = this.clashFighters ?? [a, b];
      if (this.F % 3 === 0) {
        pair.forEach((p, idx) =>
          this.pushSp({
            t: 'm',
            x: p.x + (Math.random() - 0.5) * 50,
            y: p.y - 10,
            vx: 0,
            vy: -2.2,
            r: 9,
            g: -0.2,
            l: 22,
            l0: 22,
            c: idx ? '#ff3a5a' : '#b45cff',
          }),
        );
      }
      if (pair[0].hp <= 0 || pair[1].hp <= 0 || this.cl.t > 1500) {
        this.endClash();
      }
    }

    for (let i = 0; i < this.P.length; i++) {
      for (let j = i + 1; j < this.P.length; j++) {
        const fi = this.P[i]!;
        const fj = this.P[j]!;
        if (fi.st === 'ko' || fj.st === 'ko') continue;
        const sepMin = this.teamOf(fi) === this.teamOf(fj) ? 40 : 48;
        const dx = fj.x - fi.x;
        if (Math.abs(dx) < sepMin && Math.abs(fi.y - fj.y) < 60) {
          const push = ((sepMin - Math.abs(dx)) / 2) * Math.sign(dx || 1);
          fi.x = Math.max(ARENA_PAD, fi.x - push);
          fj.x = Math.min(AW - ARENA_PAD, fj.x + push);
        } else if (this.teamOf(fi) !== this.teamOf(fj) && Math.abs(dx) > MAX_SEP) {
          const pull = ((Math.abs(dx) - MAX_SEP) / 2) * Math.sign(dx);
          fi.x += pull;
          fj.x -= pull;
        }
      }
    }
    this.P.forEach((p) => {
      p.x = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, p.x));
    });

    if (this.allyMah && this.dom?.v) {
      const v = this.nearestEnemy(this.allyMah);
      const mdx = v.x - this.allyMah.x;
      if (Math.abs(mdx) < 46 && Math.abs(this.allyMah.y - v.y) < 60) {
        const push = (46 - Math.abs(mdx)) * 0.5 * Math.sign(mdx || 1);
        this.allyMah.x = Math.max(ARENA_PAD, Math.min(AW - ARENA_PAD, this.allyMah.x - push));
      } else if (Math.abs(mdx) > MAX_SEP * 0.9) {
        this.allyMah.x += (Math.abs(mdx) - MAX_SEP * 0.9) * 0.4 * Math.sign(mdx);
      }
      if (this.allyMah.cbT > 0) this.allyMah.cbT--;
    }

    this.P.forEach((p) => {
      if (p.cbT > 0) p.cbT--;
      p.vis = p.vis > p.hp ? p.vis + (p.hp - p.vis) * 0.06 : p.hp;
    });

    const p1Dead = a.hp <= 0;
    const team2Dead = this.mode === '1v2' ? b.hp <= 0 && (!c || c.hp <= 0) : b.hp <= 0;
    if (this.G === 'fight' && (p1Dead || team2Dead || this.tm <= 0)) {
      this.endRound();
    } else if (this.G === 'end' && --this.ic <= 0) {
      this.after();
    }
  }
}

export function emptyInput(): InputState {
  return { l: 0, r: 0, u: 0, b: 0, p: 0, k: 0, s: 0, x: 0 };
}
