import { locales } from "@repo/config/site";
import { formatDate, formatPercent } from "@repo/i18n/format";
import { m } from "@repo/i18n/messages";
import { getLocale } from "@repo/i18n/runtime";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { Card, CardTitle } from "@repo/ui/card";
import { Input, Select } from "@repo/ui/input";
import { Table, Td, Th } from "@repo/ui/table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { useState } from "react";
import { maxVersions, sampleSize } from "../../server/lib/ab.ts";
import { ErrorAlert } from "../components/ErrorAlert.tsx";
import { Field } from "../components/Field.tsx";
import { Loaded, Page } from "../components/Page.tsx";
import { api, call } from "../lib/api.ts";
import { readForm } from "../lib/form.ts";

type Data = InferResponseType<typeof api.admin.experiments.$get, 200>;
type Test = Data["tests"][number];

const letter = (index: number) => String.fromCharCode(65 + index);
const testsKey = ["admin", "experiments"];

/** A/B tests of the home page: the running one, a new one and the history. */
export function ExperimentsPage() {
  const data = useQuery({
    queryKey: testsKey,
    queryFn: () => call(api.admin.experiments.$get()),
  });
  return (
    <Page title={m.admin_nav_tests()}>
      <Loaded query={data}>
        {({ current, tests }) => {
          const running = tests.find((test) => !test.stoppedAt);
          const finished = tests.filter((test) => test.stoppedAt);
          return (
            <>
              {running ? <Result test={running} /> : <NewTest current={current} />}
              <h2 className="text-lg font-semibold">{m.tests_history()}</h2>
              {finished.length === 0 && (
                <p className="text-sm text-muted-foreground">{m.tests_history_empty()}</p>
              )}
              {finished.map((test) => (
                <Result key={test.id} test={test} />
              ))}
            </>
          );
        }}
      </Loaded>
    </Page>
  );
}

/** Form of a new test, with the size of the sample that it will need. */
function NewTest({ current }: { current: Data["current"] }) {
  const queryClient = useQueryClient();
  const [locale, setLocale] = useState<(typeof locales)[number]>(getLocale());
  const [challengers, setChallengers] = useState(1);
  const [baseRate, setBaseRate] = useState(5);
  const original = current.find((texts) => texts.locale === locale);
  const start = useMutation({
    mutationFn: (json: Parameters<typeof api.admin.experiments.$post>[0]["json"]) =>
      call(api.admin.experiments.$post({ json })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: testsKey }),
  });
  const validRate = baseRate >= 0.1 && baseRate <= 80;
  return (
    <Card>
      <CardTitle>{m.tests_new()}</CardTitle>
      <ErrorAlert error={start.error} />
      <form
        className="space-y-4"
        onSubmit={(event) => {
          const read = readForm(event);
          start.mutate({
            name: read("name"),
            locale,
            baseRate: baseRate / 100,
            challengers: Array.from({ length: challengers }, (_, i) => ({
              title: read(`title-${i}`),
              subtitle: read(`subtitle-${i}`),
              cta: read(`cta-${i}`),
            })),
          });
        }}
      >
        <Field label={m.tests_name()}>
          <Input name="name" required maxLength={100} />
        </Field>
        <Field label={m.tests_locale()}>
          <Select
            value={locale}
            onChange={(event) =>
              setLocale(locales.find((known) => known === event.target.value) ?? locale)
            }
          >
            {locales.map((known) => (
              <option key={known} value={known}>
                {known.toUpperCase()}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={m.tests_base_rate()} hint={m.tests_base_rate_hint()}>
          <Input
            type="number"
            min={0.1}
            max={80}
            step={0.1}
            required
            value={baseRate || ""}
            onChange={(event) => setBaseRate(Number(event.target.value))}
          />
        </Field>
        <fieldset className="space-y-1 rounded-lg border p-3 text-sm">
          <legend className="px-1 font-medium">A · {m.tests_original()}</legend>
          <p className="font-medium">{original?.title}</p>
          <p className="text-muted-foreground">{original?.subtitle}</p>
          <p>{original?.cta}</p>
        </fieldset>
        {Array.from({ length: challengers }, (_, i) => (
          // Keyed by language too: the fields start again from the texts of that language.
          <fieldset key={`${locale}-${letter(i + 1)}`} className="space-y-3 rounded-lg border p-3">
            <legend className="px-1 text-sm font-medium">
              {m.tests_version({ letter: letter(i + 1) })}
            </legend>
            <Field label={m.tests_title_label()}>
              <Input name={`title-${i}`} required maxLength={200} defaultValue={original?.title} />
            </Field>
            <Field label={m.tests_subtitle_label()}>
              <Input
                name={`subtitle-${i}`}
                required
                maxLength={300}
                defaultValue={original?.subtitle}
              />
            </Field>
            <Field label={m.tests_cta_label()}>
              <Input name={`cta-${i}`} required maxLength={40} defaultValue={original?.cta} />
            </Field>
          </fieldset>
        ))}
        <div className="flex flex-wrap gap-2">
          {challengers < maxVersions - 1 && (
            <Button variant="outline" onClick={() => setChallengers(challengers + 1)}>
              {m.tests_add_version()}
            </Button>
          )}
          {challengers > 1 && (
            <Button variant="ghost" onClick={() => setChallengers(challengers - 1)}>
              {m.tests_remove_version()}
            </Button>
          )}
        </div>
        {validRate && (
          <p className="text-sm text-muted-foreground">
            {m.tests_sample({
              count: sampleSize(baseRate / 100, challengers + 1).toLocaleString(getLocale()),
            })}
          </p>
        )}
        <Button type="submit" disabled={start.isPending}>
          {m.tests_start()}
        </Button>
      </form>
    </Card>
  );
}

/** What the figures of a test allow to say. */
function verdict({ conclusion }: Test): string {
  if (conclusion.state === "waiting") {
    return m.tests_waiting({ count: conclusion.missing.toLocaleString(getLocale()) });
  }
  if (conclusion.state === "better") {
    return m.tests_better({ letter: letter(conclusion.version) });
  }
  return m.tests_keep();
}

/** One test: its versions, their figures, the sample reached and the daily visits. */
function Result({ test }: { test: Test }) {
  const locale = getLocale();
  const queryClient = useQueryClient();
  const stop = useMutation({
    mutationFn: () => call(api.admin.experiments[":id"].stop.$post({ param: { id: test.id } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: testsKey }),
  });
  const percent = (value: number) => formatPercent(value, locale);
  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <CardTitle className="mb-0">{test.name}</CardTitle>
        <Badge>{test.locale.toUpperCase()}</Badge>
        {!test.stoppedAt && <Badge>{m.tests_running()}</Badge>}
      </div>
      <p className="text-sm text-muted-foreground">
        {test.stoppedAt
          ? m.tests_period({
              start: formatDate(test.startedAt, locale),
              end: formatDate(test.stoppedAt, locale),
            })
          : m.tests_started({ date: formatDate(test.startedAt, locale) })}
      </p>
      <p className="font-medium">{verdict(test)}</p>
      <Table>
        <thead>
          <tr>
            <Th>{m.tests_texts()}</Th>
            <Th>{m.tests_views()}</Th>
            <Th>{m.tests_clicks()}</Th>
            <Th>{m.tests_rate()}</Th>
            <Th>{m.tests_margin()}</Th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {test.versions.map((version, index) => (
            <tr key={letter(index)}>
              <Td label={m.tests_texts()}>
                <span className="font-medium">
                  {letter(index)} · {version.title}
                </span>
                <span className="block text-muted-foreground">{version.subtitle}</span>
                <span className="block">{version.cta}</span>
              </Td>
              <Td label={m.tests_views()}>{version.views.toLocaleString(locale)}</Td>
              <Td label={m.tests_clicks()}>{version.clicks.toLocaleString(locale)}</Td>
              <Td label={m.tests_rate()}>{percent(version.rate)}</Td>
              <Td label={m.tests_margin()}>
                {percent(version.low)} – {percent(version.high)}
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
      {!test.stoppedAt && (
        <>
          {test.versions.map((version, index) => (
            <label key={letter(index)} className="block space-y-1 text-sm">
              <span>
                {m.tests_progress({ letter: letter(index) })} : {version.views} / {test.target}
              </span>
              <progress className="w-full" max={test.target} value={version.views} />
            </label>
          ))}
          {test.days.length > 0 && (
            <Table>
              <thead>
                <tr>
                  <Th>{m.tests_day()}</Th>
                  <Th>{m.tests_views()}</Th>
                  <Th>{m.tests_clicks()}</Th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {test.days.map((day) => (
                  <tr key={day.day}>
                    <Td label={m.tests_day()}>{formatDate(day.day, locale)}</Td>
                    <Td label={m.tests_views()}>{day.views}</Td>
                    <Td label={m.tests_clicks()}>{day.clicks}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          <ErrorAlert error={stop.error} />
          <Button
            variant="outline"
            disabled={stop.isPending}
            onClick={() => window.confirm(m.tests_stop_confirm()) && stop.mutate()}
          >
            {m.tests_stop()}
          </Button>
        </>
      )}
      {test.stoppedAt && <p className="text-sm text-muted-foreground">{m.tests_adopt_note()}</p>}
    </Card>
  );
}
