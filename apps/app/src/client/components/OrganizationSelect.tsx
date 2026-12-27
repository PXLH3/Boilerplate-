import { m } from "@repo/i18n/messages";
import { Select } from "@repo/ui/input";
import { useMutation, useQuery } from "@tanstack/react-query";
import { authClient, callAuth } from "../lib/auth.ts";

/** Lets a user who belongs to several organizations choose the active one. */
export function OrganizationSelect({ activeId }: { activeId: string }) {
  const organizations = useQuery({
    queryKey: ["organizations"],
    queryFn: () => callAuth(authClient.organization.list()),
  });
  const select = useMutation({
    mutationFn: (organizationId: string) =>
      callAuth(authClient.organization.setActive({ organizationId })),
    // A full load, so that no data of the previous organization stays on screen.
    onSuccess: () => window.location.assign("/"),
  });
  if (!organizations.data || organizations.data.length < 2) return null;
  return (
    <Select
      aria-label={m.nav_organization()}
      className="w-auto max-w-48"
      value={activeId}
      disabled={select.isPending}
      onChange={(event) => select.mutate(event.target.value)}
    >
      {organizations.data.map(({ id, name }) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </Select>
  );
}
