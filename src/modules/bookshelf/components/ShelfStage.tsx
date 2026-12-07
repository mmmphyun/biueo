import { useCallback, useEffect, useRef, useState } from 'react';
import { CanvasStageShell } from '../../../shared/ui/CanvasStageShell';
import type {
  BookModel,
  DeskThemeId,
  DetectedOrder,
  ShelfEngineController,
  ShelfEngineSnapshot,
  ShelfVolume,
  UserPreferences,
} from '../../../types/contracts';
import { createShelfEngine } from '../shelfEngine';

interface ShelfStageProps {
  readonly volume: ShelfVolume;
  readonly volumeRevision: number;
  readonly initialPreferences: UserPreferences;
  readonly themeId: DeskThemeId;
  readonly audioEnabled: boolean;
  readonly motionShakeEnabled: boolean;
  readonly controllerRef: React.RefObject<ShelfEngineController | null>;
  readonly onStateChange: (snapshot: ShelfEngineSnapshot) => void;
  readonly onBookTap: (bookId: string) => void;
  readonly onShelfCommit: (books: BookModel[]) => void;
  readonly onTidyComplete: (orders: DetectedOrder[]) => void;
}

export function ShelfStage({
  volume,
  volumeRevision,
  initialPreferences,
  themeId,
  audioEnabled,
  motionShakeEnabled,
  controllerRef,
  onStateChange,
  onBookTap,
  onShelfCommit,
  onTidyComplete,
}: ShelfStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mountedVolumeKeyRef = useRef<string>(`${volume.id}:${volumeRevision}`);
  const announceSeqRef = useRef(0);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  const callbacksRef = useRef({
    onStateChange,
    onBookTap,
    onShelfCommit,
    onTidyComplete,
  });
  callbacksRef.current = {
    onStateChange,
    onBookTap,
    onShelfCommit,
    onTidyComplete,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = createShelfEngine({
      onStateChange: (snap) => callbacksRef.current.onStateChange(snap),
      onBookTap: (id) => callbacksRef.current.onBookTap(id),
      onShelfCommit: (books) => callbacksRef.current.onShelfCommit(books),
      onTidyComplete: (orders) => callbacksRef.current.onTidyComplete(orders),
      onAnnounce: (message) => {
        // 동일 문구가 연속으로 와도 스크린리더 라이브 리전이 다시 읽도록 비가시 문자를 번갈아 붙인다.
        announceSeqRef.current += 1;
        const suffix = announceSeqRef.current % 2 === 0 ? '' : '\u200B';
        setLiveAnnouncement(`${message}${suffix}`);
      },
    });

    controllerRef.current = engine;
    mountedVolumeKeyRef.current = `${volume.id}:${volumeRevision}`;
    engine.mount(canvas, volume, initialPreferences);

    return () => {
      engine.unmount();
      controllerRef.current = null;
    };
    // 최초 마운트 시 1회만 엔진을 바인딩한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const engine = controllerRef.current;
    if (!engine) return;
    const nextKey = `${volume.id}:${volumeRevision}`;
    if (mountedVolumeKeyRef.current !== nextKey) {
      mountedVolumeKeyRef.current = nextKey;
      engine.loadVolume(volume);
    }
  }, [controllerRef, volume, volumeRevision]);

  useEffect(() => {
    controllerRef.current?.setTheme(themeId);
  }, [controllerRef, themeId]);

  useEffect(() => {
    controllerRef.current?.setAudioEnabled(audioEnabled);
  }, [controllerRef, audioEnabled]);

  useEffect(() => {
    controllerRef.current?.setMotionShakeEnabled(motionShakeEnabled);
  }, [controllerRef, motionShakeEnabled]);

  const handlePauseChange = useCallback(
    (paused: boolean) => {
      const engine = controllerRef.current;
      if (!engine) return;
      if (paused) engine.pause();
      else engine.resume();
    },
    [controllerRef]
  );

  return (
    <CanvasStageShell onPauseChange={handlePauseChange}>
      <p id="shelf-kbd-instructions" className="sr-only">
        유리문이 닫혀 있을 때 Space로 책장을 흔들고 Enter로 문을 엽니다. 문이 열리면 방향키로 책을 고르고 Space로 집거나 꽂으며, M으로 메모를 열고 Backspace로 책상에 내려놓습니다.
      </p>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>
      <canvas
        ref={canvasRef}
        tabIndex={0}
        role="application"
        aria-roledescription="인터랙티브 책장"
        aria-label="생각을 비우는 원목 책장"
        aria-describedby="shelf-kbd-instructions"
        className="shelf-canvas-focus block h-full w-full select-none"
      />
    </CanvasStageShell>
  );
}
