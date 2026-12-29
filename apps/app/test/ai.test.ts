import { env as localEnv } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AiError, askAboutImages, isImageAllowed } from "../src/server/lib/ai.ts";
import { detectImageType, type Image } from "../src/server/lib/images.ts";

const png: Image = {
  content: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).buffer,
  type: "image/png",
};

/** Bindings of a deployed environment, whose AI answers with this text, or fails with this error. */
function fakeAi(answer: string | Error) {
  const run = vi.fn(async (_model: string, _input: unknown, _options: unknown) => {
    if (answer instanceof Error) throw answer;
    return { choices: [{ message: { content: answer } }] };
  });
  return { env: { ENVIRONMENT: "staging", AI: { run } } as never, run };
}

const question = {
  name: "color",
  instructions: "You name colors.",
  question: "Which color is image 2?",
  images: [png, png],
  schema: z.object({ color: z.string() }),
};

describe("a question about images", () => {
  it("sends the numbered images with the shape of the answer, and returns a checked one", async () => {
    const { env, run } = fakeAi('{"color":"red"}');
    expect(await askAboutImages(env, question)).toEqual({ color: "red" });
    const input = JSON.stringify(run.mock.calls[0]?.[1]);
    expect(input).toContain("Image 2:");
    expect(input.match(/data:image\/png;base64,iVBORw0KGgo=/g)).toHaveLength(2);
    expect(input).toContain('"required":["color"]');
  });

  it.each(["", "I see a red chair", '{"color":3}', "null"])(
    "refuses the answer %j without repeating it",
    async (answer) => {
      const failure = askAboutImages(fakeAi(answer).env, question);
      await expect(failure).rejects.toThrow(AiError);
      await expect(failure).rejects.toThrow("Workers AI gave an answer that does not match");
    },
  );

  it("fails when Workers AI is down, or missing as in local", async () => {
    const { env } = fakeAi(new Error("3040: Capacity temporarily exceeded"));
    await expect(askAboutImages(env, question)).rejects.toThrow("Workers AI did not answer");
    await expect(askAboutImages(localEnv, question)).rejects.toThrow(AiError);
  });
});

describe("the check of an image", () => {
  it.each([
    ["none", true],
    ["sexual", false],
    ["minor_sexualized", false],
    ["gore", false],
    ["hate", false],
  ])("answers for the category %s", async (category, isAllowed) => {
    expect(await isImageAllowed(fakeAi(JSON.stringify({ category })).env, png)).toBe(isAllowed);
  });

  it("never accepts an image when the AI fails or invents a category", async () => {
    for (const answer of [new Error("down"), '{"category":"fine"}', '{"allowed":true}']) {
      await expect(isImageAllowed(fakeAi(answer).env, png)).rejects.toThrow(AiError);
    }
  });

  it("accepts everything in local, but nothing elsewhere without the AI", async () => {
    expect(await isImageAllowed(localEnv, png)).toBe(true);
    const staging = { ...localEnv, ENVIRONMENT: "staging" as const };
    await expect(isImageAllowed(staging, png)).rejects.toThrow(AiError);
  });
});

it("recognizes images by their content", () => {
  const detect = (text: string) => detectImageType(new TextEncoder().encode(text).buffer);
  expect(detectImageType(png.content)).toBe("image/png");
  expect(detectImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]).buffer)).toBe("image/jpeg");
  expect(detect("RIFF1234WEBPVP8 ")).toBe("image/webp");
  expect(detect("RIFF1234WAVEfmt ")).toBeNull();
  expect(detect("<svg onload=alert(1)>")).toBeNull();
  expect(detect("")).toBeNull();
});
