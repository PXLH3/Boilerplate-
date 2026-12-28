import { m } from "@repo/i18n/messages";
import { FilesCard } from "../../client/components/FilesCard.tsx";
import { Page } from "../../client/components/Page.tsx";
import { useAccount } from "../../client/hooks/use-account.ts";

/** Home page of the app. Replace the files with the main feature of this SaaS. */
export function DashboardPage() {
  const account = useAccount();
  return (
    <Page title={m.dashboard_title()}>
      {account.data && <p>{m.dashboard_welcome({ name: account.data.user.name })}</p>}
      <FilesCard />
    </Page>
  );
}
