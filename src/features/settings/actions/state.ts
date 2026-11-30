/** What every Settings action returns to its form (via useActionState). */
export type SettingsActionState<Field extends string = string> =
  | { status: "idle" }
  | {
      status: "error";
      message: string;
      fieldErrors?: Partial<Record<Field, string[]>>;
    }
  | { status: "done" };

export const IDLE: SettingsActionState = { status: "idle" };

/** Longest name accepted (the form's maxLength uses it too). */
export const NAME_MAX_LENGTH = 100;
