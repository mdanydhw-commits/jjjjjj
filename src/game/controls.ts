import type { InputKey } from './types';

export type ActionId =
  | 'left'
  | 'right'
  | 'jump'
  | 'block'
  | 'light'
  | 'heavy'
  | 'dash'
  | 'special'
  | 'domain'
  | 'pause';

export type InputDevice = 'keyboard' | 'ps4' | 'touch';
export type GraphicsQuality = 'low' | 'medium' | 'high';
export type TouchVisibilityMode = 'auto' | 'show' | 'hide';

export interface ControlBindings {
  keyboard: Record<ActionId, string[]>;
  gamepad: Record<ActionId, number[]>;
}

export const ACTION_META: { id: ActionId; labelAr: string; shortAr: string }[] = [
  { id: 'left', labelAr: 'تحرك يسار', shortAr: 'يسار' },
  { id: 'right', labelAr: 'تحرك يمين', shortAr: 'يمين' },
  { id: 'jump', labelAr: 'قفز', shortAr: 'قفز' },
  { id: 'block', labelAr: 'صد / دفاع', shortAr: 'صدّ' },
  { id: 'light', labelAr: 'ضربة خفيفة سريعة', shortAr: 'خفيف' },
  { id: 'heavy', labelAr: 'ضربة ثقيلة', shortAr: 'ثقيل' },
  { id: 'dash', labelAr: 'اندفاع سريع / تفادي', shortAr: 'اندفاع' },
  { id: 'special', labelAr: 'حركة خاصة', shortAr: 'خاصة' },
  { id: 'domain', labelAr: 'توسعة المجال', shortAr: 'المجال' },
  { id: 'pause', labelAr: 'إيقاف مؤقت / الإعدادات', shortAr: 'إعدادات' },
];

export const DEFAULT_BINDINGS: ControlBindings = {
  keyboard: {
    left: ['KeyA', 'ArrowLeft'],
    right: ['KeyD', 'ArrowRight'],
    jump: ['Space', 'KeyW', 'ArrowUp'],
    block: ['KeyL', 'KeyQ', 'KeyS', 'ArrowDown'],
    light: ['KeyJ', 'Mouse0'],
    heavy: ['KeyK', 'Mouse2'],
    dash: ['ShiftLeft', 'ShiftRight'],
    special: ['KeyE', 'KeyU'],
    domain: ['KeyR', 'KeyF'],
    pause: ['Escape'],
  },
  // Standard DualShock 4 Mapping (Web Gamepad API 'standard')
  gamepad: {
    left: [14], // D-Pad Left (+ Left Stick X < -0.15)
    right: [15], // D-Pad Right (+ Left Stick X > 0.15)
    jump: [0, 12], // Cross (×) or D-Pad Up
    block: [4, 5, 13], // L1 / R1 or D-Pad Down
    light: [2], // Square (□)
    heavy: [3], // Triangle (△)
    dash: [1], // Circle (○)
    special: [6, 7], // L2 / R2
    domain: [10, 11], // L3 / R3 (+ L1 & R1 pressed together)
    pause: [9], // Options
  },
};

export const P2_KEYBOARD_BINDINGS: Record<InputKey, string[]> = {
  l: ['ArrowLeft'],
  r: ['ArrowRight'],
  u: ['ArrowUp'],
  b: ['ArrowDown'],
  p: ['Digit1', 'Numpad1'],
  k: ['Digit2', 'Numpad2'],
  s: ['Digit3', 'Numpad3'],
  x: ['Digit4', 'Numpad4'],
};

export const CONTROLS_STORAGE_KEY = 'hl_controls_v2';
export const QUALITY_STORAGE_KEY = 'hl_quality_v1';
export const TOUCH_MODE_STORAGE_KEY = 'hl_touch_mode_v1';
export const STICK_DEADZONE = 0.15;

export function cloneBindings(b: ControlBindings): ControlBindings {
  return {
    keyboard: {
      left: [...b.keyboard.left],
      right: [...b.keyboard.right],
      jump: [...b.keyboard.jump],
      block: [...b.keyboard.block],
      light: [...b.keyboard.light],
      heavy: [...b.keyboard.heavy],
      dash: [...b.keyboard.dash],
      special: [...b.keyboard.special],
      domain: [...b.keyboard.domain],
      pause: [...b.keyboard.pause],
    },
    gamepad: {
      left: [...b.gamepad.left],
      right: [...b.gamepad.right],
      jump: [...b.gamepad.jump],
      block: [...b.gamepad.block],
      light: [...b.gamepad.light],
      heavy: [...b.gamepad.heavy],
      dash: [...b.gamepad.dash],
      special: [...b.gamepad.special],
      domain: [...b.gamepad.domain],
      pause: [...b.gamepad.pause],
    },
  };
}

export function loadControlBindings(): ControlBindings {
  try {
    const raw = localStorage.getItem(CONTROLS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ControlBindings>;
      const next = cloneBindings(DEFAULT_BINDINGS);
      if (parsed.keyboard) {
        for (const key of Object.keys(next.keyboard) as ActionId[]) {
          if (Array.isArray(parsed.keyboard[key]) && parsed.keyboard[key].length > 0) {
            next.keyboard[key] = parsed.keyboard[key].filter((x): x is string => typeof x === 'string');
          }
        }
      }
      if (parsed.gamepad) {
        for (const key of Object.keys(next.gamepad) as ActionId[]) {
          if (Array.isArray(parsed.gamepad[key]) && parsed.gamepad[key].length > 0) {
            next.gamepad[key] = parsed.gamepad[key].filter((x): x is number => typeof x === 'number');
          }
        }
      }
      return next;
    }
  } catch {
    // ignore storage errors
  }
  return cloneBindings(DEFAULT_BINDINGS);
}

export function saveControlBindings(b: ControlBindings) {
  try {
    localStorage.setItem(CONTROLS_STORAGE_KEY, JSON.stringify(b));
  } catch {
    // ignore
  }
}

export function loadGraphicsQuality(): GraphicsQuality {
  try {
    const raw = localStorage.getItem(QUALITY_STORAGE_KEY);
    if (raw === 'low' || raw === 'medium' || raw === 'high') return raw;
  } catch {
    // ignore
  }
  // Safe, smooth 60 FPS default for mid-range laptops (Intel UHD 620 / 8GB RAM)
  return 'medium';
}

export function saveGraphicsQuality(q: GraphicsQuality) {
  try {
    localStorage.setItem(QUALITY_STORAGE_KEY, q);
  } catch {
    // ignore
  }
}

export function loadTouchVisibilityMode(): TouchVisibilityMode {
  try {
    const raw = localStorage.getItem(TOUCH_MODE_STORAGE_KEY);
    if (raw === 'auto' || raw === 'show' || raw === 'hide') return raw;
  } catch {
    // ignore
  }
  return 'auto';
}

export function saveTouchVisibilityMode(mode: TouchVisibilityMode) {
  try {
    localStorage.setItem(TOUCH_MODE_STORAGE_KEY, mode);
  } catch {
    // ignore
  }
}

export function applyDeadzone(raw: number, dz = STICK_DEADZONE): number {
  const abs = Math.abs(raw);
  if (abs <= dz) return 0;
  return Math.sign(raw) * ((abs - dz) / (1 - dz));
}

export function formatKeyCode(code: string): string {
  if (code === 'Mouse0') return 'LMB';
  if (code === 'Mouse2') return 'RMB';
  if (code === 'Mouse1') return 'MMB';
  if (code === 'Space') return 'Space';
  if (code === 'Escape') return 'Esc';
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'Shift';
  if (code === 'ControlLeft' || code === 'ControlRight') return 'Ctrl';
  if (code === 'AltLeft' || code === 'AltRight') return 'Alt';
  if (code === 'ArrowLeft') return '←';
  if (code === 'ArrowRight') return '→';
  if (code === 'ArrowUp') return '↑';
  if (code === 'ArrowDown') return '↓';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num' + code.slice(6);
  return code;
}

export function formatPs4Button(index: number): string {
  switch (index) {
    case 0:
      return '×';
    case 1:
      return '○';
    case 2:
      return '□';
    case 3:
      return '△';
    case 4:
      return 'L1';
    case 5:
      return 'R1';
    case 6:
      return 'L2';
    case 7:
      return 'R2';
    case 8:
      return 'Share';
    case 9:
      return 'Options';
    case 10:
      return 'L3';
    case 11:
      return 'R3';
    case 12:
      return '↑';
    case 13:
      return '↓';
    case 14:
      return '←';
    case 15:
      return '→';
    case 16:
      return 'PS';
    case 17:
      return 'Touch';
    default:
      return `B${index}`;
  }
}

export function getPs4ButtonColor(label: string): string {
  if (label === '□') return '#ff8bd8';
  if (label === '△') return '#2fe3a3';
  if (label === '○') return '#ff5d6c';
  if (label === '×') return '#6b9bff';
  if (label === 'L1' || label === 'R1' || label === 'L2' || label === 'R2') return '#ffc83d';
  return '#d8d2e8';
}
