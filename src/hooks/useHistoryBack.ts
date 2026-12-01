import { useEffect, useRef } from 'react';
import { pushBackHandler } from '@/src/lib/backStack';

/**
 * Registers an overlay/modal/sheet on the browser History stack while `isOpen` is true.
 * Pressing Android Back or swiping from the left edge in iOS closes it via `onClose`
 * instead of exiting the PWA. Closing via UI buttons cleans up the pushed history entry.
 */
export function useHistoryBack(isOpen: boolean, onClose: () => void) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    const cleanup = pushBackHandler(() => {
      onCloseRef.current();
    });
    return cleanup;
  }, [isOpen]);
}
