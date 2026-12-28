import { features } from "@repo/config/features";
import { site } from "@repo/config/site";
import { m } from "@repo/i18n/messages";
import { getLocale, setLocale } from "@repo/i18n/runtime";
import { Button } from "@repo/ui/button";
import { cn } from "@repo/ui/utils";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Navigate, NavLink, Outlet, useLocation } from "react-router";
import { saasPages } from "../../saas/client/pages.ts";
import { useAccount } from "../hooks/use-account.ts";
import { ApiRequestError } from "../lib/api.ts";
import { authClient, callAuth } from "../lib/auth.ts";
import { ImpersonationBanner } from "./ImpersonationBanner.tsx";
import { OrganizationSelect } from "./OrganizationSelect.tsx";
import { Loaded } from "./Page.tsx";

/** Link of the main menus, highlighted on its own page. */
export function MenuLink({ to, end, label }: { to: string; end?: boolean; label: string }) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        cn("rounded-md px-3 py-2 text-sm hover:bg-muted", isActive && "bg-muted font-medium")
      }
    >
      {label}
    </NavLink>
  );
}

/** Frame of every private page. Sends visitors to sign-in and applies the language of the account. */
export function AppLayout() {
  const account = useAccount();
  const location = useLocation();
  const savedLocale = account.data?.user.locale;
  // Remembers the page on which the menu was opened: going elsewhere closes it.
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const menuOpen = menuPath === location.pathname;

  useEffect(() => {
    // Reloads the page once: the next time, both languages are the same.
    if (savedLocale && savedLocale !== getLocale()) setLocale(savedLocale);
  }, [savedLocale]);

  const signOut = useMutation({
    mutationFn: () => callAuth(authClient.signOut()),
    onSuccess: () => window.location.assign("/login"),
  });

  if (account.error instanceof ApiRequestError && account.error.status === 401) {
    const redirect = encodeURIComponent(`${location.pathname}${location.search}`);
    return <Navigate to={`/login?redirect=${redirect}`} replace />;
  }

  return (
    <Loaded query={account}>
      {({ user, organization, impersonated }) => (
        <>
          {impersonated && <ImpersonationBanner email={user.email} />}
          <header className="border-b">
            <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-2 p-4">
              <span className="mr-4 font-semibold">{site.name}</span>
              <Button
                variant="outline"
                className="ml-auto lg:hidden"
                aria-expanded={menuOpen}
                aria-controls="app-menu"
                onClick={() => setMenuPath(menuOpen ? null : location.pathname)}
              >
                {m.nav_menu()}
              </Button>
              <div
                id="app-menu"
                className={cn(
                  "w-full flex-col gap-2 lg:flex lg:w-auto lg:flex-1 lg:flex-row lg:items-center",
                  menuOpen ? "flex" : "hidden",
                )}
              >
                <nav className="flex flex-1 flex-col gap-1 lg:flex-row lg:flex-wrap">
                  <MenuLink to="/" end label={m.nav_dashboard()} />
                  {saasPages.map(({ path, label }) => (
                    <MenuLink key={path} to={`/${path}`} label={label()} />
                  ))}
                  <MenuLink to="/billing" label={m.nav_billing()} />
                  {features.teams && <MenuLink to="/team" label={m.nav_team()} />}
                  <MenuLink to="/support" label={m.nav_support()} />
                  <MenuLink to="/settings" label={m.nav_settings()} />
                  {user.isAdmin && (
                    // A full load, so that Cloudflare Access can ask for its own sign-in.
                    <a href="/admin" className="rounded-md px-3 py-2 text-sm hover:bg-muted">
                      {m.nav_admin()}
                    </a>
                  )}
                </nav>
                <OrganizationSelect activeId={organization.id} />
                <Button variant="ghost" onClick={() => signOut.mutate()}>
                  {m.nav_sign_out()}
                </Button>
              </div>
            </div>
          </header>
          <main className="mx-auto max-w-5xl p-4 py-8">
            <Outlet />
          </main>
        </>
      )}
    </Loaded>
  );
}
