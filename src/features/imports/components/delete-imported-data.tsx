"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormAlert } from "@/components/ui/form-alert";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { SettingsRow } from "@/components/ui/settings-section";

import { deleteImportedData, type DeleteImportedDataState } from "../actions/delete-imported-data";

type Counts = { statements: number; transactions: number };
type Proof = "password" | "email";

function plural(count: number, word: string): string {
  return `${count.toLocaleString("en-GB")} ${word}${count === 1 ? "" : "s"}`;
}

/**
 * Settings → Danger zone → "Delete all imported data": the row, its button
 * and the confirm dialog. `counts` and `proof` come from getSettingsData();
 * `proof` only decides which field to show, the server checks again itself.
 *
 * No Figma frame for the dialog: built like the Delete account dialog.
 */
export function DeleteImportedDataRow({ counts, proof }: { counts: Counts; proof: Proof }) {
  const [open, setOpen] = useState(false);
  // A new key each time it opens clears old errors and typed values
  const [openCount, setOpenCount] = useState(0);
  const [deleted, setDeleted] = useState(false);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const nothingId = useId();

  const empty = counts.statements === 0;

  return (
    <>
      <SettingsRow
        title="Delete all imported data"
        description={
          <>
            <span>This will permanently remove all your statements and transactions.</span>
            {/* Always on the page; filled in after a successful delete */}
            <p
              ref={statusRef}
              tabIndex={-1}
              role="status"
              className="mt-1 text-nav text-positive focus-visible:outline-none"
            >
              {deleted && (
                <>
                  <span aria-hidden="true">✓ </span>
                  Imported data deleted
                </>
              )}
            </p>
          </>
        }
        action={
          <div className="flex flex-col items-start gap-1 sm:items-end">
            <Button
              variant="destructive-outline"
              disabled={empty}
              aria-describedby={empty ? nothingId : undefined}
              onClick={() => {
                setDeleted(false);
                setOpenCount((count) => count + 1);
                setOpen(true);
              }}
            >
              Delete data
            </Button>
            {empty && (
              <span id={nothingId} className="text-label text-foreground-muted">
                Nothing to delete yet
              </span>
            )}
          </div>
        }
      />
      {openCount > 0 && (
        <DeleteImportedDataDialog
          key={openCount}
          counts={counts}
          proof={proof}
          open={open}
          onDeleted={() => {
            setDeleted(true);
            setOpen(false);
          }}
          onClose={() => {
            setOpen(false);
            // The button is disabled once nothing is left, so focus can't go
            // back to it: put it on the success message instead
            if (statusRef.current?.textContent) statusRef.current.focus();
          }}
        />
      )}
    </>
  );
}

const initialState: DeleteImportedDataState = { status: "idle" };

function DeleteImportedDataDialog({
  counts,
  proof,
  open,
  onDeleted,
  onClose,
}: {
  counts: Counts;
  proof: Proof;
  open: boolean;
  onDeleted: () => void;
  onClose: () => void;
}) {
  const [state, formAction, pending] = useActionState(deleteImportedData, initialState);
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  // Kept in a ref so the effect below runs once per result, not per render
  const onDeletedRef = useRef(onDeleted);
  useEffect(() => {
    onDeletedRef.current = onDeleted;
  });

  useEffect(() => {
    if (state.status === "done") {
      onDeletedRef.current();
    } else if (state.status === "error") {
      // After a failed submit, focus the field with the error, else the alert
      const firstInvalid = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
      (firstInvalid ?? alertRef.current)?.focus();
    }
  }, [state]);

  const errors = state.status === "error" ? state.fieldErrors : undefined;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Delete all imported data?"
      // Safe default: Cancel, never the destructive button
      initialFocusRef={cancelRef}
      footer={
        <>
          <Button ref={cancelRef} variant="outline" onClick={onClose}>
            Cancel
          </Button>
          {/* Sits outside the <form> (in the footer), so it's linked by form= */}
          <Button type="submit" form={formId} variant="destructive" disabled={pending}>
            {pending ? (
              <>
                <span
                  aria-hidden="true"
                  className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent"
                />
                Deleting…
              </>
            ) : (
              "Delete data"
            )}
          </Button>
        </>
      }
    >
      <form ref={formRef} id={formId} action={formAction} className="flex flex-col gap-5">
        <p className="text-body text-foreground">
          This permanently removes {plural(counts.statements, "statement")} and{" "}
          {plural(counts.transactions, "transaction")}. Your account, category corrections and
          settings are kept. This can&apos;t be undone.
        </p>

        {state.status === "error" && (
          <FormAlert tone="error" ref={alertRef}>
            {/* Server message, shown as-is */}
            {state.message}
          </FormAlert>
        )}

        {proof === "password" ? (
          <FormField
            id="delete-data-password"
            label="Enter your password to confirm"
            error={errors?.password?.[0]}
          >
            {(control) => (
              <PasswordInput {...control} name="password" autoComplete="current-password" required />
            )}
          </FormField>
        ) : (
          <FormField
            id="delete-data-confirm-email"
            label="Type your account email to confirm"
            error={errors?.confirmEmail?.[0]}
          >
            {(control) => (
              <Input {...control} name="confirmEmail" type="email" autoComplete="off" required />
            )}
          </FormField>
        )}
      </form>
    </Dialog>
  );
}
