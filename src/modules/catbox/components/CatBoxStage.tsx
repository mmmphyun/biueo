import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { CanvasStageShell } from '../../../shared/ui/CanvasStageShell';
import type { DeskThemeId } from '../../../types/contracts';
import {
  createCatBoxEngine,
  type CatBoxEngineController,
  type CatBoxEngineSnapshot,
} from '../catEngine';

interface CatBoxStageProps {
  readonly themeId: DeskThemeId;
  readonly audioEnabled: boolean;
  readonly controllerRef: RefObject<CatBoxEngineController | null>;
  readonly onSnapshotChange: (snapshot: CatBoxEngineSnapshot) => void;
  readonly onFirstInteraction: () => void;
}

export function CatBoxStage({
  themeId,
  audioEnabled,
  controllerRef,
  onSnapshotChange,
  onFirstInteraction,
}: CatBoxStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const announceSeqRef = useRef(0);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  const callbacksRef = useRef({
    onSnapshotChange,
    onFirstInteraction,
  });
  callbacksRef.current = {
    onSnapshotChange,
    onFirstInteraction,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = createCatBoxEngine({
      onSnapshotChange: (snap) => callbacksRef.current.onSnapshotChange(snap),
      onFirstInteraction: () => callbacksRef.current.onFirstInteraction(),
      onAnnounce: (message) => {
        announceSeqRef.current += 1;
        const suffix = announceSeqRef.current % 2 === 0 ? '' : '\u200B';
        setLiveAnnouncement(`${message}${suffix}`);
      },
    });

    controllerRef.current = engine;
    engine.mount(canvas, themeId, audioEnabled);

    return () => {
      engine.unmount();
      controllerRef.current = null;
    };
    // 최초 마운트 시 1회만 엔진을 바인딩한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    controllerRef.current?.setTheme(themeId);
  }, [controllerRef, themeId]);

  useEffect(() => {
    controllerRef.current?.setAudioEnabled(audioEnabled);
  }, [controllerRef, audioEnabled]);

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
      <p id="catbox-kbd-instructions" className="sr-only">
        숫자 키 1부터 5를 짧게 누르면 인형이 살짝 빼꼼하고, 길게 누르면 끝까지 올라옵니다. Space 또는 Enter로 고양이를 재우거나 깨울 수 있습니다.
      </p>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>
      <canvas
        ref={canvasRef}
        tabIndex={0}
        role="application"
        aria-roledescription="고양이 두더지 상자"
        aria-label="나무 발판을 눌러 고양이와 노는 원목 상자"
        aria-describedby="catbox-kbd-instructions"
        className="shelf-canvas-focus block h-full w-full touch-none select-none"
      />
    </CanvasStageShell>
  );
}
