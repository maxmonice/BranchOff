import { useEffect, useRef, type MouseEvent } from 'react';

/**
 * Drives a native <dialog> (focus trap, Esc and inert background come free).
 * Spread `props` onto the dialog; `onClose` fires on Esc, backdrop click or close().
 */
export function useModal(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return {
    ref,
    onClose,
    onClick: (e: MouseEvent<HTMLDialogElement>) => e.target === ref.current && ref.current?.close(),
  };
}
