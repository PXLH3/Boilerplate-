import type { ComponentProps } from "react";
import { cn } from "../lib/utils.ts";

const fieldClasses =
  "w-full rounded-md border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-50";

/** Single-line text field. */
export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(fieldClasses, "min-h-9", className)} {...props} />;
}

/** Multi-line text field. */
export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(fieldClasses, "min-h-28", className)} {...props} />;
}

/** Native select, which works well on phones and with screen readers. */
export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select className={cn(fieldClasses, "min-h-9", className)} {...props} />;
}
