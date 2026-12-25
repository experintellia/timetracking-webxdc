import { Modal } from "./Modal";

export function AlertDialog({
  title,
  message,
  onClose,
}: {
  title?: string;
  message: string;
  onClose: () => void;
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <p>{message}</p>
      <button className="btn btn-primary w-full" onClick={onClose}>
        Ok
      </button>
    </Modal>
  );
}
