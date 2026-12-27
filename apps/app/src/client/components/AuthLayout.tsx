import { site } from "@repo/config/site";
import { setLocale } from "@repo/i18n/runtime";
import { Card } from "@repo/ui/card";
import type { ReactNode } from "react";
import { LanguageSelect } from "./LanguageSelect.tsx";

/** Frame of the pages open to visitors, such as sign-in. */
export function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 p-4">
      <title>{title}</title>
      <div className="flex items-center justify-between">
        <span className="font-semibold">{site.name}</span>
        <LanguageSelect onSelect={(locale) => setLocale(locale)} />
      </div>
      <Card>
        <h1 className="mb-6 text-xl font-semibold">{title}</h1>
        {children}
      </Card>
    </main>
  );
}
