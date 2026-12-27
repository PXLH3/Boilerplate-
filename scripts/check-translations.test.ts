import { expect, it } from "vitest";
import { findProblems } from "./check-translations.ts";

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
