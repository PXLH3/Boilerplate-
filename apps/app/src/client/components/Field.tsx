import type { ReactNode } from "react";

interface FieldProps {
  label: string;
  hint?: string;
  /** The field itself. The label wraps it, so it needs no id. */
  children: ReactNode;
}

/** Form field with its label and an optional hint. */
export function Field({ label, hint, children }: FieldProps) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is passed as a child.
    <label className="block space-y-1.5 text-sm font-medium">
      <span>{label}</span>
      {children}
      {hint && <span className="block font-normal text-muted-foreground">{hint}</span>}
    </label>
  );
}
