import { DESK_THEMES } from '../../shared/theme/deskThemes';
import { drawDeskPaperBackground } from '../../shared/canvas/deskBackdrop';
import { createFoleySynth } from './audio/foleySynth';
import { SHELF_WOOD_COLORS } from './data/bookPalette';
import {
  createCompartmentSparklePulse,
  createOrderCelebration,
  drawCompartmentSparklePulse,
  drawOrderCelebration,
  type CompartmentSparklePulse,
  type OrderCelebration,
} from './order/orderCelebration';
import {
  detectLiveCompartmentOrders,
  detectShelfOrders,
  getOrderRewardTier,
} from './order/orderDetector';
import type {
  BookModel,
  DeskThemeId,
  RitualNote,
  ShelfEngineCallbacks,
  ShelfEngineController,
  ShelfEngineSnapshot,
  ShelfSlotPlacement,
  ShelfState,
  ShelfVolume,
  UserPreferences,
  VisualTuningParams,
} from '../../types/contracts';
import {
  buildKeyboardInsertionPreview,
  describeBookForAria,
  describeGrabTargetForAria,
  findInitialGrabTarget,
  pickInitialFocusBookId,
  stepBrowseFocus,
  stepGrabTarget,
  type KeyboardDirection,
  type KeyboardGrabTarget,
} from './accessibility/keyboardNav';
import {
  computeBookDimensions,
  computeBookSlotNormX,
  computeBookSlotRects,
  computeShelfLayout,
  getBookOrganicLeanRad,
  type Rect,
  type ShelfLayoutGeometry,
} from './layout/shelfLayout';
import { ChaosWorld, computeDeskSafeBounds } from './physics/chaosWorld';
import { createMotionShakeDetector } from './physics/motionShake';
import {
  buildNeatPoses,
  commitBookPlacement,
  computeInsertionPreview,
  getDragStartThresholdPx,
  getEffectiveDragCenter,
  isShortTap,
  pickBookAtPoint,
  stepKinematics,
  syncTargetsFromPlacements,
  type InsertionPreview,
  type KinematicBookPose,
} from './physics/slotSystem';
import {
  bakeBookSprite,
  getTintedShadowCanvas,
  type BakedBookSprite,
} from './textures/bookBaker';
import { traceOrganicRect } from '../../shared/canvas/gouachePath';
import { createPaperNoiseTiles, type PaperNoiseTiles } from '../../shared/canvas/paperNoise';
import {
  bakeShelfSprites,
  drawBrassLatch,
  drawOpenGlassDoorEdge,
  type BakedShelfSprites,
} from './textures/shelfBaker';

function pointInRect(px: number, py: number, rect: Rect): boolean {
  return (
    px >= rect.x &&
    px <= rect.x + rect.w &&
    py >= rect.y &&
    py <= rect.y + rect.h
  );
}

function softClamp(val: number, max: number): number {
  return max <= 0 ? 0 : max * Math.tanh(val / max);
}

interface ActivePointerDrag {
  readonly pointerId: number;
  readonly pointerType: string;
  readonly downX: number;
  readonly downY: number;
  readonly downTimeMs: number;
  readonly mode: 'frame_shake' | 'book_candidate';
  readonly bookId: string | null;
  readonly grabOffsetX: number;
  readonly grabOffsetY: number;
  isDraggingBook: boolean;
  lastMoveX: number;
  lastMoveY: number;
  lastMoveTimeMs: number;
  velX: number;
  velY: number;
}

interface ActiveKeyboardGrab {
  readonly bookId: string;
  readonly originPlacement: ShelfSlotPlacement | null;
  readonly originX: number;
  readonly originY: number;
  readonly originAngle: number;
  target: KeyboardGrabTarget | null;
}

export function createShelfEngine(callbacks: ShelfEngineCallbacks): ShelfEngineController {
  let canvas: HTMLCanvasElement | null = null;
  let volume: ShelfVolume | null = null;
  let themeId: DeskThemeId = 'sage';
  let tuning: VisualTuningParams = { grainStrength: 0.32, edgeJitterPx: 0.7, shadowOffsetPx: 6 };
  let motionShakeEnabled = false;
  let shelfState: ShelfState = 'LOCKED_NEAT';

  let tiles: PaperNoiseTiles | null = null;
  let layout: ShelfLayoutGeometry | null = null;
  let dpr = 1;
  let shelfSprites: BakedShelfSprites | null = null;
  let bookSprites = new Map<string, BakedBookSprite>();
  let bakeKey = '';

  let chaosWorld: ChaosWorld | null = null;
  let isSpillingToDesk = false;
  let poses = new Map<string, KinematicBookPose>();
  let drawOrderIds: string[] = [];
  let hoveredBookId: string | null = null;
  let latchHovered = false;
  let activeDrag: ActivePointerDrag | null = null;
  let insertionPreview: InsertionPreview | null = null;
  let keyboardFocusedBookId: string | null = null;
  let keyboardGrab: ActiveKeyboardGrab | null = null;

  const foley = createFoleySynth();

  // 시각 흔들림, 걸쇠 흔들림, 정돈 완료 파스텔 웨이브·글로우
  let frameShakeX = 0;
  let frameShakeY = 0;
  let frameShakeVx = 0;
  let frameShakeVy = 0;
  let frameTargetX = 0;
  let frameTargetY = 0;
  let frameShakeAngle = 0;
  let shakeDirSign = 1;
  let shakeSessionCounter = 0;
  let latchWiggleTimer = 0;
  let latchGlintTimer = 0;
  let activeCelebration: OrderCelebration | null = null;
  let liveCompartmentPulses: CompartmentSparklePulse[] = [];
  let hasUserInteracted = false;
  let idleCueTimeoutId: number | null = null;
  let pendingBookTapTimeoutId: number | null = null;
  let lastPreviewSlotKey: string | null = null;

  let spaceHeld = false;
  let spacePulseTimerMs = 0;
  const motionDetector = createMotionShakeDetector();
  let paused = false;
  let rafId: number | null = null;
  let lastFrameTimeMs = 0;
  let resizeObserver: ResizeObserver | null = null;

  const prefersReducedMotion = () =>
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const clearPendingBookTap = () => {
    if (pendingBookTapTimeoutId !== null) {
      window.clearTimeout(pendingBookTapTimeoutId);
      pendingBookTapTimeoutId = null;
    }
  };

  const markUserInteracted = () => {
    hasUserInteracted = true;
    if (idleCueTimeoutId !== null) {
      window.clearTimeout(idleCueTimeoutId);
      idleCueTimeoutId = null;
    }
  };

  const announce = (message: string) => {
    callbacks.onAnnounce?.(message);
  };

  const clearKeyboardFocus = (cancelGrab = true) => {
    if (cancelGrab && keyboardGrab && volume && layout) {
      const grabbedBook = volume.books.find((b) => b.id === keyboardGrab!.bookId);
      const pose = poses.get(keyboardGrab.bookId);
      if (grabbedBook) {
        grabbedBook.placement = keyboardGrab.originPlacement
          ? { ...keyboardGrab.originPlacement }
          : null;
      }
      if (pose) {
        pose.targetX = keyboardGrab.originX;
        pose.targetY = keyboardGrab.originY;
        pose.targetAngle = keyboardGrab.originAngle;
        pose.targetScale = 1;
      }
      keyboardGrab = null;
      insertionPreview = null;
      syncTargetsFromPlacements(volume.books, poses, layout, null, null);
      refreshDrawOrder();
    }
    keyboardFocusedBookId = null;
  };

  const cloneBooksForCommit = (): BookModel[] => {
    if (!volume) return [];
    return volume.books.map((b) => ({
      ...b,
      placement: b.placement ? { ...b.placement } : null,
      note: b.note ? { ...b.note } : null,
    }));
  };

  const emitSnapshot = () => {
    if (!volume) return;
    let shelvedCount = 0;
    let writtenCount = 0;
    for (const book of volume.books) {
      if (book.placement !== null) shelvedCount += 1;
      if (book.note !== null) writtenCount += 1;
    }
    const snap: ShelfEngineSnapshot = {
      state: shelfState,
      shelvedCount,
      totalCount: volume.books.length,
      writtenCount,
      isDoorOpen: shelfState === 'OPEN_TIDYING' || shelfState === 'BOOK_OPEN_MODAL',
    };
    callbacks.onStateChange(snap);
  };

  const ensureBakedSprites = () => {
    if (!layout || !volume || !tiles) return;
    const key = `${layout.viewportW}x${layout.viewportH}@${dpr}|${volume.id}|${layout.renderCols}x${layout.renderRows}|g=${tuning.grainStrength.toFixed(2)}|j=${tuning.edgeJitterPx.toFixed(2)}`;
    if (bakeKey === key) return;

    shelfSprites = bakeShelfSprites(layout, dpr, tuning, tiles.chalkGrainTile);
    const refComp = layout.compartments[0];
    const nextSprites = new Map<string, BakedBookSprite>();
    for (const book of volume.books) {
      const dims = computeBookDimensions(book, refComp);
      nextSprites.set(
        book.id,
        bakeBookSprite(book, dims.widthPx, dims.heightPx, dpr, tuning, tiles.chalkGrainTile)
      );
    }
    bookSprites = nextSprites;
    bakeKey = key;
  };

  const rebuildSceneForLayout = (width: number, height: number) => {
    if (!volume || !canvas) return;
    const prevLayout = layout;
    const nextLayout = computeShelfLayout(width, height, volume.gridCols, volume.gridRows);
    layout = nextLayout;
    ensureBakedSprites();

    if (chaosWorld) {
      if (shelfState === 'OPEN_TIDYING' && isSpillingToDesk) {
        chaosWorld.updateBounds(computeDeskSafeBounds(width, height), nextLayout.frameRect);
        const bodyPoses = chaosWorld.getBodyPoses();
        for (const [bookId, bp] of bodyPoses) {
          const pose = poses.get(bookId);
          if (!pose) continue;
          pose.x = bp.x;
          pose.y = bp.y;
          pose.angle = bp.angle;
          pose.targetX = bp.x;
          pose.targetY = bp.y;
          pose.targetAngle = bp.angle;
        }
      } else {
        chaosWorld.updateBounds(nextLayout.innerRect);
      }
    }
    if (shelfState === 'LOCKED_NEAT' || shelfState === 'OPEN_TIDYING') {
      if (poses.size === 0) {
        poses = buildNeatPoses(volume.books, nextLayout);
      } else if (!isSpillingToDesk) {
        if (prevLayout && prevLayout.viewportW > 0 && prevLayout.viewportH > 0) {
          const sx = nextLayout.viewportW / prevLayout.viewportW;
          const sy = nextLayout.viewportH / prevLayout.viewportH;
          if (sx !== 1 || sy !== 1) {
            const draggedId = activeDrag?.isDraggingBook
        ? activeDrag.bookId
        : (keyboardGrab?.bookId ?? null);
            for (const book of volume.books) {
              if (book.placement !== null || book.id === draggedId) continue;
              const pose = poses.get(book.id);
              if (!pose) continue;
              pose.targetX *= sx;
              pose.targetY *= sy;
              if (shelfState === 'LOCKED_NEAT') {
                pose.x = pose.targetX;
                pose.y = pose.targetY;
              }
            }
          }
        }
        syncTargetsFromPlacements(
          volume.books,
          poses,
          nextLayout,
          activeDrag?.isDraggingBook ? activeDrag.bookId : null,
          insertionPreview
        );
      }
    }
  };

  const drawBookPose = (
    ctx: CanvasRenderingContext2D,
    pose: KinematicBookPose,
    inShelf: boolean,
    isHovered: boolean,
    isDragged: boolean,
    deskShadowHex: string
  ) => {
    const sprite = bookSprites.get(pose.bookId);
    if (!sprite) return;

    const lift = isDragged ? 1 : isHovered ? 0.55 : 0;
    const scale = pose.scale * (1 + lift * 0.05);
    const liftY = isDragged ? 0 : -lift * 4;

    const shadowHex = inShelf && !isDragged
      ? lift > 0.05
        ? SHELF_WOOD_COLORS.frameShadow
        : 'rgba(130, 108, 82, 0.24)'
      : deskShadowHex;

    const sdx = inShelf && !isDragged
      ? 1.8 + lift * (tuning.shadowOffsetPx * 0.75)
      : tuning.shadowOffsetPx * (0.95 + lift * 0.75);
    const sdy = inShelf && !isDragged
      ? 1.4 + lift * (tuning.shadowOffsetPx * 0.85)
      : tuning.shadowOffsetPx * (1.12 + lift * 0.85);

    const shadowMask = getTintedShadowCanvas(sprite, shadowHex);

    ctx.save();
    ctx.translate(pose.x + sdx, pose.y + liftY + sdy);
    ctx.rotate(pose.angle);
    ctx.scale(scale, scale);
    if (inShelf && !isDragged) {
      ctx.globalAlpha = lift > 0.05 ? 0.55 : 0.72;
    }
    ctx.drawImage(
      shadowMask,
      -sprite.bodyW * 0.5 - sprite.bodyOffsetX,
      -sprite.bodyH * 0.5 - sprite.bodyOffsetY,
      sprite.logicalW,
      sprite.logicalH
    );
    ctx.restore();

    ctx.save();
    ctx.translate(pose.x, pose.y + liftY);
    ctx.rotate(pose.angle);
    ctx.scale(scale, scale);
    ctx.drawImage(
      sprite.canvas,
      -sprite.bodyW * 0.5 - sprite.bodyOffsetX,
      -sprite.bodyH * 0.5 - sprite.bodyOffsetY,
      sprite.logicalW,
      sprite.logicalH
    );
    ctx.restore();
  };

  const drawBookFocusRing = (
    ctx: CanvasRenderingContext2D,
    pose: KinematicBookPose,
    isGrabbed: boolean
  ) => {
    const liftY = isGrabbed ? 0 : -2;
    const scale = pose.scale * (isGrabbed ? 1.05 : 1.02);
    const pad = 3.5;
    const w = pose.widthPx + pad * 2;
    const h = pose.heightPx + pad * 2;

    ctx.save();
    ctx.translate(pose.x, pose.y + liftY);
    ctx.rotate(pose.angle);
    ctx.scale(scale, scale);

    // 8종 라이트/다크 테마와 9색 책등 모두에서 >= 3:1 대비를 유지하는 이중 고대비 링
    ctx.beginPath();
    ctx.roundRect(-w * 0.5, -h * 0.5, w, h, 4);
    ctx.strokeStyle = '#181E22';
    ctx.lineWidth = 4;
    ctx.setLineDash([]);
    ctx.stroke();

    ctx.beginPath();
    ctx.roundRect(-w * 0.5, -h * 0.5, w, h, 4);
    ctx.strokeStyle = '#FFFDF7';
    ctx.lineWidth = 2;
    if (isGrabbed) {
      ctx.setLineDash([5, 3]);
    }
    ctx.stroke();
    ctx.restore();
  };

  const drawFrame = () => {
    if (!canvas || !layout || !shelfSprites || !tiles || !volume) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const theme = DESK_THEMES[themeId];
    const { viewportW, viewportH, frameRect } = layout;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. 데스크 바탕 및 종이 질감
    drawDeskPaperBackground(
      ctx,
      theme,
      tiles.deskPaperTile,
      viewportW,
      viewportH,
      tuning.grainStrength
    );

    // 2. 책장 본체 오프셋 그림자 (중심 회전·잡기 흔들림 오프셋 반영)
    const shelfCx = frameRect.x + frameRect.w * 0.5;
    const shelfCy = frameRect.y + frameRect.h * 0.5;
    ctx.save();
    ctx.translate(shelfCx + frameShakeX, shelfCy + frameShakeY);
    if (Math.abs(frameShakeAngle) > 0.0005) {
      ctx.rotate(frameShakeAngle);
    }
    ctx.translate(-shelfCx, -shelfCy);

    ctx.save();
    ctx.fillStyle = theme.shadow;
    traceOrganicRect(
      ctx,
      frameRect.x + tuning.shadowOffsetPx * 1.45,
      frameRect.y + tuning.shadowOffsetPx * 1.75,
      frameRect.w,
      frameRect.h,
      9,
      tuning.edgeJitterPx * 1.05,
      404
    );
    ctx.fill();
    ctx.restore();

    // 3. 자작나무 원목 책장
    ctx.drawImage(
      shelfSprites.shelfBodyCanvas,
      frameRect.x - shelfSprites.padPx,
      frameRect.y - shelfSprites.padPx,
      shelfSprites.logicalW,
      shelfSprites.logicalH
    );

    // 드래그 중 유효 슬롯 하이라이트
    if (insertionPreview && (activeDrag?.isDraggingBook || keyboardGrab !== null)) {
      const hr = insertionPreview.highlightRect;
      ctx.save();
      ctx.fillStyle = 'rgba(255, 250, 238, 0.56)';
      ctx.strokeStyle = 'rgba(182, 145, 63, 0.65)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.roundRect(hr.x, hr.y, hr.w, hr.h, 3);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 4. 책 렌더링 순서 분리 (칸 내부 책 -> 유리문 -> 데스크 책 -> 드래그 중인 책)
    if (shelfState === 'SHAKING_CHAOS' && chaosWorld) {
      const refComp = layout.compartments[0];
      const activeBooks = volume.books;
      const drawChaosMap = (
        poseMap: Map<
          string,
          { readonly x: number; readonly y: number; readonly angle: number; readonly depthZ?: number }
        >
      ) => {
        for (const book of activeBooks) {
          const bp = poseMap.get(book.id);
          if (!bp) continue;
          const dims = computeBookDimensions(book, refComp);
          const creepScale = 1 + (bp.depthZ ?? 0) * 0.045;
          drawBookPose(
            ctx,
            {
              bookId: book.id,
              x: bp.x,
              y: bp.y,
              angle: bp.angle,
              scale: creepScale,
              widthPx: dims.widthPx,
              heightPx: dims.heightPx,
              targetX: bp.x,
              targetY: bp.y,
              targetAngle: bp.angle,
              targetScale: creepScale,
            },
            true,
            false,
            false,
            theme.shadow
          );
        }
      };
      drawChaosMap(chaosWorld.getSeatedPoses());
      drawChaosMap(chaosWorld.getBodyPoses());
    } else {
      const shelvedIds: string[] = [];
      const deskIds: string[] = [];
      const draggedId = activeDrag?.isDraggingBook
        ? activeDrag.bookId
        : (keyboardGrab?.bookId ?? null);

      for (const book of volume.books) {
        if (book.id === draggedId) continue;
        if (book.placement !== null) {
          shelvedIds.push(book.id);
        } else {
          deskIds.push(book.id);
        }
      }

      for (const id of shelvedIds) {
        const pose = poses.get(id);
        if (!pose) continue;
        const isKbdFocus =
          shelfState === 'OPEN_TIDYING' && keyboardFocusedBookId === id && draggedId !== id;
        drawBookPose(
          ctx,
          pose,
          true,
          shelfState === 'OPEN_TIDYING' && (hoveredBookId === id || isKbdFocus),
          false,
          theme.shadow
        );
        if (isKbdFocus) {
          drawBookFocusRing(ctx, pose, false);
        }
      }

      const isDoorOpen = shelfState === 'OPEN_TIDYING' || shelfState === 'BOOK_OPEN_MODAL';
      if (!isDoorOpen) {
        ctx.drawImage(
          shelfSprites.glassDoorClosedCanvas,
          frameRect.x - shelfSprites.padPx,
          frameRect.y - shelfSprites.padPx,
          shelfSprites.logicalW,
          shelfSprites.logicalH
        );
      } else {
        drawOpenGlassDoorEdge(ctx, layout);
      }

      const wiggleAngle =
        latchWiggleTimer > 0 ? Math.sin(latchWiggleTimer * 42) * 0.22 * (latchWiggleTimer / 0.35) : 0;
      const glintStrength =
        latchGlintTimer > 0 ? Math.sin((latchGlintTimer / 0.9) * Math.PI) : 0;
      drawBrassLatch(ctx, layout, isDoorOpen, latchHovered, wiggleAngle, glintStrength);

      // 정리 중 개별 칸 질서 펄스 및 정돈 완료 순수 감각 연출 (Tier 0-3)
      for (const pulse of liveCompartmentPulses) {
        drawCompartmentSparklePulse(ctx, pulse, layout, prefersReducedMotion());
      }
      if (activeCelebration) {
        drawOrderCelebration(ctx, activeCelebration, layout, prefersReducedMotion());
      }

      ctx.restore(); // frameShake 해제 후 데스크 위 책들은 고정 좌표에 그린다.

      for (const id of deskIds) {
        const pose = poses.get(id);
        if (!pose) continue;
        const isKbdFocus =
          shelfState === 'OPEN_TIDYING' && keyboardFocusedBookId === id && draggedId !== id;
        drawBookPose(
          ctx,
          pose,
          false,
          shelfState === 'OPEN_TIDYING' && (hoveredBookId === id || isKbdFocus),
          false,
          theme.shadow
        );
        if (isKbdFocus) {
          drawBookFocusRing(ctx, pose, false);
        }
      }

      if (draggedId) {
        const pose = poses.get(draggedId);
        if (pose) {
          drawBookPose(ctx, pose, false, false, true, theme.shadow);
          if (keyboardGrab?.bookId === draggedId) {
            drawBookFocusRing(ctx, pose, true);
          }
        }
      }

      ctx.restore();
      return;
    }

    // SHAKING_CHAOS 상태의 닫힌 유리문과 걸쇠
    ctx.drawImage(
      shelfSprites.glassDoorClosedCanvas,
      frameRect.x - shelfSprites.padPx,
      frameRect.y - shelfSprites.padPx,
      shelfSprites.logicalW,
      shelfSprites.logicalH
    );
    const chaosGlint =
      latchGlintTimer > 0 ? Math.sin((latchGlintTimer / 0.9) * Math.PI) : 0;
    drawBrassLatch(ctx, layout, false, latchHovered, 0, chaosGlint);
    ctx.restore(); // frameShake 해제 후 데스크 위 미배치 책은 고정 좌표에 그린다.

    for (const book of volume.books) {
      if (book.placement !== null) continue;
      const pose = poses.get(book.id);
      if (!pose) continue;
      drawBookPose(ctx, pose, false, false, false, theme.shadow);
    }

    ctx.restore();
  };

  const stepLoop = (nowMs: number) => {
    rafId = null;
    if (paused) return;

    const dtMs = lastFrameTimeMs > 0 ? Math.max(0, Math.min(50, nowMs - lastFrameTimeMs)) : 16.6;
    const dtSec = dtMs * 0.001;
    lastFrameTimeMs = nowMs;

    const reduced = prefersReducedMotion();
    let keepAnimating = false;

    // 스페이스바 홀드 140ms 교차 흔들기
    if (spaceHeld && (shelfState === 'LOCKED_NEAT' || shelfState === 'SHAKING_CHAOS')) {
      spacePulseTimerMs += dtMs;
      if (spacePulseTimerMs >= 140) {
        spacePulseTimerMs = 0;
        triggerShake(0.72);
      }
      keepAnimating = true;
    }

    // 프레임 직접 잡기 추적 및 복원 스프링
    const isHoldingFrame =
      activeDrag?.mode === 'frame_shake' &&
      (shelfState === 'LOCKED_NEAT' || shelfState === 'SHAKING_CHAOS');
    const prevVx = frameShakeVx;
    const prevVy = frameShakeVy;

    if (isHoldingFrame) {
      const k = 340;
      const damp = 32;
      frameShakeVx += (k * (frameTargetX - frameShakeX) - damp * frameShakeVx) * dtSec;
      frameShakeVy += (k * (frameTargetY - frameShakeY) - damp * frameShakeVy) * dtSec;
      frameShakeX += frameShakeVx * dtSec;
      frameShakeY += frameShakeVy * dtSec;
      keepAnimating = true;
    } else if (
      Math.abs(frameShakeX) > 0.1 ||
      Math.abs(frameShakeY) > 0.1 ||
      Math.abs(frameShakeVx) > 0.5 ||
      Math.abs(frameShakeVy) > 0.5 ||
      Math.abs(frameShakeAngle) > 0.001
    ) {
      const k = 190;
      const damp = 14;
      frameShakeVx += (-k * frameShakeX - damp * frameShakeVx) * dtSec;
      frameShakeVy += (-k * frameShakeY - damp * frameShakeVy) * dtSec;
      frameShakeX += frameShakeVx * dtSec;
      frameShakeY += frameShakeVy * dtSec;
      keepAnimating = true;
    } else {
      frameShakeX = 0;
      frameShakeY = 0;
      frameShakeVx = 0;
      frameShakeVy = 0;
      frameShakeAngle = 0;
    }

    const amp = reduced ? 0.3 : 1;
    const targetAngle =
      Math.max(-0.14, Math.min(0.14, frameShakeVx * 0.00014 + frameShakeX * 0.00045)) * amp;
    frameShakeAngle += (targetAngle - frameShakeAngle) * Math.min(1, dtSec * 18);
    if (!isHoldingFrame && Math.abs(frameShakeAngle) < 0.0008 && Math.abs(frameShakeVx) < 0.5) {
      frameShakeAngle = 0;
    }

    const frameAx = (frameShakeVx - prevVx) / Math.max(0.008, dtSec);
    const frameAy = (frameShakeVy - prevVy) / Math.max(0.008, dtSec);
    const accelMag = Math.hypot(frameAx, frameAy);
    const velMag = Math.hypot(frameShakeVx, frameShakeVy);

    if (
      shelfState === 'LOCKED_NEAT' &&
      isHoldingFrame &&
      (accelMag > 900 || velMag > 260) &&
      volume &&
      layout
    ) {
      activeCelebration = null;
      liveCompartmentPulses = [];
      shakeSessionCounter += 1;
      chaosWorld?.dispose();
      chaosWorld = new ChaosWorld(layout.innerRect, (impactSpeed) =>
        foley.playCollision(impactSpeed)
      );
      chaosWorld.spawnSeatedPoses(buildClosedShelfSpawnList(), shakeSessionCounter);
      shelfState = 'SHAKING_CHAOS';
      foley.playShakeRattle(Math.min(1, accelMag / 4500));
      emitSnapshot();
    }

    if (latchWiggleTimer > 0) {
      latchWiggleTimer = Math.max(0, latchWiggleTimer - dtSec);
      keepAnimating = true;
    }

    if (latchGlintTimer > 0) {
      latchGlintTimer = Math.max(0, latchGlintTimer - dtSec);
      keepAnimating = true;
    }

    if (liveCompartmentPulses.length > 0) {
      const remaining: CompartmentSparklePulse[] = [];
      for (const pulse of liveCompartmentPulses) {
        pulse.elapsedSec += dtSec;
        if (pulse.elapsedSec < pulse.totalDurationSec) {
          remaining.push(pulse);
        }
      }
      liveCompartmentPulses = remaining;
      if (remaining.length > 0) keepAnimating = true;
    }

    if (activeCelebration) {
      activeCelebration.elapsedSec += dtSec;
      if (activeCelebration.elapsedSec >= activeCelebration.totalDurationSec) {
        activeCelebration = null;
      } else {
        keepAnimating = true;
      }
    }

    if (shelfState === 'SHAKING_CHAOS' && chaosWorld) {
      if (isHoldingFrame && accelMag > 2600) {
        foley.playShakeRattle(Math.min(1, accelMag / 6500));
      }
      chaosWorld.applyFrameShakeMotion(
        frameAx,
        frameAy,
        frameShakeVx,
        frameShakeVy,
        frameShakeAngle,
        dtSec
      );
      chaosWorld.step(dtMs);
      if (isHoldingFrame || !chaosWorld.isAllSleeping()) {
        keepAnimating = true;
      }
    } else if (shelfState === 'OPEN_TIDYING' && isSpillingToDesk && chaosWorld) {
      chaosWorld.step(dtMs);
      const bodyPoses = chaosWorld.getBodyPoses();
      let anyScaling = false;
      for (const [bookId, bp] of bodyPoses) {
        const pose = poses.get(bookId);
        if (!pose) continue;
        pose.x = bp.x;
        pose.y = bp.y;
        pose.angle = bp.angle;
        pose.targetX = bp.x;
        pose.targetY = bp.y;
        pose.targetAngle = bp.angle;
        if (pose.scale !== 1) {
          pose.scale = reduced ? 1 : pose.scale + (1 - pose.scale) * Math.min(1, dtSec * 14);
          if (Math.abs(1 - pose.scale) < 0.003) {
            pose.scale = 1;
          } else {
            anyScaling = true;
          }
        }
        pose.targetScale = 1;
      }

      const draggedId = activeDrag?.isDraggingBook
        ? activeDrag.bookId
        : (keyboardGrab?.bookId ?? null);
      const freeKinematicPoses = new Map<string, KinematicBookPose>();
      for (const [bookId, pose] of poses) {
        if (!chaosWorld.hasBody(bookId)) {
          freeKinematicPoses.set(bookId, pose);
        }
      }
      if (freeKinematicPoses.size > 0) {
        const moving = stepKinematics(freeKinematicPoses, dtSec, reduced, draggedId);
        if (moving) keepAnimating = true;
      }

      if (anyScaling) {
        keepAnimating = true;
      }

      if ((chaosWorld.isSpillSettled() || chaosWorld.getRemainingCount() === 0) && !anyScaling) {
        isSpillingToDesk = false;
        chaosWorld.dispose();
        chaosWorld = null;
      } else if (!chaosWorld.isSpillSettled()) {
        keepAnimating = true;
      }
    } else if (shelfState === 'OPEN_TIDYING' || shelfState === 'LOCKED_NEAT') {
      const activeLiftedId = activeDrag?.isDraggingBook
        ? activeDrag.bookId
        : (keyboardGrab?.bookId ?? null);
      const moving = stepKinematics(
        poses,
        dtSec,
        reduced,
        activeLiftedId
      );
      if (moving) keepAnimating = true;
    }

    drawFrame();

    if (keepAnimating) {
      rafId = window.requestAnimationFrame(stepLoop);
    }
  };

  const requestRedraw = () => {
    if (paused || rafId !== null) return;
    lastFrameTimeMs = performance.now();
    rafId = window.requestAnimationFrame(stepLoop);
  };

  const buildClosedShelfSpawnList = () => {
    if (!volume || !layout) return [];
    const refComp = layout.compartments[0];
    const uprightRectById = new Map<string, Rect>();

    for (const comp of layout.compartments) {
      const list = volume.books.filter((b) => b.placement?.compartmentIndex === comp.index);
      if (list.length === 0) continue;
      const rects = computeBookSlotRects(list, comp);
      for (const [id, r] of rects) {
        uprightRectById.set(id, r);
      }
    }

    return volume.books
      .filter((book) => book.placement !== null)
      .map((book) => {
        const pose = poses.get(book.id);
        const dims = computeBookDimensions(book, refComp);
        const compIdx = book.placement?.compartmentIndex;
        const compRect = compIdx !== undefined ? layout!.compartments[compIdx] : undefined;
        const uprightRect = uprightRectById.get(book.id);

        return {
          bookId: book.id,
          centerX:
            uprightRect
              ? uprightRect.x + uprightRect.w * 0.5
              : (pose?.x ?? layout!.innerRect.x + layout!.innerRect.w * 0.5),
          centerY:
            uprightRect
              ? uprightRect.y + uprightRect.h * 0.5
              : (pose?.y ?? layout!.innerRect.y + layout!.innerRect.h * 0.5),
          widthPx: uprightRect?.w ?? pose?.widthPx ?? dims.widthPx,
          heightPx: uprightRect?.h ?? pose?.heightPx ?? dims.heightPx,
          angleRad: pose?.angle ?? getBookOrganicLeanRad(book.seed),
          ...(compIdx !== undefined && compRect
            ? { compartmentIndex: compIdx, compartmentRect: compRect }
            : {}),
          ...(book.placement?.fallenDir !== undefined
            ? { fallenDir: book.placement.fallenDir }
            : {}),
        };
      });
  };

  const enterChaosAndShake = (vx: number, vy: number) => {
    if (!volume || !layout) return;
    if (shelfState !== 'LOCKED_NEAT' && shelfState !== 'SHAKING_CHAOS') return;
    markUserInteracted();
    activeCelebration = null;
    liveCompartmentPulses = [];

    if (shelfState === 'LOCKED_NEAT') {
      shakeSessionCounter += 1;
      chaosWorld?.dispose();
      chaosWorld = new ChaosWorld(layout.innerRect, (impactSpeed) =>
        foley.playCollision(impactSpeed)
      );
      chaosWorld.spawnSeatedPoses(buildClosedShelfSpawnList(), shakeSessionCounter);
      shelfState = 'SHAKING_CHAOS';
      emitSnapshot();
    }

    foley.playShakeRattle(Math.min(1, Math.hypot(vx, vy) / 14));
    chaosWorld?.applyButtonShakeBurst(vx, vy);

    const amp = prefersReducedMotion() ? 0.3 : 1;
    frameShakeVx += Math.max(-180, Math.min(180, vx * 16)) * amp;
    frameShakeVy += Math.max(-120, Math.min(120, vy * 12)) * amp;
    requestRedraw();
  };

  const triggerShake = (intensity = 0.8) => {
    markUserInteracted();
    shakeDirSign = -shakeDirSign;
    const clamped = Math.max(0.3, Math.min(1.0, intensity));
    enterChaosAndShake(shakeDirSign * 11 * clamped, -6 * clamped);
  };

  const toggleDoor = () => {
    if (!volume || !layout) return;
    markUserInteracted();
    foley.unlock();

    if (shelfState === 'LOCKED_NEAT') {
      // 닫힌 상태에서 열 때는 데스크에 남아있던 책들의 좌표를 보존한 채 문만 연다.
      activeCelebration = null;
      shelfState = 'OPEN_TIDYING';
      foley.playDoorLatch(true);
      if (poses.size === 0) {
        poses = buildNeatPoses(volume.books, layout);
      } else {
        syncTargetsFromPlacements(volume.books, poses, layout, null, null);
      }
      refreshDrawOrder();
      emitSnapshot();
      announce('유리문을 열었습니다. 방향키로 책을 고르고 Space로 집을 수 있습니다.');
      requestRedraw();
      return;
    }

    if (shelfState === 'SHAKING_CHAOS') {
      activeCelebration = null;
      foley.playDoorLatch(true);
      frameTargetX = 0;
      frameTargetY = 0;
      const alreadyUnplacedPoses = new Map<string, KinematicBookPose>();
      for (const book of volume.books) {
        if (book.placement !== null) continue;
        const existingPose = poses.get(book.id);
        if (existingPose) {
          alreadyUnplacedPoses.set(book.id, { ...existingPose });
        }
      }
      const tippedDirs = chaosWorld?.getTippedDirections() ?? new Map<string, -1 | 1>();

      // 이탈한 책은 먼저 배치를 비우고, 칸에 남은 책 중 쓰러진 책은 fallenDir를 기록한다.
      for (const book of volume.books) {
        if (chaosWorld?.hasBody(book.id)) {
          book.placement = null;
          continue;
        }
        const tipDir = tippedDirs.get(book.id);
        if (tipDir && book.placement) {
          book.placement = { ...book.placement, fallenDir: tipDir };
        }
      }

      // 살짝만 흔들어 실제 이탈한 책이 0권이면 칸 내부 상태(쓰러짐 포함)와 기존 데스크 책을 유지한 채 문을 연다.
      if (!chaosWorld || chaosWorld.getDislodgedCount() === 0) {
        chaosWorld?.dispose();
        chaosWorld = null;
        isSpillingToDesk = false;
        shelfState = 'OPEN_TIDYING';
        const nextPoses = buildNeatPoses(volume.books, layout);
        for (const [id, preserved] of alreadyUnplacedPoses) {
          nextPoses.set(id, preserved);
        }
        poses = nextPoses;
        refreshDrawOrder();
        if (tippedDirs.size > 0) {
          callbacks.onShelfCommit(cloneBooksForCommit());
        }
        emitSnapshot();
        requestRedraw();
        return;
      }

      // 흔들려 풀린 책만 데스크 여백으로 쏟아지고, 칸에 남은 책과 기존 데스크 책은 제자리에 머문다.
      const refComp = layout.compartments[0];
      const nextPoses = buildNeatPoses(volume.books, layout);
      for (const [id, preserved] of alreadyUnplacedPoses) {
        nextPoses.set(id, preserved);
      }
      const preSpillPoses = chaosWorld.getBodyPoses();
      for (const book of volume.books) {
        if (!chaosWorld.hasBody(book.id)) continue;
        const dims = computeBookDimensions(book, refComp);
        const bp = preSpillPoses.get(book.id);
        const x = bp?.x ?? layout.innerRect.x + layout.innerRect.w * 0.5;
        const y = bp?.y ?? layout.innerRect.y + layout.innerRect.h * 0.5;
        const angle = bp?.angle ?? getBookOrganicLeanRad(book.seed);
        nextPoses.set(book.id, {
          bookId: book.id,
          x,
          y,
          angle,
          scale: 1,
          widthPx: dims.widthPx,
          heightPx: dims.heightPx,
          targetX: x,
          targetY: y,
          targetAngle: angle,
          targetScale: 1,
        });
      }
      poses = nextPoses;

      chaosWorld.openDoorAndSpill(
        layout.viewportW,
        layout.viewportH,
        layout.frameRect,
        layout.isDesktop
      );

      if (prefersReducedMotion()) {
        chaosWorld.fastForwardSpill(120);
        const settledPoses = chaosWorld.getBodyPoses();
        for (const [bookId, bp] of settledPoses) {
          const pose = poses.get(bookId);
          if (!pose) continue;
          pose.x = bp.x;
          pose.y = bp.y;
          pose.angle = bp.angle;
          pose.targetX = bp.x;
          pose.targetY = bp.y;
          pose.targetAngle = bp.angle;
        }
        chaosWorld.dispose();
        chaosWorld = null;
        isSpillingToDesk = false;
      } else {
        isSpillingToDesk = true;
      }

      refreshDrawOrder();
      shelfState = 'OPEN_TIDYING';
      callbacks.onShelfCommit(cloneBooksForCommit());
      emitSnapshot();
      announce('유리문을 열었습니다. 책이 책상으로 쏟아졌습니다. 방향키로 책을 고르고 Space로 집을 수 있습니다.');
      requestRedraw();
      return;
    }

    if (shelfState === 'OPEN_TIDYING') {
      clearKeyboardFocus(true);
      const hasUnplaced = volume.books.some((b) => b.placement === null);

      isSpillingToDesk = false;
      liveCompartmentPulses = [];
      chaosWorld?.dispose();
      chaosWorld = null;
      shelfState = 'LOCKED_NEAT';
      activeDrag = null;
      insertionPreview = null;
      hoveredBookId = null;
      syncTargetsFromPlacements(volume.books, poses, layout, null, null);
      foley.playDoorLatch(false);

      let detectedOrders: ReturnType<typeof detectShelfOrders> = [];
      if (!hasUnplaced) {
        detectedOrders = detectShelfOrders(
          volume.books,
          layout.renderCols,
          layout.renderRows
        );
        const tier = getOrderRewardTier(detectedOrders);
        activeCelebration = createOrderCelebration(
          detectedOrders,
          prefersReducedMotion(),
          layout.renderCols
        );
        foley.playOrderReward(tier);
      } else {
        activeCelebration = null;
      }

      callbacks.onShelfCommit(cloneBooksForCommit());
      emitSnapshot();
      announce('유리문을 닫았습니다.');
      if (!hasUnplaced) {
        callbacks.onTidyComplete(detectedOrders);
      }
      requestRedraw();
    }
  };

  const refreshDrawOrder = (frontBookId?: string) => {
    if (!volume) return;
    const shelved: string[] = [];
    const desk: string[] = [];
    for (const book of volume.books) {
      if (book.id === frontBookId) continue;
      if (book.placement !== null) shelved.push(book.id);
      else desk.push(book.id);
    }
    drawOrderIds = frontBookId ? [...shelved, ...desk, frontBookId] : [...shelved, ...desk];
  };

  const dropBookToDesk = (
    book: BookModel,
    pose: KinematicBookPose,
    releaseVxPxPerSec: number,
    releaseVyPxPerSec: number
  ) => {
    if (!volume || !layout) return;
    const deskBounds = computeDeskSafeBounds(layout.viewportW, layout.viewportH);
    const startX = Math.max(
      deskBounds.x + pose.widthPx * 0.5,
      Math.min(deskBounds.x + deskBounds.w - pose.widthPx * 0.5, pose.x)
    );
    const startY = Math.max(
      deskBounds.y + pose.heightPx * 0.5,
      Math.min(deskBounds.y + deskBounds.h - pose.heightPx * 0.5, pose.y)
    );

    pose.x = startX;
    pose.y = startY;
    pose.targetX = startX;
    pose.targetY = startY;
    pose.targetScale = 1;

    if (!chaosWorld) {
      const restingPoses = volume.books
        .filter((b) => b.placement === null && b.id !== book.id)
        .flatMap((b) => {
          const rp = poses.get(b.id);
          if (!rp) return [];
          return [
            {
              bookId: b.id,
              centerX: rp.x,
              centerY: rp.y,
              widthPx: rp.widthPx,
              heightPx: rp.heightPx,
              angleRad: rp.angle,
            },
          ];
        });
      chaosWorld = new ChaosWorld(deskBounds, (impactSpeed) =>
        foley.playCollision(impactSpeed)
      );
      chaosWorld.enterDeskDropMode(layout.viewportW, layout.viewportH, restingPoses);
    }

    const vx = (releaseVxPxPerSec / 120) * 0.55;
    const vy = (releaseVyPxPerSec / 120) * 0.45;
    chaosWorld.addDroppedBody(
      {
        bookId: book.id,
        centerX: startX,
        centerY: startY,
        widthPx: pose.widthPx,
        heightPx: pose.heightPx,
        angleRad: pose.angle,
      },
      vx,
      vy
    );

    if (prefersReducedMotion()) {
      chaosWorld.fastForwardSpill(120);
      const settledPoses = chaosWorld.getBodyPoses();
      for (const [bookId, bp] of settledPoses) {
        const settledPose = poses.get(bookId);
        if (!settledPose) continue;
        settledPose.x = bp.x;
        settledPose.y = bp.y;
        settledPose.angle = bp.angle;
        settledPose.targetX = bp.x;
        settledPose.targetY = bp.y;
        settledPose.targetAngle = bp.angle;
        settledPose.scale = 1;
        settledPose.targetScale = 1;
      }
      chaosWorld.dispose();
      chaosWorld = null;
      isSpillingToDesk = false;
    } else {
      isSpillingToDesk = true;
    }
  };

  const shakeDeskUnplacedBooks = (dirSign: number, intensity: number) => {
    if (!volume || !layout || shelfState !== 'OPEN_TIDYING' || activeDrag !== null) return;
    const restingPoses = volume.books
      .filter((b) => b.placement === null)
      .flatMap((b) => {
        const rp = poses.get(b.id);
        if (!rp) return [];
        return [
          {
            bookId: b.id,
            centerX: rp.x,
            centerY: rp.y,
            widthPx: rp.widthPx,
            heightPx: rp.heightPx,
            angleRad: rp.angle,
          },
        ];
      });
    if (restingPoses.length === 0) return;

    const clamped = Math.max(0.3, Math.min(1.0, intensity));
    if (!chaosWorld) {
      const deskBounds = computeDeskSafeBounds(layout.viewportW, layout.viewportH);
      chaosWorld = new ChaosWorld(deskBounds, (impactSpeed) =>
        foley.playCollision(impactSpeed)
      );
      chaosWorld.enterDeskDropMode(layout.viewportW, layout.viewportH, restingPoses);
    }

    const amp = prefersReducedMotion() ? 0.35 : 1;
    chaosWorld.applyDeskShakeBurst(dirSign * 9 * clamped * amp, -5.5 * clamped * amp);
    foley.playShakeRattle(clamped);
    isSpillingToDesk = true;
    requestRedraw();
  };

  const finalizePlacedBook = (
    book: BookModel,
    pose: KinematicBookPose,
    targetCompIdx: number,
    insertIndex: number,
    slotNormX: ReadonlyMap<string, number>,
    wasAllShelvedBefore: boolean
  ) => {
    if (!volume || !layout) return;
    const beforeLiveKinds = new Set(detectLiveCompartmentOrders(volume.books, targetCompIdx));
    commitBookPlacement(volume.books, book.id, targetCompIdx, insertIndex, slotNormX);
    pose.targetScale = 1;
    insertionPreview = null;
    syncTargetsFromPlacements(volume.books, poses, layout, null, null);
    foley.playBookSnap(book.thicknessTier);

    if (!prefersReducedMotion()) {
      pose.y += 4;
      pose.scale = 1.04;
      const placedOrder = book.placement?.orderInCompartment;
      if (placedOrder !== undefined) {
        for (const neighbor of volume.books) {
          if (
            neighbor.id === book.id ||
            neighbor.placement?.compartmentIndex !== targetCompIdx
          ) {
            continue;
          }
          const nPose = poses.get(neighbor.id);
          if (!nPose) continue;
          const nOrder = neighbor.placement.orderInCompartment;
          if (nOrder === placedOrder - 1) {
            nPose.x -= 2.5;
            nPose.angle -= 0.03;
          } else if (nOrder === placedOrder + 1) {
            nPose.x += 2.5;
            nPose.angle += 0.03;
          }
        }
      }
    }

    const afterLiveKinds = detectLiveCompartmentOrders(volume.books, targetCompIdx);
    if (afterLiveKinds.some((kind) => !beforeLiveKinds.has(kind))) {
      liveCompartmentPulses = [
        ...liveCompartmentPulses.filter((p) => p.compartmentIndex !== targetCompIdx),
        createCompartmentSparklePulse(targetCompIdx, prefersReducedMotion()),
      ];
      foley.playCompartmentOrderChime();
    }

    if (!wasAllShelvedBefore && volume.books.every((b) => b.placement !== null)) {
      latchWiggleTimer = 0.35;
      latchGlintTimer = 0.9;
    }
  };

  const applyKeyboardGrabPreview = () => {
    if (!volume || !layout || !keyboardGrab) return;
    const grabbedBook = volume.books.find((b) => b.id === keyboardGrab!.bookId);
    const pose = poses.get(keyboardGrab.bookId);
    if (!grabbedBook || !pose) return;

    if (keyboardGrab.target) {
      insertionPreview = buildKeyboardInsertionPreview(
        grabbedBook,
        keyboardGrab.target,
        volume.books,
        layout
      );
      if (insertionPreview) {
        const hr = insertionPreview.highlightRect;
        pose.targetX = hr.x + hr.w * 0.5;
        pose.targetY = hr.y + hr.h * 0.5 - 10;
        pose.targetAngle = 0;
        pose.targetScale = 1.06;
      }
    } else {
      insertionPreview = null;
      pose.targetX = keyboardGrab.originX;
      pose.targetY = keyboardGrab.originY - 12;
      pose.targetAngle = 0;
      pose.targetScale = 1.06;
    }

    syncTargetsFromPlacements(volume.books, poses, layout, keyboardGrab.bookId, insertionPreview);
    refreshDrawOrder(keyboardGrab.bookId);
  };

  const handlePointerDown = (e: PointerEvent) => {
    if (!canvas || !layout || !volume) return;
    clearKeyboardFocus(true);
    markUserInteracted();
    foley.unlock();
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;

    // 1. 황동 걸쇠 클릭 우선 처리 (손 커서 유지)
    if (pointInRect(px, py, layout.latchHitRect)) {
      canvas.style.cursor = 'grabbing';
      toggleDoor();
      window.setTimeout(() => {
        if (canvas && !activeDrag && latchHovered) {
          canvas.style.cursor = 'grab';
        }
      }, 120);
      return;
    }

    // 2. 잠김/혼돈 상태에서는 책장 프레임 직접 잡기·흔들기 시작
    if (shelfState === 'LOCKED_NEAT' || shelfState === 'SHAKING_CHAOS') {
      if (pointInRect(px, py, layout.frameRect)) {
        canvas.setPointerCapture(e.pointerId);
        canvas.style.cursor = 'grabbing';
        frameTargetX = frameShakeX;
        frameTargetY = frameShakeY;
        activeDrag = {
          pointerId: e.pointerId,
          pointerType: e.pointerType,
          downX: px - frameShakeX,
          downY: py - frameShakeY,
          downTimeMs: performance.now(),
          mode: 'frame_shake',
          bookId: null,
          grabOffsetX: 0,
          grabOffsetY: 0,
          isDraggingBook: false,
          lastMoveX: px,
          lastMoveY: py,
          lastMoveTimeMs: performance.now(),
          velX: 0,
          velY: 0,
        };
        requestRedraw();
      }
      return;
    }

    // 3. OPEN_TIDYING: 책 선택 (모바일 28px 근접 자석 포함)
    if (shelfState === 'OPEN_TIDYING') {
      refreshDrawOrder();
      const hitBookId = pickBookAtPoint(px, py, e.pointerType, poses, drawOrderIds);
      if (!hitBookId) return;
      const pose = poses.get(hitBookId);
      if (!pose) return;

      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = 'grabbing';
      activeDrag = {
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        downX: px,
        downY: py,
        downTimeMs: performance.now(),
        mode: 'book_candidate',
        bookId: hitBookId,
        grabOffsetX: pose.x - px,
        grabOffsetY: pose.y - py,
        isDraggingBook: false,
        lastMoveX: px,
        lastMoveY: py,
        lastMoveTimeMs: performance.now(),
        velX: 0,
        velY: 0,
      };
    }
  };

  const handlePointerMove = (e: PointerEvent) => {
    if (!canvas || !layout || !volume) return;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;

    if (!activeDrag || activeDrag.pointerId !== e.pointerId) {
      const nextLatch = pointInRect(px, py, layout.latchHitRect);
      let nextBook: string | null = null;
      if (!nextLatch && shelfState === 'OPEN_TIDYING') {
        refreshDrawOrder();
        nextBook = pickBookAtPoint(px, py, e.pointerType, poses, drawOrderIds);
      }
      const onClosedFrame =
        (shelfState === 'LOCKED_NEAT' || shelfState === 'SHAKING_CHAOS') &&
        pointInRect(px, py, layout.frameRect);
      const nextCursor = nextLatch || nextBook || onClosedFrame ? 'grab' : 'default';
      if (
        nextLatch !== latchHovered ||
        nextBook !== hoveredBookId ||
        canvas.style.cursor !== nextCursor
      ) {
        latchHovered = nextLatch;
        hoveredBookId = nextBook;
        canvas.style.cursor = nextCursor;
        requestRedraw();
      }
      return;
    }

    const drag = activeDrag;
    const nowMs = performance.now();
    if (drag.mode === 'frame_shake') {
      const motionScale = prefersReducedMotion() ? 0.35 : 1;
      const maxX = (layout.isDesktop ? 130 : 54) * motionScale;
      const maxY = (layout.isDesktop ? 82 : 48) * motionScale;
      frameTargetX = softClamp(px - drag.downX, maxX);
      frameTargetY = softClamp(py - drag.downY, maxY);
      drag.lastMoveX = px;
      drag.lastMoveY = py;
      drag.lastMoveTimeMs = nowMs;
      requestRedraw();
      return;
    }

    if (drag.mode === 'book_candidate' && drag.bookId) {
      const targetBookId = drag.bookId;
      const dist = Math.hypot(px - drag.downX, py - drag.downY);
      if (!drag.isDraggingBook && dist >= getDragStartThresholdPx(drag.pointerType)) {
        drag.isDraggingBook = true;
        lastPreviewSlotKey = null;
        foley.playBookPickup();
        chaosWorld?.removeBody(targetBookId);
        const grabbedBook = volume.books.find((b) => b.id === targetBookId);
        if (grabbedBook?.placement) {
          const compIdx = grabbedBook.placement.compartmentIndex;
          const compBooks = volume.books.filter(
            (b) => b.placement?.compartmentIndex === compIdx
          );
          if (compBooks.some((b) => typeof b.placement?.normX !== 'number')) {
            const resolved = computeBookSlotNormX(compBooks);
            for (const b of compBooks) {
              const nx = resolved.get(b.id);
              if (b.placement && nx !== undefined && typeof b.placement.normX !== 'number') {
                b.placement.normX = nx;
              }
            }
          }
        }
        canvas.style.cursor = 'grabbing';
        refreshDrawOrder(targetBookId);
      }

      if (drag.isDraggingBook) {
        const pose = poses.get(targetBookId);
        const draggedBook = volume.books.find((b) => b.id === targetBookId);
        if (!pose || !draggedBook) return;

        const dtSec = Math.max(0.008, (nowMs - drag.lastMoveTimeMs) * 0.001);
        const instVx = (px - drag.lastMoveX) / dtSec;
        const instVy = (py - drag.lastMoveY) / dtSec;
        drag.velX = instVx * 0.45 + drag.velX * 0.55;
        drag.velY = instVy * 0.45 + drag.velY * 0.55;
        drag.lastMoveX = px;
        drag.lastMoveY = py;
        drag.lastMoveTimeMs = nowMs;

        const center = getEffectiveDragCenter(
          px,
          py,
          drag.grabOffsetX,
          drag.grabOffsetY,
          drag.pointerType
        );
        pose.targetX = center.x;
        pose.targetY = center.y;
        pose.targetAngle = prefersReducedMotion()
          ? 0
          : Math.max(-0.11, Math.min(0.11, drag.velX * 0.00018));
        pose.targetScale = 1.05;

        insertionPreview = computeInsertionPreview(
          draggedBook,
          center.x,
          center.y,
          volume.books,
          layout
        );
        const nextPreviewKey = insertionPreview
          ? `${insertionPreview.compartmentIndex}:${insertionPreview.insertIndex}`
          : null;
        if (nextPreviewKey !== null && nextPreviewKey !== lastPreviewSlotKey) {
          foley.playSlotTick();
        }
        lastPreviewSlotKey = nextPreviewKey;
        syncTargetsFromPlacements(
          volume.books,
          poses,
          layout,
          targetBookId,
          insertionPreview
        );
        requestRedraw();
      }
    }
  };

  const handlePointerUpOrCancel = (e: PointerEvent) => {
    if (!canvas || !layout || !volume || !activeDrag || activeDrag.pointerId !== e.pointerId) {
      return;
    }
    if (canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }

    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const drag = activeDrag;
    activeDrag = null;

    if (drag.mode === 'frame_shake') {
      frameTargetX = 0;
      frameTargetY = 0;
      const tapDist = Math.hypot(px - drag.downX, py - drag.downY);
      if (e.type === 'pointerup' && shelfState === 'LOCKED_NEAT' && tapDist < 10) {
        shakeDirSign = -shakeDirSign;
        frameShakeVx += shakeDirSign * (prefersReducedMotion() ? 24 : 78);
        foley.playShakeRattle(0.42);
        latchWiggleTimer = 0.45;
        latchGlintTimer = 1.0;
      }
      const onGrabZone =
        pointInRect(px, py, layout.frameRect) || pointInRect(px, py, layout.latchHitRect);
      canvas.style.cursor = onGrabZone ? 'grab' : 'default';
      requestRedraw();
      return;
    }

    if (drag.mode === 'book_candidate' && drag.bookId) {
      lastPreviewSlotKey = null;
      if (!drag.isDraggingBook) {
        const duration = performance.now() - drag.downTimeMs;
        canvas.style.cursor = hoveredBookId === drag.bookId ? 'grab' : 'default';
        if (
          e.type === 'pointerup' &&
          isShortTap(drag.downX, drag.downY, px, py, duration, drag.pointerType)
        ) {
          const tappedBookId = drag.bookId;
          foley.playPageFlip();
          // Android Chrome의 pointerup·합성 click 완료 후 showModal()을 실행해 closedby="any" 즉시 닫힘 경합을 막는다.
          clearPendingBookTap();
          pendingBookTapTimeoutId = window.setTimeout(() => {
            pendingBookTapTimeoutId = null;
            callbacks.onBookTap(tappedBookId);
          }, 0);
        }
        return;
      }

      const wasAllShelvedBefore = volume.books.every((b) => b.placement !== null);
      const pose = poses.get(drag.bookId);
      const book = volume.books.find((b) => b.id === drag.bookId);
      if (pose && book) {
        if (insertionPreview) {
          finalizePlacedBook(
            book,
            pose,
            insertionPreview.compartmentIndex,
            insertionPreview.insertIndex,
            insertionPreview.slotNormX,
            wasAllShelvedBefore
          );
        } else {
          // 칸 밖이나 꽉 찬 칸 위에서 놓으면 현재 위치에서 중력을 받아 데스크로 떨어진다.
          commitBookPlacement(volume.books, drag.bookId, null);
          insertionPreview = null;
          syncTargetsFromPlacements(volume.books, poses, layout, drag.bookId, null);
          const isFreshThrow = performance.now() - drag.lastMoveTimeMs <= 90;
          dropBookToDesk(
            book,
            pose,
            isFreshThrow ? drag.velX : 0,
            isFreshThrow ? drag.velY : 0
          );
        }
      } else {
        insertionPreview = null;
      }

      refreshDrawOrder();
      const stillOnBook = pickBookAtPoint(px, py, e.pointerType, poses, drawOrderIds);
      hoveredBookId = stillOnBook;
      canvas.style.cursor =
        stillOnBook || pointInRect(px, py, layout.latchHitRect) ? 'grab' : 'default';
      if (!wasAllShelvedBefore && volume.books.every((b) => b.placement !== null)) {
        latchWiggleTimer = 0.35;
        latchGlintTimer = 0.9;
      }
      callbacks.onShelfCommit(cloneBooksForCommit());
      emitSnapshot();
      requestRedraw();
    }
  };

  const handlePointerLeave = () => {
    if (!activeDrag && (latchHovered || hoveredBookId !== null)) {
      latchHovered = false;
      hoveredBookId = null;
      if (canvas) canvas.style.cursor = 'default';
      requestRedraw();
    }
  };

  const mapKeyCodeToDirection = (code: string): KeyboardDirection | null => {
    switch (code) {
      case 'ArrowLeft':
        return 'left';
      case 'ArrowRight':
        return 'right';
      case 'ArrowUp':
        return 'up';
      case 'ArrowDown':
        return 'down';
      case 'Home':
        return 'home';
      case 'End':
        return 'end';
      default:
        return null;
    }
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    const targetEl = e.target as HTMLElement | null;
    const tag = targetEl?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON' || tag === 'SELECT' || tag === 'A') {
      return;
    }
    if (targetEl?.closest('dialog') || document.querySelector('dialog[open]')) return;

    if (e.code === 'Enter') {
      e.preventDefault();
      markUserInteracted();
      foley.unlock();
      toggleDoor();
      return;
    }

    if (shelfState === 'OPEN_TIDYING' && volume && layout && activeDrag === null) {
      const dir = mapKeyCodeToDirection(e.code);
      if (dir) {
        e.preventDefault();
        markUserInteracted();
        foley.unlock();

        if (keyboardGrab) {
          const grabbedBook = volume.books.find((b) => b.id === keyboardGrab!.bookId);
          if (!grabbedBook) return;
          const nextTarget = stepGrabTarget(
            keyboardGrab.target,
            dir,
            grabbedBook,
            volume.books,
            layout
          );
          if (nextTarget) {
            keyboardGrab.target = nextTarget;
            applyKeyboardGrabPreview();
            foley.playSlotTick();
            announce(describeGrabTargetForAria(nextTarget, layout));
          } else {
            announce('꽂을 수 있는 빈 칸이 없습니다.');
          }
          requestRedraw();
          return;
        }

        const nextBookId = keyboardFocusedBookId
          ? stepBrowseFocus(keyboardFocusedBookId, dir, volume.books, layout, poses)
          : pickInitialFocusBookId(volume.books, layout, poses);
        if (nextBookId) {
          keyboardFocusedBookId = nextBookId;
          const targetBook = volume.books.find((b) => b.id === nextBookId);
          if (targetBook) {
            announce(describeBookForAria(targetBook, layout));
          }
          requestRedraw();
        }
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        markUserInteracted();
        foley.unlock();

        if (keyboardGrab) {
          const grabbedBook = volume.books.find((b) => b.id === keyboardGrab!.bookId);
          const pose = poses.get(keyboardGrab.bookId);
          if (!grabbedBook || !pose) return;
          if (insertionPreview) {
            const wasAllShelvedBefore = volume.books.every((b) => b.placement !== null);
            const targetDesc = keyboardGrab.target
              ? describeGrabTargetForAria(keyboardGrab.target, layout)
              : '책장';
            const placedCompIdx = insertionPreview.compartmentIndex;
            const placedInsertIdx = insertionPreview.insertIndex;
            const placedNormX = insertionPreview.slotNormX;
            keyboardGrab = null;
            finalizePlacedBook(
              grabbedBook,
              pose,
              placedCompIdx,
              placedInsertIdx,
              placedNormX,
              wasAllShelvedBefore
            );
            refreshDrawOrder();
            keyboardFocusedBookId = grabbedBook.id;
            callbacks.onShelfCommit(cloneBooksForCommit());
            emitSnapshot();
            announce(`${targetDesc}에 책을 꽂았습니다.`);
            requestRedraw();
          } else {
            announce('꽂을 빈 자리가 없습니다. Backspace로 책상에 두거나 Esc로 취소하세요.');
          }
          return;
        }

        const focusId =
          keyboardFocusedBookId ?? pickInitialFocusBookId(volume.books, layout, poses);
        if (!focusId) return;
        const book = volume.books.find((b) => b.id === focusId);
        const pose = poses.get(focusId);
        if (!book || !pose) return;

        keyboardFocusedBookId = focusId;
        chaosWorld?.removeBody(focusId);
        if (book.placement) {
          const compIdx = book.placement.compartmentIndex;
          const compBooks = volume.books.filter(
            (b) => b.placement?.compartmentIndex === compIdx
          );
          if (compBooks.some((b) => typeof b.placement?.normX !== 'number')) {
            const resolved = computeBookSlotNormX(compBooks);
            for (const b of compBooks) {
              const nx = resolved.get(b.id);
              if (b.placement && nx !== undefined && typeof b.placement.normX !== 'number') {
                b.placement.normX = nx;
              }
            }
          }
        }

        const originPlacement = book.placement ? { ...book.placement } : null;
        const initialTarget = findInitialGrabTarget(book, volume.books, layout);
        keyboardGrab = {
          bookId: focusId,
          originPlacement,
          originX: pose.x,
          originY: pose.y,
          originAngle: pose.angle,
          target: initialTarget,
        };
        foley.playBookPickup();
        applyKeyboardGrabPreview();

        const bookLabel = describeBookForAria(book, layout);
        if (initialTarget) {
          announce(
            `${bookLabel}을 집었습니다. 목표 ${describeGrabTargetForAria(initialTarget, layout)}`
          );
        } else {
          announce(`${bookLabel}을 집었습니다. 빈 칸이 없어 Backspace로 책상에 둘 수 있습니다.`);
        }
        requestRedraw();
        return;
      }

      if (e.code === 'KeyM' && !e.ctrlKey && !e.metaKey && !e.altKey && !keyboardGrab) {
        if (!keyboardFocusedBookId) return;
        e.preventDefault();
        markUserInteracted();
        foley.unlock();
        foley.playPageFlip();
        canvas?.focus({ preventScroll: true });
        callbacks.onBookTap(keyboardFocusedBookId);
        return;
      }

      if ((e.code === 'Backspace' || e.code === 'Delete') && keyboardGrab) {
        e.preventDefault();
        markUserInteracted();
        foley.unlock();
        const grabbedBook = volume.books.find((b) => b.id === keyboardGrab!.bookId);
        const pose = poses.get(keyboardGrab.bookId);
        keyboardGrab = null;
        insertionPreview = null;
        if (grabbedBook && pose) {
          commitBookPlacement(volume.books, grabbedBook.id, null);
          syncTargetsFromPlacements(volume.books, poses, layout, grabbedBook.id, null);
          dropBookToDesk(grabbedBook, pose, 0, 0);
          refreshDrawOrder();
          keyboardFocusedBookId = grabbedBook.id;
          callbacks.onShelfCommit(cloneBooksForCommit());
          emitSnapshot();
          announce('책을 책상에 내려놓았습니다.');
          requestRedraw();
        }
        return;
      }

      if (e.code === 'Escape') {
        if (keyboardGrab) {
          e.preventDefault();
          const keepId = keyboardGrab.bookId;
          clearKeyboardFocus(true);
          keyboardFocusedBookId = keepId;
          announce('책 이동을 취소했습니다.');
          requestRedraw();
        } else if (keyboardFocusedBookId) {
          e.preventDefault();
          keyboardFocusedBookId = null;
          announce('책 선택을 해제했습니다.');
          requestRedraw();
        }
        return;
      }
    }

    if (e.code !== 'Space') return;
    if (shelfState !== 'LOCKED_NEAT' && shelfState !== 'SHAKING_CHAOS') return;

    e.preventDefault();
    markUserInteracted();
    foley.unlock();
    if (!spaceHeld) {
      spaceHeld = true;
      spacePulseTimerMs = 0;
      triggerShake(0.75);
    }
  };

  const handleCanvasFocus = () => {
    if (!canvas || !volume || !layout) return;
    if (shelfState !== 'OPEN_TIDYING') return;
    if (!canvas.matches(':focus-visible')) return;
    if (keyboardFocusedBookId || keyboardGrab) return;

    const initialId = pickInitialFocusBookId(volume.books, layout, poses);
    if (!initialId) return;
    keyboardFocusedBookId = initialId;
    const book = volume.books.find((b) => b.id === initialId);
    if (book) {
      announce(
        `${describeBookForAria(book, layout)}. 방향키로 이동, Space로 집기, M으로 메모를 열 수 있습니다.`
      );
    }
    requestRedraw();
  };

  const handleCanvasBlur = () => {
    if (document.querySelector('dialog[open]') || pendingBookTapTimeoutId !== null) {
      return;
    }
    if (keyboardFocusedBookId || keyboardGrab) {
      clearKeyboardFocus(true);
      requestRedraw();
    }
  };

  const handleKeyUp = (e: KeyboardEvent) => {
    if (e.code === 'Space') {
      spaceHeld = false;
      spacePulseTimerMs = 0;
    }
  };

  const handleDeviceMotion = (e: DeviceMotionEvent) => {
    if (!motionShakeEnabled) return;
    if (document.querySelector('dialog[open]')) return;
    if (
      shelfState !== 'LOCKED_NEAT' &&
      shelfState !== 'SHAKING_CHAOS' &&
      shelfState !== 'OPEN_TIDYING'
    ) {
      return;
    }
    if (shelfState === 'OPEN_TIDYING' && activeDrag !== null) return;

    const hit = motionDetector.sample(
      e.acceleration,
      e.accelerationIncludingGravity,
      performance.now()
    );
    if (!hit) return;

    shakeDirSign = hit.dirSign;
    markUserInteracted();
    foley.unlock();
    if (shelfState === 'OPEN_TIDYING') {
      shakeDeskUnplacedBooks(hit.dirSign, hit.intensity);
    } else {
      triggerShake(hit.intensity);
    }
  };

  const handleResize = () => {
    if (!canvas) return;
    const parent = canvas.parentElement;
    const rect = parent ? parent.getBoundingClientRect() : canvas.getBoundingClientRect();
    const w = Math.max(320, Math.round(rect.width));
    const h = Math.max(480, Math.round(rect.height));
    dpr = Math.min(2.5, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    rebuildSceneForLayout(w, h);
    requestRedraw();
  };

  const mount = (
    targetCanvas: HTMLCanvasElement,
    initialVolume: ShelfVolume,
    prefs: UserPreferences
  ) => {
    canvas = targetCanvas;
    volume = {
      ...initialVolume,
      books: initialVolume.books.map((b) => ({
        ...b,
        placement: b.placement ? { ...b.placement } : null,
        note: b.note ? { ...b.note } : null,
      })),
    };
    themeId = prefs.theme;
    tuning = { ...prefs.tuning };
    motionShakeEnabled = prefs.motionShakeEnabled;
    foley.setEnabled(prefs.audioEnabled);
    if (!tiles) tiles = createPaperNoiseTiles(1337);

    const hasUnplaced = volume.books.some((b) => b.placement === null);
    shelfState = hasUnplaced ? 'OPEN_TIDYING' : 'LOCKED_NEAT';

    targetCanvas.addEventListener('pointerdown', handlePointerDown);
    targetCanvas.addEventListener('pointermove', handlePointerMove);
    targetCanvas.addEventListener('pointerup', handlePointerUpOrCancel);
    targetCanvas.addEventListener('pointercancel', handlePointerUpOrCancel);
    targetCanvas.addEventListener('pointerleave', handlePointerLeave);
    targetCanvas.addEventListener('focus', handleCanvasFocus);
    targetCanvas.addEventListener('blur', handleCanvasBlur);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('devicemotion', handleDeviceMotion);

    const host = targetCanvas.parentElement ?? targetCanvas;
    resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(host);

    handleResize();
    refreshDrawOrder();
    emitSnapshot();

    idleCueTimeoutId = window.setTimeout(() => {
      idleCueTimeoutId = null;
      if (paused || hasUserInteracted || shelfState !== 'LOCKED_NEAT' || prefersReducedMotion()) {
        return;
      }
      frameShakeVx += 38;
      latchGlintTimer = 0.9;
      requestRedraw();
    }, 2500);
  };

  const unmount = () => {
    clearPendingBookTap();
    lastPreviewSlotKey = null;
    if (idleCueTimeoutId !== null) {
      window.clearTimeout(idleCueTimeoutId);
      idleCueTimeoutId = null;
    }
    resizeObserver?.disconnect();
    resizeObserver = null;
    if (canvas) {
      canvas.removeEventListener('pointerdown', handlePointerDown);
      canvas.removeEventListener('pointermove', handlePointerMove);
      canvas.removeEventListener('pointerup', handlePointerUpOrCancel);
      canvas.removeEventListener('pointercancel', handlePointerUpOrCancel);
      canvas.removeEventListener('pointerleave', handlePointerLeave);
      canvas.removeEventListener('focus', handleCanvasFocus);
      canvas.removeEventListener('blur', handleCanvasBlur);
    }
    window.removeEventListener('keydown', handleKeyDown);
    window.removeEventListener('keyup', handleKeyUp);
    window.removeEventListener('devicemotion', handleDeviceMotion);
    keyboardFocusedBookId = null;
    keyboardGrab = null;
    isSpillingToDesk = false;
    activeCelebration = null;
    liveCompartmentPulses = [];
    frameTargetX = 0;
    frameTargetY = 0;
    frameShakeAngle = 0;
    chaosWorld?.dispose();
    chaosWorld = null;
    motionDetector.reset();
    foley.dispose();
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    canvas = null;
  };

  const pause = () => {
    paused = true;
    spaceHeld = false;
    foley.pause();
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
  };

  const resume = () => {
    if (!paused) return;
    paused = false;
    foley.resume();
    requestRedraw();
  };

  const loadVolume = (nextVolume: ShelfVolume) => {
    clearPendingBookTap();
    lastPreviewSlotKey = null;
    if (idleCueTimeoutId !== null) {
      window.clearTimeout(idleCueTimeoutId);
      idleCueTimeoutId = null;
    }
    hasUserInteracted = false;
    latchGlintTimer = 0;
    latchWiggleTimer = 0;
    activeCelebration = null;
    liveCompartmentPulses = [];
    isSpillingToDesk = false;
    frameTargetX = 0;
    frameTargetY = 0;
    frameShakeAngle = 0;
    chaosWorld?.dispose();
    chaosWorld = null;
    motionDetector.reset();
    poses = new Map();
    bakeKey = '';
    activeDrag = null;
    insertionPreview = null;
    hoveredBookId = null;
    keyboardFocusedBookId = null;
    keyboardGrab = null;

    volume = {
      ...nextVolume,
      books: nextVolume.books.map((b) => ({
        ...b,
        placement: b.placement ? { ...b.placement } : null,
        note: b.note ? { ...b.note } : null,
      })),
    };
    const hasUnplaced = volume.books.some((b) => b.placement === null);
    shelfState = hasUnplaced ? 'OPEN_TIDYING' : 'LOCKED_NEAT';

    if (layout) {
      rebuildSceneForLayout(layout.viewportW, layout.viewportH);
    }
    refreshDrawOrder();
    emitSnapshot();
    requestRedraw();
  };

  const updateBookNote = (bookId: string, note: RitualNote | null) => {
    if (!volume || !layout || !tiles) return;
    const book = volume.books.find((b) => b.id === bookId);
    if (!book) return;
    book.note = note ? { ...note } : null;

    const refComp = layout.compartments[0];
    const dims = computeBookDimensions(book, refComp);
    bookSprites.set(
      book.id,
      bakeBookSprite(book, dims.widthPx, dims.heightPx, dpr, tuning, tiles.chalkGrainTile)
    );
    emitSnapshot();
    requestRedraw();
  };

  const setTheme = (nextTheme: DeskThemeId) => {
    themeId = nextTheme;
    requestRedraw();
  };

  const setAudioEnabled = (enabled: boolean) => {
    foley.setEnabled(enabled);
  };

  const setMotionShakeEnabled = (enabled: boolean) => {
    motionShakeEnabled = enabled;
  };

  return {
    mount,
    unmount,
    pause,
    resume,
    loadVolume,
    updateBookNote,
    setTheme,
    setAudioEnabled,
    setMotionShakeEnabled,
    triggerShake,
    toggleDoor,
  };
}
