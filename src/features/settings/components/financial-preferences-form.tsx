"use client";

import { useActionState, useEffect, useRef, useState } from "react";

import { FormAlert } from "@/components/ui/form-alert";
import { FormField } from "@/components/ui/form-field";
import { Input, inputStyles } from "@/components/ui/input";
import { SettingsSection } from "@/components/ui/settings-section";
import { GOALS, type GoalValue } from "@/lib/financial-preferences/goals";

import {
  saveFinancialPreferences,
  type FinancialPreferencesState,
} from "../actions/financial-preferences";
import { SaveButton } from "./save-button";
import { SavedStatus } from "./saved-status";

const initialState: FinancialPreferencesState = { status: "idle" };

type Values = { income: string; goal: string };

/**
 * Settings → Financial preferences: monthly income (whole pounds, optional),
 * main goal (the same four as onboarding, or "Not set") and the currency,
 * which is read-only (GBP only). One Save button for the section.
 */
export function FinancialPreferencesForm({
  monthlyIncomePounds,
  goal,
}: {
  monthlyIncomePounds: number | null;
  goal: GoalValue | null;
}) {
  const start: Values = { income: monthlyIncomePounds?.toString() ?? "", goal: goal ?? "" };
  const [values, setValues] = useState<Values>(start);
  const [saved, setSaved] = useState<Values>(start);

  const [state, formAction, pending] = useActionState(
    async (previous: FinancialPreferencesState, formData: FormData) => {
      const result = await saveFinancialPreferences(previous, formData);
      if (result.status === "done") {
        setSaved({
          income: String(formData.get("monthlyIncome") ?? "").trim(),
          goal: String(formData.get("goal") ?? ""),
        });
      }
      return result;
    },
    initialState,
  );

  const formRef = useRef<HTMLFormElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.status !== "error") return;
    const firstInvalid = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    (firstInvalid ?? alertRef.current)?.focus();
  }, [state]);

  const changed = values.income.trim() !== saved.income || values.goal !== saved.goal;
  const error = state.status === "error" ? state : null;

  return (
    <SettingsSection id="financial-heading" title="Financial preferences">
      <form ref={formRef} action={formAction} className="flex flex-col gap-4">
        {error && (
          <FormAlert tone="error" ref={alertRef}>
            {error.message}
          </FormAlert>
        )}

        <div className="flex max-w-200 flex-col gap-4">
          <FormField
            id="pref-income"
            label="Monthly income"
            hint="Used to compare your spending with your income. Only you can see this."
            error={error?.fieldErrors?.monthlyIncome?.[0]}
          >
            {(control) => (
              <div className="relative">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-nav text-foreground-muted"
                >
                  £
                </span>
                <Input
                  {...control}
                  name="monthlyIncome"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={20}
                  className="pl-7"
                  value={values.income}
                  onChange={(event) => setValues({ ...values, income: event.target.value })}
                />
              </div>
            )}
          </FormField>

          <FormField id="pref-goal" label="Primary financial goal" error={error?.fieldErrors?.goal?.[0]}>
            {(control) => (
              <select
                {...control}
                name="goal"
                value={values.goal}
                onChange={(event) => setValues({ ...values, goal: event.target.value })}
                // A <select> ignores line-height: match the text inputs' height
                className={`${inputStyles} h-11.5`}
              >
                <option value="">Not set</option>
                {GOALS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.title}
                  </option>
                ))}
              </select>
            )}
          </FormField>

          <FormField id="pref-currency" label="Currency" hint="Only GBP is supported for now.">
            {(control) => (
              <Input {...control} value="GBP (£)" readOnly className="bg-background text-foreground-muted" />
            )}
          </FormField>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <SaveButton pending={pending} disabled={!changed} />
          <SavedStatus show={state.status === "done" && !changed}>Preferences saved</SavedStatus>
        </div>
      </form>
    </SettingsSection>
  );
}
