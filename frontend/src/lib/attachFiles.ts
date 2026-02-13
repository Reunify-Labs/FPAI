/* ═══════════════════════════════════════════════════════════
 *  Convert File[] to AttachedFile[] for display and API
 * ═══════════════════════════════════════════════════════════ */

import { fileToBase64, fileToDataUrl, isSupportedFile, isWithinSizeLimit } from "./fileUtils"
import type { AttachedFile } from "@/types/file"

let _id = 0
function nextId() {
  return `file-${Date.now()}-${++_id}`
}

export async function filesToAttached(files: File[]): Promise<AttachedFile[]> {
  const supported = files.filter((f) => isSupportedFile(f) && isWithinSizeLimit(f))
  const results: AttachedFile[] = []

  for (const file of supported) {
    try {
      const [dataUrl, base64] = await Promise.all([
        fileToDataUrl(file),
        fileToBase64(file),
      ])
      results.push({
        id: nextId(),
        name: file.name,
        type: file.type,
        size: file.size,
        dataUrl,
        base64,
      })
    } catch {
      // Skip files that fail to read
    }
  }

  return results
}

/** Convert AttachedFile to message attachment format (name, url, type) */
export function attachedToMessageFormat(files: AttachedFile[]): { name: string; url: string; type: string }[] {
  return files.map((f) => ({
    name: f.name,
    url: f.dataUrl ?? `data:${f.type};base64,${f.base64 ?? ""}`,
    type: f.type,
  }))
}
