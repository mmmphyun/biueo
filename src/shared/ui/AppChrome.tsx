import type { ReactNode } from 'react';
import type { DeskColorMode, DeskThemeId } from '../../types/contracts';
import type { ModuleId } from '../router/moduleRouter';
import { DESK_THEMES } from '../theme/deskThemes';

interface AppChromeProps {
  readonly themeId: DeskThemeId;
  readonly colorMode: DeskColorMode;
  readonly audioEnabled: boolean;
  readonly activeModuleId?: ModuleId;
  readonly onSelectModule?: (moduleId: ModuleId) => void;
  readonly headerSlot?: ReactNode;
  readonly footerStatus?: ReactNode;
  readonly onToggleAudio: () => void;
  readonly onToggleColorMode: () => void;
  readonly onShuffleTheme: () => void;
  readonly onOpenHelp: () => void;
}

export function AppChrome({
  themeId,
  colorMode,
  audioEnabled,
  activeModuleId = 'bookshelf',
  onSelectModule,
  headerSlot,
  footerStatus,
  onToggleAudio,
  onToggleColorMode,
  onShuffleTheme,
  onOpenHelp,
}: AppChromeProps) {
  const theme = DESK_THEMES[themeId];
  const nextModeLabel = colorMode === 'light' ? '다크' : '라이트';

  return (
    <>
      <header
        className="pointer-events-none fixed top-2.5 left-2.5 z-20 flex items-center gap-1.5 sm:top-4 sm:left-6 sm:gap-3"
        style={{ color: theme.ink }}
      >
        <h1 className="text-[17px] font-semibold tracking-[-0.03em] sm:text-[19px]">
          비우어
        </h1>

        {onSelectModule && (
          <nav aria-label="이완 공간 전환" className="pointer-events-auto flex items-center gap-1 sm:gap-2">
            {(
              [
                { id: 'bookshelf', label: '책장' },
                { id: 'catbox', label: '고양이' },
              ] as const
            ).map((item) => {
              const active = activeModuleId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onSelectModule(item.id)}
                  style={{
                    borderColor: active ? theme.ink : 'transparent',
                    color: active ? theme.ink : theme.inkMuted,
                  }}
                  className={`desk-ink-action min-h-9 border-b-[1.5px] px-0.5 text-sm tracking-tight sm:px-1 ${
                    active ? 'font-semibold' : 'font-normal'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        )}
      </header>

      <div
        role="region"
        aria-label="화면 설정 및 안내"
        style={{ color: theme.ink }}
        className="fixed top-2.5 right-2 z-20 flex items-center gap-0.5 sm:top-4 sm:right-6 sm:gap-2.5"
      >
        {headerSlot}

        <button
          type="button"
          onClick={onToggleAudio}
          aria-pressed={audioEnabled}
          aria-label={audioEnabled ? '소리 끄기' : '소리 켜기'}
          title={audioEnabled ? '소리 켜짐 · 눌러서 음소거' : '소리 꺼짐 · 눌러서 소리 켜기'}
          style={{ color: audioEnabled ? theme.ink : theme.inkMuted }}
          className="desk-ink-action flex h-9 w-7 items-center justify-center sm:w-9"
        >
          <svg
            aria-hidden="true"
            width="17"
            height="17"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.65"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M2.5 6.2H5.1L8.4 3.4V12.6L5.1 9.8H2.5V6.2Z" />
            {audioEnabled ? (
              <>
                <path d="M10.7 5.7C11.4 6.4 11.7 7.2 11.7 8C11.7 8.8 11.4 9.6 10.7 10.3" />
                <path d="M12.6 4.1C13.7 5.2 14.3 6.5 14.3 8C14.3 9.5 13.7 10.8 12.6 11.9" />
              </>
            ) : (
              <path d="M11 5.6L14.2 10.4M14.2 5.6L11 10.4" />
            )}
          </svg>
        </button>

        <button
          type="button"
          onClick={onToggleColorMode}
          aria-label={colorMode === 'light' ? '다크 모드로 전환' : '라이트 모드로 전환'}
          style={{ color: theme.ink }}
          className="desk-ink-action min-h-9 px-0.5 text-sm font-medium sm:px-1.5"
        >
          {nextModeLabel}
        </button>

        <button
          type="button"
          onClick={onShuffleTheme}
          aria-label="바탕 색 바꾸기"
          title={`${theme.labelKo} · 눌러서 색 바꾸기`}
          className="desk-ink-action flex h-9 w-7 items-center justify-center sm:w-9"
        >
          <span
            aria-hidden="true"
            className="desk-paint-dab block h-4 w-4 rounded-full transition-transform hover:scale-110"
            style={{
              backgroundColor: theme.bg,
              boxShadow: `inset 0 0 0 1.5px ${theme.ink}66, 1.5px 2px 0 ${theme.shadow}`,
            }}
          />
        </button>

        <button
          type="button"
          onClick={onOpenHelp}
          aria-label="비우어 안내와 데이터 관리"
          style={{ color: theme.ink }}
          className="desk-ink-action flex h-9 w-7 items-center justify-center text-[15px] font-semibold sm:w-9"
        >
          ?
        </button>
      </div>

      {footerStatus && (
        <div
          role="status"
          aria-live="polite"
          style={{ color: theme.ink }}
          className="pointer-events-none fixed bottom-3.5 left-1/2 z-10 -translate-x-1/2 sm:bottom-5"
        >
          {footerStatus}
        </div>
      )}
    </>
  );
}
