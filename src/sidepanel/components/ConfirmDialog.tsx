import { useModal } from '../hooks/useModal';

interface Props {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Confirmation for destructive actions. Cancel is the default focus. */
export function ConfirmDialog({ open, title, body, confirmLabel, onConfirm, onCancel }: Props) {
  const modal = useModal(open, onCancel);
  return (
    <dialog className="modal" aria-labelledby="confirm-title" {...modal}>
      <div className="modal__body">
        <h2 id="confirm-title">{title}</h2>
        <p>{body}</p>
        <div className="modal__foot">
          <button className="btn" autoFocus onClick={onCancel}>Keep it</button>
          <button className="btn btn--danger" onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </dialog>
  );
}
