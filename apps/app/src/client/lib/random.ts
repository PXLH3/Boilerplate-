/**
 * Returns 32 random hexadecimal characters. Unlike `crypto.randomUUID`, it also works on a page
 * opened over HTTP, such as a local server reached from another device.
 */
export function createRandomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
