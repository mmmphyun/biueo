import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getModulePath,
  navigateToModule,
  parseModuleFromPathname,
  resolveInitialModule,
} from './moduleRouter';

describe('moduleRouter', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('경로 문자열을 모듈 식별자로 정확히 해석한다', () => {
    expect(parseModuleFromPathname('/cat')).toBe('catbox');
    expect(parseModuleFromPathname('/cat/')).toBe('catbox');
    expect(parseModuleFromPathname('/CAT/sub')).toBe('catbox');
    expect(parseModuleFromPathname('/shelf')).toBe('bookshelf');
    expect(parseModuleFromPathname('/shelf/vol-2')).toBe('bookshelf');
    expect(parseModuleFromPathname('/')).toBeNull();
    expect(parseModuleFromPathname('/unknown')).toBeNull();
  });

  it('초기 모듈 결정 시 명시적 URL을 저장된 마지막 모듈보다 우선한다', () => {
    expect(resolveInitialModule('/cat', 'bookshelf')).toBe('catbox');
    expect(resolveInitialModule('/shelf', 'catbox')).toBe('bookshelf');
    expect(resolveInitialModule('/', 'catbox')).toBe('catbox');
    expect(resolveInitialModule('/', 'bookshelf')).toBe('bookshelf');
    expect(resolveInitialModule('/', undefined)).toBe('bookshelf');
  });

  it('모듈별 정규 경로를 반환하고 History pushState를 안전하게 호출한다', () => {
    expect(getModulePath('bookshelf')).toBe('/shelf');
    expect(getModulePath('catbox')).toBe('/cat');

    let currentPathname = '/';
    const pushState = vi.fn((_state: unknown, _title: string, url: string) => {
      currentPathname = url;
    });
    vi.stubGlobal('window', {
      get location() {
        return { pathname: currentPathname };
      },
      history: { pushState },
    });

    navigateToModule('catbox');
    expect(pushState).toHaveBeenCalledWith({ moduleId: 'catbox' }, '', '/cat');

    pushState.mockClear();
    navigateToModule('catbox');
    expect(pushState).not.toHaveBeenCalled();
  });
});
