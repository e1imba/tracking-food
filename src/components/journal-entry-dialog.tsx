"use client";

import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "./ui/dialog";

function revealFocusedField(dialog: HTMLDivElement) {
  const scroll = dialog.querySelector<HTMLElement>(".form-scroll");
  const field = document.activeElement;
  if (!scroll || !field || !scroll.contains(field)) return;
  const pane = scroll.getBoundingClientRect();
  const bounds = field.getBoundingClientRect();
  const padding = 8;
  const dropdown = field.matches('input[aria-expanded="true"]')
    ? field.closest(".autocomplete")?.querySelector(".autocomplete-dropdown")
    : null;
  const firstOption = dropdown?.querySelector('[role="option"]');
  const bottom = dropdown && firstOption && getComputedStyle(dropdown).position === "static"
    ? Math.min(firstOption.getBoundingClientRect().bottom, bounds.top + pane.height - 2 * padding)
    : bounds.bottom;
  if (bounds.top < pane.top + padding || bounds.height > pane.height - 2 * padding) {
    scroll.scrollTop += bounds.top - pane.top - padding;
  } else if (bottom > pane.bottom - padding) {
    scroll.scrollTop += bottom - pane.bottom + padding;
  }
}

export function JournalEntryDialogContent({ children, onCloseAutoFocus }: {
  children: ReactNode;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const dialog = useRef<HTMLDivElement>(null);
  const attachDialog = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    dialog.current = element;
    const viewport = window.visualViewport;
    const updateViewport = () => {
      if (!viewport) return;
      element.style.setProperty("--visible-height", `${viewport.height}px`);
      element.style.setProperty("--visible-top", `${viewport.offsetTop}px`);
      revealFocusedField(element);
    };
    updateViewport();
    viewport?.addEventListener("resize", updateViewport);
    viewport?.addEventListener("scroll", updateViewport);
    return () => {
      dialog.current = null;
      viewport?.removeEventListener("resize", updateViewport);
      viewport?.removeEventListener("scroll", updateViewport);
    };
  }, []);

  return <DialogContent ref={attachDialog} className="entry-dialog" onCloseAutoFocus={onCloseAutoFocus}
    onInteractOutside={event => event.preventDefault()}
    onOpenAutoFocus={event => {
      const headerSave = dialog.current?.querySelector(".entry-save-mobile");
      const selector = headerSave?.getClientRects().length ? "h2" : '[data-entry-autofocus], input[name="name"]';
      const target = dialog.current?.querySelector<HTMLElement>(selector);
      if (target) {
        event.preventDefault();
        target.focus({ preventScroll: true });
      }
    }}
    onFocusCapture={event => revealFocusedField(event.currentTarget)}
    onInput={event => {
      if (event.target instanceof HTMLInputElement && event.target.getAttribute("role") === "combobox") {
        const element = event.currentTarget;
        requestAnimationFrame(() => {
          if (element.isConnected) revealFocusedField(element);
        });
      }
    }}>
    {children}
  </DialogContent>;
}

type JournalFormControls = {
  onClose: () => void;
  onDirtyChange: (dirty: boolean) => void;
  onSavingChange: (saving: boolean) => void;
  onSuccess: (message: string) => void;
};
const JournalFormContext = createContext<JournalFormControls | null>(null);

export function useJournalForm() {
  const controls = useContext(JournalFormContext);
  if (!controls) throw new Error("Journal form outside editor");
  return controls;
}

export function JournalEntryEditor<Entry extends { id: string }>({ addButton, alternateAdd, renderHistory, renderForm }: {
  addButton: ReactElement;
  alternateAdd?: { label: string; icon: ReactNode; renderForm: () => ReactNode };
  renderHistory: (edit: (entry: Entry) => void) => ReactNode;
  renderForm: (entry: Entry | null) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [entry, setEntry] = useState<Entry | null>(null);
  const [alternate, setAlternate] = useState(false);
  const [message, setMessage] = useState("");
  const alternateTrigger = useRef<HTMLButtonElement>(null);
  const history = useRef<HTMLElement>(null);
  const restoredEdit = useRef<{ id: string; button: HTMLButtonElement } | null>(null);
  const dirty = useRef(false);
  const saving = useRef(false);

  const onDirtyChange = useCallback((value: boolean) => { dirty.current = value; }, []);
  const onSavingChange = useCallback((value: boolean) => { saving.current = value; }, []);

  const openEntry = useCallback((item: Entry | null) => {
    setAlternate(false);
    setEntry(item);
    setMessage("");
    setOpen(true);
  }, []);

  const close = useCallback(() => {
    if (saving.current || (dirty.current && !window.confirm("Odbaciti unete izmene?"))) return;
    dirty.current = false;
    restoredEdit.current = null;
    setOpen(false);
  }, []);

  const onSuccess = useCallback((message: string) => {
    dirty.current = false;
    restoredEdit.current = null;
    setOpen(false);
    setMessage(message);
  }, []);

  const findEditButton = useCallback((id: string) => {
    const buttons = history.current?.querySelectorAll<HTMLButtonElement>(`[data-edit-entry="${CSS.escape(id)}"]`);
    return buttons && [...buttons].find(button => button.getClientRects().length > 0);
  }, []);

  useLayoutEffect(() => {
    const restored = restoredEdit.current;
    if (open || !restored || restored.button.isConnected) return;
    // Revalidation may move a mobile row to another day after closing the dialog.
    if (document.activeElement === document.body) findEditButton(restored.id)?.focus();
    restoredEdit.current = null;
  }, [findEditButton, open, renderHistory]);

  return <>
    <section ref={history} aria-label="Privatna istorija">{renderHistory(openEntry)}</section>
    <p role="status" className="save-confirmation">{message}</p>
    <Dialog open={open} onOpenChange={next => next ? openEntry(null) : close()}>
      <div className={alternateAdd ? "entry-island entry-island-pair" : "entry-island"}>
        <DialogTrigger asChild>{addButton}</DialogTrigger>
        {alternateAdd && <button ref={alternateTrigger} type="button" className="add-meal add-alternate"
          aria-label={alternateAdd.label} aria-haspopup="dialog" aria-expanded={open && alternate} onClick={() => {
            setEntry(null);
            setAlternate(true);
            setMessage("");
            setOpen(true);
          }}>
          {alternateAdd.icon}<span role="tooltip" className="add-tooltip">{alternateAdd.label}</span>
        </button>}
      </div>
      <JournalEntryDialogContent onCloseAutoFocus={event => {
        if (alternate && alternateTrigger.current) {
          event.preventDefault();
          alternateTrigger.current.focus();
          return;
        }
        if (!entry) return;
        const button = findEditButton(entry.id);
        if (button) {
          event.preventDefault();
          button.focus();
          restoredEdit.current = { id: entry.id, button };
        }
      }}>
        {open && <JournalFormContext.Provider value={{ onClose: close, onDirtyChange, onSavingChange, onSuccess }}>
          {alternate && alternateAdd ? alternateAdd.renderForm() : renderForm(entry)}
        </JournalFormContext.Provider>}
      </JournalEntryDialogContent>
    </Dialog>
  </>;
}

export function HistoryEditButton({ id, label, onClick }: { id: string; label: string; onClick: () => void }) {
  return <button type="button" className="history-edit" data-edit-entry={id}
    aria-haspopup="dialog" aria-label={label} onClick={onClick}>Izmeni</button>;
}

export function EntryFormHeader({ title, description, saveLabel, isSubmitting, saveDisabled, onClose }: {
  title: string;
  description: string;
  saveLabel: string;
  isSubmitting: boolean;
  saveDisabled?: boolean;
  onClose: () => void;
}) {
  return <header className="panel-heading">
    <div>
      <DialogTitle tabIndex={-1}>{title}</DialogTitle>
      <DialogDescription>{description}</DialogDescription>
    </div>
    <button className="icon-button" type="button" aria-label="Zatvori unos" onClick={onClose}>×</button>
    <button className="primary entry-save-mobile" aria-label={saveLabel} disabled={isSubmitting || saveDisabled} type="submit">
      {isSubmitting ? saveLabel : "Sačuvaj"}
    </button>
  </header>;
}
