/** Keeps the object URL alive long enough for a slow download prompt (iPhone Files). */
const REVOKE_AFTER_MS = 60_000;

/**
 * Opens the share sheet with the video (on iPhone, "Save Video" puts it in Photos). Where files cannot be
 * shared, downloads it through <a download> instead.
 */
export async function saveVideo(blob: Blob, filename: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([blob], filename, { type: blob.type || 'video/mp4' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (e) {
      if ((e as { name?: unknown }).name === 'AbortError') return 'cancelled';
      throw e;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
  return 'downloaded';
}
