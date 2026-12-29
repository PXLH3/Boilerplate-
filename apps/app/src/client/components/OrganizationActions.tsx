import { m } from "@repo/i18n/messages";
import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/input";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { api, call } from "../lib/api.ts";
import { authClient, callAuth } from "../lib/auth.ts";
import { readForm } from "../lib/form.ts";
import { ErrorAlert } from "./ErrorAlert.tsx";
import { Field } from "./Field.tsx";
import { PasswordField } from "./PasswordField.tsx";

interface Props {
  id: string;
  name: string;
}

/** Name of the organization, that a manager can change in place. */
export function OrganizationName({ id, name, canRename }: Props & { canRename: boolean }) {
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const rename = useMutation({
    mutationFn: (newName: string) =>
      callAuth(authClient.organization.update({ organizationId: id, data: { name: newName } })),
    onSuccess: async () => {
      // The menu shows the name too.
      await queryClient.invalidateQueries();
      setIsOpen(false);
    },
  });
  if (!isOpen) {
    return (
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="min-w-0 text-lg font-semibold break-words">{name}</h2>
        {canRename && (
          <Button variant="ghost" size="sm" onClick={() => setIsOpen(true)}>
            {m.team_rename()}
          </Button>
        )}
      </div>
    );
  }
  return (
    <form className="mb-6 space-y-4" onSubmit={(event) => rename.mutate(readForm(event)("name"))}>
      <Field label={m.team_rename_label()}>
        <Input name="name" defaultValue={name} maxLength={100} required autoFocus />
      </Field>
      <ErrorAlert error={rename.error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={rename.isPending}>
          {m.common_save()}
        </Button>
        <Button variant="ghost" disabled={rename.isPending} onClick={() => setIsOpen(false)}>
          {m.common_cancel()}
        </Button>
      </div>
    </form>
  );
}

/** Leaves the organization in two clicks. `isOnlyOwner` explains why it is not possible yet. */
export function LeaveOrganization({ id, name, isOnlyOwner }: Props & { isOnlyOwner: boolean }) {
  const leave = useMutation({
    mutationFn: () => callAuth(authClient.organization.leave({ organizationId: id })),
    // A full load, because the active organization changes.
    onSuccess: () => window.location.assign("/"),
  });
  return (
    <Disclosure label={m.team_leave()}>
      {(close) => (
        <>
          <p>{isOnlyOwner ? m.team_leave_only_owner({ name }) : m.team_leave_body({ name })}</p>
          <ErrorAlert error={leave.error} />
          <div className="flex flex-wrap gap-2">
            {!isOnlyOwner && (
              <Button
                variant="destructive"
                disabled={leave.isPending}
                onClick={() => leave.mutate()}
              >
                {m.team_leave()}
              </Button>
            )}
            <Button variant="ghost" disabled={leave.isPending} onClick={close}>
              {m.common_cancel()}
            </Button>
          </div>
        </>
      )}
    </Disclosure>
  );
}

/** Deletes the organization for all its members. The password confirms the choice. */
export function DeleteOrganization({ id, name }: Props) {
  const remove = useMutation({
    mutationFn: (password: string) =>
      call(api.organization.$delete({ json: { organizationId: id, password } })),
    // A full load, because the active organization changes.
    onSuccess: () => window.location.assign("/"),
  });
  return (
    <Disclosure label={m.team_delete()}>
      {(close) => (
        <form
          className="space-y-4"
          onSubmit={(event) => remove.mutate(readForm(event)("password"))}
        >
          <p>{m.team_delete_body({ name })}</p>
          <PasswordField />
          <ErrorAlert error={remove.error} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="destructive" disabled={remove.isPending}>
              {m.team_delete_submit()}
            </Button>
            <Button variant="ghost" disabled={remove.isPending} onClick={close}>
              {m.common_cancel()}
            </Button>
          </div>
        </form>
      )}
    </Disclosure>
  );
}

interface DisclosureProps {
  label: string;
  /** Receives a function that hides the explanation again. */
  children: (close: () => void) => ReactNode;
}

/** Button that first explains what will happen. Nothing is done before a second click. */
function Disclosure({ label, children }: DisclosureProps) {
  const [isOpen, setIsOpen] = useState(false);
  if (!isOpen) {
    return (
      <Button variant="outline" onClick={() => setIsOpen(true)}>
        {label}
      </Button>
    );
  }
  return (
    <div className="w-full space-y-4 rounded-md border border-destructive p-4 text-sm break-words">
      {children(() => setIsOpen(false))}
    </div>
  );
}
