/** R2 key of a file. The organization comes first, so that all its files share a prefix. */
export function getFileKey(organizationId: string, fileId: string): string {
  return `${organizationId}/${fileId}`;
}

/** Deletes every file of an organization. Safe to run again after a failure. */
export async function deleteOrganizationFiles(
  bucket: R2Bucket,
  organizationId: string,
): Promise<void> {
  const prefix = `${organizationId}/`;
  let page = await bucket.list({ prefix });
  // Each turn deletes what it lists, up to 1,000 files, so the loop ends when nothing is left.
  while (page.objects.length > 0) {
    await bucket.delete(page.objects.map(({ key }) => key));
    if (!page.truncated) return;
    page = await bucket.list({ prefix });
  }
}
