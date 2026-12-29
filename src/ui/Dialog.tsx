import { useCallback, type ReactNode } from 'react';

interface Props {
  title: string;
  children: ReactNode;
  onClose(): void;
  /** The main action. Without it the dialog only informs. */
  action?: { label: string; danger?: boolean; run(): void };
}

export function Dialog({ title, children, onClose, action }: Props) {
  const open = useCallback((element: HTMLDialogElement | null) => element?.showModal(), []);
  return (
    <dialog ref={open} className="dialog" aria-label={title} onClose={onClose}>
      <h2>{title}</h2>
      {children}
      <form method="dialog" className="dialog-actions">
        <button className="button">{action ? 'Cancel' : 'Close'}</button>
        {action && (
          <button className={`button ${action.danger ? 'danger' : 'primary'}`} onClick={action.run}>
            {action.label}
          </button>
        )}
      </form>
    </dialog>
  );
}
