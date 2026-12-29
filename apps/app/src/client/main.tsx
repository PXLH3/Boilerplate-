import "@repo/ui/styles.css";
import { features } from "@repo/config/features";
import { getLocale, setLocale } from "@repo/i18n/runtime";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { DashboardPage } from "../saas/client/dashboard.tsx";
import { saasPages } from "../saas/client/pages.ts";
import { AppLayout } from "./components/AppLayout.tsx";
import { ApiRequestError } from "./lib/api.ts";
import { readAskedLocale } from "./lib/locale.ts";
import { AcceptInvitationPage } from "./routes/accept-invitation.tsx";
import { BillingPage } from "./routes/billing.tsx";
import { ForgotPasswordPage } from "./routes/forgot-password.tsx";
import { LoginPage } from "./routes/login.tsx";
import { ErrorPage, NotFoundPage } from "./routes/not-found.tsx";
import { ResetPasswordPage } from "./routes/reset-password.tsx";
import { SettingsPage } from "./routes/settings.tsx";
import { SignupPage } from "./routes/signup.tsx";
import { SupportPage } from "./routes/support.tsx";
import { TeamPage } from "./routes/team.tsx";
import { WithdrawPage } from "./routes/withdraw.tsx";

// A visitor who comes from the public site keeps the same language.
const asked = readAskedLocale(window.location.href);
window.history.replaceState(window.history.state, "", asked.href);
if (asked.locale) setLocale(asked.locale, { reload: false });
document.documentElement.lang = getLocale();

/** Loads a page of the admin panel on demand, so that customers never download it. */
function adminPage(name: keyof typeof import("./admin/index.ts")) {
  return async () => ({ Component: (await import("./admin/index.ts"))[name] });
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // A refusal will not change by asking again. Only network and server errors are retried.
      retry: (count, error) =>
        count < 2 && !(error instanceof ApiRequestError && error.status < 500),
    },
  },
});

const router = createBrowserRouter([
  {
    ErrorBoundary: ErrorPage,
    // Nothing to show while the code of the first page loads.
    HydrateFallback: () => null,
    children: [
      { path: "/login", Component: LoginPage },
      { path: "/signup", Component: SignupPage },
      { path: "/forgot-password", Component: ForgotPasswordPage },
      { path: "/reset-password", Component: ResetPasswordPage },
      {
        path: "/",
        Component: AppLayout,
        children: [
          { index: true, Component: DashboardPage },
          ...saasPages.map(({ path, Component }) => ({ path, Component })),
          { path: "billing", Component: BillingPage },
          { path: "withdraw", Component: WithdrawPage },
          { path: "support", Component: SupportPage },
          { path: "settings", Component: SettingsPage },
          ...(features.teams
            ? [
                { path: "team", Component: TeamPage },
                { path: "accept-invitation", Component: AcceptInvitationPage },
              ]
            : []),
          {
            path: "admin",
            lazy: adminPage("AdminLayout"),
            children: [
              { index: true, lazy: adminPage("OverviewPage") },
              { path: "customers", lazy: adminPage("CustomersPage") },
              { path: "customers/:userId", lazy: adminPage("CustomerPage") },
              { path: "tickets", lazy: adminPage("TicketsPage") },
              { path: "audit-log", lazy: adminPage("AuditLogPage") },
              { path: "payments", lazy: adminPage("PaymentsPage") },
              { path: "emails", lazy: adminPage("EmailsPage") },
              { path: "tests", lazy: adminPage("ExperimentsPage") },
              { path: "system", lazy: adminPage("SystemPage") },
              { path: "orders", lazy: adminPage("OrdersPage") },
              { path: "newsletter", lazy: adminPage("NewsletterPage") },
            ],
          },
          { path: "*", Component: NotFoundPage },
        ],
      },
    ],
  },
]);

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root element");
createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
