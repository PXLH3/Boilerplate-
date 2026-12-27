import { m } from "@repo/i18n/messages";
import { Button } from "@repo/ui/button";
import { Card, CardTitle } from "@repo/ui/card";
import { Input, Select } from "@repo/ui/input";
import { Table, Td, Th } from "@repo/ui/table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ErrorAlert } from "../components/ErrorAlert.tsx";
import { Field } from "../components/Field.tsx";
import { Loaded, Page } from "../components/Page.tsx";
import { isManager, useAccount } from "../hooks/use-account.ts";
import { authClient, callAuth } from "../lib/auth.ts";
import { readForm } from "../lib/form.ts";

const roles = ["member", "admin", "owner"] as const;
type Role = (typeof roles)[number];
const roleNames: Record<Role, () => string> = {
  member: m.role_member,
  admin: m.role_admin,
  owner: m.role_owner,
};

/** Reads a role from a field, with the weakest one as a fallback. */
function toRole(value: string): Role {
  return roles.find((role) => role === value) ?? "member";
}

/** Members and invitations of the active organization. Better Auth checks every right. */
export function TeamPage() {
  const account = useAccount();
  const queryClient = useQueryClient();
  const team = useQuery({
    queryKey: ["team"],
    queryFn: () => callAuth(authClient.organization.getFullOrganization()),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["team"] });

  const invite = useMutation({
    mutationFn: (values: { email: string; role: Role }) =>
      callAuth(authClient.organization.inviteMember(values)),
    onSuccess: refresh,
  });
  const cancelInvitation = useMutation({
    mutationFn: (invitationId: string) =>
      callAuth(authClient.organization.cancelInvitation({ invitationId })),
    onSuccess: refresh,
  });
  const changeRole = useMutation({
    mutationFn: (values: { memberId: string; role: Role }) =>
      callAuth(authClient.organization.updateMemberRole(values)),
    onSuccess: refresh,
  });
  const removeMember = useMutation({
    mutationFn: (memberIdOrEmail: string) =>
      callAuth(authClient.organization.removeMember({ memberIdOrEmail })),
    onSuccess: refresh,
  });

  const canManage = isManager(account.data?.organization.role ?? "");
  const ownId = account.data?.user.id;

  return (
    <Page title={m.team_title()}>
      <ErrorAlert error={cancelInvitation.error ?? changeRole.error ?? removeMember.error} />
      <Loaded query={team}>
        {({ name, members, invitations }) => (
          <>
            <Card>
              <CardTitle>{name}</CardTitle>
              <Table>
                <thead>
                  <tr>
                    <Th>{m.team_members()}</Th>
                    <Th>{m.team_role()}</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody>
                  {members.map((member) => (
                    <tr key={member.id}>
                      <Td label={m.team_members()}>
                        {member.user.name}
                        <span className="block text-muted-foreground">{member.user.email}</span>
                      </Td>
                      <Td label={m.team_role()}>
                        {canManage && member.userId !== ownId ? (
                          <Select
                            aria-label={m.team_role()}
                            className="w-auto"
                            value={toRole(member.role)}
                            disabled={changeRole.isPending}
                            onChange={(event) =>
                              changeRole.mutate({
                                memberId: member.id,
                                role: toRole(event.target.value),
                              })
                            }
                          >
                            {roles.map((role) => (
                              <option key={role} value={role}>
                                {roleNames[role]()}
                              </option>
                            ))}
                          </Select>
                        ) : (
                          roleNames[toRole(member.role)]()
                        )}
                      </Td>
                      <Td className="text-right">
                        {canManage && member.userId !== ownId && (
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={removeMember.isPending}
                            onClick={() => removeMember.mutate(member.id)}
                          >
                            {m.team_remove()}
                          </Button>
                        )}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Card>
            {canManage && (
              <Card>
                <CardTitle>{m.team_invite()}</CardTitle>
                <form
                  className="space-y-4"
                  onSubmit={(event) => {
                    const read = readForm(event);
                    invite.mutate({ email: read("email"), role: toRole(read("role")) });
                    event.currentTarget.reset();
                  }}
                >
                  <Field label={m.common_email()}>
                    <Input name="email" type="email" required />
                  </Field>
                  <Field label={m.team_role()}>
                    <Select name="role">
                      <option value="member">{m.role_member()}</option>
                      <option value="admin">{m.role_admin()}</option>
                    </Select>
                  </Field>
                  <ErrorAlert error={invite.error} />
                  <Button type="submit" disabled={invite.isPending}>
                    {m.team_invite_submit()}
                  </Button>
                </form>
                <PendingInvitations
                  invitations={invitations.filter(({ status }) => status === "pending")}
                  onCancel={(id) => cancelInvitation.mutate(id)}
                />
              </Card>
            )}
            <CreateOrganization />
          </>
        )}
      </Loaded>
    </Page>
  );
}

interface PendingInvitationsProps {
  invitations: { id: string; email: string }[];
  onCancel: (id: string) => void;
}

/** Invitations that nobody answered yet. Shows nothing when there is none. */
function PendingInvitations({ invitations, onCancel }: PendingInvitationsProps) {
  if (invitations.length === 0) return null;
  return (
    <div className="mt-6">
      <h3 className="mb-2 font-medium">{m.team_invitations()}</h3>
      <ul className="divide-y text-sm">
        {invitations.map(({ id, email }) => (
          <li key={id} className="flex items-center justify-between py-2">
            {email}
            <Button variant="ghost" size="sm" onClick={() => onCancel(id)}>
              {m.common_cancel()}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Creates another organization and makes it the active one. */
function CreateOrganization() {
  const create = useMutation({
    mutationFn: (name: string) =>
      // The slug is never shown, so a random one avoids a conflict between two names.
      callAuth(authClient.organization.create({ name, slug: crypto.randomUUID() })),
    onSuccess: () => window.location.assign("/team"),
  });
  return (
    <Card>
      <CardTitle>{m.team_create()}</CardTitle>
      <form className="space-y-4" onSubmit={(event) => create.mutate(readForm(event)("name"))}>
        <Field label={m.common_name()}>
          <Input name="name" maxLength={100} required />
        </Field>
        <ErrorAlert error={create.error} />
        <Button type="submit" variant="outline" disabled={create.isPending}>
          {m.team_create_submit()}
        </Button>
      </form>
    </Card>
  );
}
