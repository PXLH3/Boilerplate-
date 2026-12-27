import type { ComponentProps } from "react";
import { cn } from "../lib/utils.ts";

/** Small label for a status or a plan. */
export function Badge({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      className={cn("inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium", className)}
      {...props}
    />
  );
}
