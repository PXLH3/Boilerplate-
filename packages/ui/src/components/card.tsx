import type { ComponentProps } from "react";
import { cn } from "../lib/utils.ts";

/** Framed block that groups related content. */
export function Card({ className, ...props }: ComponentProps<"section">) {
  return <section className={cn("rounded-lg border bg-card p-6", className)} {...props} />;
}

/** Title of a card. */
export function CardTitle({ className, ...props }: ComponentProps<"h2">) {
  return <h2 className={cn("mb-4 text-lg font-semibold", className)} {...props} />;
}
