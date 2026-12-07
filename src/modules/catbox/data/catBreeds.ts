export type CatBreedId =
  | 'calico'
  | 'orange_tabby'
  | 'mackerel_tabby'
  | 'tuxedo'
  | 'black'
  | 'russian_blue'
  | 'siamese'
  | 'scottish_cream'
  | 'scottish_blue_bicolor'
  | 'easter_half_fold_oddeye';

export type CatEarType = 'pointed' | 'folded';

export type CatCoatPattern =
  | 'calico'
  | 'tabby_orange'
  | 'tabby_mackerel'
  | 'bicolor_tuxedo'
  | 'solid'
  | 'seal_point'
  | 'tabby_cream'
  | 'bicolor_blue';

export interface CatEarColorSpec {
  readonly outerHex: string;
  readonly innerHex: string;
  readonly foldShadeHex?: string;
  readonly tipPatchHex?: string;
  readonly sealPoint?: boolean;
  readonly tabbyStripeHex?: string;
}

export interface CatBreedSpec {
  readonly id: CatBreedId;
  readonly nameKo: string;
  readonly earLeftType: CatEarType;
  readonly earRightType: CatEarType;
  readonly coatPattern: CatCoatPattern;
  readonly baseHex: string;
  readonly shadeHex: string;
  readonly pawBaseHex: string;
  readonly pawShadeHex: string;
  readonly mittenHex?: string;
  readonly stripeHex?: string;
  readonly irisHex: string | { readonly left: string; readonly right: string };
  readonly irisShadeHex: string | { readonly left: string; readonly right: string };
  readonly pupilHex: string;
  readonly noseHex: string;
  readonly mouthHex: string;
  readonly whiskerHex: string;
  readonly cheekHex: string;
  readonly cheekAlpha: number;
  readonly padHex: string;
  readonly padShadeHex: string;
  readonly earLeft: CatEarColorSpec;
  readonly earRight: CatEarColorSpec;
  readonly darkThemeRimHex?: string;
  readonly isEasterEgg?: boolean;
}

/** 이스터에그(반접힌 귀 오드아이) 희귀 등장 확률 */
export const EASTER_EGG_CHANCE = 0.06;

export const CAT_BREEDS: readonly CatBreedSpec[] = [
  {
    id: 'calico',
    nameKo: '삼색이 코숏',
    earLeftType: 'pointed',
    earRightType: 'pointed',
    coatPattern: 'calico',
    baseHex: '#F5EFE4',
    shadeHex: '#E6DDD0',
    pawBaseHex: '#F5EFE4',
    pawShadeHex: '#E4DCCF',
    irisHex: '#DFB567',
    irisShadeHex: '#BD8B47',
    pupilHex: '#3B3029',
    noseHex: '#C98F8B',
    mouthHex: '#AA8172',
    whiskerHex: '#C9B7A3',
    cheekHex: '#E9CCC1',
    cheekAlpha: 0.72,
    padHex: '#C99590',
    padShadeHex: '#B6807D',
    earLeft: { outerHex: '#3D4450', innerHex: '#D7A4A0' },
    earRight: { outerHex: '#F5EFE4', innerHex: '#D7A4A0', tipPatchHex: '#DF7D6E' },
  },
  {
    id: 'orange_tabby',
    nameKo: '치즈 태비',
    earLeftType: 'pointed',
    earRightType: 'pointed',
    coatPattern: 'tabby_orange',
    baseHex: '#E8A86C',
    shadeHex: '#D18E53',
    pawBaseHex: '#F5EFE4',
    pawShadeHex: '#E4DCCF',
    mittenHex: '#F5EFE4',
    stripeHex: '#C7793E',
    irisHex: '#D79A47',
    irisShadeHex: '#B07428',
    pupilHex: '#382B22',
    noseHex: '#D39289',
    mouthHex: '#9E7363',
    whiskerHex: '#F2E7D8',
    cheekHex: '#E8B6A0',
    cheekAlpha: 0.52,
    padHex: '#D49892',
    padShadeHex: '#BD807A',
    earLeft: { outerHex: '#E8A86C', innerHex: '#DCA69F' },
    earRight: { outerHex: '#E8A86C', innerHex: '#DCA69F' },
  },
  {
    id: 'mackerel_tabby',
    nameKo: '고등어 태비',
    earLeftType: 'pointed',
    earRightType: 'pointed',
    coatPattern: 'tabby_mackerel',
    baseHex: '#9A9D99',
    shadeHex: '#7F837E',
    pawBaseHex: '#F5EFE4',
    pawShadeHex: '#E4DCCF',
    mittenHex: '#F5EFE4',
    stripeHex: '#4F555B',
    irisHex: '#B8C76A',
    irisShadeHex: '#8E9E45',
    pupilHex: '#2B2F34',
    noseHex: '#CC8F8B',
    mouthHex: '#87766E',
    whiskerHex: '#F0ECE4',
    cheekHex: '#B99893',
    cheekAlpha: 0.34,
    padHex: '#B68B87',
    padShadeHex: '#9D736F',
    earLeft: { outerHex: '#9A9D99', innerHex: '#CEA09D' },
    earRight: { outerHex: '#9A9D99', innerHex: '#CEA09D' },
  },
  {
    id: 'tuxedo',
    nameKo: '턱시도',
    earLeftType: 'pointed',
    earRightType: 'pointed',
    coatPattern: 'bicolor_tuxedo',
    baseHex: '#454E5B',
    shadeHex: '#343C47',
    pawBaseHex: '#F5EFE4',
    pawShadeHex: '#E4DCCF',
    mittenHex: '#F5EFE4',
    irisHex: '#C2CF6B',
    irisShadeHex: '#96A448',
    pupilHex: '#252930',
    noseHex: '#D89A96',
    mouthHex: '#9B7B72',
    whiskerHex: '#EDE6DA',
    cheekHex: '#7E5E63',
    cheekAlpha: 0.25,
    padHex: '#C99590',
    padShadeHex: '#B6807D',
    earLeft: { outerHex: '#454E5B', innerHex: '#C49495' },
    earRight: { outerHex: '#454E5B', innerHex: '#C49495' },
    darkThemeRimHex: '#636E7E',
  },
  {
    id: 'black',
    nameKo: '올블랙 코숏',
    earLeftType: 'pointed',
    earRightType: 'pointed',
    coatPattern: 'solid',
    baseHex: '#3A414C',
    shadeHex: '#2B313B',
    pawBaseHex: '#3A414C',
    pawShadeHex: '#2B313B',
    irisHex: '#E2BD59',
    irisShadeHex: '#B89135',
    pupilHex: '#1F2329',
    noseHex: '#595E68',
    mouthHex: '#6E747E',
    whiskerHex: '#848C98',
    cheekHex: '#6E5A63',
    cheekAlpha: 0.16,
    padHex: '#675D63',
    padShadeHex: '#50474D',
    earLeft: { outerHex: '#3A414C', innerHex: '#7B696E' },
    earRight: { outerHex: '#3A414C', innerHex: '#7B696E' },
    darkThemeRimHex: '#5D6777',
  },
  {
    id: 'russian_blue',
    nameKo: '러시안 블루',
    earLeftType: 'pointed',
    earRightType: 'pointed',
    coatPattern: 'solid',
    baseHex: '#7E8D9B',
    shadeHex: '#657482',
    pawBaseHex: '#7E8D9B',
    pawShadeHex: '#657482',
    irisHex: '#88C47E',
    irisShadeHex: '#5E9855',
    pupilHex: '#26302B',
    noseHex: '#6D7380',
    mouthHex: '#5D646E',
    whiskerHex: '#CBD4DC',
    cheekHex: '#9A8E9C',
    cheekAlpha: 0.2,
    padHex: '#8C747E',
    padShadeHex: '#735D66',
    earLeft: { outerHex: '#7E8D9B', innerHex: '#B49A9F' },
    earRight: { outerHex: '#7E8D9B', innerHex: '#B49A9F' },
  },
  {
    id: 'siamese',
    nameKo: '샴 (실 포인트)',
    earLeftType: 'pointed',
    earRightType: 'pointed',
    coatPattern: 'seal_point',
    baseHex: '#F3EAD7',
    shadeHex: '#E3D5BC',
    pawBaseHex: '#F3EAD7',
    pawShadeHex: '#E3D5BC',
    irisHex: '#73A6D3',
    irisShadeHex: '#4E7FA8',
    pupilHex: '#2C2624',
    noseHex: '#493830',
    mouthHex: '#3A2C25',
    whiskerHex: '#B6A592',
    cheekHex: '#E9CCC1',
    cheekAlpha: 0,
    padHex: '#564138',
    padShadeHex: '#43312A',
    earLeft: { outerHex: '#F3EAD7', innerHex: '#B8978B', sealPoint: true },
    earRight: { outerHex: '#F3EAD7', innerHex: '#B8978B', sealPoint: true },
  },
  {
    id: 'scottish_cream',
    nameKo: '스코티시 폴드 · 크림 태비',
    earLeftType: 'folded',
    earRightType: 'folded',
    coatPattern: 'tabby_cream',
    baseHex: '#F3DFBE',
    shadeHex: '#DFC397',
    pawBaseHex: '#F3DFBE',
    pawShadeHex: '#DFC397',
    stripeHex: '#D39A67',
    irisHex: '#D88F46',
    irisShadeHex: '#B26C2C',
    pupilHex: '#3A2E26',
    noseHex: '#CC8D86',
    mouthHex: '#A67A69',
    whiskerHex: '#C5AD91',
    cheekHex: '#E8BCAB',
    cheekAlpha: 0.65,
    padHex: '#DF9F96',
    padShadeHex: '#C7857D',
    earLeft: { outerHex: '#F3DFBE', innerHex: '#DF9F96', foldShadeHex: '#C9A878', tabbyStripeHex: '#D39A67' },
    earRight: { outerHex: '#F3DFBE', innerHex: '#DF9F96', foldShadeHex: '#C9A878', tabbyStripeHex: '#D39A67' },
  },
  {
    id: 'scottish_blue_bicolor',
    nameKo: '스코티시 폴드 · 블루 바이컬러',
    earLeftType: 'folded',
    earRightType: 'folded',
    coatPattern: 'bicolor_blue',
    baseHex: '#7E8B98',
    shadeHex: '#667380',
    pawBaseHex: '#F5EFE4',
    pawShadeHex: '#E4DCCF',
    mittenHex: '#F5EFE4',
    irisHex: '#DDA558',
    irisShadeHex: '#B67F37',
    pupilHex: '#2C3138',
    noseHex: '#D59894',
    mouthHex: '#9A7B73',
    whiskerHex: '#F0EAE0',
    cheekHex: '#B4888A',
    cheekAlpha: 0.35,
    padHex: '#C99590',
    padShadeHex: '#B6807D',
    earLeft: { outerHex: '#7E8B98', innerHex: '#C99590', foldShadeHex: '#5A6774' },
    earRight: { outerHex: '#7E8B98', innerHex: '#C99590', foldShadeHex: '#5A6774' },
  },
  {
    id: 'easter_half_fold_oddeye',
    nameKo: '반접힌 귀 오드아이',
    earLeftType: 'pointed',
    earRightType: 'folded',
    coatPattern: 'solid',
    baseHex: '#F7F3EA',
    shadeHex: '#E8E0D2',
    pawBaseHex: '#F7F3EA',
    pawShadeHex: '#E8E0D2',
    irisHex: { left: '#74A9D8', right: '#DFB567' },
    irisShadeHex: { left: '#4D7FA8', right: '#BD8B47' },
    pupilHex: '#332B26',
    noseHex: '#DFA29E',
    mouthHex: '#AD867C',
    whiskerHex: '#CFC1B2',
    cheekHex: '#EED2CA',
    cheekAlpha: 0.72,
    padHex: '#DDA19C',
    padShadeHex: '#C98A85',
    earLeft: { outerHex: '#F7F3EA', innerHex: '#E2AFA9' },
    earRight: { outerHex: '#F7F3EA', innerHex: '#E2AFA9', foldShadeHex: '#DCD3C3' },
    isEasterEgg: true,
  },
];

const BREED_MAP = new Map<CatBreedId, CatBreedSpec>(CAT_BREEDS.map((b) => [b.id, b]));
const STANDARD_BREEDS = CAT_BREEDS.filter((b) => !b.isEasterEgg);
const EASTER_BREED = CAT_BREEDS.find((b) => b.isEasterEgg)!;

export function getCatBreedById(id: CatBreedId): CatBreedSpec {
  return BREED_MAP.get(id) ?? CAT_BREEDS[0];
}

/**
 * 직전 품종을 배제하고 10종 중 1종을 랜덤 선택한다.
 * 반접힌 귀 오드아이 이스터에그는 약 6% 확률로만 등장한다.
 */
export function pickRandomCatBreed(
  excludeId?: CatBreedId,
  rng: () => number = Math.random
): CatBreedSpec {
  if (excludeId !== EASTER_BREED.id && rng() < EASTER_EGG_CHANCE) {
    return EASTER_BREED;
  }
  const pool = excludeId
    ? STANDARD_BREEDS.filter((b) => b.id !== excludeId)
    : STANDARD_BREEDS;
  const idx = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
  return pool[idx];
}
