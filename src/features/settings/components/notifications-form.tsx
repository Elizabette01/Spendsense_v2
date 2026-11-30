"use client";

import { startTransition, useActionState, useState } from "react";

import { FormAlert } from "@/components/ui/form-alert";
import { SettingsSection } from "@/components/ui/settings-section";
import { Toggle } from "@/components/ui/toggle";

import {
  saveNotificationPreferences,
  type NotificationPreferencesState,
} from "../actions/notification-preferences";
import type { NotificationChoices } from "../queries";

type Key = keyof NotificationChoices;

const NOTIFICATIONS: { key: Key; label: string }[] = [
  { key: "monthlyUploadReminder", label: "Monthly statement upload reminder" },
  { key: "spendingSpikeAlerts", label: "Unusual spending spike alerts" },
  { key: "monthlySummary", label: "Monthly summary report" },
];

type Change = { key: Key; choices: NotificationChoices };

const initialState: NotificationPreferencesState = { status: "idle" };

/**
 * Settings → Notifications. Each switch saves as soon as it changes.
 * The switch flips straight away; if saving fails it flips back and an
 * alert explains. Changes are saved one after another, in order.
 * Nothing is emailed yet, and the helper text says so.
 */
export function NotificationsForm({ initial }: { initial: NotificationChoices }) {
  const [choices, setChoices] = useState(initial);
  const [saving, setSaving] = useState<Key | null>(null);

  const [state, save] = useActionState(async (_previous: NotificationPreferencesState, change: Change) => {
    setSaving(change.key);
    const formData = new FormData();
    for (const { key } of NOTIFICATIONS) formData.set(key, change.choices[key] ? "on" : "off");

    const result = await saveNotificationPreferences(initialState, formData);
    if (result.status !== "done") {
      // Put back only the switch that failed
      setChoices((current) => ({ ...current, [change.key]: !change.choices[change.key] }));
    }
    setSaving(null);
    return result;
  }, initialState);

  function toggle(key: Key, checked: boolean) {
    const next = { ...choices, [key]: checked };
    setChoices(next);
    startTransition(() => save({ key, choices: next }));
  }

  return (
    <SettingsSection id="notifications-heading" title="Notifications">
      <p className="text-nav text-foreground-muted">
        We&apos;ll start sending these soon. Your choices are saved now.
      </p>

      {state.status === "error" && <FormAlert tone="error">{state.message}</FormAlert>}

      <ul className="flex flex-col gap-4">
        {NOTIFICATIONS.map(({ key, label }) => {
          const labelId = `notify-${key}`;
          const busy = saving === key;
          return (
            <li key={key} className="flex items-center justify-between gap-4">
              <span id={labelId} className="text-body text-foreground">
                {label}
              </span>
              <span className="flex items-center gap-3">
                {busy && (
                  <span className="text-label text-foreground-muted" aria-hidden="true">
                    Saving…
                  </span>
                )}
                <Toggle
                  checked={choices[key]}
                  onCheckedChange={(checked) => toggle(key, checked)}
                  aria-labelledby={labelId}
                  aria-busy={busy || undefined}
                />
              </span>
            </li>
          );
        })}
      </ul>
    </SettingsSection>
  );
}
