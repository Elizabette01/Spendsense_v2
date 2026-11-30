import { Button } from "@/components/ui/button";

/**
 * A section's Save button. Disabled while there's nothing to save and while
 * saving; shows a spinner and "Saving…" in the meantime.
 */
export function SaveButton({ pending, disabled }: { pending: boolean; disabled: boolean }) {
  return (
    <Button type="submit" disabled={pending || disabled}>
      {pending ? (
        <>
          <span
            aria-hidden="true"
            className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent"
          />
          Saving…
        </>
      ) : (
        "Save"
      )}
    </Button>
  );
}
