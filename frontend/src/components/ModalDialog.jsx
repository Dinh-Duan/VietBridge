import React, { useLayoutEffect, useRef } from 'react';

const focusable = 'a[href], button, input, select, textarea, [tabindex]';

export default function ModalDialog({ children, className = '', onClose, onKeyDown, returnFocusRef, ...props }) {
  const dialogRef = useRef(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const opener = returnFocusRef?.current || document.activeElement;
    dialog.showModal();
    dialog.querySelector('[data-initial-focus]')?.focus();
    return () => {
      dialog.close();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [returnFocusRef]);

  function handleKeyDown(event) {
    if (event.key === 'Tab') {
      const controls = [...event.currentTarget.querySelectorAll(focusable)].filter(
        (element) => element.tabIndex >= 0 && !element.matches(':disabled') && element.getClientRects().length > 0
      );
      const first = controls[0];
      const last = controls.at(-1);
      if (first && (event.shiftKey ? document.activeElement === first : document.activeElement === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    }
    onKeyDown?.(event);
  }

  return (
    <dialog
      {...props}
      ref={dialogRef}
      className={className}
      onKeyDown={handleKeyDown}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
    >
      {children}
    </dialog>
  );
}
