import { Dialog } from "@headlessui/react";
import type { MutableRefObject, ReactNode } from "react";

/** A box on top of the page. Tapping next to it closes it. */
export function Modal({
  title,
  titleRef,
  onClose,
  children,
}: {
  title?: string;
  /** gives the title the focus, instead of the first button or field */
  titleRef?: MutableRefObject<HTMLHeadingElement | null>;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog
      open={true}
      onClose={onClose}
      aria-label={title ? undefined : "Message"}
      initialFocus={titleRef}
      className="relative z-50"
    >
      <div className="fixed inset-0 bg-black/40" aria-hidden="true" />
      <div className="fixed inset-0 overflow-y-auto">
        <div className="flex min-h-full items-center justify-center p-4">
          <Dialog.Panel className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-5 shadow-xl dark:bg-[#2b323a]">
            {title && (
              <Dialog.Title
                as="h3"
                ref={titleRef}
                tabIndex={titleRef && -1}
                className="break-words text-xl font-bold outline-none"
              >
                {title}
              </Dialog.Title>
            )}
            {children}
          </Dialog.Panel>
        </div>
      </div>
    </Dialog>
  );
}
