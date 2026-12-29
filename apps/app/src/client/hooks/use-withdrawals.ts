import { useQuery } from "@tanstack/react-query";
import { api, call } from "../lib/api.ts";

export const withdrawalsKey = ["billing", "withdrawals"];

/**
 * Reads the purchases that can still be withdrawn, and the requests already made. The server
 * refuses a plain member, who has nothing to see here: turn it off for them with `enabled`.
 */
export function useWithdrawals(enabled: boolean) {
  return useQuery({
    queryKey: withdrawalsKey,
    queryFn: () => call(api.withdrawals.$get()),
    enabled,
  });
}
