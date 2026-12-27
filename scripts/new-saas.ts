import { readFile, writeFile } from "node:fs/promises";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { site } from "@repo/config/site";

const siteFile = new URL("../packages/config/src/site.ts", import.meta.url);
const manifestFile = new URL("../apps/app/public/manifest.webmanifest", import.meta.url);

/** What identifies a SaaS. */
export interface Identity {
  name: string;
  slug: string;
  domain: string;
}

/** Returns the reason why an identity is refused, or null when it is valid. */
export function getIdentityError({ name, slug, domain }: Identity): string | null {
  if (!name.trim() || name.length > 50 || /["\\\r\n]/.test(name)) {
    return "The name must have 1 to 50 characters, without quotes or backslashes.";
  }
  // Leaves room for suffixes such as "-files-production": an R2 bucket name has 63 characters at most.
  if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(slug) || slug.length > 40) {
    return "The slug must have 1 to 40 lower case letters, digits and single dashes.";
  }
  if (!/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(domain)) {
    return "The domain must look like example.com, without https:// or a path.";
  }
  return null;
}

/** Replaces the text value of a property, and fails if the property is not there exactly once. */
function replaceValue(source: string, property: string, value: string): string {
  const pattern = new RegExp(`(\\b${property}"?: )"[^"]*"`, "g");
  if ([...source.matchAll(pattern)].length !== 1) {
    throw new Error(`Expected exactly one "${property}" to replace.`);
  }
  // A function, because "$&" in a name would have a special meaning in a replacement text.
  return source.replace(pattern, (_, start: string) => `${start}${JSON.stringify(value)}`);
}

/** Writes the identity into the source of `packages/config/src/site.ts`. */
export function updateSite(source: string, { name, slug, domain }: Identity): string {
  const values = {
    name,
    slug,
    domain,
    supportEmail: `support@${domain}`,
    senderEmail: `hello@${domain}`,
  };
  return Object.entries(values).reduce(
    (result, [property, value]) => replaceValue(result, property, value),
    source,
  );
}

/** Writes the name into the web app manifest. */
export function updateManifest(source: string, name: string): string {
  return replaceValue(replaceValue(source, "name", name), "short_name", name);
}

/** Reads the identity from the options, and asks for the missing values. */
async function readIdentity(): Promise<Identity> {
  const { values } = parseArgs({
    options: { name: { type: "string" }, slug: { type: "string" }, domain: { type: "string" } },
  });
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return {
      name: (values.name ?? (await terminal.question("Name of the SaaS: "))).trim(),
      slug: (values.slug ?? (await terminal.question("Slug, such as my-saas: "))).trim(),
      domain: (values.domain ?? (await terminal.question("Domain, such as my-saas.com: "))).trim(),
    };
  } finally {
    terminal.close();
  }
}

if (import.meta.main) {
  const identity = await readIdentity();
  const error = getIdentityError(identity);
  if (error) {
    console.error(error);
    process.exitCode = 1;
  } else {
    // Both files are computed before the first write, so a failure leaves nothing half done.
    const siteSource = updateSite(await readFile(siteFile, "utf8"), identity);
    const manifestSource = updateManifest(await readFile(manifestFile, "utf8"), identity.name);
    await writeFile(siteFile, siteSource);
    await writeFile(manifestFile, manifestSource);
    console.log(`${site.name} is now ${identity.name}. Next: pnpm openapi, then follow README.md.`);
  }
}
