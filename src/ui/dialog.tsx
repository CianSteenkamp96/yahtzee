import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

type Props = {
  label: string;
  /** Escape, or the back button where the browser closes it. Not when its page takes it away. */
  onClose: () => void;
  /** A few choices, near your thumb on a phone. */
  isSheet?: boolean;
  children: ComponentChildren;
};

/** What lies over the page until you answer. Give it a `key` if another one can take its place. */
export function Dialog({ label, onClose, isSheet, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const isGone = useRef(false);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => {
      isGone.current = true;
      // Gives the focus back to where it was.
      element?.close();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      class={`dialog ${isSheet ? 'dialog-sheet' : ''}`}
      aria-label={label}
      onClose={() => isGone.current || onClose()}
    >
      {children}
    </dialog>
  );
}
