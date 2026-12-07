export type ModuleId = 'bookshelf' | 'catbox';

const MODULE_PATH_MAP: Record<ModuleId, '/shelf' | '/cat'> = {
  bookshelf: '/shelf',
  catbox: '/cat',
};

/**
 * URL 경로 문자열을 모듈 식별자로 해석한다.
 * 루트('/')나 알 수 없는 경로는 저장된 기본값 폴백을 위해 null을 반환한다.
 */
export function parseModuleFromPathname(pathname: string): ModuleId | null {
  const normalized = pathname.trim().toLowerCase().replace(/\/+$/, '') || '/';
  if (normalized === '/cat' || normalized.startsWith('/cat/')) {
    return 'catbox';
  }
  if (normalized === '/shelf' || normalized.startsWith('/shelf/')) {
    return 'bookshelf';
  }
  return null;
}

/**
 * 초기 진입 시 URL 경로를 우선 해석하고, 루트 경로일 때만 직전 활성 모듈을 복원한다.
 */
export function resolveInitialModule(
  pathname: string,
  savedLastActiveModuleId?: string | null
): ModuleId {
  const fromPath = parseModuleFromPathname(pathname);
  if (fromPath !== null) {
    return fromPath;
  }
  return savedLastActiveModuleId === 'catbox' ? 'catbox' : 'bookshelf';
}

export function getModulePath(moduleId: ModuleId): '/shelf' | '/cat' {
  return MODULE_PATH_MAP[moduleId];
}

/**
 * 0-의존성 History API로 현재 경로와 다른 경우에만 URL을 전환한다.
 */
export function navigateToModule(moduleId: ModuleId): void {
  if (typeof window === 'undefined' || !window.history?.pushState) {
    return;
  }
  const targetPath = getModulePath(moduleId);
  const current = parseModuleFromPathname(window.location.pathname);
  if (current === moduleId && window.location.pathname === targetPath) {
    return;
  }
  window.history.pushState({ moduleId }, '', targetPath);
}

export function subscribeModulePopState(
  onChange: (moduleId: ModuleId) => void
): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }
  const handlePopState = () => {
    const parsed = parseModuleFromPathname(window.location.pathname);
    onChange(parsed ?? 'bookshelf');
  };
  window.addEventListener('popstate', handlePopState);
  return () => {
    window.removeEventListener('popstate', handlePopState);
  };
}
