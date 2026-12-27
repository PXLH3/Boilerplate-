import { m } from "@repo/i18n/messages";
import { Button } from "@repo/ui/button";
import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ErrorAlert } from "./ErrorAlert.tsx";

/** Page of the app: its title, for the page and the browser tab, and its content. */
export function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-6">
      <title>{title}</title>
      <h1 className="text-2xl font-semibold">{title}</h1>
      {children}
    </div>
  );
}

interface LoadedProps<T> {
  query: UseQueryResult<T>;
  children: (data: T) => ReactNode;
}

/** Shows the data of a request, or its loading and error states with a way to try again. */
export function Loaded<T>({ query, children }: LoadedProps<T>) {
  if (query.data !== undefined) return children(query.data);
  if (query.isPending) return <p className="text-muted-foreground">{m.common_loading()}</p>;
  return (
    <div className="space-y-3">
      <ErrorAlert error={query.error} />
      <Button variant="outline" onClick={() => query.refetch()}>
        {m.common_retry()}
      </Button>
    </div>
  );
}
