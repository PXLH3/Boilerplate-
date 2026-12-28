import { expect, it } from "vitest";
import { findProblems, findSaasProblems } from "./check-translations.ts";

it("accepts the same keys and placeholders, in any order", () => {
  expect(findProblems({ a: "{x} of {y}" }, { a: "{y} : {x}" }, "fr")).toEqual([]);
});

it.each([
  ["a key missing in French", { a: "A", b: "B" }, { a: "A" }, "b"],
  ["a key missing in English", { a: "A" }, { a: "A", b: "B" }, "b"],
  ["an empty text", { a: "A" }, { a: " " }, "a"],
  ["a renamed placeholder", { a: "Hi {name}" }, { a: "Salut {nom}" }, "a"],
])("reports %s", (_, english, french, key) => {
  const problems = findProblems(english, french, "fr");
  expect(problems).toHaveLength(1);
  expect(problems[0]).toMatch(new RegExp(`^${key}:`));
});

it("lets a SaaS replace a common text and add its own", () => {
  expect(findSaasProblems({ a: "Hi {name}" }, { a: "Yo {name}", saas_b: "B" }, "en")).toEqual([]);
});

it.each([
  ["its own text without the prefix", { b: "B" }, "b"],
  ["a replaced text with another placeholder", { a: "Yo {nom}" }, "a"],
])("refuses %s", (_, saas, key) => {
  const problems = findSaasProblems({ a: "Hi {name}" }, saas, "en");
  expect(problems).toHaveLength(1);
  expect(problems[0]).toMatch(new RegExp(`^${key}:`));
});
