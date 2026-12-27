import type { FormEvent } from "react";

/** Reads the text fields of a submitted form, and stops the browser from reloading the page. */
export function readForm(event: FormEvent<HTMLFormElement>): (name: string) => string {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  return (name) => String(data.get(name) ?? "");
}
