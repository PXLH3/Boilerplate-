import { m } from "@repo/i18n/messages";
import { Outlet } from "react-router";
import { MenuLink } from "../components/AppLayout.tsx";
import { useAccount } from "../hooks/use-account.ts";
import { NotFoundPage } from "../routes/not-found.tsx";

/** Frame of the admin panel. It only hides the pages: the server checks both locks each time. */
export function AdminLayout() {
  const account = useAccount();
  if (!account.data?.user.isAdmin) return <NotFoundPage />;
  return (
    <div className="space-y-6">
      <nav aria-label={m.admin_title()} className="flex flex-wrap gap-1 border-b pb-4">
        <MenuLink to="/admin" end label={m.admin_nav_overview()} />
        <MenuLink to="/admin/customers" label={m.admin_nav_customers()} />
        <MenuLink to="/admin/tickets" label={m.admin_nav_tickets()} />
        <MenuLink to="/admin/audit-log" label={m.admin_nav_audit_log()} />
      </nav>
      <Outlet />
    </div>
  );
}
