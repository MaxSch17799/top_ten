import { useEffect, useRef, type ReactNode } from 'react';
export default function Dialog({
  title,
  close,
  closeLabel,
  children,
}: {
  title: string;
  close(): void;
  closeLabel: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="sea-dialog"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="sea-dialog-heading">
        <h2>{title}</h2>
        <button type="button" aria-label={closeLabel} onClick={close}>
          ×
        </button>
      </div>
      {children}
    </dialog>
  );
}
