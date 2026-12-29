import { site } from "@repo/config/site";
import {
  findChanges,
  findUselessExceptions,
  type Manifest,
  readRootJson,
  readStagedFiles,
} from "./common-code.ts";
import { boilerplateSlug } from "./release.ts";

/** Fails when a SaaS changes the common code. The boilerplate itself is free to change it. */
if (import.meta.main) {
  if (site.slug === boilerplateSlug) {
    console.log("This is the boilerplate: its common code can change.");
  } else {
    const { version, files } = await readRootJson<Manifest>("boilerplate.json");
    const exceptions = await readRootJson<Record<string, unknown>>("boilerplate-exceptions.json");
    const staged = readStagedFiles();
    const changes = findChanges(files, staged, exceptions);
    const useless = findUselessExceptions(files, staged, exceptions);
    if (changes.length > 0) {
      console.error(`The common code differs from version ${version} of the boilerplate:

${changes.join("\n")}

Put what is yours in a \`saas\` folder, and improve the common code in the boilerplate itself.
For an urgent repair, add the file and the reason to boilerplate-exceptions.json.
See docs/update-a-saas.md.`);
      process.exitCode = 1;
    }
    if (useless.length > 0) {
      console.error(`These files are the ones of version ${version} of the boilerplate:

${useless.join("\n")}

Remove them from boilerplate-exceptions.json, so that they are protected again.`);
      process.exitCode = 1;
    }
    if (changes.length === 0 && useless.length === 0) {
      const accepted = Object.entries(exceptions).map(([path, reason]) => `\n${path}: ${reason}`);
      console.log(
        accepted.length > 0
          ? `The common code is the one of version ${version} of the boilerplate, except:\n${accepted.join("")}`
          : `The common code is the one of version ${version} of the boilerplate.`,
      );
    }
  }
}
