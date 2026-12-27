export type CharId = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type ArenaId = 'rooftop' | 'shrine';
export type InputKey = 'l' | 'r' | 'u' | 'b' | 'p' | 'k' | 's' | 'x';
export type FighterState =
  | 'idle'
  | 'walk'
  | 'jump'
  | 'block'
  | 'p'
  | 'k'
  | 's'
  | 'c1'
  | 'c2'
  | 'bf'
  | 'x'
  | 'hit'
  | 'ko'
  | 'purple'
  | 'shadow';

export type ProjectileType =
  | 'red'
  | 'blue'
  | 'purple'
  | 'fuga'
  | 'blood'
  | 'heart'
  | 'love_beam'
  | 'dog'
  | 'hawk'
  | 'shadow_spear'
  | 'todo_stone'
  | 'ki'
  | 'kamehameha';

export interface MoveSpec {
  lab: string;
  d: number;
  s: number;
  ty?: 'proj' | 'melee' | 'toji';
  pt?: ProjectileType;
  dmg?: number;
  kb?: number;
  spd?: number;
  stn?: number;
  r?: number;
  pull?: number;
  big?: number;
  home?: number;
  aim?: number;
  sz?: number;
  hb?: number;
  pierce?: number;
  bleed?: number;
  kick?: number;
  clash?: number;
  noMeter?: number;
  dash?: number;
}

export interface CharacterSpec {
  id: CharId;
  n: string;
  kanji: string;
  title: string;
  kind: 'blind' | 'horn' | 'toji' | 'itadori' | 'kitty' | 'mahoraga' | 'megumi' | 'todo' | 'goku';
  hair: string;
  top: string;
  top2: string;
  pant: string;
  skin: string;
  acc: string;
  fx: string;
  w: number;
  shoe: string;
}

export type InputState = Record<InputKey, number>;

export interface Fighter {
  ch: CharId;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  f: 1 | -1;
  hp: number;
  vis: number;
  m: number;
  st: FighterState;
  t: number;
  hit: number;
  col: string;
  name: string;
  bleed: number;
  ab: number;
  cd: number;
  cb: number;
  cbT: number;
  pcd: number;
  pt: number;
  bz: number;
  bc: number;
  dtp: number;
  tpd: number;
  lr: number;
  ll: number;
  aiz: number;
  sh: number;
  sht: number;
  inv: number;
  bdir: number;
  bnx: 0 | 'kick' | 'back' | 'behind';
  zx: number;
  aj: number;
  lu: number;
  sx: number;
  swcd: number;
  kickcd: number;
  bfcd: number;
  healcd: number;
  skycd: number;
  wingT: number;
  mahAtkCd: number;
  dogCd: number;
  kittyHeartT: number;
  todoStoneCd: number;
  atkSeq: number;
  lastHitMove: string | null;
  lastHitAtkSeq: number;
  wheelAngle: number;
  isAlly?: boolean;
  fall: number;
  hitFlash: number;
  bufKey: InputKey | null;
  bufT: number;
  wasAir: boolean;
  bfUsed: boolean;
  inp: InputState;
}

export interface Projectile {
  x: number;
  y: number;
  px: number;
  py: number;
  f: 1 | -1;
  o: Fighter;
  b: Fighter;
  m: MoveSpec;
  l: number;
  l0: number;
  vx: number;
  vy: number;
  atkSeq?: number;
  swappedHit?: boolean;
}

export interface DomainState {
  o: Fighter;
  v: Fighter;
  t: number;
}

export interface ClashState {
  t: number;
  h: [number, number];
}

export interface MahoragaState {
  o: Fighter;
  b: Fighter;
  side: 1 | -1;
  t: number;
  x: number;
}

export interface Afterimage {
  x: number;
  y: number;
  f: 1 | -1;
  ch: CharId;
  color: string;
  l: number;
  l0: number;
  lean: number;
}

export interface Particle {
  t: 'r' | 'd' | 'm' | 'sl' | 'sz' | 'arc' | 'bolt';
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  r: number;
  g: number;
  l: number;
  l0: number;
  c: string;
  dl?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  w?: number;
  a0?: number;
  a1?: number;
  cw?: boolean;
  pts?: [number, number][];
}

export interface ShadowPortal {
  x: number;
  y: number;
  l: number;
  l0: number;
  col: string;
  dir: 1 | -1;
  ground?: boolean;
}

export interface ShatterShard {
  x: number;
  y: number;
  v: [number, number][];
  vx: number;
  vy: number;
  sp: number;
  c: string;
}

export interface ShatterState {
  t: number;
  sh: ShatterShard[];
}

export interface PopupBanner {
  t: string;
  sub?: string;
  col?: string;
  l: number;
  l0: number;
}

export type PadSettingKey = 'sL' | 'xL' | 'yL' | 'sR' | 'xR' | 'yR';
export type PadSettings = Record<PadSettingKey, number>;

export type GameMode = 1 | 2 | 'online' | '1v2';
export type GamePhase = 'menu' | 'intro' | 'fight' | 'end';
export type DomainButtonMode = 'none' | 'bf' | 'dom';

export type CombatSfxKind =
  | 'punch'
  | 'cleave'
  | 'heavy'
  | 'blade'
  | 'dash'
  | 'projectile'
  | 'proj_red'
  | 'proj_blue'
  | 'proj_fuga'
  | 'proj_blood'
  | 'proj_heart'
  | 'love_beam'
  | 'heal'
  | 'purple_charge'
  | 'purple_release'
  | 'hit'
  | 'hit_heavy'
  | 'block'
  | 'blackflash'
  | 'domain'
  | 'clash'
  | 'break'
  | 'jump'
  | 'double_jump'
  | 'land'
  | 'shadow'
  | 'mahoraga_slash'
  | 'adapt'
  | 'wings'
  | 'dog_howl'
  | 'hawk_cry'
  | 'shadow_spear'
  | 'clap'
  | 'ki_blast'
  | 'kamehameha'
  | 'ko'
  | 'round_start'
  | 'ui_select';

export interface MenuOverlayInfo {
  visible: boolean;
  title: string;
  subtitle: string;
  btn1Label: string;
  btn2Label: string;
}

export interface NetVoiceEvent {
  kind: 'domain' | 'toji' | 'stopVoices' | 'stopBlade';
  ch?: CharId;
}

export interface NetSfxEvent {
  kind: CombatSfxKind;
  x: number;
}

export interface NetProjectileSnapshot {
  x: number;
  y: number;
  px: number;
  py: number;
  f: 1 | -1;
  oIdx: number;
  bIdx: number;
  m: MoveSpec;
  l: number;
  l0: number;
  vx: number;
  vy: number;
  atkSeq?: number;
  swappedHit?: boolean;
}

export interface NetFighterSnapshot {
  ch: CharId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  f: 1 | -1;
  hp: number;
  m: number;
  st: FighterState;
  t: number;
  hit: number;
  col: string;
  name: string;
  bleed: number;
  cb: number;
  cbT: number;
  pcd: number;
  pt: number;
  bz: number;
  bc: number;
  inv: number;
  bnx: 0 | 'kick' | 'back' | 'behind';
  zx: number;
  aj: number;
  sx: number;
  swcd: number;
  kickcd: number;
  bfcd: number;
  healcd: number;
  skycd: number;
  wingT: number;
  mahAtkCd: number;
  dogCd: number;
  kittyHeartT: number;
  todoStoneCd: number;
  atkSeq: number;
  wheelAngle: number;
  isAlly?: boolean;
  fall: number;
  hitFlash: number;
  bfUsed: boolean;
  sh: number;
  sht: number;
}

export interface NetStateSnapshot {
  F: number;
  G: GamePhase;
  ic: number;
  tm: number;
  round: number;
  wins: [number, number];
  msg: string;
  sub: string;
  shake: number;
  flash: number;
  impactFrame: number;
  hitstop: number;
  megumiSummonedInDom: boolean;
  P: [NetFighterSnapshot, NetFighterSnapshot];
  allyMah: NetFighterSnapshot | null;
  dom: { oIdx: number; vIdx: number; t: number } | null;
  cl: ClashState | null;
  mh: { oIdx: number; bIdx: number; side: 1 | -1; t: number; x: number } | null;
  pr: NetProjectileSnapshot[];
  pop: PopupBanner | null;
}

export interface NetBroadcastEvents {
  sfx: NetSfxEvent[];
  voices: NetVoiceEvent[];
  sp: Particle[];
  ghosts: Afterimage[];
  portals: ShadowPortal[];
  shat: ShatterState | null;
}

export interface RoomPlayerView {
  slot: 0 | 1;
  name: string;
  connected: boolean;
  ready: boolean;
  char: CharId | null;
}

export interface RoomView {
  id: string;
  isPublic: boolean;
  arena: ArenaId;
  status: 'lobby' | 'playing' | 'ended';
  players: [RoomPlayerView | null, RoomPlayerView | null];
  lastResult: {
    winnerSlot: 0 | 1 | -1;
    wins: [number, number];
    chars: [CharId, CharId];
  } | null;
}
