import { Modal } from "./Modal";

/** Asks before something is deleted. */
export function ConfirmDialog({
  title,
  message,
  confirm,
  onAnswer,
}: {
  title: string;
  message: string;
  /** what the button says that does it */
  confirm: string;
  onAnswer: (confirmed: boolean) => void;
}) {
  return (
    <Modal title={title} onClose={() => onAnswer(false)}>
      <p>{message}</p>
      <div className="flex gap-2">
        <button className="btn flex-1" onClick={() => onAnswer(false)}>
          Cancel
        </button>
        <button
          className="btn-danger btn flex-1"
          onClick={() => onAnswer(true)}
        >
          {confirm}
        </button>
      </div>
    </Modal>
  );
}
