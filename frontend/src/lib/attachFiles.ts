/* ═══════════════════════════════════════════════════════════
 *  Convert File[] to AttachedFile[] for display and API
 * ═══════════════════════════════════════════════════════════ */

import { fileToBase64, isImageFile, isSupportedFile, isWithinSizeLimit } from "./fileUtils"
import type { AttachedFile } from "@/types/file"

let _id = 0
function nextId() {
  return `file-${Date.now()}-${++_id}`
}

export async function filesToAttached(files: File[]): Promise<AttachedFile[]> {
  const supported = files.filter((f) => isSupportedFile(f) && isWithinSizeLimit(f))
  const results: AttachedFile[] = []
  const INLINE_BASE64_MAX_BYTES = 5 * 1024 * 1024

  for (const file of supported) {
    try {
      const objectUrl = URL.createObjectURL(file)
      const shouldInlineBase64 = file.size <= INLINE_BASE64_MAX_BYTES
      const base64 = shouldInlineBase64 ? await fileToBase64(file) : undefined
      results.push({
        id: nextId(),
        name: file.name,
        type: file.type || "application/octet-stream",
        size: file.size,
        file,
        url: objectUrl,
        dataUrl: isImageFile(file) ? objectUrl : undefined,
        base64,
      })
    } catch {
      // Skip files that fail to read
    }
  }

  return results
}

/** Convert AttachedFile to message attachment format used by chat state. */
export function attachedToMessageFormat(files: AttachedFile[]): { name: string; url?: string; type: string; size?: number }[] {
  return files.map((f) => ({
    name: f.name,
    url: f.url ?? f.dataUrl ?? (f.base64 ? `data:${f.type};base64,${f.base64}` : undefined),
    type: f.type,
    size: f.size,
  }))
}
