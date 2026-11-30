"use client";

import { useActionState, useEffect, useRef, useState } from "react";

import { FormAlert } from "@/components/ui/form-alert";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { SettingsSection } from "@/components/ui/settings-section";

import { updateProfileName, type ProfileState } from "../actions/update-profile";
import { NAME_MAX_LENGTH } from "../actions/state";
import { SaveButton } from "./save-button";
import { SavedStatus } from "./saved-status";

const initialState: ProfileState = { status: "idle" };

/**
 * Settings → Profile. The name can be changed; the email is shown read-only
 * (`readOnly`, so it can still be focused and copied, but not edited).
 */
export function ProfileForm({ name, email }: { name: string; email: string }) {
  const [value, setValue] = useState(name);
  // The last name the server accepted: Save stays off until the field differs
  const [saved, setSaved] = useState(name);

  const [state, formAction, pending] = useActionState(
    async (previous: ProfileState, formData: FormData) => {
      const result = await updateProfileName(previous, formData);
      if (result.status === "done") setSaved(String(formData.get("name") ?? "").trim());
      return result;
    },
    initialState,
  );

  const formRef = useRef<HTMLFormElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);

  // After a failed save, focus the field with the error, else the alert
  useEffect(() => {
    if (state.status !== "error") return;
    const firstInvalid = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    (firstInvalid ?? alertRef.current)?.focus();
  }, [state]);

  const changed = value.trim() !== saved;
  const error = state.status === "error" ? state : null;

  return (
    <SettingsSection id="profile-heading" title="Profile">
      <form ref={formRef} action={formAction} className="flex flex-col gap-4">
        {error && (
          <FormAlert tone="error" ref={alertRef}>
            {error.message}
          </FormAlert>
        )}

        <div className="flex max-w-200 flex-col gap-4">
          <FormField id="profile-name" label="Name" error={error?.fieldErrors?.name?.[0]}>
            {(control) => (
              <Input
                {...control}
                name="name"
                autoComplete="name"
                maxLength={NAME_MAX_LENGTH}
                required
                value={value}
                onChange={(event) => setValue(event.target.value)}
              />
            )}
          </FormField>

          <FormField id="profile-email" label="Email address" hint="Email can't be changed yet.">
            {(control) => (
              <Input
                {...control}
                type="email"
                value={email}
                readOnly
                className="bg-background text-foreground-muted"
              />
            )}
          </FormField>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <SaveButton pending={pending} disabled={!changed} />
          <SavedStatus show={state.status === "done" && !changed}>Name updated</SavedStatus>
        </div>
      </form>
    </SettingsSection>
  );
}
