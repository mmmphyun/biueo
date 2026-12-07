import { drawDeskPaperBackground } from '../../shared/canvas/deskBackdrop';
import { createPaperNoiseTiles, type PaperNoiseTiles } from '../../shared/canvas/paperNoise';
import { DESK_THEMES } from '../../shared/theme/deskThemes';
import type { DeskThemeId } from '../../types/contracts';
import { createCatFoleySynth, type CatFoleySynth } from './audio/catFoleySynth';
import {
  createCatStateMachine,
  type CatBehaviorState,
  type CatRenderPose,
  type CatStateMachine,
} from './behavior/catStateMachine';
import {
  pickRandomCatBreed,
  type CatBreedId,
  type CatBreedSpec,
} from './data/catBreeds';
import {
  computeCatBoxLayout,
  hitTestCatHead,
  hitTestLatch,
  hitTestLever,
  type CatBoxLayout,
} from './layout/boxLayout';
import { createLeverSystem, type LeverSystem } from './physics/leverPhysics';
import { bakeCatBoxAssets, type BakedBoxAssets } from './textures/boxBaker';
import {
  HEAD_CANVAS_H,
  HEAD_CANVAS_W,
  HEAD_ORIGIN_X,
  HEAD_ORIGIN_Y,
  bakeCatSprites,
  drawCatEyes,
  drawDynamicCatArm,
  getCachedTintedShadow,
  type BakedCatSprites,
  type BakedEarSprite,
} from './textures/catBaker';

export interface CatBoxEngineSnapshot {
  readonly breedId: CatBreedId;
  readonly breedNameKo: string;
  readonly behaviorState: CatBehaviorState;
  readonly isSleeping: boolean;
}

export interface CatBoxEngineCallbacks {
  readonly onSnapshotChange: (snapshot: CatBoxEngineSnapshot) => void;
  readonly onFirstInteraction: () => void;
  readonly onAnnounce?: (message: string) => void;
}

export interface CatBoxEngineController {
  mount(canvas: HTMLCanvasElement, themeId: DeskThemeId, audioEnabled: boolean): void;
  unmount(): void;
  pause(): void;
  resume(): void;
  setTheme(themeId: DeskThemeId): void;
  setAudioEnabled(enabled: boolean): void;
  shuffleBreed(): CatBreedSpec;
  toggleSleep(): void;
}

interface PawStampMark {
  readonly x: number;
  readonly y: number;
  readonly angleRad: number;
  readonly scale: number;
  ageSec: number;
}

const STAMP_MAX_COUNT = 6;
const STAMP_LIFETIME_SEC = 1.85;
const KEY_TO_LEVER: Record<string, number> = {
  Digit1: 0,
  Digit2: 1,
  Digit3: 2,
  Digit4: 3,
  Digit5: 4,
  Numpad1: 0,
  Numpad2: 1,
  Numpad3: 2,
  Numpad4: 3,
  Numpad5: 4,
};

export function createCatBoxEngine(
  callbacks: CatBoxEngineCallbacks
): CatBoxEngineController {
  let canvas: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  let themeId: DeskThemeId = 'sage';
  let dpr = 1;
  let viewportW = 0;
  let viewportH = 0;
  let layout: CatBoxLayout | null = null;

  let tiles: PaperNoiseTiles | null = null;
  let boxAssets: BakedBoxAssets | null = null;
  const catSpriteCache = new Map<string, BakedCatSprites>();

  let currentBreed: CatBreedSpec = pickRandomCatBreed();
  let levers: LeverSystem = createLeverSystem();
  let catMachine: CatStateMachine = createCatStateMachine();
  let foley: CatFoleySynth = createCatFoleySynth();

  let stamps: PawStampMark[] = [];
  let latchBounce = 0;
  let firstInteractionFired = false;
  let paused = false;
  let rafId = 0;
  let lastFrameTimeMs = 0;
  let reducedMotion = false;
  let lastPublishedKey = '';

  let resizeObserver: ResizeObserver | null = null;
  let motionMedia: MediaQueryList | null = null;
  let cleanupEvents: (() => void) | null = null;

  function ensureTiles(): PaperNoiseTiles {
    if (!tiles) {
      tiles = createPaperNoiseTiles(1337);
    }
    return tiles;
  }

  function getOrBakeCatSprites(breed: CatBreedSpec): BakedCatSprites {
    const key = `${breed.id}@${dpr.toFixed(2)}`;
    const existing = catSpriteCache.get(key);
    if (existing) return existing;
    const baked = bakeCatSprites(breed, ensureTiles().chalkGrainTile, dpr);
    catSpriteCache.set(key, baked);
    return baked;
  }

  function publishSnapshot(): void {
    const snap: CatBoxEngineSnapshot = {
      breedId: currentBreed.id,
      breedNameKo: currentBreed.nameKo,
      behaviorState: catMachine.state,
      isSleeping: catMachine.pose.isSleeping,
    };
    const key = `${snap.breedId}|${snap.behaviorState}|${snap.isSleeping}`;
    if (key !== lastPublishedKey) {
      lastPublishedKey = key;
      callbacks.onSnapshotChange(snap);
    }
  }

  function rebuildLayoutAndBox(): void {
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    viewportW = Math.max(320, Math.round(rect.width || window.innerWidth));
    viewportH = Math.max(480, Math.round(rect.height || window.innerHeight));
    dpr = Math.min(2, window.devicePixelRatio || 1);

    canvas.width = Math.round(viewportW * dpr);
    canvas.height = Math.round(viewportH * dpr);
    layout = computeCatBoxLayout(viewportW, viewportH);

    const leverSample = layout.levers[0];
    boxAssets = bakeCatBoxAssets(
      layout.boxTopRect,
      layout.boxFrontRect,
      layout.holes,
      layout.latchRect,
      { w: leverSample.w, h: leverSample.h },
      ensureTiles().chalkGrainTile,
      dpr
    );
  }

  function markInteracted(): void {
    if (!firstInteractionFired) {
      firstInteractionFired = true;
      callbacks.onFirstInteraction();
    }
  }

  function handleMachineEvents(
    events: ReturnType<CatStateMachine['step']>,
    currentLayout: CatBoxLayout
  ): void {
    for (const ev of events) {
      if (ev.type === 'strike') {
        const hole = currentLayout.holes[ev.holeIndex];
        if (ev.hitMole) {
          levers.applyKickback(ev.holeIndex, reducedMotion ? 0.55 : 1);
          foley.playLeverKickback();
        }
        foley.playPawTap(ev.hitMole);

        if (hole) {
          const jitterX = (Math.random() - 0.5) * 14;
          const stampY = Math.min(
            currentLayout.boxTopRect.y + currentLayout.boxTopRect.h - 14,
            hole.cy + hole.ry + 9
          );
          stamps.push({
            x: hole.cx + jitterX,
            y: stampY,
            angleRad: (Math.random() - 0.5) * 0.45,
            scale: Math.max(0.18, Math.min(0.28, currentLayout.boxTopRect.w / 1950)),
            ageSec: 0,
          });
          if (stamps.length > STAMP_MAX_COUNT) {
            stamps = stamps.slice(stamps.length - STAMP_MAX_COUNT);
          }
        }
      } else if (ev.type === 'sleep_enter') {
        foley.setPurrActive(true);
        callbacks.onAnnounce?.(`${currentBreed.nameKo}가 상자 위에서 잠들었습니다.`);
      } else if (ev.type === 'wake') {
        foley.setPurrActive(false);
        callbacks.onAnnounce?.(`${currentBreed.nameKo}가 깨어났습니다.`);
      }
    }
  }

  function drawEar(
    c: CanvasRenderingContext2D,
    sprites: BakedCatSprites,
    ear: BakedEarSprite,
    anchorX: number,
    anchorY: number,
    angleRad: number,
    shadowHex: string,
    shadowAlpha: number
  ): void {
    c.save();
    c.translate(anchorX, anchorY);
    c.rotate(angleRad);

    const shadow = getCachedTintedShadow(sprites, ear.canvas, shadowHex);
    c.save();
    c.globalAlpha = shadowAlpha;
    c.drawImage(shadow, -ear.pivotX + 5, -ear.pivotY + 7, ear.logicalW, ear.logicalH);
    c.restore();

    c.drawImage(ear.canvas, -ear.pivotX, -ear.pivotY, ear.logicalW, ear.logicalH);
    c.restore();
  }

  function computeActiveArmGeometry(
    currentLayout: CatBoxLayout,
    pose: CatRenderPose
  ): {
    readonly shoulderX: number;
    readonly shoulderY: number;
    readonly apexX: number;
    readonly apexY: number;
    readonly targetX: number;
    readonly targetY: number;
    readonly thicknessPx: number;
  } | null {
    if (pose.activeArm === 'none') return null;
    const hole = currentLayout.holes[pose.targetHoleIndex] ?? currentLayout.holes[2];
    const isLeft = pose.activeArm === 'left';
    const shoulderX = isLeft ? currentLayout.cat.leftShoulderX : currentLayout.cat.rightShoulderX;
    const shoulderY = currentLayout.cat.shoulderY;

    const motionScale = reducedMotion ? 0.55 : 1;
    const thicknessPx = Math.max(18, Math.round(currentLayout.cat.headWidth * 0.135));

    const restX = shoulderX + (isLeft ? -8 : 8);
    const restY = currentLayout.boxBackRimY - 8;

    let reachT = 0;
    let liftArc = 22;
    if (pose.armPhase === 'windup') {
      reachT = 0.25 * pose.armProgress;
      liftArc = (28 + pose.armProgress * 22) * motionScale;
    } else if (pose.armPhase === 'strike' || pose.armPhase === 'miss_tap') {
      // 빠른 하향 타격 곡선 (0 -> 1 -> 0.2)
      const p = pose.armProgress;
      reachT = p < 0.42 ? p / 0.42 : Math.max(0.15, 1 - (p - 0.42) / 0.58);
      liftArc = (1 - reachT * 0.65) * 32 * motionScale;
    }

    const targetX = restX + (hole.cx - restX) * reachT;
    const targetY = restY + (hole.cy - 2 - restY) * reachT;
    const apexX = shoulderX + (targetX - shoulderX) * 0.34;
    const apexY = currentLayout.boxBackRimY - Math.max(14, liftArc * 0.72);

    return {
      shoulderX,
      shoulderY,
      apexX,
      apexY,
      targetX,
      targetY,
      thicknessPx,
    };
  }

  function renderFrame(): void {
    if (!ctx || !layout || !boxAssets) return;
    const theme = DESK_THEMES[themeId];
    const currentTiles = ensureTiles();
    const sprites = getOrBakeCatSprites(currentBreed);
    const pose = catMachine.pose;
    const motionScale = reducedMotion ? 0.4 : 1;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. 바탕 종이 배경
    drawDeskPaperBackground(
      ctx,
      theme,
      currentTiles.deskPaperTile,
      viewportW,
      viewportH,
      0.32
    );

    const shadowAlpha = theme.isDarkDesk ? 0.58 : 0.42;
    const headScale = layout.cat.headWidth / HEAD_CANVAS_W;
    const headX =
      layout.cat.headCenterX +
      pose.headOffsetX * (layout.cat.headWidth * 0.14) * motionScale;
    const headY =
      layout.cat.headCenterY +
      pose.headOffsetY * (layout.cat.headHeight * 0.24) * motionScale;

    // 2. 고양이 머리 + 귀 (어깨·몸통 하단은 상자 뒤에서 가려짐)
    ctx.save();
    ctx.translate(headX, headY);
    ctx.rotate(pose.headTiltRad * motionScale);
    ctx.scale(headScale, headScale);
    ctx.translate(-HEAD_CANVAS_W * 0.5, -HEAD_CANVAS_H * 0.5);

    // 2a. 뾰족 귀는 머리 뒤 레이어 (밑단 연장 뿌리로 틈 0%)
    if (currentBreed.earLeftType === 'pointed') {
      drawEar(
        ctx,
        sprites,
        sprites.earLeft,
        198 - HEAD_ORIGIN_X,
        200 - HEAD_ORIGIN_Y,
        -0.24 + pose.earAngleL * motionScale,
        theme.shadow,
        shadowAlpha
      );
    }
    if (currentBreed.earRightType === 'pointed') {
      drawEar(
        ctx,
        sprites,
        sprites.earRight,
        432 - HEAD_ORIGIN_X,
        198 - HEAD_ORIGIN_Y,
        0.24 + pose.earAngleR * motionScale,
        theme.shadow,
        shadowAlpha
      );
    }

    // 2b. 다크 테마에서 어두운 품종 윤곽 분리를 위한 미세 림 하이라이트
    if (theme.isDarkDesk && currentBreed.darkThemeRimHex) {
      const rimCanvas = getCachedTintedShadow(
        sprites,
        sprites.headBaseCanvas,
        currentBreed.darkThemeRimHex
      );
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.drawImage(rimCanvas, -2, -2, HEAD_CANVAS_W, HEAD_CANVAS_H);
      ctx.restore();
    }

    const headShadow = getCachedTintedShadow(sprites, sprites.headBaseCanvas, theme.shadow);
    ctx.save();
    ctx.globalAlpha = shadowAlpha;
    ctx.drawImage(headShadow, 6, 8, HEAD_CANVAS_W, HEAD_CANVAS_H);
    ctx.restore();

    ctx.drawImage(sprites.headBaseCanvas, 0, 0, HEAD_CANVAS_W, HEAD_CANVAS_H);

    // 2c. 접힌 귀(스코티시 폴드·반접힌 귀)는 머리 앞 레이어
    if (currentBreed.earLeftType === 'folded') {
      drawEar(
        ctx,
        sprites,
        sprites.earLeft,
        168 - HEAD_ORIGIN_X,
        186 - HEAD_ORIGIN_Y,
        -0.22 + pose.earAngleL * motionScale,
        theme.shadow,
        shadowAlpha * 0.7
      );
    }
    if (currentBreed.earRightType === 'folded') {
      drawEar(
        ctx,
        sprites,
        sprites.earRight,
        460 - HEAD_ORIGIN_X,
        182 - HEAD_ORIGIN_Y,
        0.22 + pose.earAngleR * motionScale,
        theme.shadow,
        shadowAlpha * 0.7
      );
    }

    // 2d. 동적 눈동자·동공 확장·눈꺼풀
    drawCatEyes(
      ctx,
      currentBreed,
      pose.gazeX * motionScale,
      pose.gazeY,
      pose.pupilScale,
      pose.eyelidClose
    );
    ctx.restore();

    // 2.5 타격 중인 팔의 상단 어깨 기둥을 상자 뒷벽 뒤에 먼저 그려 절단면을 은폐한다.
    const armGeo = computeActiveArmGeometry(layout, pose);
    if (armGeo) {
      ctx.save();
      ctx.strokeStyle = currentBreed.baseHex;
      ctx.lineWidth = armGeo.thicknessPx;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(armGeo.shoulderX, armGeo.shoulderY);
      ctx.lineTo(armGeo.apexX, armGeo.apexY);
      ctx.stroke();
      ctx.restore();
    }

    // 3. 원목 상자 윗면 + 그림자 + 발바닥 도장 잔상
    const topW = layout.boxTopRect.w + boxAssets.boxTopOffsetX * 2;
    const topH = layout.boxTopRect.h + boxAssets.boxTopOffsetY * 2;
    const boxShadow = getCachedTintedShadow(sprites, boxAssets.boxTopCanvas, theme.shadow);
    ctx.save();
    ctx.globalAlpha = shadowAlpha;
    ctx.drawImage(
      boxShadow,
      layout.boxTopRect.x - boxAssets.boxTopOffsetX + 6,
      layout.boxTopRect.y - boxAssets.boxTopOffsetY + 9,
      topW,
      topH
    );
    ctx.restore();

    ctx.drawImage(
      boxAssets.boxTopCanvas,
      layout.boxTopRect.x - boxAssets.boxTopOffsetX,
      layout.boxTopRect.y - boxAssets.boxTopOffsetY,
      topW,
      topH
    );

    // 3b. 원목 위 발바닥 도장 잔상 (1.85초 서서히 페이드)
    for (const stamp of stamps) {
      const alpha = Math.max(0, 1 - stamp.ageSec / STAMP_LIFETIME_SEC) * 0.42;
      if (alpha <= 0.01) continue;
      ctx.save();
      ctx.translate(stamp.x, stamp.y);
      ctx.rotate(stamp.angleRad);
      ctx.globalAlpha = alpha;
      const sw = 128 * stamp.scale;
      const sh = 118 * stamp.scale;
      ctx.drawImage(sprites.pawStampCanvas, -sw * 0.5, -sh * 0.5, sw, sh);
      ctx.restore();
    }

    // 4. 5개 구멍에서 올라오는 펠트 쥐 인형 (구멍 상단 클리핑)
    for (let i = 0; i < layout.holes.length; i += 1) {
      const hole = layout.holes[i];
      const depth = levers.getDepths()[i] ?? 0;
      if (depth <= 0.02) continue;
      const mouseCanvas = boxAssets.mouseCanvases[i % boxAssets.mouseCanvases.length];
      const mw = mouseCanvas.width / boxAssets.dpr;
      const mh = mouseCanvas.height / boxAssets.dpr;
      const risePx = depth * (mh * 0.72);

      ctx.save();
      ctx.beginPath();
      ctx.rect(hole.cx - mw, layout.boxTopRect.y - mh, mw * 2, hole.cy + hole.ry * 0.52 - (layout.boxTopRect.y - mh));
      ctx.clip();
      ctx.drawImage(
        mouseCanvas,
        hole.cx - mw * 0.5,
        hole.cy + hole.ry * 0.38 - risePx,
        mw,
        mh
      );
      ctx.restore();
    }

    // 5. 원목 상자 앞면 + 5개 지렛대 발판 + 우측 황동 걸쇠
    const frontShadow = getCachedTintedShadow(sprites, boxAssets.boxFrontCanvas, theme.shadow);
    ctx.save();
    ctx.globalAlpha = shadowAlpha;
    ctx.drawImage(
      frontShadow,
      layout.boxFrontRect.x + 6,
      layout.boxFrontRect.y + 8,
      layout.boxFrontRect.w,
      layout.boxFrontRect.h
    );
    ctx.restore();

    ctx.drawImage(
      boxAssets.boxFrontCanvas,
      layout.boxFrontRect.x,
      layout.boxFrontRect.y,
      layout.boxFrontRect.w,
      layout.boxFrontRect.h
    );

    const leverShadow = getCachedTintedShadow(sprites, boxAssets.leverCanvas, theme.shadow);
    for (let i = 0; i < layout.levers.length; i += 1) {
      const lever = layout.levers[i];
      const depth = levers.getDepths()[i] ?? 0;
      const dropY = depth * 13;

      ctx.save();
      ctx.globalAlpha = shadowAlpha * (1 - depth * 0.35);
      ctx.drawImage(
        leverShadow,
        lever.x + 4,
        lever.y + dropY + (1 - depth) * 6 + 3,
        lever.w,
        lever.h
      );
      ctx.restore();

      ctx.drawImage(boxAssets.leverCanvas, lever.x, lever.y + dropY, lever.w, lever.h);
    }

    // 우측 황동 잠금 걸쇠 (수면 상태에 따라 기울기 전환)
    ctx.save();
    const latchCx = layout.latchRect.x + layout.latchRect.w * 0.5;
    const latchCy = layout.latchRect.y + layout.latchRect.h * 0.25;
    ctx.translate(latchCx, latchCy);
    const latchAngle = (pose.isSleeping ? 0.32 : 0) + Math.sin(latchBounce * Math.PI) * 0.16;
    ctx.rotate(latchAngle);
    ctx.drawImage(
      boxAssets.latchCanvas,
      -layout.latchRect.w * 0.5 - 2,
      -layout.latchRect.h * 0.25 - 2,
      layout.latchRect.w + 4,
      layout.latchRect.h + 4
    );
    ctx.restore();

    // 6. 앞발 표현: 대기 중인 쪽은 둥근 솜방망이를 뒷벽 위에 올리고, 타격 쪽은 상자 위로 아치를 그린다.
    const pawScale = Math.max(0.55, layout.cat.headWidth / 250);
    const restPawW = 76 * pawScale;
    const restPawH = 54 * pawScale;
    const restYOffset = pose.isSleeping ? 6 : 0;
    const restPawShadow = getCachedTintedShadow(sprites, sprites.restPawCanvas, theme.shadow);

    if (pose.activeArm !== 'left') {
      const lx = layout.cat.headCenterX - layout.cat.headWidth * 0.28;
      const ly = layout.boxBackRimY - restPawH * 0.42 + restYOffset;
      ctx.save();
      ctx.globalAlpha = shadowAlpha * 0.65;
      ctx.drawImage(restPawShadow, lx - restPawW * 0.5 + 2, ly + 4, restPawW, restPawH);
      ctx.restore();
      ctx.drawImage(sprites.restPawCanvas, lx - restPawW * 0.5, ly, restPawW, restPawH);
    }
    if (pose.activeArm !== 'right') {
      const rx = layout.cat.headCenterX + layout.cat.headWidth * 0.28;
      const ry = layout.boxBackRimY - restPawH * 0.42 + restYOffset;
      ctx.save();
      ctx.globalAlpha = shadowAlpha * 0.65;
      ctx.drawImage(restPawShadow, rx - restPawW * 0.5 + 2, ry + 4, restPawW, restPawH);
      ctx.restore();
      ctx.drawImage(sprites.restPawCanvas, rx - restPawW * 0.5, ry, restPawW, restPawH);
    }

    if (armGeo) {
      if (pose.armPhase === 'windup') {
        // 예비 동작 중에는 뒷벽 위에서 살짝 들어 올려 2:2 분홍 육구를 잠깐 보여준다.
        const liftProgress = pose.armProgress;
        const upX = armGeo.apexX;
        const upY = layout.boxBackRimY - (14 + liftProgress * 22);
        const uw = 68 * pawScale;
        const uh = 74 * pawScale;
        ctx.save();
        ctx.translate(upX, upY);
        ctx.rotate((pose.activeArm === 'left' ? 0.18 : -0.18) * liftProgress);
        const uShadow = getCachedTintedShadow(sprites, sprites.pawUndersideCanvas, theme.shadow);
        ctx.save();
        ctx.globalAlpha = shadowAlpha;
        ctx.drawImage(uShadow, -uw * 0.5 + 4, -uh * 0.5 + 6, uw, uh);
        ctx.restore();
        ctx.drawImage(sprites.pawUndersideCanvas, -uw * 0.5, -uh * 0.5, uw, uh);
        ctx.restore();
      } else {
        // 타격 및 허당 동작: 뒷벽 위 apex에서 목표 구멍까지 앞다리를 휘두른다.
        drawDynamicCatArm(ctx, {
          breed: currentBreed,
          shoulderX: armGeo.apexX,
          shoulderY: armGeo.apexY,
          targetX: armGeo.targetX,
          targetY: armGeo.targetY,
          liftHeight: 26 * motionScale,
          thicknessPx: armGeo.thicknessPx,
          shadowHex: theme.shadow,
          shadowAlpha: shadowAlpha * 0.85,
        });
      }
    }

    ctx.restore();
  }

  function tick(nowMs: number): void {
    if (paused) {
      rafId = 0;
      return;
    }
    const dt = lastFrameTimeMs > 0 ? (nowMs - lastFrameTimeMs) / 1000 : 1 / 60;
    lastFrameTimeMs = nowMs;

    const clampedDt = Math.min(0.05, Math.max(0.001, dt));
    levers.step(clampedDt);
    const events = catMachine.step(clampedDt, levers.getDepths());

    if (layout) {
      handleMachineEvents(events, layout);
    }

    if (stamps.length > 0) {
      for (const s of stamps) {
        s.ageSec += clampedDt;
      }
      stamps = stamps.filter((s) => s.ageSec < STAMP_LIFETIME_SEC);
    }
    if (latchBounce > 0) {
      latchBounce = Math.max(0, latchBounce - clampedDt * 4.5);
    }

    publishSnapshot();
    renderFrame();
    rafId = window.requestAnimationFrame(tick);
  }

  function startLoop(): void {
    if (rafId || paused) return;
    lastFrameTimeMs = performance.now();
    rafId = window.requestAnimationFrame(tick);
  }

  function bindCanvasEvents(targetCanvas: HTMLCanvasElement): () => void {
    const getLocalPos = (e: PointerEvent) => {
      const rect = targetCanvas.getBoundingClientRect();
      return {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      };
    };

    const onPointerDown = (e: PointerEvent) => {
      if (!layout) return;
      foley.unlock();
      const { x, y } = getLocalPos(e);

      const leverIndex = hitTestLever(layout, x, y);
      if (leverIndex !== null) {
        try {
          targetCanvas.setPointerCapture(e.pointerId);
        } catch {
          // 일부 테스트·환경에서는 포인터 캡처 미지원
        }
        const newlyPressed = levers.pressPointer(e.pointerId, leverIndex, y);
        if (newlyPressed) {
          foley.playLeverPress(0.36);
        }
        markInteracted();
        return;
      }

      if (hitTestLatch(layout, x, y) || hitTestCatHead(layout, x, y)) {
        latchBounce = 1;
        catMachine.toggleSleep();
        markInteracted();
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const { y } = getLocalPos(e);
      levers.movePointer(e.pointerId, y);
    };

    const onPointerUpOrCancel = (e: PointerEvent) => {
      const releasedIndex = levers.releasePointer(e.pointerId);
      if (releasedIndex !== null) {
        foley.playLeverRelease();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const idx = KEY_TO_LEVER[e.code];
      if (idx !== undefined) {
        e.preventDefault();
        foley.unlock();
        if (levers.setKeyPressed(idx, true)) {
          foley.playLeverPress(0.45);
        }
        markInteracted();
      } else if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        foley.unlock();
        latchBounce = 1;
        catMachine.toggleSleep();
        markInteracted();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const idx = KEY_TO_LEVER[e.code];
      if (idx !== undefined) {
        e.preventDefault();
        if (levers.setKeyPressed(idx, false)) {
          foley.playLeverRelease();
        }
      }
    };

    targetCanvas.addEventListener('pointerdown', onPointerDown);
    targetCanvas.addEventListener('pointermove', onPointerMove);
    targetCanvas.addEventListener('pointerup', onPointerUpOrCancel);
    targetCanvas.addEventListener('pointercancel', onPointerUpOrCancel);
    targetCanvas.addEventListener('keydown', onKeyDown);
    targetCanvas.addEventListener('keyup', onKeyUp);

    return () => {
      targetCanvas.removeEventListener('pointerdown', onPointerDown);
      targetCanvas.removeEventListener('pointermove', onPointerMove);
      targetCanvas.removeEventListener('pointerup', onPointerUpOrCancel);
      targetCanvas.removeEventListener('pointercancel', onPointerUpOrCancel);
      targetCanvas.removeEventListener('keydown', onKeyDown);
      targetCanvas.removeEventListener('keyup', onKeyUp);
    };
  }

  return {
    mount(targetCanvas, initialThemeId, audioEnabled) {
      canvas = targetCanvas;
      ctx = targetCanvas.getContext('2d');
      themeId = initialThemeId;
      foley.setEnabled(audioEnabled);

      if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
        motionMedia = window.matchMedia('(prefers-reduced-motion: reduce)');
        reducedMotion = motionMedia.matches;
      }

      rebuildLayoutAndBox();
      cleanupEvents = bindCanvasEvents(targetCanvas);

      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(() => {
          rebuildLayoutAndBox();
        });
        resizeObserver.observe(targetCanvas);
      }

      publishSnapshot();
      renderFrame();
      startLoop();
    },

    unmount() {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      cleanupEvents?.();
      cleanupEvents = null;
      resizeObserver?.disconnect();
      resizeObserver = null;
      foley.dispose();
      levers.clearInputs();
      canvas = null;
      ctx = null;
    },

    pause() {
      paused = true;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      levers.clearInputs();
      foley.pause();
    },

    resume() {
      if (!paused) return;
      paused = false;
      foley.resume();
      startLoop();
    },

    setTheme(nextThemeId) {
      themeId = nextThemeId;
    },

    setAudioEnabled(enabled) {
      foley.setEnabled(enabled);
    },

    shuffleBreed() {
      currentBreed = pickRandomCatBreed(currentBreed.id);
      stamps = [];
      publishSnapshot();
      callbacks.onAnnounce?.(`${currentBreed.nameKo}가 상자 뒤로 왔습니다.`);
      return currentBreed;
    },

    toggleSleep() {
      latchBounce = 1;
      catMachine.toggleSleep();
      publishSnapshot();
    },
  };
}
