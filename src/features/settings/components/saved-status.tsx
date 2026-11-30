import type { ReactNode } from "react";

/**
 * "Saved" message next to a Save button. The role="status" region is always
 * on the page (only its text changes), so screen readers reliably announce it.
 */
export function SavedStatus({ show, children }: { show: boolean; children: ReactNode }) {
  return (
    <p role="status" className="flex items-center gap-1 text-nav text-positive">
      {show && (
        <>
          <span aria-hidden="true">✓</span>
          {children}
        </>
      )}
    </p>
  );
}
