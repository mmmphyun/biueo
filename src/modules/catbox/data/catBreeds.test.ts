import { describe, expect, it } from 'vitest';
import {
  CAT_BREEDS,
  EASTER_EGG_CHANCE,
  getCatBreedById,
  pickRandomCatBreed,
  type CatBreedId,
} from './catBreeds';

describe('catBreeds', () => {
  it('10종의 고유 품종(뾰족 귀 7, 접힌 귀 2, 반접힌 귀 오드아이 1)을 정의한다', () => {
    expect(CAT_BREEDS).toHaveLength(10);
    const ids = new Set(CAT_BREEDS.map((b) => b.id));
    expect(ids.size).toBe(10);

    const pointed = CAT_BREEDS.filter(
      (b) => b.earLeftType === 'pointed' && b.earRightType === 'pointed'
    );
    const folded = CAT_BREEDS.filter(
      (b) => b.earLeftType === 'folded' && b.earRightType === 'folded'
    );
    const halfFold = CAT_BREEDS.filter((b) => b.earLeftType !== b.earRightType);

    expect(pointed).toHaveLength(7);
    expect(folded).toHaveLength(2);
    expect(halfFold).toHaveLength(1);
    expect(halfFold[0].id).toBe('easter_half_fold_oddeye');
    expect(typeof halfFold[0].irisHex).toBe('object');
  });

  it('직전 품종을 배제하고 일반/이스터에그 확률 분기를 지킨다', () => {
    const easter = pickRandomCatBreed('calico', () => EASTER_EGG_CHANCE * 0.5);
    expect(easter.id).toBe('easter_half_fold_oddeye');

    // 직전이 이스터에그였다면 연속 등장을 막는다.
    const nextAfterEaster = pickRandomCatBreed('easter_half_fold_oddeye', () => 0.01);
    expect(nextAfterEaster.id).not.toBe('easter_half_fold_oddeye');

    const excluded: CatBreedId = 'calico';
    for (let i = 0; i < 20; i += 1) {
      const picked = pickRandomCatBreed(excluded, () => (i + 1) / 21);
      expect(picked.id).not.toBe(excluded);
    }

    expect(getCatBreedById('scottish_blue_bicolor').nameKo).toContain('블루 바이컬러');
  });
});
