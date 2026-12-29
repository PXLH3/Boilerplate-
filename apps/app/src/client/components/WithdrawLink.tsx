import { formatDate } from "@repo/i18n/format";
import { m } from "@repo/i18n/messages";
import { getLocale } from "@repo/i18n/runtime";
import { Link } from "react-router";
import { useWithdrawals } from "../hooks/use-withdrawals.ts";

interface Props {
  canManage: boolean;
  /** Finds the purchase shown beside the link: its subscription plan, or its sale. */
  match: (contract: { id: string; item: string }) => boolean;
}

/** Link to withdraw from a purchase, shown to a consumer only while the period is open. */
export function WithdrawLink({ canManage, match }: Props) {
  const withdrawals = useWithdrawals(canManage);
  const contract = withdrawals.data?.contracts.find(match);
  if (!contract) return null;
  const until = contract.until && new Date(contract.until) > new Date() ? contract.until : null;
  return (
    <span className="block text-sm">
      <Link className="underline" to={`/withdraw?contract=${contract.id}`}>
        {m.withdrawal_open()}
      </Link>
      {until && (
        <span className="text-muted-foreground">
          {" "}
          {m.withdrawal_until({ date: formatDate(until, getLocale()) })}
        </span>
      )}
    </span>
  );
}
