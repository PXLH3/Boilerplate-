import { formatBytes, formatDate } from "@repo/i18n/format";
import { m } from "@repo/i18n/messages";
import { getLocale } from "@repo/i18n/runtime";
import { Button, buttonVariants } from "@repo/ui/button";
import { Card, CardTitle } from "@repo/ui/card";
import { Table, Td, Th } from "@repo/ui/table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { ErrorAlert } from "../components/ErrorAlert.tsx";
import { Loaded, Page } from "../components/Page.tsx";
import { useAccount } from "../hooks/use-account.ts";
import { api, call } from "../lib/api.ts";

/** Home page of the app. Replace the files with the main feature of your product. */
export function DashboardPage() {
  const account = useAccount();
  return (
    <Page title={m.dashboard_title()}>
      {account.data && <p>{m.dashboard_welcome({ name: account.data.user.name })}</p>}
      <FilesCard />
    </Page>
  );
}

/** Files of the organization: list, upload, download and deletion. */
function FilesCard() {
  const locale = getLocale();
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const files = useQuery({ queryKey: ["files"], queryFn: () => call(api.files.$get()) });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["files"] });
  const upload = useMutation({
    mutationFn: (file: File) => call(api.files.$post({ form: { file } })),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (id: string) => call(api.files[":id"].$delete({ param: { id } })),
    onSuccess: refresh,
  });

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <CardTitle className="mb-0">{m.files_title()}</CardTitle>
        <input
          ref={input}
          type="file"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) upload.mutate(file);
            // Lets the same file be chosen again after an error.
            event.target.value = "";
          }}
        />
        <Button disabled={upload.isPending} onClick={() => input.current?.click()}>
          {upload.isPending ? m.files_uploading() : m.files_upload()}
        </Button>
      </div>
      <ErrorAlert error={upload.error ?? remove.error} />
      <Loaded query={files}>
        {(data) => (
          <>
            <p className="mb-4 text-sm text-muted-foreground">
              {m.files_usage({
                used: formatBytes(data.usedBytes, locale),
                limit: formatBytes(data.limitBytes, locale),
              })}
            </p>
            {data.files.length === 0 ? (
              <p className="text-sm">{m.files_empty()}</p>
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>{m.common_name()}</Th>
                    <Th>{m.files_size()}</Th>
                    <Th>{m.common_date()}</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody>
                  {data.files.map((file) => (
                    <tr key={file.id}>
                      <Td label={m.common_name()} className="break-all">
                        {file.name}
                      </Td>
                      <Td label={m.files_size()}>{formatBytes(file.size, locale)}</Td>
                      <Td label={m.common_date()}>{formatDate(file.createdAt, locale)}</Td>
                      <Td className="flex justify-end gap-1">
                        <a
                          className={buttonVariants({ variant: "ghost", size: "sm" })}
                          href={api.files[":id"].content.$url({ param: { id: file.id } }).href}
                        >
                          {m.files_download()}
                        </a>
                        {file.canDelete && (
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={remove.isPending}
                            onClick={() => remove.mutate(file.id)}
                          >
                            {m.common_delete()}
                          </Button>
                        )}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </>
        )}
      </Loaded>
    </Card>
  );
}
