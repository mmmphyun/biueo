import { describe, expect, it } from 'vitest';
import { createDefaultVolume } from '../data/defaultBooks';
import { computeBookDimensions, computeShelfLayout } from '../layout/shelfLayout';
import { ChaosWorld, computeDeskSafeBounds } from './chaosWorld';
import { buildNeatPoses } from './slotSystem';

describe('ChaosWorld boundary containment & speed clamping', () => {
  it('never allows 36 or 60 books to escape innerRect under strong shaking impulses', () => {
    for (const preset of ['3x3', '5x3'] as const) {
      const volume = createDefaultVolume(1, preset);
      const layout = computeShelfLayout(1440, 900, volume.gridCols, volume.gridRows);
      const neatPoses = buildNeatPoses(volume.books, layout);
      const refComp = layout.compartments[0];

      const world = new ChaosWorld(layout.innerRect);
      world.spawnSeatedPoses(
        volume.books.map((book) => {
          const pose = neatPoses.get(book.id)!;
          const dims = computeBookDimensions(book, refComp);
          return {
            bookId: book.id,
            centerX: pose.x,
            centerY: pose.y,
            widthPx: dims.widthPx,
            heightPx: dims.heightPx,
            angleRad: pose.angle,
          };
        })
      );

      for (let pulse = 0; pulse < 10; pulse += 1) {
        const dir = pulse % 2 === 0 ? 1 : -1;
        world.applyButtonShakeBurst(dir * 13, -10);
        for (let f = 0; f < 24; f += 1) {
          world.step(16.67);
        }
      }

      const finalPoses = world.getBodyPoses();
      expect(finalPoses.size + world.getSeatedCount()).toBe(volume.books.length);
      expect(finalPoses.size).toBeGreaterThan(volume.books.length * 0.8);

      for (const pose of finalPoses.values()) {
        expect(pose.x).toBeGreaterThanOrEqual(layout.innerRect.x);
        expect(pose.x).toBeLessThanOrEqual(layout.innerRect.x + layout.innerRect.w);
        expect(pose.y).toBeGreaterThanOrEqual(layout.innerRect.y);
        expect(pose.y).toBeLessThanOrEqual(layout.innerRect.y + layout.innerRect.h);
      }

      world.dispose();
    }
  });
});

function createSpawnList(viewportW: number, viewportH: number, preset: '3x3' | '5x3') {
  const volume = createDefaultVolume(1, preset);
  const layout = computeShelfLayout(viewportW, viewportH, volume.gridCols, volume.gridRows);
  const neatPoses = buildNeatPoses(volume.books, layout);
  const refComp = layout.compartments[0];
  const spawns = volume.books.map((book) => {
    const pose = neatPoses.get(book.id)!;
    const dims = computeBookDimensions(book, refComp);
    return {
      bookId: book.id,
      centerX: pose.x,
      centerY: pose.y,
      widthPx: dims.widthPx,
      heightPx: dims.heightPx,
      angleRad: pose.angle,
    };
  });
  return { volume, layout, spawns };
}

describe('ChaosWorld door-open desk spill cascade', () => {
  it('spills 3x3 and 5x3 tumbled books inside safe desk bounds on desktop and mobile and settles organically', () => {
    const scenarios = [
      { preset: '3x3' as const, w: 1440, h: 900 },
      { preset: '5x3' as const, w: 1440, h: 900 },
      { preset: '3x3' as const, w: 390, h: 844 },
      { preset: '5x3' as const, w: 390, h: 844 },
    ];

    for (const sc of scenarios) {
      const { layout, spawns } = createSpawnList(sc.w, sc.h, sc.preset);
      const world = new ChaosWorld(layout.innerRect);
      world.spawnSeatedPoses(spawns);

      for (let i = 0; i < 6; i += 1) {
        world.applyButtonShakeBurst((i % 2 === 0 ? 1 : -1) * 12, -8);
        for (let f = 0; f < 10; f += 1) {
          world.step(16.67);
        }
      }

      const preOpenPoses = world.getBodyPoses();
      expect(preOpenPoses.size).toBeGreaterThan(0);
      let preMeanY = 0;
      for (const p of preOpenPoses.values()) preMeanY += p.y;
      preMeanY /= preOpenPoses.size;

      world.openDoorAndSpill(sc.w, sc.h, layout.frameRect, layout.isDesktop);

      // 쏟아짐 초반(~250ms) 검증
      for (let f = 0; f < 15; f += 1) {
        world.step(16.67);
      }
      const midPoses = world.getBodyPoses();
      expect(midPoses.size).toBe(preOpenPoses.size);
      let midMeanY = 0;
      for (const p of midPoses.values()) {
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x).toBeLessThanOrEqual(sc.w);
        expect(p.y).toBeGreaterThanOrEqual(0);
        expect(p.y).toBeLessThanOrEqual(sc.h - 72);
        midMeanY += p.y;
      }
      midMeanY /= midPoses.size;
      expect(midMeanY).toBeGreaterThan(preMeanY);

      // 정지까지 시뮬레이션
      for (let f = 0; f < 220 && !world.isSpillSettled(); f += 1) {
        world.step(16.67);
      }
      expect(world.isSpillSettled()).toBe(true);

      const settled = world.getBodyPoses();
      expect(settled.size).toBe(preOpenPoses.size);

      let settledMeanY = 0;
      let exitedUpperShelfCount = 0;
      const upperCutoffY = layout.frameRect.y + layout.frameRect.h * 0.75;
      for (const p of settled.values()) {
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x).toBeLessThanOrEqual(sc.w);
        expect(p.y).toBeGreaterThanOrEqual(0);
        expect(p.y).toBeLessThanOrEqual(sc.h - 72);
        settledMeanY += p.y;

        const insideUpperFrame =
          p.x >= layout.frameRect.x &&
          p.x <= layout.frameRect.x + layout.frameRect.w &&
          p.y < upperCutoffY;
        if (!insideUpperFrame) {
          exitedUpperShelfCount += 1;
        }
      }

      settledMeanY /= settled.size;
      expect(settledMeanY).toBeGreaterThan(preMeanY);
      expect(exitedUpperShelfCount / settled.size).toBeGreaterThanOrEqual(0.75);

      world.dispose();
    }
  });

  it('detaches a grabbed book via removeBody mid-spill and supports synchronous fastForwardSpill', () => {
    const { layout, spawns } = createSpawnList(1440, 900, '3x3');
    const world = new ChaosWorld(layout.innerRect);
    world.spawnSeatedPoses(spawns);
    world.applyButtonShakeBurst(11, -6);
    world.step(16.67);
    const dislodgedCount = world.getRemainingCount();
    const pickedId = world.getBodyPoses().keys().next().value!;

    world.openDoorAndSpill(1440, 900, layout.frameRect, layout.isDesktop);
    for (let f = 0; f < 10; f += 1) {
      world.step(16.67);
    }

    expect(world.hasBody(pickedId)).toBe(true);
    expect(world.removeBody(pickedId)).toBe(true);
    expect(world.hasBody(pickedId)).toBe(false);
    expect(world.getRemainingCount()).toBe(dislodgedCount - 1);
    expect(world.getBodyPoses().has(pickedId)).toBe(false);

    world.fastForwardSpill(120);
    expect(world.isSpillSettled()).toBe(true);
    world.dispose();
  });

  it('drops a released book from mid-air onto resting desk piles under gravity while leaving distant sleeping books undisturbed', () => {
    const { layout, spawns } = createSpawnList(1440, 900, '3x3');
    const restingTarget = {
      ...spawns[1],
      centerX: 1220,
      centerY: 760,
      angleRad: 0.25,
    };
    const leftFloorBook = {
      ...spawns[2],
      centerX: 210,
      centerY: 760,
      angleRad: -1.4,
    };
    const droppedBook = {
      ...spawns[0],
      centerX: 210,
      centerY: 140,
      angleRad: 0,
    };

    const world = new ChaosWorld(layout.innerRect);
    world.enterDeskDropMode(1440, 900, [restingTarget, leftFloorBook]);
    world.addDroppedBody(droppedBook, 0, 0);

    for (let f = 0; f < 220 && !world.isSpillSettled(); f += 1) {
      world.step(16.67);
    }

    expect(world.isSpillSettled()).toBe(true);
    const finalPoses = world.getBodyPoses();
    const droppedPose = finalPoses.get(droppedBook.bookId)!;
    const distantPose = finalPoses.get(restingTarget.bookId)!;

    expect(droppedPose.y).toBeGreaterThan(550);
    expect(droppedPose.x).toBeGreaterThanOrEqual(0);
    expect(droppedPose.x).toBeLessThanOrEqual(1440);
    expect(droppedPose.y).toBeLessThanOrEqual(900 - 72);
    expect(distantPose.x).toBeCloseTo(1220, 4);
    expect(distantPose.y).toBeCloseTo(760, 4);

    world.dispose();
  });

  it('transitions a late mid-spill drop cleanly into full-gravity desk_drop', () => {
    const { layout, spawns } = createSpawnList(1440, 900, '3x3');
    const world = new ChaosWorld(layout.innerRect);
    world.spawnSeatedPoses(spawns);
    world.applyButtonShakeBurst(11, -6);
    world.step(16.67);
    const pickedId = world.getBodyPoses().keys().next().value!;
    const picked = spawns.find((s) => s.bookId === pickedId)!;

    world.openDoorAndSpill(1440, 900, layout.frameRect, layout.isDesktop);
    for (let f = 0; f < 66; f += 1) {
      world.step(16.67);
    }

    world.removeBody(picked.bookId);
    world.addDroppedBody(
      {
        ...picked,
        centerX: 210,
        centerY: 140,
        angleRad: 0,
      },
      0,
      0
    );

    for (let f = 0; f < 220 && !world.isSpillSettled(); f += 1) {
      world.step(16.67);
    }

    expect(world.isSpillSettled()).toBe(true);
    const droppedPose = world.getBodyPoses().get(picked.bookId)!;
    expect(droppedPose.y).toBeGreaterThan(500);
    expect(droppedPose.x).toBeGreaterThanOrEqual(0);
    expect(droppedPose.x).toBeLessThanOrEqual(1440);
    expect(droppedPose.y).toBeLessThanOrEqual(900 - 72);

    world.dispose();
  });
});

describe('ChaosWorld direct grab non-inertial shaking & progressive dislodge', () => {
  it('keeps books seated below threshold, dislodges progressively on shake, and contains bodies in innerRect', () => {
    const { volume, layout, spawns } = createSpawnList(1440, 900, '3x3');
    const world = new ChaosWorld(layout.innerRect);
    world.spawnSeatedPoses(spawns);

    expect(world.getSeatedCount()).toBe(volume.books.length);
    expect(world.getDislodgedCount()).toBe(0);

    // 1. 임계치 이하 약한 이동: 전원 고정 유지
    for (let f = 0; f < 10; f += 1) {
      world.applyFrameShakeMotion(300, 100, 120, 40, 0.015, 1 / 60);
      world.step(16.67);
    }
    expect(world.getSeatedCount()).toBe(volume.books.length);
    expect(world.getDislodgedCount()).toBe(0);

    // 2. 중간 흔들기: 일부 책만 점진 이탈
    for (let f = 0; f < 10; f += 1) {
      const sign = f % 2 === 0 ? 1 : -1;
      world.applyFrameShakeMotion(sign * 9500, -1200, sign * 900, -100, sign * 0.06, 1 / 60);
      world.step(16.67);
    }
    const midDislodged = world.getDislodgedCount();
    expect(midDislodged).toBeGreaterThan(0);
    expect(midDislodged).toBeLessThan(volume.books.length);
    expect(world.getSeatedCount() + midDislodged).toBe(volume.books.length);

    // 3. 지속 강한 흔들기: 모든 활성 강체가 innerRect 내부에 유지
    for (let f = 0; f < 50; f += 1) {
      const sign = f % 4 < 2 ? 1 : -1;
      world.applyFrameShakeMotion(sign * 13000, -1800, sign * 1100, -150, sign * 0.09, 1 / 60);
      world.step(16.67);
    }
    expect(world.getDislodgedCount()).toBeGreaterThan(midDislodged);
    for (const p of world.getBodyPoses().values()) {
      expect(p.x).toBeGreaterThanOrEqual(layout.innerRect.x);
      expect(p.x).toBeLessThanOrEqual(layout.innerRect.x + layout.innerRect.w);
      expect(p.y).toBeGreaterThanOrEqual(layout.innerRect.y);
      expect(p.y).toBeLessThanOrEqual(layout.innerRect.y + layout.innerRect.h);
    }

    world.dispose();
  });

  it('applies opposite inertial force (-a) and tilt gravity projection to active bodies', () => {
    const { layout, spawns } = createSpawnList(1440, 900, '3x3');
    const centerBook = {
      ...spawns[16],
      centerX: layout.innerRect.x + layout.innerRect.w * 0.5,
      centerY: layout.innerRect.y + layout.innerRect.h * 0.45,
      angleRad: 0,
    };

    const spawnDislodgedAtCenter = () => {
      const w = new ChaosWorld(layout.innerRect);
      w.spawnSeatedPoses([centerBook]);
      for (let f = 0; f < 20 && w.getDislodgedCount() === 0; f += 1) {
        w.applyFrameShakeMotion(0, -12000, 0, -600, 0, 1 / 60);
        w.step(16.67);
      }
      for (let f = 0; f < 45; f += 1) {
        w.applyFrameShakeMotion(0, 0, 0, 0, 0, 1 / 60);
        w.step(16.67);
      }
      expect(w.getDislodgedCount()).toBe(1);
      return w;
    };

    // 1. +x 가속 시 -x 관성력 확인
    const worldInertial = spawnDislodgedAtCenter();
    const startXInertial = worldInertial.getBodyPoses().get(centerBook.bookId)!.x;
    for (let f = 0; f < 10; f += 1) {
      worldInertial.applyFrameShakeMotion(15000, 0, 0, 0, 0, 1 / 60);
      worldInertial.step(16.67);
    }
    const endXInertial = worldInertial.getBodyPoses().get(centerBook.bookId)!.x;
    expect(endXInertial).toBeLessThan(startXInertial);
    worldInertial.dispose();

    // 2. +기울기 적용 시 +x 중력 성분 확인
    const worldTilt = spawnDislodgedAtCenter();
    const startXTilt = worldTilt.getBodyPoses().get(centerBook.bookId)!.x;
    for (let f = 0; f < 15; f += 1) {
      worldTilt.applyFrameShakeMotion(0, 0, 0, 0, 0.12, 1 / 60);
      worldTilt.step(16.67);
    }
    const endXTilt = worldTilt.getBodyPoses().get(centerBook.bookId)!.x;
    expect(endXTilt).toBeGreaterThan(startXTilt);
    worldTilt.dispose();
  });

  it('spills only dislodged subset on partial openDoorAndSpill', () => {
    const { volume, layout, spawns } = createSpawnList(1440, 900, '3x3');

    const partialWorld = new ChaosWorld(layout.innerRect);
    partialWorld.spawnSeatedPoses(spawns);
    for (let f = 0; f < 8; f += 1) {
      partialWorld.applyFrameShakeMotion(10500, -1400, 900, -100, 0.07, 1 / 60);
      partialWorld.step(16.67);
    }
    const dislodgedCount = partialWorld.getDislodgedCount();
    expect(dislodgedCount).toBeGreaterThan(0);
    expect(dislodgedCount).toBeLessThan(volume.books.length);

    partialWorld.openDoorAndSpill(1440, 900, layout.frameRect, layout.isDesktop);
    expect(partialWorld.getSeatedCount()).toBe(0);
    expect(partialWorld.getRemainingCount()).toBe(dislodgedCount);

    for (let f = 0; f < 220 && !partialWorld.isSpillSettled(); f += 1) {
      partialWorld.step(16.67);
    }
    expect(partialWorld.isSpillSettled()).toBe(true);
    for (const p of partialWorld.getBodyPoses().values()) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(1440);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(900 - 72);
    }
    partialWorld.dispose();
  });
});

function createSpawnListWithCompartments(
  viewportW: number,
  viewportH: number,
  preset: '3x3' | '5x3'
) {
  const { volume, layout, spawns } = createSpawnList(viewportW, viewportH, preset);
  const compSpawns = spawns.map((sp, idx) => {
    const compIdx = volume.books[idx].placement!.compartmentIndex;
    return {
      ...sp,
      compartmentIndex: compIdx,
      compartmentRect: layout.compartments[compIdx],
    };
  });
  return { volume, layout, spawns: compSpawns };
}

function getRotatedCorners(x: number, y: number, w: number, h: number, angle: number) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const hw = w * 0.5;
  const hh = h * 0.5;
  return [
    { x: x + (-hw * cos - -hh * sin), y: y + (-hw * sin + -hh * cos) },
    { x: x + (hw * cos - -hh * sin), y: y + (hw * sin + -hh * cos) },
    { x: x + (hw * cos - hh * sin), y: y + (hw * sin + hh * cos) },
    { x: x + (-hw * cos - hh * sin), y: y + (-hw * sin + hh * cos) },
  ];
}

describe('ChaosWorld 2.5D depth & Tip vs Slip physics', () => {
  it('tips slender exposed books inside compartment bounds while dislodging others under frame shake', () => {
    for (const preset of ['3x3', '5x3'] as const) {
      const { volume, layout, spawns } = createSpawnListWithCompartments(1440, 900, preset);
      const world = new ChaosWorld(layout.innerRect);
      world.spawnSeatedPoses(spawns, 2);

      for (let f = 0; f < 22; f += 1) {
        const sign = f % 4 < 2 ? 1 : -1;
        world.applyFrameShakeMotion(sign * 10500, -900, sign * 780, -60, sign * 0.085, 1 / 60);
        world.step(16.67);
      }

      // 쓰러짐 보간이 완전히 정착할 때까지 진행
      for (let f = 0; f < 30; f += 1) {
        world.step(16.67);
      }

      expect(world.getTippedCount()).toBeGreaterThan(0);
      expect(world.getDislodgedCount()).toBeGreaterThan(0);
      expect(world.getSeatedCount() + world.getDislodgedCount()).toBe(volume.books.length);

      const tippedDirs = world.getTippedDirections();
      const seatedPoses = world.getSeatedPoses();
      const refComp = layout.compartments[0];

      for (const [bookId] of tippedDirs) {
        const book = volume.books.find((b) => b.id === bookId)!;
        const comp = layout.compartments[book.placement!.compartmentIndex];
        const pose = seatedPoses.get(bookId)!;
        const dims = computeBookDimensions(book, refComp);
        const corners = getRotatedCorners(
          pose.x,
          pose.y,
          dims.widthPx,
          dims.heightPx,
          pose.angle
        );

        for (const pt of corners) {
          expect(pt.x).toBeGreaterThanOrEqual(comp.x - 0.5);
          expect(pt.x).toBeLessThanOrEqual(comp.x + comp.w + 0.5);
          expect(pt.y).toBeGreaterThanOrEqual(comp.y - 0.5);
          expect(pt.y).toBeLessThanOrEqual(comp.y + comp.h + 0.5);
        }
      }

      world.dispose();
    }
  });

  it('produces mixed tipped and dislodged books on applyButtonShakeBurst and ejects tipped books under repeated bursts', () => {
    const { volume, layout, spawns } = createSpawnListWithCompartments(1440, 900, '3x3');
    const world = new ChaosWorld(layout.innerRect);
    world.spawnSeatedPoses(spawns, 3);

    world.applyButtonShakeBurst(8.8, -4.8);
    for (let f = 0; f < 30; f += 1) {
      world.step(16.67);
    }

    const firstBurstTipped = world.getTippedCount();
    const firstBurstDislodged = world.getDislodgedCount();
    expect(firstBurstTipped).toBeGreaterThan(0);
    expect(firstBurstDislodged).toBeGreaterThan(0);

    for (let b = 0; b < 8; b += 1) {
      const dir = b % 2 === 0 ? -1 : 1;
      world.applyButtonShakeBurst(dir * 10.5, -5.8);
      world.step(16.67);
    }

    expect(world.getDislodgedCount()).toBeGreaterThan(firstBurstDislodged);
    expect(world.getSeatedCount()).toBeLessThan(volume.books.length - firstBurstDislodged);
    world.dispose();
  });

  it('wakes resting desk books on applyDeskShakeBurst within mobile desk bounds and settles afterward', () => {
    const { layout, spawns } = createSpawnList(390, 844, '3x3');
    const safeBounds = computeDeskSafeBounds(390, 844);
    const resting = [
      { ...spawns[0], centerX: 120, centerY: 700, angleRad: 0.1 },
      { ...spawns[1], centerX: 250, centerY: 710, angleRad: -0.2 },
    ];

    const world = new ChaosWorld(layout.innerRect);
    world.enterDeskDropMode(390, 844, resting);
    world.applyDeskShakeBurst(9, -5.5);

    for (let f = 0; f < 10; f += 1) {
      world.step(16.67);
    }
    const midPoses = world.getBodyPoses();
    expect(midPoses.size).toBe(2);
    const moved0 = midPoses.get(resting[0].bookId)!;
    expect(Math.hypot(moved0.x - 120, moved0.y - 700)).toBeGreaterThan(2);
    for (const p of midPoses.values()) {
      expect(p.x).toBeGreaterThanOrEqual(safeBounds.x);
      expect(p.x).toBeLessThanOrEqual(safeBounds.x + safeBounds.w);
      expect(p.y).toBeGreaterThanOrEqual(safeBounds.y);
      expect(p.y).toBeLessThanOrEqual(safeBounds.y + safeBounds.h);
    }

    for (let f = 0; f < 240 && !world.isSpillSettled(); f += 1) {
      world.step(16.67);
    }
    expect(world.isSpillSettled()).toBe(true);
    world.dispose();
  });
});
