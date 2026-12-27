import { m } from "@repo/i18n/messages";
import { Button } from "@repo/ui/button";
import { Page } from "../components/Page.tsx";

/** Shown for an unknown address. */
export function NotFoundPage() {
  return (
    <Page title={m.not_found_title()}>
      <p>{m.error_page_not_found()}</p>
    </Page>
  );
}

/** Shown when a page crashes, instead of a white screen. The router logs the error. */
export function ErrorPage() {
  return (
    <main className="mx-auto max-w-md p-8">
      <Page title={m.error_page_title()}>
        <p>{m.error_unknown()}</p>
        <Button onClick={() => window.location.reload()}>{m.common_retry()}</Button>
      </Page>
    </main>
  );
}
