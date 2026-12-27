import { queryOptions, useQuery } from "@tanstack/react-query";
import { api, call } from "../lib/api.ts";

/** Request for the signed-in user, the active organization and its plan. */
export const accountQuery = queryOptions({
  queryKey: ["account"],
  queryFn: () => call(api.account.$get()),
});

/** Reads the account. Refused with a 401 error when nobody is signed in. */
export function useAccount() {
  return useQuery(accountQuery);
}

/** Tells if a role manages its organization. The server checks it again on each action. */
export function isManager(role: string): boolean {
  return role.split(",").some((name) => name === "owner" || name === "admin");
}
