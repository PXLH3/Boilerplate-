import type { ComponentProps } from "react";
import { cn } from "../lib/utils.ts";

type AlertProps = ComponentProps<"div"> & { variant?: "default" | "destructive" };

/** Message about the result of an action. Screen readers announce it. */
export function Alert({ className, variant = "default", ...props }: AlertProps) {
  return (
    <div
      role={variant === "destructive" ? "alert" : "status"}
      className={cn(
        "rounded-md border px-4 py-3 text-sm",
        variant === "destructive" && "border-destructive text-destructive",
        className,
      )}
      {...props}
    />
  );
}
