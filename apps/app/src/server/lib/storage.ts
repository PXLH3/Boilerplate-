/** R2 key of a file. The organization comes first, so that all its files share a prefix. */
export function getFileKey(organizationId: string, fileId: string): string {
  return `${organizationId}/${fileId}`;
}

/** Deletes everything under a prefix. Safe to run again after a failure. */
export async function deletePrefix(bucket: R2Bucket, prefix: string): Promise<void> {
  let page = await bucket.list({ prefix });
  // Each turn deletes what it lists, up to 1,000 files, so the loop ends when nothing is left.
  while (page.objects.length > 0) {
    await bucket.delete(page.objects.map(({ key }) => key));
    if (!page.truncated) return;
    page = await bucket.list({ prefix });
  }
}

/** Deletes every file of an organization. The backup keeps a copy for 30 days at most. */
export async function deleteOrganizationFiles(
  bucket: R2Bucket,
  organizationId: string,
): Promise<void> {
  await deletePrefix(bucket, `${organizationId}/`);
}
