export type LimitedJsonResult<T> =
  | { ok: true; data: T }
  | { ok: false; reason: 'invalid_json' | 'payload_too_large' }

export async function readJsonLimited<T>(request: Request, maxBytes: number): Promise<LimitedJsonResult<T>> {
  if (!request.body) return { ok: false, reason: 'invalid_json' }

  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > maxBytes) {
        // Cancellation is best-effort: a stream may already be errored or closed.
        // Do not let a cancellation failure downgrade an oversized body to invalid JSON.
        try { await reader.cancel() } catch { /* ignore cancellation errors */ }
        return { ok: false, reason: 'payload_too_large' }
      }
      chunks.push(value)
    }
  } catch {
    return { ok: false, reason: 'invalid_json' }
  } finally {
    reader.releaseLock()
  }

  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }

  try {
    const parsed: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, reason: 'invalid_json' }
    }
    return { ok: true, data: parsed as T }
  } catch {
    return { ok: false, reason: 'invalid_json' }
  }
}
