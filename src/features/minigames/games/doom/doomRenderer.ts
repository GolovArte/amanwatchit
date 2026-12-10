import type { EnemyKind, PickupKind } from './doomAssets';
import type { DoomSpriteBank, FaceTier } from './doomSprites';

export type WeaponId = 1 | 2 | 3 | 4;

export interface DoomEnemyState {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  hurtTimer: number;
  attackTimer: number;
  cooldown: number;
  deathTimer: number;
  alert: boolean;
  animSeed: number;
}

export interface DoomPickupState {
  id: number;
  kind: PickupKind;
  x: number;
  y: number;
  collected: boolean;
}

export interface DoomProjectileState {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  fromEnemy: EnemyKind;
  damage: number;
  life: number;
}

export interface StatusBarSnapshot {
  ammo: number;
  health: number;
  armor: number;
  activeWeapon: WeaponId;
  ownedWeapons: Record<WeaponId, boolean>;
  hasRedKey: boolean;
  levelCode: string;
  kills: number;
  totalEnemies: number;
  hurtFlash: number;
  grinTimer: number;
  muzzleFlash: number;
  timeSec: number;
}

// Reusable tiny scratch canvas so distance shading applies ONLY to opaque sprite pixels (no wall bleed!)
let scratchCanvas: HTMLCanvasElement | null = null;
let scratchCtx: CanvasRenderingContext2D | null = null;

function drawFoggedSprite(
  ctx: CanvasRenderingContext2D,
  sprite: HTMLCanvasElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  fogAlpha: number
) {
  ctx.imageSmoothingEnabled = false;
  if (fogAlpha <= 0.06) {
    ctx.drawImage(sprite, dx, dy, dw, dh);
    return;
  }

  if (!scratchCanvas) {
    scratchCanvas = document.createElement('canvas');
    scratchCtx = scratchCanvas.getContext('2d');
  }
  if (!scratchCanvas || !scratchCtx) {
    ctx.drawImage(sprite, dx, dy, dw, dh);
    return;
  }

  if (scratchCanvas.width !== sprite.width || scratchCanvas.height !== sprite.height) {
    scratchCanvas.width = sprite.width;
    scratchCanvas.height = sprite.height;
  }

  scratchCtx.imageSmoothingEnabled = false;
  scratchCtx.globalCompositeOperation = 'source-over';
  scratchCtx.clearRect(0, 0, sprite.width, sprite.height);
  scratchCtx.drawImage(sprite, 0, 0);
  scratchCtx.globalCompositeOperation = 'source-atop';
  scratchCtx.fillStyle = `rgba(12, 8, 12, ${Math.min(0.74, fogAlpha).toFixed(2)})`;
  scratchCtx.fillRect(0, 0, sprite.width, sprite.height);
  scratchCtx.globalCompositeOperation = 'source-over';

  ctx.drawImage(scratchCanvas, dx, dy, dw, dh);
}

/**
 * Draws an iconic 1993 DOOM pixel-art enemy or explosive barrel centered at (cx, bottomY) with scale height h.
 */
export function drawEnemySprite(
  ctx: CanvasRenderingContext2D,
  sprites: DoomSpriteBank,
  enemy: DoomEnemyState,
  cx: number,
  bottomY: number,
  h: number,
  fogAlpha: number,
  timeSec: number
) {
  const frames = sprites.enemies[enemy.kind];
  let sprite: HTMLCanvasElement;
  let yOffset = 0;
  let sizeScale = 1.0;

  if (!enemy.alive) {
    if (enemy.kind === 'barrel' && frames.explode) {
      if (enemy.deathTimer <= 0) return;
      const progress = 1 - enemy.deathTimer / 0.45;
      const frameIdx = Math.min(2, Math.floor(progress * 3));
      sprite = frames.explode[frameIdx];
      sizeScale = 1.15;
      fogAlpha = 0; // Explosion is self-illuminated!
    } else {
      sprite = frames.dead;
    }
  } else if (enemy.hurtTimer > 0) {
    sprite = frames.hurt;
  } else if (enemy.attackTimer > 0) {
    sprite = frames.attack;
    if (enemy.kind === 'imp' || enemy.kind === 'cacodemon' || enemy.kind === 'zombieman') {
      fogAlpha *= 0.4; // Muzzle / fireball glow illuminates enemy slightly
    }
  } else {
    const walkFrame = enemy.alert && Math.floor(timeSec * 6.5 + enemy.animSeed) % 2 === 1;
    sprite = walkFrame ? frames.walk2 : frames.walk1;
  }

  if (enemy.alive && enemy.kind === 'cacodemon') {
    yOffset = Math.sin(timeSec * 4.2 + enemy.animSeed) * (h * 0.06) - h * 0.14;
  } else if (enemy.kind === 'barrel' && enemy.alive) {
    sizeScale = 0.78;
  }

  const drawH = h * sizeScale;
  const drawW = drawH * (sprite.width / sprite.height);
  const dx = cx - drawW / 2;
  const dy = bottomY - drawH + yOffset;

  drawFoggedSprite(ctx, sprite, dx, dy, drawW, drawH, fogAlpha);
}

/**
 * Draws a crisp 1993 DOOM pixel-art floor pickup sprite.
 */
export function drawPickupSprite(
  ctx: CanvasRenderingContext2D,
  sprites: DoomSpriteBank,
  pickup: DoomPickupState,
  cx: number,
  bottomY: number,
  h: number,
  fogAlpha: number,
  timeSec: number
) {
  const sprite = sprites.pickups[pickup.kind];
  const bob =
    pickup.kind === 'redkey' || pickup.kind === 'shotgun' || pickup.kind === 'chaingun'
      ? Math.sin(timeSec * 5 + pickup.id) * (h * 0.03)
      : 0;

  const heightRatio =
    pickup.kind === 'armor'
      ? 0.42
      : pickup.kind === 'shotgun' || pickup.kind === 'chaingun'
        ? 0.28
        : pickup.kind === 'medikit'
          ? 0.34
          : 0.28;

  const drawH = h * heightRatio;
  const drawW = drawH * (sprite.width / sprite.height);
  const dx = cx - drawW / 2;
  const dy = bottomY - drawH - h * 0.03 + bob;

  // Red keycard pulses with an unmistakable crimson beacon glow
  if (pickup.kind === 'redkey') {
    const r = drawW * 0.95;
    const glow = ctx.createRadialGradient(cx, dy + drawH / 2, r * 0.1, cx, dy + drawH / 2, r);
    glow.addColorStop(0, 'rgba(239, 68, 68, 0.55)');
    glow.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, dy + drawH / 2, r, 0, Math.PI * 2);
    ctx.fill();
  }

  drawFoggedSprite(
    ctx,
    sprite,
    dx,
    dy,
    drawW,
    drawH,
    pickup.kind === 'redkey' ? fogAlpha * 0.2 : fogAlpha * 0.65
  );
}

/**
 * Draws a glowing pixel-art Imp fireball or Cacodemon plasma orb.
 */
export function drawProjectileSprite(
  ctx: CanvasRenderingContext2D,
  proj: DoomProjectileState,
  cx: number,
  midY: number,
  h: number
) {
  const r = Math.max(3, h * 0.16);
  const isCaco = proj.fromEnemy === 'cacodemon';
  const grad = ctx.createRadialGradient(cx, midY, r * 0.12, cx, midY, r * 1.75);
  if (isCaco) {
    grad.addColorStop(0, '#FFFFFF');
    grad.addColorStop(0.3, '#FEF08A');
    grad.addColorStop(0.6, '#EC4899');
    grad.addColorStop(1, 'rgba(236, 72, 153, 0)');
  } else {
    grad.addColorStop(0, '#FFFFFF');
    grad.addColorStop(0.3, '#FEF08A');
    grad.addColorStop(0.6, '#F97316');
    grad.addColorStop(1, 'rgba(220, 38, 38, 0)');
  }
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, midY, r * 1.75, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Draws the centered 1993 DOOM pixel-art first-person weapon viewmodel above the STBAR.
 */
export function drawWeaponViewmodel(
  ctx: CanvasRenderingContext2D,
  sprites: DoomSpriteBank,
  viewW: number,
  viewH: number,
  weapon: WeaponId,
  bobPhase: number,
  isMoving: boolean,
  fireAnim: number,
  muzzleFlash: number,
  timeSec: number
) {
  const bobX = isMoving ? Math.cos(bobPhase) * 8 : 0;
  const bobY = isMoving ? Math.abs(Math.sin(bobPhase)) * 6 : 0;
  const recoilY = weapon === 1 ? 0 : fireAnim * 10;

  let sprite: HTMLCanvasElement;
  if (weapon === 1) {
    const idx = Math.floor(timeSec * (fireAnim > 0 ? 28 : 12)) % 2;
    sprite = sprites.weapons.chainsaw[idx];
  } else if (weapon === 2) {
    if (muzzleFlash > 0) sprite = sprites.weapons.pistol.fire;
    else if (fireAnim > 0.25) sprite = sprites.weapons.pistol.recoil;
    else sprite = sprites.weapons.pistol.idle;
  } else if (weapon === 3) {
    if (muzzleFlash > 0) sprite = sprites.weapons.shotgun.fire;
    else if (fireAnim > 0.45) sprite = sprites.weapons.shotgun.pump1;
    else if (fireAnim > 0.12) sprite = sprites.weapons.shotgun.pump2;
    else sprite = sprites.weapons.shotgun.idle;
  } else {
    const spin = Math.floor(timeSec * (fireAnim > 0 ? 32 : 1)) % 2;
    if (muzzleFlash > 0) {
      sprite = spin === 0 ? sprites.weapons.chaingun.fire1 : sprites.weapons.chaingun.fire2;
    } else {
      sprite = spin === 0 ? sprites.weapons.chaingun.idle1 : sprites.weapons.chaingun.idle2;
    }
  }

  const scale = 1.55;
  const drawW = sprite.width * scale;
  const drawH = sprite.height * scale;
  const vibX = weapon === 1 ? Math.sin(timeSec * 52) * (fireAnim > 0 ? 3 : 0.9) : 0;
  const dx = Math.round(viewW / 2 - drawW / 2 + bobX + vibX);
  const dy = Math.round(viewH - drawH + 10 + bobY + recoilY);

  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sprite, dx, dy, drawW, drawH);
}

/**
 * Draws the authentic 1993 DOOM riveted steel bottom Status Bar (STBAR) with pixel-art Doomguy portrait!
 */
export function drawDoomStatusBar(
  ctx: CanvasRenderingContext2D,
  sprites: DoomSpriteBank,
  w: number,
  h: number,
  barHeight: number,
  snap: StatusBarSnapshot
) {
  const y0 = h - barHeight;

  // Brushed riveted metallic stone/steel STBAR plate
  ctx.fillStyle = '#3B3D43';
  ctx.fillRect(0, y0, w, barHeight);
  // Subtle horizontal metallic grain bands
  ctx.fillStyle = '#474A52';
  ctx.fillRect(0, y0 + 3, w, 4);
  ctx.fillStyle = '#32343A';
  ctx.fillRect(0, h - 8, w, 6);
  ctx.fillStyle = '#6B707B';
  ctx.fillRect(0, y0, w, 2);
  ctx.fillStyle = '#18191C';
  ctx.fillRect(0, h - 2, w, 2);

  // Panel dividers with bevel highlight + rivets
  const panels = [0, 88, 178, 232, 286, 376, w];
  ctx.strokeStyle = '#18191D';
  ctx.lineWidth = 2;
  for (let i = 1; i < panels.length - 1; i += 1) {
    ctx.beginPath();
    ctx.moveTo(panels[i], y0 + 2);
    ctx.lineTo(panels[i], h - 2);
    ctx.stroke();
    ctx.fillStyle = '#6B707B';
    ctx.fillRect(panels[i] + 1, y0 + 3, 1, barHeight - 5);
  }

  const drawBigDigit = (val: string, cx: number, color = '#EF4444') => {
    ctx.fillStyle = '#120606';
    ctx.font = '900 22px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(val, cx + 1.5, y0 + 22.5);
    ctx.fillStyle = color;
    ctx.fillText(val, cx, y0 + 21);
  };

  const drawLabel = (text: string, cx: number) => {
    ctx.fillStyle = '#C7C9D1';
    ctx.font = '700 8px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, cx, y0 + 44);
  };

  // 1) AMMO
  drawBigDigit(snap.activeWeapon === 1 ? 'INF' : String(snap.ammo), 44, '#EF4444');
  drawLabel('AMMO', 44);

  // 2) HEALTH
  const hpColor = snap.health <= 25 ? '#F87171' : '#EF4444';
  drawBigDigit(`${Math.max(0, Math.ceil(snap.health))}%`, 133, hpColor);
  drawLabel('HEALTH', 133);

  // 3) ARMS (1-4 grid)
  const armsSlots: Array<{ id: WeaponId; gx: number; gy: number }> = [
    { id: 1, gx: 193, gy: y0 + 16 },
    { id: 2, gx: 217, gy: y0 + 16 },
    { id: 3, gx: 193, gy: y0 + 31 },
    { id: 4, gx: 217, gy: y0 + 31 },
  ];
  for (const slot of armsSlots) {
    const owned = snap.ownedWeapons[slot.id];
    const active = snap.activeWeapon === slot.id;
    if (active) {
      ctx.fillStyle = 'rgba(234, 179, 8, 0.24)';
      ctx.fillRect(slot.gx - 9, slot.gy - 7, 18, 14);
    }
    ctx.fillStyle = active ? '#FEF08A' : owned ? '#EAB308' : '#1E1F24';
    ctx.font = '800 11px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(slot.id), slot.gx, slot.gy);
  }
  drawLabel('ARMS', 205);

  // 4) Iconic Pixel-Art Doomguy Portrait in recessed frame!
  ctx.fillStyle = '#15161A';
  ctx.fillRect(236, y0 + 4, 46, 46);
  ctx.strokeStyle = '#6B707B';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(236, y0 + 4, 46, 46);

  let faceCanvas: HTMLCanvasElement;
  if (snap.health <= 0) {
    faceCanvas = sprites.faces.dead;
  } else {
    const tier: FaceTier =
      snap.health >= 75 ? 0 : snap.health >= 50 ? 1 : snap.health >= 25 ? 2 : 3;
    const set = sprites.faces.tiers[tier];
    if (snap.hurtFlash > 0.1) {
      faceCanvas = set.pain;
    } else if (snap.grinTimer > 0 || (snap.activeWeapon === 4 && snap.muzzleFlash > 0)) {
      faceCanvas = set.grin;
    } else {
      const glance = Math.floor(snap.timeSec * 0.72) % 4;
      faceCanvas = glance === 1 ? set.left : glance === 3 ? set.right : set.center;
    }
  }
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(faceCanvas, 241, y0 + 6, 36, 42);

  // 5) ARMOR
  drawBigDigit(`${Math.max(0, Math.ceil(snap.armor))}%`, 331, '#EF4444');
  drawLabel('ARMOR', 331);

  // 6) KEY + LEVEL + KILLS
  ctx.fillStyle = '#18191D';
  ctx.fillRect(386, y0 + 8, 22, 16);
  ctx.strokeStyle = '#64748B';
  ctx.lineWidth = 1;
  ctx.strokeRect(386, y0 + 8, 22, 16);
  if (snap.hasRedKey) {
    ctx.drawImage(sprites.pickups.redkey, 388, y0 + 10, 18, 12);
  }
  ctx.fillStyle = '#C7C9D1';
  ctx.font = '700 8px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.fillText('KEY', 387, y0 + 34);

  ctx.fillStyle = '#FACC15';
  ctx.font = '800 12px ui-monospace, monospace';
  ctx.textAlign = 'right';
  ctx.fillText(snap.levelCode, w - 10, y0 + 17);

  ctx.fillStyle = '#E5E7EB';
  ctx.font = '700 10px ui-monospace, monospace';
  ctx.fillText(`${snap.kills}/${snap.totalEnemies}`, w - 10, y0 + 32);

  ctx.fillStyle = '#9CA3AF';
  ctx.font = '700 8px ui-monospace, monospace';
  ctx.fillText('KILLS', w - 10, y0 + 44);
}

/**
 * Draws the classic green/amber DOOM wireframe automap overlay in the top-right corner.
 */
export function drawAutomap(
  ctx: CanvasRenderingContext2D,
  grid: number[][],
  doors: Map<string, number>,
  playerX: number,
  playerY: number,
  playerAngle: number,
  enemies: DoomEnemyState[],
  pickups: DoomPickupState[],
  viewW: number
) {
  const cell = 6;
  const mapRows = grid.length;
  const mapCols = grid[0].length;
  const mapW = mapCols * cell;
  const mapH = mapRows * cell;
  const ox = viewW - mapW - 10;
  const oy = 10;

  ctx.save();
  ctx.fillStyle = 'rgba(8, 10, 12, 0.82)';
  ctx.fillRect(ox - 4, oy - 4, mapW + 8, mapH + 8);
  ctx.strokeStyle = '#991B1B';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(ox - 4, oy - 4, mapW + 8, mapH + 8);

  for (let y = 0; y < mapRows; y += 1) {
    for (let x = 0; x < mapCols; x += 1) {
      const tile = grid[y][x];
      if (tile === 0) continue;
      if (tile === 9) {
        ctx.fillStyle = 'rgba(34, 197, 94, 0.35)';
      } else if (tile === 5) {
        const open = doors.get(`${x},${y}`) ?? 0;
        ctx.fillStyle = open > 0.7 ? 'rgba(234, 179, 8, 0.25)' : '#EAB308';
      } else if (tile === 7) {
        const open = doors.get(`${x},${y}`) ?? 0;
        ctx.fillStyle = open > 0.7 ? 'rgba(239, 68, 68, 0.25)' : '#EF4444';
      } else if (tile === 6) {
        ctx.fillStyle = '#22C55E';
      } else {
        ctx.fillStyle = '#9A3412';
      }
      ctx.fillRect(ox + x * cell, oy + y * cell, cell - 0.5, cell - 0.5);
    }
  }

  for (const p of pickups) {
    if (!p.collected && p.kind === 'redkey') {
      ctx.fillStyle = '#FACC15';
      ctx.fillRect(ox + p.x * cell - 2, oy + p.y * cell - 2, 4, 4);
    }
  }

  ctx.fillStyle = '#EF4444';
  for (const e of enemies) {
    if (!e.alive || e.kind === 'barrel') continue;
    ctx.fillRect(ox + e.x * cell - 1.5, oy + e.y * cell - 1.5, 3, 3);
  }

  const px = ox + playerX * cell;
  const py = oy + playerY * cell;
  ctx.strokeStyle = '#F8FAFC';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(px + Math.cos(playerAngle) * 5, py + Math.sin(playerAngle) * 5);
  ctx.lineTo(px + Math.cos(playerAngle + 2.4) * 4, py + Math.sin(playerAngle + 2.4) * 4);
  ctx.lineTo(px + Math.cos(playerAngle - 2.4) * 4, py + Math.sin(playerAngle - 2.4) * 4);
  ctx.closePath();
  ctx.stroke();

  ctx.restore();
}
