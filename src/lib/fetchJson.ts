/** Long enough for a few hundred KB on one bar; a stuck request ends here. */
export const FEED_TIMEOUT_MS = 30_000;

/**
 * GET a JSON document, giving up after `timeoutMs` (body included), so one
 * stuck request can't leave the app waiting on it.
 */
export async function fetchJson(
  url: string,
  {
    signal,
    headers,
    timeoutMs = FEED_TIMEOUT_MS,
  }: { signal?: AbortSignal; headers?: HeadersInit; timeoutMs?: number } = {},
): Promise<Record<string, any>> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`timed out after ${timeoutMs / 1000}s`));
      abort();
    }, timeoutMs);
  });
  const load = async () => {
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as Record<string, any>;
  };
  try {
    return await Promise.race([load(), timeout]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}
