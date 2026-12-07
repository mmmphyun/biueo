import { describe, expect, it } from 'vitest';
import type { BookModel } from '../../../types/contracts';
import { createDefaultVolume } from '../data/defaultBooks';
import { computeShelfLayout } from '../layout/shelfLayout';
import { buildNeatPoses } from '../physics/slotSystem';
import {
  buildKeyboardInsertionPreview,
  describeBookForAria,
  describeGrabTargetForAria,
  findInitialGrabTarget,
  pickInitialFocusBookId,
  stepBrowseFocus,
  stepGrabTarget,
} from './keyboardNav';

describe('keyboardNav (Phase 4 키보드 접근성)', () => {
  it('데스크 미배치 책이 있으면 첫 번째 데스크 책을 우선 선택하고, 모두 꽂혀 있으면 0번 칸 첫 책을 선택한다', () => {
    const vol = createDefaultVolume(1, '3x3');
    const layout = computeShelfLayout(1440, 900, vol.gridCols, vol.gridRows);

    const neatPoses = buildNeatPoses(vol.books, layout);
    const firstInComp0 = vol.books.find(
      (b) => b.placement?.compartmentIndex === 0 && b.placement?.orderInCompartment === 0
    )!;
    const neatInitial = pickInitialFocusBookId(vol.books, layout, neatPoses);
    expect(neatInitial).toBe(firstInComp0.id);

    const targetDeskBook = vol.books[10];
    targetDeskBook.placement = null;
    const spilledPoses = buildNeatPoses(vol.books, layout);
    const spilledInitial = pickInitialFocusBookId(vol.books, layout, spilledPoses);
    expect(spilledInitial).toBe(targetDeskBook.id);
  });

  it('데스크톱 5x3 및 모바일 전치 3x5 격자에서 4방향 및 Home/End 탐색이 동작한다', () => {
    const vol = createDefaultVolume(1, '5x3');
    // 마지막 책을 데스크에 내려두어 데스크 전환도 함께 검증한다.
    const deskBook = vol.books[vol.books.length - 1];
    deskBook.placement = null;

    const desktopLayout = computeShelfLayout(1440, 900, 5, 3);
    const desktopPoses = buildNeatPoses(vol.books, desktopLayout);
    expect(desktopLayout.renderCols).toBe(5);
    expect(desktopLayout.renderRows).toBe(3);

    const firstInComp0 = vol.books.find(
      (b) => b.placement?.compartmentIndex === 0 && b.placement?.orderInCompartment === 0
    )!;
    const firstId = firstInComp0.id; // 0행 0칸 0번째
    const downFromFirst = stepBrowseFocus(
      firstId,
      'down',
      vol.books,
      desktopLayout,
      desktopPoses
    );
    const downBook = vol.books.find((b) => b.id === downFromFirst);
    expect(downBook?.placement?.compartmentIndex).toBe(5); // 1행 0칸

    const endId = stepBrowseFocus(firstId, 'end', vol.books, desktopLayout, desktopPoses);
    expect(endId).toBe(deskBook.id);

    const upFromDesk = stepBrowseFocus(
      deskBook.id,
      'up',
      vol.books,
      desktopLayout,
      desktopPoses
    );
    const upBook = vol.books.find((b) => b.id === upFromDesk);
    expect(upBook?.placement).not.toBeNull();
    expect(desktopLayout.compartments[upBook!.placement!.compartmentIndex].row).toBe(2);

    // 모바일 전치(3x5)에서도 논리 인덱스는 유지한 채 시각 행/열 기준으로 위아래 이동한다.
    const mobileLayout = computeShelfLayout(390, 844, 5, 3);
    const mobilePoses = buildNeatPoses(vol.books, mobileLayout);
    expect(mobileLayout.renderCols).toBe(3);
    expect(mobileLayout.renderRows).toBe(5);

    const downMobile = stepBrowseFocus(
      firstId,
      'down',
      vol.books,
      mobileLayout,
      mobilePoses
    );
    const downMobileBook = vol.books.find((b) => b.id === downMobile);
    expect(downMobileBook?.placement?.compartmentIndex).toBe(3);
  });

  it('집기 모드에서 수용 불가능한 꽉 찬 칸을 건너뛰고 유효한 InsertionPreview를 만든다', () => {
    const vol = createDefaultVolume(1, '3x3');
    const layout = computeShelfLayout(1440, 900, 3, 3);

    // 0번 칸을 두꺼운 책 4권으로 가득 채우고, 35번 책을 데스크로 뺀다.
    const thickBooks: BookModel[] = vol.books.filter((b) => b.thicknessTier === 2);
    for (const b of vol.books) {
      b.placement = null;
    }
    thickBooks.slice(0, 4).forEach((b, idx) => {
      b.placement = { compartmentIndex: 0, orderInCompartment: idx };
    });
    const candidate = thickBooks[4];

    const initialTarget = findInitialGrabTarget(candidate, vol.books, layout);
    // 0번 칸은 가득 차 있으므로 1번 칸이 첫 목표로 선택되어야 한다.
    expect(initialTarget?.compartmentIndex).toBe(1);

    const preview = buildKeyboardInsertionPreview(
      candidate,
      initialTarget!,
      vol.books,
      layout
    );
    expect(preview).not.toBeNull();
    expect(preview?.compartmentIndex).toBe(1);

    // 왼쪽으로 넘어가면 0번 칸을 건너뛰고 마지막(8번) 칸으로 순환한다.
    const steppedLeft = stepGrabTarget(
      { compartmentIndex: 1, insertIndex: 0 },
      'left',
      candidate,
      vol.books,
      layout
    );
    expect(steppedLeft?.compartmentIndex).toBe(8);
  });

  it('쓰러진 책(fallenDir)이 있는 칸에서도 자유 구간 삽입 프리뷰를 생성한다', () => {
    const vol = createDefaultVolume(1, '3x3');
    const layout = computeShelfLayout(1440, 900, 3, 3);
    for (const b of vol.books) b.placement = null;

    const fallenBook = vol.books.find((b) => b.thicknessTier === 0)!;
    const candidate = vol.books.find((b) => b.thicknessTier === 0 && b.id !== fallenBook.id)!;
    fallenBook.placement = {
      compartmentIndex: 0,
      orderInCompartment: 0,
      normX: 0.03,
      fallenDir: -1,
    };

    const preview = buildKeyboardInsertionPreview(
      candidate,
      { compartmentIndex: 0, insertIndex: 1 },
      vol.books,
      layout
    );
    expect(preview).not.toBeNull();
    expect(preview?.compartmentIndex).toBe(0);
  });

  it('아리아 서술 문구는 책 위치·속성·메모 여부만 담고 질서 점수·축하 문구를 포함하지 않는다', () => {
    const vol = createDefaultVolume(1, '3x3');
    const layout = computeShelfLayout(1440, 900, 3, 3);
    const book = vol.books.find(
      (b) => b.placement?.compartmentIndex === 0 && b.placement?.orderInCompartment === 0
    )!;
    book.note = {
      promptType: 'gratitude',
      promptText: '고마웠던 일이 있나요?',
      content: '따뜻한 차 한 잔',
      createdAt: '2026-12-07T00:00:00.000Z',
      updatedAt: '2026-12-07T00:00:00.000Z',
    };

    const shelvedText = describeBookForAria(book, layout);
    expect(shelvedText).toContain('1행 1칸 1번째');
    expect(shelvedText).toContain('메모 있음');
    expect(shelvedText).not.toMatch(/점수|질서|완벽|성공|축하/);

    book.placement = null;
    const deskText = describeBookForAria(book, layout);
    expect(deskText).toContain('책상 위');

    const slotText = describeGrabTargetForAria(
      { compartmentIndex: 4, insertIndex: 2 },
      layout
    );
    expect(slotText).toBe('2행 2칸 3번째 자리');
  });
});
