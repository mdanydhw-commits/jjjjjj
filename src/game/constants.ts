import type { ArenaId, CharId, CharacterSpec, InputKey, MoveSpec, PadSettings, ProjectileType } from './types';

export const W = 800;
export const H = 450;
export const GY = 370;
export const AW = 2200;
export const AW_HALF = AW / 2;
export const ARENA_PAD = 80;
export const MAX_SEP = 1020;
export const HPS = 0.55;

export interface ArenaSpec {
  id: ArenaId;
  name: string;
  subtitle: string;
  accent: string;
  bgGradient: string;
}

export const ARENAS: ArenaSpec[] = [
  {
    id: 'rooftop',
    name: 'سطح ناطحة السحاب',
    subtitle: 'مهبط واسع فوق أفق المدينة',
    accent: '#59c8ff',
    bgGradient: 'linear-gradient(135deg, #2564c0 0%, #7cbcf3 100%)',
  },
  {
    id: 'shrine',
    name: 'معبد القمر الليلي',
    subtitle: 'ساحة ضريح واسعة تحت ضوء البدر',
    accent: '#ff6a8a',
    bgGradient: 'linear-gradient(135deg, #1b143b 0%, #6b1d4a 100%)',
  },
];

export const CH: CharacterSpec[] = [
  {
    id: 0,
    n: 'غوجو',
    kanji: '五',
    title: 'أقوى مستعمل للّامحدود',
    kind: 'blind',
    hair: '#f2f6ff',
    top: '#151624',
    top2: '#2e3a60',
    pant: '#191b2a',
    skin: '#f2cfb4',
    acc: '#59c8ff',
    fx: '#59c8ff',
    w: 22,
    shoe: '#14141a',
  },
  {
    id: 1,
    n: 'سوكونا',
    kanji: '宿',
    title: 'ملك اللعنات',
    kind: 'horn',
    hair: '#e07a8a',
    top: '#e4e6f0',
    top2: '#7a1f34',
    pant: '#1a1a22',
    skin: '#e0a98a',
    acc: '#ff3a3a',
    fx: '#ff3a3a',
    w: 24,
    shoe: '#5f4938',
  },
  {
    id: 2,
    n: 'توجي',
    kanji: '甚',
    title: 'قاتل السحرة',
    kind: 'toji',
    hair: '#14151c',
    top: '#21262e',
    top2: '#3a404a',
    pant: '#17191f',
    skin: '#e4b797',
    acc: '#7cffa0',
    fx: '#7cffa0',
    w: 24,
    shoe: '#e8ebf2',
  },
  {
    id: 3,
    n: 'إيتادوري',
    kanji: '虎',
    title: 'مُتقن البلاك فلاش',
    kind: 'itadori',
    hair: '#f49097',
    top: '#181b2b',
    top2: '#c62838',
    pant: '#181b2b',
    skin: '#f0c5a5',
    acc: '#ff3a5a',
    fx: '#ff3a5a',
    w: 23,
    shoe: '#c62838',
  },
  {
    id: 4,
    n: 'هلو كيتي',
    kanji: '恋',
    title: 'ضيفة منطقة القلوب',
    kind: 'kitty',
    hair: '#ffffff',
    top: '#ff5ca8',
    top2: '#ff2468',
    pant: '#ff7ec0',
    skin: '#ffffff',
    acc: '#ff70b8',
    fx: '#ff70b8',
    w: 21,
    shoe: '#ff3d8b',
  },
  {
    id: 5,
    n: 'ماهوراغا',
    kanji: '魔',
    title: 'الجنرال المتكيّف',
    kind: 'mahoraga',
    hair: '#f2f6ff',
    top: '#eceff7',
    top2: '#f3cc5c',
    pant: '#181822',
    skin: '#eceff7',
    acc: '#ffffff',
    fx: '#f2f6ff',
    w: 27,
    shoe: '#15151e',
  },
  {
    id: 6,
    n: 'ميغومي',
    kanji: '伏',
    title: 'وريث الظلال العشرة',
    kind: 'megumi',
    hair: '#151926',
    top: '#171b2c',
    top2: '#294878',
    pant: '#171b2c',
    skin: '#f0cbb0',
    acc: '#38d2ff',
    fx: '#38d2ff',
    w: 21,
    shoe: '#14151e',
  },
  {
    id: 7,
    n: 'تودو',
    kanji: '東',
    title: 'أستاذ بوغي ووغي',
    kind: 'todo',
    hair: '#17161e',
    top: '#dfb294',
    top2: '#6d30e8',
    pant: '#1a1b26',
    skin: '#dfb294',
    acc: '#47f3ff',
    fx: '#47f3ff',
    w: 27,
    shoe: '#15151e',
  },
  {
    id: 8,
    n: 'غوكو',
    kanji: '悟',
    title: 'محارب السايان الخارق',
    kind: 'goku',
    hair: '#ffd83b',
    top: '#ff6a1a',
    top2: '#1d4ed8',
    pant: '#ff6a1a',
    skin: '#f2caa8',
    acc: '#3de0ff',
    fx: '#ffd83b',
    w: 24,
    shoe: '#1d4ed8',
  },
];

export const M1: Record<InputKey, string[]> = {
  l: ['KeyA'],
  r: ['KeyD'],
  u: ['KeyW'],
  b: ['KeyS'],
  p: ['KeyJ'],
  k: ['KeyK'],
  s: ['KeyL'],
  x: ['KeyI'],
};

export const M2: Record<InputKey, string[]> = {
  l: ['ArrowLeft'],
  r: ['ArrowRight'],
  u: ['ArrowUp'],
  b: ['ArrowDown'],
  p: ['Digit1', 'Numpad1'],
  k: ['Digit2', 'Numpad2'],
  s: ['Digit3', 'Numpad3'],
  x: ['Digit4', 'Numpad4'],
};

export const AA: Record<CharId, Record<'p' | 'k' | 's' | 'x' | 'c1' | 'c2', MoveSpec>> = {
  0: {
    p: { lab: 'الأحمر', d: 8, s: 3, ty: 'proj', pt: 'red', dmg: 8, kb: 16, spd: 30, stn: 16 },
    k: { lab: 'الأزرق', d: 10, s: 4, ty: 'proj', pt: 'blue', dmg: 6, kb: 0, spd: 18, pull: 1, stn: 22 },
    s: {
      lab: 'البنفسجي',
      d: 48,
      s: 26,
      ty: 'proj',
      pt: 'purple',
      dmg: 40,
      kb: 22,
      spd: 16,
      big: 1,
      home: 1,
      sz: 1.5,
      hb: 1.7,
      stn: 34,
    },
    c1: { lab: 'وميض الاندفاع', d: 26, s: 8, ty: 'melee', kick: 1, dmg: 18, kb: 26, r: 145, pierce: 1, stn: 24, dash: 13 },
    c2: { lab: 'انفجار الساحق', d: 30, s: 10, ty: 'melee', big: 1, dmg: 22, kb: 28, r: 185, stn: 28 },
    x: { lab: 'المجال', d: 1, s: 1 },
  },
  1: {
    p: { lab: 'القطع', d: 20, s: 7, ty: 'melee', dmg: 15, kb: 8, r: 240, pierce: 1, stn: 14 },
    k: { lab: 'فوغا', d: 46, s: 26, ty: 'proj', pt: 'fuga', dmg: 20, kb: 18, spd: 12, big: 1, aim: 1, stn: 26 },
    s: {
      lab: 'الدم',
      d: 26,
      s: 10,
      ty: 'proj',
      pt: 'blood',
      dmg: 11,
      kb: 8,
      spd: 14,
      bleed: 1,
      big: 1,
      sz: 1.6,
      stn: 18,
    },
    c1: { lab: 'شبكة التفكيك', d: 28, s: 8, ty: 'melee', pierce: 1, big: 1, dmg: 22, kb: 22, r: 230, stn: 24 },
    c2: {
      lab: 'شق العالم',
      d: 34,
      s: 12,
      ty: 'proj',
      pt: 'blood',
      big: 1,
      pierce: 1,
      dmg: 24,
      kb: 20,
      spd: 18,
      sz: 1.85,
      hb: 1.45,
      stn: 26,
    },
    x: { lab: 'المجال', d: 1, s: 1 },
  },
  2: {
    p: { lab: 'ضربة السيف', d: 34, s: 1, ty: 'toji', dmg: 24, kb: 8, stn: 24, pierce: 1, r: 240 },
    k: { lab: 'ركلة', d: 26, s: 6, ty: 'melee', kick: 1, dmg: 14, kb: 36, r: 95, stn: 26 },
    s: { lab: 'تنقّل', d: 1, s: 1 },
    c1: { lab: 'سلسلة المئة ميل', d: 28, s: 8, ty: 'melee', pierce: 1, big: 1, dmg: 20, kb: 22, r: 260, stn: 24, dash: 15 },
    c2: { lab: 'ركلة الإعصار', d: 26, s: 7, ty: 'melee', kick: 1, dmg: 18, kb: 32, r: 125, stn: 26, dash: 8 },
    x: { lab: 'كسر المجال', d: 1, s: 1 },
  },
  3: {
    p: { lab: 'بلاك فلاش', d: 22, s: 7, ty: 'melee', big: 1, dmg: 22, kb: 47, r: 135, pierce: 1, stn: 28, dash: 10 },
    k: { lab: 'اللكمة الزرقاء', d: 26, s: 5, ty: 'melee', dmg: 11, kb: 18, r: 140, pierce: 1, stn: 24, dash: 18 },
    s: { lab: 'ركلة مانجي', d: 24, s: 7, ty: 'melee', kick: 1, dmg: 16, kb: 24, r: 130, stn: 24, dash: 14 },
    c1: { lab: 'وابل اللعنات', d: 28, s: 6, ty: 'melee', big: 1, dmg: 24, kb: 22, r: 145, pierce: 1, stn: 28, dash: 13 },
    c2: { lab: 'تحطيم الأرض', d: 28, s: 10, ty: 'melee', big: 1, dmg: 22, kb: 28, r: 190, pierce: 1, stn: 28 },
    x: { lab: 'المجال', d: 1, s: 1 },
  },
  4: {
    p: { lab: 'قلوب', d: 20, s: 6, ty: 'proj', pt: 'heart', dmg: 6, kb: 10, spd: 16, stn: 14 },
    k: {
      lab: 'شعاع الحب',
      d: 26,
      s: 8,
      ty: 'proj',
      pt: 'love_beam',
      dmg: 18,
      kb: 22,
      spd: 30,
      big: 1,
      sz: 1.5,
      hb: 1.35,
      pierce: 1,
      stn: 24,
    },
    s: { lab: 'شفاء', d: 22, s: 8, ty: 'melee', stn: 10 },
    c1: { lab: 'وابل القلوب', d: 24, s: 7, ty: 'proj', pt: 'heart', dmg: 8, kb: 14, spd: 20, big: 1, sz: 1.4, stn: 20 },
    c2: { lab: 'قفزة الفيونكة', d: 24, s: 7, ty: 'melee', kick: 1, dmg: 17, kb: 26, r: 145, dash: 15, stn: 24 },
    x: { lab: 'المجال', d: 1, s: 1 },
  },
  5: {
    p: { lab: 'ضربة بيضاء', d: 18, s: 5, ty: 'melee', dmg: 14, kb: 12, r: 155, pierce: 1, stn: 18, dash: 14 },
    k: { lab: 'رفع السماء', d: 40, s: 6, ty: 'melee', dmg: 26, kb: 54, r: 145, pierce: 1, big: 1, stn: 34, dash: 16 },
    s: { lab: 'أجنحة السماء', d: 16, s: 3, ty: 'melee', stn: 10 },
    c1: { lab: 'قطع التكيّف', d: 24, s: 6, ty: 'melee', dmg: 21, kb: 18, r: 185, pierce: 1, big: 1, stn: 24, dash: 16 },
    c2: { lab: 'انقضاض السماء', d: 26, s: 8, ty: 'melee', dmg: 23, kb: 32, r: 190, pierce: 1, big: 1, kick: 1, stn: 28, dash: 10 },
    x: { lab: 'كسر المجال', d: 1, s: 1 },
  },
  6: {
    p: { lab: 'كلاب بيضاء', d: 20, s: 6, ty: 'proj', pt: 'dog', dmg: 5, kb: 12, spd: 21, aim: 1, sz: 1.35, hb: 1.3, stn: 20 },
    k: { lab: 'صقر ضخم', d: 28, s: 8, ty: 'proj', pt: 'hawk', dmg: 10, kb: 18, spd: 19, big: 1, aim: 1, sz: 1.75, hb: 1.5, pierce: 1, stn: 26 },
    s: { lab: 'رماح الظل', d: 24, s: 7, ty: 'proj', pt: 'shadow_spear', dmg: 5, kb: 12, spd: 24, pierce: 1, sz: 1.25, stn: 20 },
    c1: { lab: 'الكلبان', d: 26, s: 6, ty: 'proj', pt: 'dog', dmg: 6, kb: 16, spd: 24, big: 1, aim: 1, sz: 1.5, hb: 1.4, pierce: 1, stn: 24 },
    c2: { lab: 'انقضاض نوي', d: 30, s: 8, ty: 'proj', pt: 'hawk', dmg: 12, kb: 24, spd: 22, big: 1, home: 1, sz: 2.0, hb: 1.65, pierce: 1, stn: 28 },
    x: { lab: 'المجال', d: 1, s: 1 },
  },
  7: {
    p: { lab: 'لكمة تودو', d: 20, s: 6, ty: 'melee', dmg: 14, kb: 18, r: 132, pierce: 1, stn: 22, dash: 12 },
    k: { lab: 'ركلة تودو', d: 24, s: 7, ty: 'melee', kick: 1, dmg: 16, kb: 28, r: 138, stn: 24, dash: 14 },
    s: { lab: 'حصاة بوغي ووغي', d: 18, s: 5, ty: 'proj', pt: 'todo_stone', dmg: 6, kb: 8, spd: 28, pierce: 1, sz: 1.3, hb: 1.3, stn: 14 },
    c1: { lab: 'اليد والرجل', d: 26, s: 7, ty: 'melee', kick: 1, big: 1, dmg: 23, kb: 30, r: 156, pierce: 1, stn: 26, dash: 15 },
    c2: { lab: 'بلاك فلاش تودو', d: 28, s: 8, ty: 'melee', kick: 1, big: 1, dmg: 26, kb: 34, r: 165, pierce: 1, stn: 28, dash: 14 },
    x: { lab: 'المجال', d: 1, s: 1 },
  },
  8: {
    p: { lab: 'لكمة التنين', d: 18, s: 5, ty: 'melee', dmg: 12, kb: 16, r: 136, pierce: 1, stn: 20, dash: 14 },
    k: { lab: 'كاميهاميها', d: 30, s: 10, ty: 'proj', pt: 'kamehameha', dmg: 20, kb: 26, spd: 29, big: 1, sz: 1.55, hb: 1.4, pierce: 1, stn: 26 },
    s: { lab: 'كرات الكي', d: 22, s: 6, ty: 'proj', pt: 'ki', dmg: 5, kb: 10, spd: 24, aim: 1, sz: 1.25, stn: 16 },
    c1: { lab: 'ركلة النيزك', d: 26, s: 7, ty: 'melee', kick: 1, big: 1, dmg: 21, kb: 30, r: 152, pierce: 1, stn: 26, dash: 15 },
    c2: { lab: 'الغريزة الفائقة', d: 28, s: 7, ty: 'melee', big: 1, dmg: 25, kb: 28, r: 175, pierce: 1, stn: 28, dash: 16 },
    x: { lab: 'المجال', d: 1, s: 1 },
  },
};

export const BF_MIN = 65;
export const TELEPORT_CD = 60;
export const YUJI_BF_CD = 90;
export const YUJI_DOM_DURATION = 300;
export const KITTY_HEAL_CD = 300;
export const KITTY_HEAL_AMOUNT = 12;
export const KITTY_HEART_STEP_DIST = 100;
export const KITTY_TP_CD = 36;
export const MAHORAGA_SKY_CD = 240;
export const MAHORAGA_WING_DURATION = 240;
export const MAHORAGA_ATK_CD = 90;
export const MEGUMI_DOG_CD = 120;
export const MEGUMI_DOM_DURATION = 240;
export const MEGUMI_PORTAL_DIST = 300;
export const MEGUMI_TP_CD = 36;
export const TODO_SWAP_CD = 54;
export const TODO_STONE_CD = 90;
export const TODO_STONE_LIFE = 90;
export const SUKUNA_PORTAL_DIST = 250;
export const BF_MOVE: MoveSpec = {
  lab: 'بلاك فلاش',
  d: 34,
  s: 12,
  ty: 'melee',
  dmg: 28,
  kb: 26,
  r: 95,
  stn: 36,
  pierce: 1,
  noMeter: 1,
  big: 1,
};

export const PC: Record<ProjectileType, string> = {
  red: '#ff3b3b',
  blue: '#3b8bff',
  purple: '#b45cff',
  fuga: '#ff8a2a',
  blood: '#c01020',
  heart: '#ff5ca8',
  love_beam: '#ff3d9a',
  dog: '#f4f8ff',
  hawk: '#ffd166',
  shadow_spear: '#38d2ff',
  todo_stone: '#47f3ff',
  ki: '#ffd83b',
  kamehameha: '#45d4ff',
};

export const PT = { split: 62, merge: 88, rel: 112, end: 140 };
export const MHM: MoveSpec = { lab: 'ماهوراغا', d: 34, s: 1, dmg: 36, kb: 16, stn: 34 };
export const MHO = 52;

export const DEFAULT_PAD: PadSettings = {
  sL: 1,
  xL: 0,
  yL: 0,
  sR: 1,
  xR: 0,
  yR: 0,
};
