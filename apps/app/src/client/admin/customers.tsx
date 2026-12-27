import { formatDate } from "@repo/i18n/format";
import { m } from "@repo/i18n/messages";
import { getLocale } from "@repo/i18n/runtime";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/input";
import { Table, Td, Th } from "@repo/ui/table";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { ErrorAlert } from "../components/ErrorAlert.tsx";
import { Page } from "../components/Page.tsx";
import { api, call } from "../lib/api.ts";
import { readForm } from "../lib/form.ts";

/** Number of rows in a full page of the API. A shorter page is the last one. */
const pageSize = 50;

/** Labels of an account: admin, blocked, not confirmed or active. */
export function CustomerBadges({
  customer,
}: {
  customer: { isAdmin: boolean; banned: boolean; emailVerified: boolean };
}) {
  const status = customer.banned
    ? m.customers_blocked()
    : customer.emailVerified
      ? m.customers_active()
      : m.customers_unverified();
  return (
    <span className="flex flex-wrap gap-1">
      {customer.isAdmin && <Badge>{m.customers_admin()}</Badge>}
      <Badge className={customer.banned ? "border-destructive text-destructive" : undefined}>
        {status}
      </Badge>
    </span>
  );
}

/** List of all accounts, newest first, with a search by email. */
export function CustomersPage() {
  const [params, setParams] = useSearchParams();
  const search = params.get("search") ?? "";
  const customers = useInfiniteQuery({
    queryKey: ["admin", "customers", search],
    queryFn: ({ pageParam }) =>
      call(
        api.admin.customers.$get({
          query: {
            search: search || undefined,
            before: pageParam || undefined,
          },
        }),
      ),
    initialPageParam: "",
    getNextPageParam: (page) => (page.length < pageSize ? undefined : page.at(-1)?.createdAt),
  });
  const rows = customers.data?.pages.flat();

  return (
    <Page title={m.admin_nav_customers()}>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          const value = readForm(event)("search").trim();
          setParams(value ? { search: value } : {});
        }}
      >
        <Input
          key={search}
          name="search"
          type="search"
          defaultValue={search}
          aria-label={m.customers_search()}
          placeholder={m.customers_search()}
        />
        <Button type="submit">{m.customers_search_submit()}</Button>
      </form>
      <ErrorAlert error={customers.error} />
      {customers.isPending && <p className="text-muted-foreground">{m.common_loading()}</p>}
      {rows?.length === 0 && <p>{m.customers_empty()}</p>}
      {rows && rows.length > 0 && (
        <Table>
          <thead>
            <tr>
              <Th>{m.common_name()}</Th>
              <Th>{m.common_status()}</Th>
              <Th>{m.customers_created()}</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((customer) => (
              <tr key={customer.id}>
                <Td label={m.common_name()}>
                  <Link className="font-medium underline" to={`/admin/customers/${customer.id}`}>
                    {customer.name}
                  </Link>
                  <span className="block text-muted-foreground">{customer.email}</span>
                </Td>
                <Td label={m.common_status()}>
                  <CustomerBadges customer={customer} />
                </Td>
                <Td label={m.customers_created()}>{formatDate(customer.createdAt, getLocale())}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {customers.hasNextPage && (
        <Button
          variant="outline"
          disabled={customers.isFetchingNextPage}
          onClick={() => customers.fetchNextPage()}
        >
          {m.common_more()}
        </Button>
      )}
    </Page>
  );
}
