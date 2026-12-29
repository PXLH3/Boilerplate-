import { queryOptions, useQuery } from "@tanstack/react-query";
import { api, call } from "../lib/api.ts";
import { authClient, callAuth } from "../lib/auth.ts";

/** Request for the signed-in user, the active organization and its plan. */
export const accountQuery = queryOptions({
  queryKey: ["account"],
  queryFn: () => call(api.account.$get()),
});

/** Reads the account. Refused with a 401 error when nobody is signed in. */
export function useAccount() {
  return useQuery(accountQuery);
}

/** Lists the organizations of the user. Two or more show the selector of the menu. */
export function useOrganizations() {
  return useQuery({
    queryKey: ["organizations"],
    queryFn: () => callAuth(authClient.organization.list()),
  });
}

/** Tells if a role manages its organization. The server checks it again on each action. */
export function isManager(role: string): boolean {
  return role.split(",").some((name) => name === "owner" || name === "admin");
}

/** Tells if a role owns its organization. The server checks it again on each action. */
export function isOwner(role: string): boolean {
  return role.split(",").includes("owner");
}
