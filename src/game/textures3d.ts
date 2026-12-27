import * as THREE from 'three';
import { CH } from './constants';
import type { CharId } from './types';

export interface MaterialPbrMaps {
  map: THREE.CanvasTexture;
  bumpMap?: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
}

export interface TextureSuite {
  skinBump: THREE.CanvasTexture;
  skinRoughness: THREE.CanvasTexture;
  fabricBump: THREE.CanvasTexture;
  fabricRoughness: THREE.CanvasTexture;
  hairMap: THREE.CanvasTexture;
  hairBump: THREE.CanvasTexture;
  damascusMap: THREE.CanvasTexture;
  damascusBump: THREE.CanvasTexture;
  goldMap: THREE.CanvasTexture;
  goldBump: THREE.CanvasTexture;
  wormMap: THREE.CanvasTexture;
  wormBump: THREE.CanvasTexture;
  bandageMap: THREE.CanvasTexture;
  rooftopDeck: MaterialPbrMaps;
  rooftopSkyscraper: MaterialPbrMaps;
  shrineStone: MaterialPbrMaps;
  shrineWood: MaterialPbrMaps;
  hospitalPlaza: MaterialPbrMaps;
  hospitalFacade: MaterialPbrMaps;
  megumiPool: MaterialPbrMaps;
  getFaceMap: (ch: CharId) => THREE.CanvasTexture;
  getTorsoMap: (ch: CharId) => THREE.CanvasTexture;
  getHairColoredMap: (ch: CharId) => THREE.CanvasTexture;
  getFabricColoredMap: (baseHex: string, pattern: 'twill' | 'gi' | 'hoodie' | 'kimono' | 'compression' | 'hakama') => THREE.CanvasTexture;
  dispose: () => void;
}

function makeRng(seed: number) {
  let z = seed || 1;
  return () => ((z = (z * 16807) % 2147483647) / 2147483647);
}

function hexToRgb(hex: string): [number, number, number] {
  const c = new THREE.Color(hex);
  return [Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)];
}

function shadeRgb(rgb: [number, number, number], mul: number, add = 0): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `rgb(${clamp(rgb[0] * mul + add)}, ${clamp(rgb[1] * mul + add)}, ${clamp(rgb[2] * mul + add)})`;
}

export function createTextureSuite(maxAnisotropy: number): TextureSuite {
  const tracked: THREE.Texture[] = [];
  const aniso = Math.min(8, Math.max(1, maxAnisotropy));

  const reg = (tex: THREE.CanvasTexture, srgb: boolean, repeatX = 1, repeatY = 1): THREE.CanvasTexture => {
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    if (repeatX !== 1 || repeatY !== 1) tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = aniso;
    tex.needsUpdate = true;
    tracked.push(tex);
    return tex;
  };

  // 1. Skin micro-pore bump & roughness maps
  const skinBump = (() => {
    const R = makeRng(101);
    const S = 256;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 4200; i++) {
      const v = 104 + Math.floor(R() * 48);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(R() * S, R() * S, 1.5, 1.5);
    }
    ctx.strokeStyle = 'rgba(155,155,155,0.16)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 45; i++) {
      const y = R() * S;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(S * 0.33, y + (R() - 0.5) * 14, S * 0.66, y + (R() - 0.5) * 14, S, y);
      ctx.stroke();
    }
    return reg(new THREE.CanvasTexture(c), false, 2, 2);
  })();

  const skinRoughness = (() => {
    const R = makeRng(103);
    const S = 256;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#7e7e7e';
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 1600; i++) {
      const v = 106 + Math.floor(R() * 44);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(R() * S, R() * S, 2 + R() * 3, 2 + R() * 3);
    }
    return reg(new THREE.CanvasTexture(c), false, 2, 2);
  })();

  // 2. Woven fabric twill bump & roughness maps
  const fabricBump = (() => {
    const R = makeRng(202);
    const S = 256;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#787878';
    ctx.fillRect(0, 0, S, S);
    ctx.strokeStyle = 'rgba(210,210,210,0.22)';
    ctx.lineWidth = 1.2;
    for (let i = -S; i < S * 2; i += 6) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + S, S);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(55,55,55,0.18)';
    for (let i = -S; i < S * 2; i += 6) {
      ctx.beginPath();
      ctx.moveTo(i, S);
      ctx.lineTo(i + S, 0);
      ctx.stroke();
    }
    for (let i = 0; i < 800; i++) {
      const v = 100 + Math.floor(R() * 55);
      ctx.fillStyle = `rgba(${v},${v},${v},0.16)`;
      ctx.fillRect(R() * S, R() * S, 2, 2);
    }
    return reg(new THREE.CanvasTexture(c), false, 3, 3);
  })();

  const fabricRoughness = (() => {
    const R = makeRng(209);
    const S = 256;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#b4b4b4';
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 1200; i++) {
      const v = 155 + Math.floor(R() * 50);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(R() * S, R() * S, 3, 3);
    }
    return reg(new THREE.CanvasTexture(c), false, 3, 3);
  })();

  // 3. Anisotropic Hair Strands (albedo neutral + bump)
  const hairMap = (() => {
    const R = makeRng(305);
    const S = 256;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#e8e8e8';
    ctx.fillRect(0, 0, S, S);
    for (let x = 0; x < S; x += 2) {
      const v = 190 + Math.floor(R() * 65);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, 0, 1 + R() * 1.5, S);
    }
    const shine = ctx.createLinearGradient(0, 0, 0, S);
    shine.addColorStop(0, 'rgba(255,255,255,0.22)');
    shine.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    shine.addColorStop(0.65, 'rgba(180,180,180,0.18)');
    shine.addColorStop(1, 'rgba(120,120,120,0.28)');
    ctx.fillStyle = shine;
    ctx.fillRect(0, 0, S, S);
    return reg(new THREE.CanvasTexture(c), true, 2, 1);
  })();

  const hairBump = (() => {
    const R = makeRng(309);
    const S = 256;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, S, S);
    for (let x = 0; x < S; x += 2) {
      const v = 90 + Math.floor(R() * 85);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, 0, 1.5, S);
    }
    return reg(new THREE.CanvasTexture(c), false, 2, 1);
  })();

  // 4. Damascus Folded Steel (Toji Spear + Mahoraga Blade)
  const damascusMap = (() => {
    const R = makeRng(401);
    const S = 256;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, S, S);
    g.addColorStop(0, '#c8d6e6');
    g.addColorStop(0.5, '#eef5fc');
    g.addColorStop(1, '#9fb3c9');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 5) {
      ctx.strokeStyle = y % 10 === 0 ? 'rgba(65,88,116,0.28)' : 'rgba(255,255,255,0.34)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = 0; x <= S; x += 16) {
        const yy = y + Math.sin(x * 0.06 + y * 0.08) * 5 + (R() - 0.5) * 2;
        if (x === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    return reg(new THREE.CanvasTexture(c), true, 1, 2);
  })();

  const damascusBump = (() => {
    const S = 256;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 5) {
      ctx.strokeStyle = y % 10 === 0 ? '#555555' : '#aaaaaa';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = 0; x <= S; x += 16) {
        const yy = y + Math.sin(x * 0.06 + y * 0.08) * 5;
        if (x === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    return reg(new THREE.CanvasTexture(c), false, 1, 2);
  })();

  // 5. Brushed Engraved Gold (Dharma Wheel & Jujutsu Buttons)
  const goldMap = (() => {
    const R = makeRng(505);
    const S = 256;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, S, S);
    g.addColorStop(0, '#f4cf62');
    g.addColorStop(0.5, '#ffe89c');
    g.addColorStop(1, '#c99322');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 240; i++) {
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,250,210,0.22)' : 'rgba(130,85,12,0.2)';
      ctx.lineWidth = 1;
      const y = R() * S;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(S, y + (R() - 0.5) * 4);
      ctx.stroke();
    }
    return reg(new THREE.CanvasTexture(c), true, 1, 1);
  })();

  const goldBump = (() => {
    const R = makeRng(508);
    const S = 256;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 180; i++) {
      const v = 105 + Math.floor(R() * 46);
      ctx.strokeStyle = `rgb(${v},${v},${v})`;
      ctx.beginPath();
      const y = R() * S;
      ctx.moveTo(0, y);
      ctx.lineTo(S, y);
      ctx.stroke();
    }
    return reg(new THREE.CanvasTexture(c), false, 1, 1);
  })();

  // 6. Cursed Inventory Worm segmented skin (Toji)
  const wormMap = (() => {
    const R = makeRng(601);
    const S = 256;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#8b75a8';
    ctx.fillRect(0, 0, S, S);
    for (let x = 0; x < S; x += 16) {
      const segGrad = ctx.createLinearGradient(x, 0, x + 16, 0);
      segGrad.addColorStop(0, '#5a4973');
      segGrad.addColorStop(0.5, '#a892c5');
      segGrad.addColorStop(1, '#5a4973');
      ctx.fillStyle = segGrad;
      ctx.fillRect(x, 0, 16, S);
    }
    for (let i = 0; i < 420; i++) {
      ctx.fillStyle = R() < 0.5 ? 'rgba(225,205,245,0.18)' : 'rgba(35,20,55,0.22)';
      ctx.beginPath();
      ctx.arc(R() * S, R() * S, 1.5 + R() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    return reg(new THREE.CanvasTexture(c), true, 4, 1);
  })();

  const wormBump = (() => {
    const S = 256;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, S, S);
    for (let x = 0; x < S; x += 16) {
      const g = ctx.createLinearGradient(x, 0, x + 16, 0);
      g.addColorStop(0, '#444444');
      g.addColorStop(0.5, '#c8c8c8');
      g.addColorStop(1, '#444444');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 16, S);
    }
    return reg(new THREE.CanvasTexture(c), false, 4, 1);
  })();

  // 7. Cloth bandage wrap (Sukuna wrists/forearms)
  const bandageMap = (() => {
    const S = 256;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#1c1b24';
    ctx.fillRect(0, 0, S, S);
    ctx.strokeStyle = '#0d0c12';
    ctx.lineWidth = 4;
    for (let y = 0; y < S; y += 24) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(S, y + 12);
      ctx.stroke();
    }
    return reg(new THREE.CanvasTexture(c), true, 1, 1);
  })();

  // 8. Arena PBR Material Sets
  const rooftopDeck: MaterialPbrMaps = (() => {
    const R = makeRng(701);
    const S = 512;
    const alb = document.createElement('canvas');
    const bmp = document.createElement('canvas');
    const rgh = document.createElement('canvas');
    alb.width = alb.height = bmp.width = bmp.height = rgh.width = rgh.height = S;
    const a = alb.getContext('2d')!;
    const b = bmp.getContext('2d')!;
    const r = rgh.getContext('2d')!;

    // Architectural damp sky-reflecting concrete deck
    const bg = a.createLinearGradient(0, 0, 0, S);
    bg.addColorStop(0, '#4c6788');
    bg.addColorStop(0.5, '#6d8db3');
    bg.addColorStop(1, '#466180');
    a.fillStyle = bg;
    a.fillRect(0, 0, S, S);

    b.fillStyle = '#808080';
    b.fillRect(0, 0, S, S);
    r.fillStyle = '#a8a8a8';
    r.fillRect(0, 0, S, S);

    // Concrete aggregate grain
    for (let i = 0; i < 4500; i++) {
      const x = R() * S;
      const y = R() * S;
      const sz = 1 + R() * 2.5;
      a.fillStyle = R() < 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(18,28,44,0.09)';
      a.fillRect(x, y, sz, sz);
      const bv = 112 + Math.floor(R() * 34);
      b.fillStyle = `rgb(${bv},${bv},${bv})`;
      b.fillRect(x, y, sz, sz);
    }

    // Rainwater reflective puddles (smooth dark roughness, glossy sky blue tint)
    for (let i = 0; i < 8; i++) {
      const px = R() * S;
      const py = R() * S;
      const rx = 38 + R() * 72;
      const ry = 22 + R() * 44;
      const pg = a.createRadialGradient(px, py, 4, px, py, rx);
      pg.addColorStop(0, 'rgba(140, 198, 248, 0.42)');
      pg.addColorStop(0.7, 'rgba(92, 148, 206, 0.25)');
      pg.addColorStop(1, 'rgba(92, 148, 206, 0)');
      a.fillStyle = pg;
      a.beginPath();
      a.ellipse(px, py, rx, ry, R() * Math.PI, 0, Math.PI * 2);
      a.fill();

      const rg = r.createRadialGradient(px, py, 4, px, py, rx);
      rg.addColorStop(0, '#141414');
      rg.addColorStop(0.7, '#282828');
      rg.addColorStop(1, 'rgba(168,168,168,0)');
      r.fillStyle = rg;
      r.beginPath();
      r.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
      r.fill();
    }

    // Expansion joint slabs
    a.strokeStyle = 'rgba(22, 32, 48, 0.55)';
    a.lineWidth = 3;
    b.strokeStyle = '#383838';
    b.lineWidth = 4;
    for (let i = 0; i <= 4; i++) {
      const p = (i * S) / 4;
      a.beginPath();
      a.moveTo(p, 0);
      a.lineTo(p, S);
      a.moveTo(0, p);
      a.lineTo(S, p);
      a.stroke();
      b.beginPath();
      b.moveTo(p, 0);
      b.lineTo(p, S);
      b.moveTo(0, p);
      b.lineTo(S, p);
      b.stroke();
    }
    // Subtle brushed highlight edges along expansion joints
    a.strokeStyle = 'rgba(220, 238, 255, 0.22)';
    a.lineWidth = 1.5;
    for (let i = 0; i <= 4; i++) {
      const p = (i * S) / 4 + 2;
      a.beginPath();
      a.moveTo(p, 0);
      a.lineTo(p, S);
      a.moveTo(0, p);
      a.lineTo(S, p);
      a.stroke();
    }

    return {
      map: reg(new THREE.CanvasTexture(alb), true, 10, 5),
      bumpMap: reg(new THREE.CanvasTexture(bmp), false, 10, 5),
      roughnessMap: reg(new THREE.CanvasTexture(rgh), false, 10, 5),
    };
  })();

  const rooftopSkyscraper: MaterialPbrMaps = (() => {
    const R = makeRng(709);
    const S = 512;
    const alb = document.createElement('canvas');
    const rgh = document.createElement('canvas');
    alb.width = alb.height = rgh.width = rgh.height = S;
    const a = alb.getContext('2d')!;
    const r = rgh.getContext('2d')!;
    a.fillStyle = '#1b2c48';
    a.fillRect(0, 0, S, S);
    r.fillStyle = '#606060';
    r.fillRect(0, 0, S, S);

    const cols = 8;
    const rows = 10;
    const cw = S / cols;
    const ch = S / rows;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const x = col * cw;
        const y = row * ch;
        const lit = R() < 0.34;
        const g = a.createLinearGradient(x, y, x, y + ch);
        if (lit) {
          g.addColorStop(0, '#c8e9ff');
          g.addColorStop(0.6, '#7cb8e8');
          g.addColorStop(1, '#3b6ca4');
        } else {
          g.addColorStop(0, '#4476b0');
          g.addColorStop(0.5, '#254a7e');
          g.addColorStop(1, '#142b52');
        }
        a.fillStyle = g;
        a.fillRect(x + 4, y + 4, cw - 8, ch - 8);
        r.fillStyle = '#202020';
        r.fillRect(x + 4, y + 4, cw - 8, ch - 8);
        // Interior blind/pillar detail
        if (lit && R() < 0.5) {
          a.fillStyle = 'rgba(255, 240, 205, 0.28)';
          a.fillRect(x + 6, y + 6, cw - 12, (ch - 12) * 0.45);
        }
      }
    }
    return {
      map: reg(new THREE.CanvasTexture(alb), true, 2, 8),
      roughnessMap: reg(new THREE.CanvasTexture(rgh), false, 2, 8),
    };
  })();

  const shrineStone: MaterialPbrMaps = (() => {
    const R = makeRng(801);
    const S = 512;
    const alb = document.createElement('canvas');
    const bmp = document.createElement('canvas');
    const rgh = document.createElement('canvas');
    alb.width = alb.height = bmp.width = bmp.height = rgh.width = rgh.height = S;
    const a = alb.getContext('2d')!;
    const b = bmp.getContext('2d')!;
    const r = rgh.getContext('2d')!;

    a.fillStyle = '#12101d';
    a.fillRect(0, 0, S, S);
    b.fillStyle = '#2d2d2d';
    b.fillRect(0, 0, S, S);
    r.fillStyle = '#d0d0d0';
    r.fillRect(0, 0, S, S);

    const rows = 6;
    const cols = 6;
    const sw = S / cols;
    const sh = S / rows;
    for (let row = 0; row < rows; row++) {
      const offset = (row % 2) * (sw * 0.5);
      for (let col = -1; col <= cols; col++) {
        const sx = col * sw + offset;
        const sy = row * sh;
        const base = 28 + Math.floor(R() * 20);
        a.fillStyle = `rgb(${base + 2}, ${base}, ${base + 16})`;
        a.fillRect(sx + 3, sy + 3, sw - 6, sh - 6);
        const bv = 135 + Math.floor(R() * 45);
        b.fillStyle = `rgb(${bv},${bv},${bv})`;
        b.fillRect(sx + 4, sy + 4, sw - 8, sh - 8);
        const rv = 110 + Math.floor(R() * 65);
        r.fillStyle = `rgb(${rv},${rv},${rv})`;
        r.fillRect(sx + 3, sy + 3, sw - 6, sh - 6);

        // Chiseled stone grain
        for (let k = 0; k < 28; k++) {
          const px = sx + 5 + R() * (sw - 10);
          const py = sy + 5 + R() * (sh - 10);
          a.fillStyle = R() < 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.16)';
          a.fillRect(px, py, 2 + R() * 4, 2 + R() * 4);
        }
        // Subtle moss / night dampness near corners
        if (R() < 0.45) {
          a.fillStyle = 'rgba(32, 66, 52, 0.34)';
          a.beginPath();
          a.arc(sx + R() * sw, sy + R() * sh, 8 + R() * 14, 0, Math.PI * 2);
          a.fill();
        }
      }
    }
    return {
      map: reg(new THREE.CanvasTexture(alb), true, 12, 6),
      bumpMap: reg(new THREE.CanvasTexture(bmp), false, 12, 6),
      roughnessMap: reg(new THREE.CanvasTexture(rgh), false, 12, 6),
    };
  })();

  const shrineWood: MaterialPbrMaps = (() => {
    const R = makeRng(811);
    const S = 256;
    const alb = document.createElement('canvas');
    const bmp = document.createElement('canvas');
    alb.width = alb.height = bmp.width = bmp.height = S;
    const a = alb.getContext('2d')!;
    const b = bmp.getContext('2d')!;
    a.fillStyle = '#bd2329';
    a.fillRect(0, 0, S, S);
    b.fillStyle = '#808080';
    b.fillRect(0, 0, S, S);
    for (let x = 0; x < S; x += 3) {
      const shade = 0.85 + R() * 0.25;
      a.fillStyle = shadeRgb([189, 35, 41], shade);
      a.fillRect(x, 0, 2, S);
      const bv = 108 + Math.floor(R() * 40);
      b.fillStyle = `rgb(${bv},${bv},${bv})`;
      b.fillRect(x, 0, 2, S);
    }
    return {
      map: reg(new THREE.CanvasTexture(alb), true, 1, 2),
      bumpMap: reg(new THREE.CanvasTexture(bmp), false, 1, 2),
    };
  })();

  const hospitalPlaza: MaterialPbrMaps = (() => {
    const R = makeRng(901);
    const S = 512;
    const alb = document.createElement('canvas');
    const bmp = document.createElement('canvas');
    const rgh = document.createElement('canvas');
    alb.width = alb.height = bmp.width = bmp.height = rgh.width = rgh.height = S;
    const a = alb.getContext('2d')!;
    const b = bmp.getContext('2d')!;
    const r = rgh.getContext('2d')!;
    a.fillStyle = '#cbd2db';
    a.fillRect(0, 0, S, S);
    b.fillStyle = '#929292';
    b.fillRect(0, 0, S, S);
    r.fillStyle = '#b6b6b6';
    r.fillRect(0, 0, S, S);

    for (let i = 0; i < 8; i++) {
      for (let j = 0; j < 8; j++) {
        const shade = 194 + Math.floor(R() * 20);
        a.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + 10})`;
        a.fillRect(i * 64 + 2, j * 64 + 2, 60, 60);
        const rv = 155 + Math.floor(R() * 40);
        r.fillStyle = `rgb(${rv},${rv},${rv})`;
        r.fillRect(i * 64 + 2, j * 64 + 2, 60, 60);
      }
    }
    b.strokeStyle = '#3c3c3c';
    b.lineWidth = 3;
    for (let i = 0; i <= 8; i++) {
      const p = i * 64;
      b.beginPath();
      b.moveTo(p, 0);
      b.lineTo(p, S);
      b.moveTo(0, p);
      b.lineTo(S, p);
      b.stroke();
    }
    return {
      map: reg(new THREE.CanvasTexture(alb), true, 16, 6),
      bumpMap: reg(new THREE.CanvasTexture(bmp), false, 16, 6),
      roughnessMap: reg(new THREE.CanvasTexture(rgh), false, 16, 6),
    };
  })();

  const hospitalFacade: MaterialPbrMaps = (() => {
    const R = makeRng(912);
    const S = 512;
    const alb = document.createElement('canvas');
    const bmp = document.createElement('canvas');
    alb.width = alb.height = bmp.width = bmp.height = S;
    const a = alb.getContext('2d')!;
    const b = bmp.getContext('2d')!;
    a.fillStyle = '#e4ebf2';
    a.fillRect(0, 0, S, S);
    b.fillStyle = '#a0a0a0';
    b.fillRect(0, 0, S, S);

    for (let row = 0; row < 6; row++) {
      a.fillStyle = '#c5d0de';
      a.fillRect(0, row * 85, S, 9);
      b.fillStyle = '#c8c8c8';
      b.fillRect(0, row * 85, S, 9);
    }
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 8; col++) {
        const wx = 18 + col * 62;
        const wy = 22 + row * 94;
        a.fillStyle = '#2e455e';
        a.fillRect(wx, wy, 44, 56);
        b.fillStyle = '#404040';
        b.fillRect(wx + 2, wy + 2, 40, 52);

        const wg = a.createLinearGradient(wx, wy, wx, wy + 54);
        wg.addColorStop(0, R() < 0.35 ? '#bce2fa' : '#6f9ec2');
        wg.addColorStop(1, '#2f5375');
        a.fillStyle = wg;
        a.fillRect(wx + 3, wy + 3, 38, 50);
        // Interior blind slats
        a.fillStyle = 'rgba(255,255,255,0.2)';
        a.fillRect(wx + 3, wy + 3, 38, 12);
        a.fillStyle = '#d8e3ef';
        a.fillRect(wx + 20, wy, 3, 56);
      }
    }
    return {
      map: reg(new THREE.CanvasTexture(alb), true, 3, 1),
      bumpMap: reg(new THREE.CanvasTexture(bmp), false, 3, 1),
    };
  })();

  const megumiPool: MaterialPbrMaps = (() => {
    const S = 512;
    const alb = document.createElement('canvas');
    const bmp = document.createElement('canvas');
    const rgh = document.createElement('canvas');
    alb.width = alb.height = bmp.width = bmp.height = rgh.width = rgh.height = S;
    const a = alb.getContext('2d')!;
    const b = bmp.getContext('2d')!;
    const r = rgh.getContext('2d')!;
    a.fillStyle = '#030409';
    a.fillRect(0, 0, S, S);
    b.fillStyle = '#808080';
    b.fillRect(0, 0, S, S);
    r.fillStyle = '#161616';
    r.fillRect(0, 0, S, S);

    for (let i = 0; i < 6; i++) {
      const cx = (i % 3) * 180 + 80;
      const cy = Math.floor(i / 3) * 240 + 130;
      a.strokeStyle = 'rgba(56, 210, 255, 0.14)';
      a.lineWidth = 2.5;
      a.beginPath();
      a.arc(cx, cy, 55 + i * 12, 0, Math.PI * 2);
      a.stroke();

      b.strokeStyle = '#c4c4c4';
      b.lineWidth = 3;
      b.beginPath();
      b.arc(cx, cy, 55 + i * 12, 0, Math.PI * 2);
      b.stroke();

      r.strokeStyle = '#080808';
      r.lineWidth = 5;
      r.beginPath();
      r.arc(cx, cy, 55 + i * 12, 0, Math.PI * 2);
      r.stroke();
    }
    return {
      map: reg(new THREE.CanvasTexture(alb), true, 6, 3),
      bumpMap: reg(new THREE.CanvasTexture(bmp), false, 6, 3),
      roughnessMap: reg(new THREE.CanvasTexture(rgh), false, 6, 3),
    };
  })();

  // Cached per-character textures
  const faceCache = new Map<CharId, THREE.CanvasTexture>();
  const torsoCache = new Map<CharId, THREE.CanvasTexture>();
  const hairColorCache = new Map<CharId, THREE.CanvasTexture>();
  const fabricCache = new Map<string, THREE.CanvasTexture>();

  const getHairColoredMap = (ch: CharId): THREE.CanvasTexture => {
    const existing = hairColorCache.get(ch);
    if (existing) return existing;
    const h = CH[ch];
    const R = makeRng(1200 + ch * 17);
    const rgb = hexToRgb(h.hair);
    const S = 256;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 0, S);
    g.addColorStop(0, shadeRgb(rgb, 1.15, 16));
    g.addColorStop(0.55, shadeRgb(rgb, 0.96));
    g.addColorStop(1, shadeRgb(rgb, 0.65));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    for (let x = 0; x < S; x += 2) {
      const m = 0.78 + R() * 0.36;
      ctx.fillStyle = shadeRgb(rgb, m);
      ctx.globalAlpha = 0.45;
      ctx.fillRect(x, 0, 1.5, S);
    }
    ctx.globalAlpha = 1;
    const tex = reg(new THREE.CanvasTexture(c), true, 1, 1);
    hairColorCache.set(ch, tex);
    return tex;
  };

  const getFabricColoredMap = (
    baseHex: string,
    pattern: 'twill' | 'gi' | 'hoodie' | 'kimono' | 'compression' | 'hakama',
  ): THREE.CanvasTexture => {
    const key = `${baseHex}:${pattern}`;
    const existing = fabricCache.get(key);
    if (existing) return existing;
    const R = makeRng(key.length * 97 + baseHex.charCodeAt(1));
    const rgb = hexToRgb(baseHex);
    const S = 256;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, S, S);

    if (pattern === 'compression') {
      // Ribbed athletic compression weave with subtle muscle seam shading
      for (let y = 0; y < S; y += 4) {
        ctx.fillStyle = y % 8 === 0 ? shadeRgb(rgb, 1.14) : shadeRgb(rgb, 0.88);
        ctx.fillRect(0, y, S, 2);
      }
      ctx.strokeStyle = shadeRgb(rgb, 1.35, 18);
      ctx.lineWidth = 2;
      ctx.strokeRect(12, 12, S - 24, S - 24);
    } else if (pattern === 'gi') {
      // Heavy cotton karate gi diamond/cross sashiko texture
      for (let x = 0; x < S; x += 6) {
        ctx.fillStyle = x % 12 === 0 ? shadeRgb(rgb, 1.1) : shadeRgb(rgb, 0.9);
        ctx.fillRect(x, 0, 2, S);
      }
      for (let y = 0; y < S; y += 6) {
        ctx.fillStyle = 'rgba(0,0,0,0.08)';
        ctx.fillRect(0, y, S, 2);
      }
    } else if (pattern === 'kimono') {
      // Fine silk slub & faint brocade threads
      for (let y = 0; y < S; y += 3) {
        ctx.fillStyle = shadeRgb(rgb, 0.94 + R() * 0.14);
        ctx.fillRect(0, y, S, 2);
      }
      ctx.strokeStyle = shadeRgb(rgb, 1.18, 12);
      ctx.lineWidth = 1;
      for (let i = 0; i < 16; i++) {
        const y = i * 16;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(S, y + 8);
        ctx.stroke();
      }
    } else if (pattern === 'hakama') {
      // Crisp pleated hakama stripes
      for (let x = 0; x < S; x += 16) {
        const g = ctx.createLinearGradient(x, 0, x + 16, 0);
        g.addColorStop(0, shadeRgb(rgb, 0.72));
        g.addColorStop(0.5, shadeRgb(rgb, 1.16));
        g.addColorStop(1, shadeRgb(rgb, 0.72));
        ctx.fillStyle = g;
        ctx.fillRect(x, 0, 16, S);
      }
    } else {
      // Wool twill Jujutsu uniform / hoodie cotton
      for (let i = 0; i < 1800; i++) {
        ctx.fillStyle = R() < 0.5 ? shadeRgb(rgb, 1.12, 8) : shadeRgb(rgb, 0.85);
        ctx.globalAlpha = 0.25;
        ctx.fillRect(R() * S, R() * S, 2, 2);
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = shadeRgb(rgb, 1.25, 14);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(S * 0.5, 0);
      ctx.lineTo(S * 0.5, S);
      ctx.stroke();
    }

    const tex = reg(new THREE.CanvasTexture(c), true, 1, 1);
    fabricCache.set(key, tex);
    return tex;
  };

  // Sculpted skin / anatomical torso shading texture (+ Sukuna tattoos!)
  const getTorsoMap = (ch: CharId): THREE.CanvasTexture => {
    const existing = torsoCache.get(ch);
    if (existing) return existing;
    const h = CH[ch];
    const isSkinTorso = h.kind === 'toji' || h.kind === 'todo' || h.kind === 'mahoraga';
    const baseHex = isSkinTorso ? h.skin : h.top;
    const rgb = hexToRgb(baseHex);
    const S = 512;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, S, S);

    // Front of torso in Three.js CylinderGeometry UV: u=0.5 (x=256) faces +Z?
    // Wait: CylinderGeometry has x = sin(theta), z = cos(theta), theta = u * 2 * PI.
    // Let's double check! For CylinderGeometry, vertex x = r*sin(u*2PI), z = r*cos(u*2PI).
    // In our rig, fighter faces +X! So +X corresponds to theta = PI/2 -> u = 0.25 (x = 128)!
    // Wait: let's make sure! If torso is rotated or unrotated: we can apply chest shading symmetrically at u = 0.25 (front +X) AND also ensure we rotate torso mesh by -Math.PI/2 if needed, OR paint at cx = 128 (+X) and back at cx = 384 (-X)!
    // Even better: in models3d.ts, if we rotate torso UVs or torso.rotation.y = -Math.PI / 2, wait: CylinderGeometry(r, r, h) has rotational symmetry around Y! Rotating a Lathe/Cylinder mesh by `rotation.y = Math.PI / 2` puts `u = 0.5` (`+Z` originally -> rotated +90deg around Y -> `+X`) directly at the front (`+X`), matching SphereGeometry (`u = 0.5` at `+X`)!
    // Wait: let's verify! Rotating `(0, 0, +1)` by `+Math.PI/2` around Y:
    // `x' = x*cos(a) + z*sin(a) = +1`, `z' = -x*sin(a) + z*cos(a) = 0`.
    // Yes! For any LatheGeometry or CylinderGeometry where `u = 0` is `+Z` (or `u = 0.5` is `-Z`), let's paint centered at `cx = 256` (`u = 0.5`) and orient the cylinder/lathe cleanly in `models3d.ts` so `u = 0.5` ALWAYS faces `+X`!
    const frontX = S * 0.5;
    if (isSkinTorso || ch === 1 || ch === 2 || ch === 8) {
      const skinRgb = hexToRgb(h.skin);
      const isBareSkin = isSkinTorso || ch === 1;
      const chestRgb = isBareSkin ? skinRgb : rgb;

      if (isBareSkin) {
        ctx.fillStyle = h.skin;
        ctx.fillRect(0, 0, S, S);
      }

      // Sculpted pectoral, sternum, collarbone & 6-pack abs shading centered at frontX (u = 0.5)
      const pecShadow = ctx.createRadialGradient(frontX, S * 0.34, 12, frontX, S * 0.34, 128);
      pecShadow.addColorStop(0, shadeRgb(chestRgb, 1.12, 10));
      pecShadow.addColorStop(0.65, shadeRgb(chestRgb, 0.96));
      pecShadow.addColorStop(1, shadeRgb(chestRgb, 0.78));
      ctx.fillStyle = pecShadow;
      ctx.fillRect(frontX - 135, S * 0.14, 270, S * 0.36);

      // Center sternum & linea alba
      ctx.strokeStyle = shadeRgb(chestRgb, 0.65);
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(frontX, S * 0.22);
      ctx.lineTo(frontX, S * 0.86);
      ctx.stroke();

      // Pectoral lower borders
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(frontX - 88, S * 0.38);
      ctx.quadraticCurveTo(frontX - 44, S * 0.44, frontX - 4, S * 0.39);
      ctx.moveTo(frontX + 88, S * 0.38);
      ctx.quadraticCurveTo(frontX + 44, S * 0.44, frontX + 4, S * 0.39);
      ctx.stroke();

      // Abdominal muscle blocks (6-pack contour)
      for (let row = 0; row < 3; row++) {
        const ay = S * (0.5 + row * 0.11);
        [-30, 30].forEach((ax) => {
          const ag = ctx.createRadialGradient(frontX + ax, ay, 3, frontX + ax, ay, 28);
          ag.addColorStop(0, shadeRgb(chestRgb, 1.1, 8));
          ag.addColorStop(0.75, shadeRgb(chestRgb, 0.94));
          ag.addColorStop(1, shadeRgb(chestRgb, 0.74));
          ctx.fillStyle = ag;
          ctx.beginPath();
          ctx.ellipse(frontX + ax, ay, 24, 18, 0, 0, Math.PI * 2);
          ctx.fill();
        });
      }

      if (ch === 1) {
        // Sukuna cursed markings: bold collarbone arcs, chest bands, abdominal stripes
        ctx.strokeStyle = '#14121b';
        ctx.lineCap = 'round';
        ctx.lineWidth = 9;
        [-1, 1].forEach((sd) => {
          ctx.beginPath();
          ctx.moveTo(frontX + sd * 14, S * 0.28);
          ctx.quadraticCurveTo(frontX + sd * 62, S * 0.22, frontX + sd * 96, S * 0.36);
          ctx.stroke();

          ctx.lineWidth = 8;
          ctx.beginPath();
          ctx.moveTo(frontX + sd * 18, S * 0.56);
          ctx.quadraticCurveTo(frontX + sd * 56, S * 0.58, frontX + sd * 84, S * 0.66);
          ctx.stroke();
        });
      } else if (ch === 2) {
        // Tight compression tee stitch seams over sculpted musculature
        ctx.strokeStyle = shadeRgb(rgb, 1.38, 18);
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(frontX - 58, S * 0.2);
        ctx.lineTo(frontX - 48, S * 0.92);
        ctx.moveTo(frontX + 58, S * 0.2);
        ctx.lineTo(frontX + 48, S * 0.92);
        ctx.stroke();
      } else if (ch === 8) {
        // Goku orange sashiko gi with royal blue undershirt V & exposed sternal skin
        ctx.fillStyle = '#1d4ed8';
        ctx.beginPath();
        ctx.moveTo(frontX - 66, S * 0.14);
        ctx.lineTo(frontX, S * 0.44);
        ctx.lineTo(frontX + 66, S * 0.14);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = h.skin;
        ctx.beginPath();
        ctx.moveTo(frontX - 36, S * 0.14);
        ctx.lineTo(frontX, S * 0.34);
        ctx.lineTo(frontX + 36, S * 0.14);
        ctx.closePath();
        ctx.fill();
      } else if (ch === 5) {
        // Mahoraga anatomical rib/abdominal shadows
        ctx.strokeStyle = 'rgba(28, 30, 44, 0.36)';
        ctx.lineWidth = 3;
        for (let r = 0; r < 3; r++) {
          [-1, 1].forEach((sd) => {
            ctx.beginPath();
            ctx.moveTo(frontX + sd * 56, S * (0.4 + r * 0.08));
            ctx.quadraticCurveTo(frontX + sd * 84, S * (0.44 + r * 0.08), frontX + sd * 108, S * (0.39 + r * 0.08));
            ctx.stroke();
          });
        }
      }
    } else {
      // Tailored coat / uniform folds & vertical placket shading
      const sheen = ctx.createLinearGradient(0, 0, S, 0);
      sheen.addColorStop(0, shadeRgb(rgb, 0.85));
      sheen.addColorStop(0.5, shadeRgb(rgb, 1.12, 8));
      sheen.addColorStop(1, shadeRgb(rgb, 0.85));
      ctx.fillStyle = sheen;
      ctx.fillRect(0, 0, S, S);
      // Center seam / lapel line
      ctx.strokeStyle = shadeRgb(rgb, 0.62);
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(frontX, 0);
      ctx.lineTo(frontX, S);
      ctx.stroke();
      // Subtle cloth tension folds radiating from waist/chest
      ctx.strokeStyle = shadeRgb(rgb, 1.24, 10);
      ctx.lineWidth = 2;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(frontX + i * 32, S * 0.35);
        ctx.quadraticCurveTo(frontX + i * 18, S * 0.65, frontX + i * 26, S * 0.92);
        ctx.stroke();
      }
    }

    const tex = reg(new THREE.CanvasTexture(c), true, 1, 1);
    torsoCache.set(ch, tex);
    return tex;
  };

  // High-detail 512x512 sculpted face texture centered at u = 0.5 (front +X)
  const getFaceMap = (ch: CharId): THREE.CanvasTexture => {
    const existing = faceCache.get(ch);
    if (existing) return existing;

    const h = CH[ch];
    const rgb = hexToRgb(h.skin);
    const S = 512;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d')!;

    ctx.fillStyle = h.skin;
    ctx.fillRect(0, 0, S, S);

    const cx = S * 0.5; // Front +X center
    const eyeY = 236;
    const eyeSep = 36;

    if (ch === 4) {
      // Hello Kitty: velvety plush fur micro-shading + rosy cheeks + whisker bases
      const blushL = ctx.createRadialGradient(cx - 58, 286, 4, cx - 58, 286, 26);
      blushL.addColorStop(0, 'rgba(255, 130, 175, 0.55)');
      blushL.addColorStop(1, 'rgba(255, 130, 175, 0)');
      ctx.fillStyle = blushL;
      ctx.fillRect(cx - 90, 250, 65, 65);

      const blushR = ctx.createRadialGradient(cx + 58, 286, 4, cx + 58, 286, 26);
      blushR.addColorStop(0, 'rgba(255, 130, 175, 0.55)');
      blushR.addColorStop(1, 'rgba(255, 130, 175, 0)');
      ctx.fillStyle = blushR;
      ctx.fillRect(cx + 25, 250, 65, 65);

      const tex = reg(new THREE.CanvasTexture(c), true, 1, 1);
      faceCache.set(ch, tex);
      return tex;
    }

    // Subtle facial volumetric shading (temples, cheekbones, under-chin, eye sockets)
    const faceGlow = ctx.createRadialGradient(cx, 250, 24, cx, 260, 125);
    faceGlow.addColorStop(0, shadeRgb(rgb, 1.08, 12));
    faceGlow.addColorStop(0.65, shadeRgb(rgb, 0.98));
    faceGlow.addColorStop(1, shadeRgb(rgb, 0.82));
    ctx.fillStyle = faceGlow;
    ctx.fillRect(cx - 135, 130, 270, 250);

    // Subtle cheekbone & jawline contour
    [-1, 1].forEach((side) => {
      const sock = ctx.createRadialGradient(cx + side * eyeSep, eyeY, 4, cx + side * eyeSep, eyeY, 26);
      sock.addColorStop(0, shadeRgb(rgb, 0.74));
      sock.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sock;
      ctx.fillRect(cx + side * eyeSep - 28, eyeY - 28, 56, 56);

      // Tear trough & soft cheek blush warmth
      const cheek = ctx.createRadialGradient(cx + side * 44, 278, 4, cx + side * 44, 278, 28);
      cheek.addColorStop(0, ch === 5 ? 'rgba(130,135,155,0.22)' : 'rgba(218, 118, 108, 0.2)');
      cheek.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = cheek;
      ctx.fillRect(cx + side * 44 - 30, 248, 60, 60);
    });

    // Nose bridge shadow + nostrils
    const noseGrad = ctx.createLinearGradient(cx - 6, 236, cx + 6, 276);
    noseGrad.addColorStop(0, shadeRgb(rgb, 1.12, 14));
    noseGrad.addColorStop(1, shadeRgb(rgb, 0.72));
    ctx.fillStyle = noseGrad;
    ctx.beginPath();
    ctx.moveTo(cx - 3, 238);
    ctx.lineTo(cx + 3, 238);
    ctx.lineTo(cx + 6, 272);
    ctx.lineTo(cx - 6, 272);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = shadeRgb(rgb, 0.56);
    ctx.beginPath();
    ctx.ellipse(cx - 5, 274, 3.2, 1.8, -0.2, 0, Math.PI * 2);
    ctx.ellipse(cx + 5, 274, 3.2, 1.8, 0.2, 0, Math.PI * 2);
    ctx.fill();

    // Realistic sclera + detailed iris + catchlight painted onto face socket behind 3D eyelids/eyes
    const irisColor =
      ch === 0
        ? '#59d6ff'
        : ch === 1
          ? '#ff343c'
          : ch === 3
            ? '#cc5828'
            : ch === 5
              ? '#ff2e3d'
              : ch === 6
                ? '#2fb5e8'
                : ch === 8
                  ? '#36dcff'
                  : '#24222c';
    if (ch !== 5) {
      [-1, 1].forEach((side) => {
        const ex = cx + side * eyeSep;
        // Upper lash line & crease
        ctx.strokeStyle = '#18141c';
        ctx.lineWidth = 4.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ex - 16 * side, eyeY - 4);
        ctx.quadraticCurveTo(ex, eyeY - 12, ex + 16 * side, eyeY - 2);
        ctx.stroke();

        // Sclera
        ctx.fillStyle = '#f8f9fc';
        ctx.beginPath();
        ctx.ellipse(ex, eyeY + 1, 14, 7.5, side * -0.06, 0, Math.PI * 2);
        ctx.fill();

        // Detailed Iris & Pupil
        ctx.fillStyle = irisColor;
        ctx.beginPath();
        ctx.arc(ex, eyeY + 1, 6.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0c0d14';
        ctx.beginPath();
        ctx.arc(ex, eyeY + 1, 3.0, 0, Math.PI * 2);
        ctx.fill();
        // Specular catchlight
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex - 2.2, eyeY - 1.2, 1.8, 0, Math.PI * 2);
        ctx.fill();

        // Lower lash rim
        ctx.strokeStyle = shadeRgb(rgb, 0.62);
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(ex - 13, eyeY + 6);
        ctx.quadraticCurveTo(ex, eyeY + 10, ex + 13, eyeY + 6);
        ctx.stroke();

        // Expressive Eyebrows
        ctx.strokeStyle = ch === 0 ? '#dbe4f0' : ch === 8 ? '#e6b800' : ch === 3 ? '#803846' : '#181620';
        ctx.lineWidth = ch === 7 ? 6 : 4.2;
        ctx.beginPath();
        const tilt = ch === 0 ? 3 : 6;
        ctx.moveTo(ex - 18 * side, eyeY - 16 + tilt);
        ctx.quadraticCurveTo(ex, eyeY - 23, ex + 18 * side, eyeY - 18 - tilt * 0.4);
        ctx.stroke();
      });
    }

    // Lips / mouth expression
    ctx.strokeStyle = shadeRgb(rgb, 0.52);
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (ch === 1 || ch === 7 || ch === 0) {
      // Confident smirk
      ctx.moveTo(cx - 16, 304);
      ctx.quadraticCurveTo(cx + 2, 309, cx + 18, 299);
    } else if (ch === 5) {
      // Jaw armor plates cover lower face; subtle skeletal line
      ctx.fillStyle = '#15121d';
      ctx.fillRect(cx - 48, 270, 96, 68);
      ctx.strokeStyle = '#d4d0c5';
      ctx.lineWidth = 3;
      for (let t = -32; t <= 32; t += 16) {
        ctx.beginPath();
        ctx.moveTo(cx + t, 286);
        ctx.lineTo(cx + t, 316);
        ctx.stroke();
      }
    } else {
      // Focused combat line
      ctx.moveTo(cx - 14, 304);
      ctx.quadraticCurveTo(cx, 306, cx + 14, 304);
    }
    ctx.stroke();

    // Lower lip highlight
    if (ch !== 5) {
      ctx.strokeStyle = shadeRgb(rgb, 1.12, 10);
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(cx - 8, 311);
      ctx.lineTo(cx + 8, 311);
      ctx.stroke();
    }

    // Character-specific facial markings & scars
    if (ch === 1) {
      // Sukuna forehead mark + nose bridge band + cheek stripes + lower eye sockets
      ctx.fillStyle = '#15131c';
      ctx.beginPath();
      ctx.arc(cx, 178, 12, 0, Math.PI, true);
      ctx.fill();
      ctx.fillRect(cx - 42, 176, 84, 7);
      ctx.fillRect(cx - 11, 240, 22, 10);
      [-1, 1].forEach((side) => {
        ctx.strokeStyle = '#15131c';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(cx + side * 46, 260);
        ctx.lineTo(cx + side * 56, 306);
        ctx.stroke();
      });
    } else if (ch === 2) {
      // Toji lip corner scar (on +Z side -> u < 0.5 -> cx - 18)
      ctx.strokeStyle = '#a83c48';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(cx - 24, 290);
      ctx.lineTo(cx - 13, 318);
      ctx.stroke();
    } else if (ch === 3) {
      // Itadori closed Sukuna eye-slits below both eyes
      [-1, 1].forEach((side) => {
        ctx.strokeStyle = '#1b1620';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(cx + side * 30, 258);
        ctx.quadraticCurveTo(cx + side * 40, 266, cx + side * 48, 258);
        ctx.stroke();
      });
    } else if (ch === 7) {
      // Todo prominent vertical scar on left cheek (-Z side -> u > 0.5 -> cx + 44)
      ctx.strokeStyle = '#9c2d3b';
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(cx + 42, 206);
      ctx.lineTo(cx + 48, 308);
      ctx.stroke();
    }

    const tex = reg(new THREE.CanvasTexture(c), true, 1, 1);
    faceCache.set(ch, tex);
    return tex;
  };

  const dispose = () => {
    tracked.forEach((t) => t.dispose());
    tracked.length = 0;
    faceCache.clear();
    torsoCache.clear();
    hairColorCache.clear();
    fabricCache.clear();
  };

  return {
    skinBump,
    skinRoughness,
    fabricBump,
    fabricRoughness,
    hairMap,
    hairBump,
    damascusMap,
    damascusBump,
    goldMap,
    goldBump,
    wormMap,
    wormBump,
    bandageMap,
    rooftopDeck,
    rooftopSkyscraper,
    shrineStone,
    shrineWood,
    hospitalPlaza,
    hospitalFacade,
    megumiPool,
    getFaceMap,
    getTorsoMap,
    getHairColoredMap,
    getFabricColoredMap,
    dispose,
  };
}
