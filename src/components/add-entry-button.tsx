import type { ComponentProps } from "react";
import { JournalIcon } from "./journal-icon";

export function AddEntryButton({ label, ...props }: ComponentProps<"button"> & { label: string }) {
  return <button type="button" className="primary quick-add" aria-label={label} {...props}>
    <JournalIcon name="add" /><span>{label}</span>
  </button>;
}
