---

summary: Asks Workers AI about each uploaded image and refuses the forbidden ones. Also answers questions of a SaaS about images.
features: imageCheck
code: apps/app/src/server/lib/ai.ts, apps/app/src/server/lib/images.ts
---

# Check of images by AI

The upload asks Workers AI about each PNG, JPEG or WebP image. Sexual, violent or hateful content is refused with `file.forbidden_image`. Without a clear answer the image is refused too, with `file.check_unavailable`: never accept an image that nobody checked. The privacy policy then says so.

## Use it

- `isImageAllowed(env, image)` for a SaaS that receives images through its own route.
- `askAboutImages(env, question)` returns an answer checked with a Zod schema, or throws `AiError`. An answer can be wrong: let a person confirm what matters.

Workers AI is called only from `lib/ai.ts`.

## Settings

- `features.imageCheck`.

## Limits

- Workers AI has no local version: in local, every image is accepted.
- It is a filter that can be wrong, not a certified tool to detect illegal content. It was only tested with a fake AI.
