/* ═══════════════════════════════════════════════════════════
 *  File attachment types — used across inputs and messages
 * ═══════════════════════════════════════════════════════════ */

export interface AttachedFile {
  id: string
  name: string
  type: string
  size?: number
  /** Original File object when selected in-browser */
  file?: File
  /** Data URL for display/preview (images) */
  dataUrl?: string
  /** Object URL for upload/view fallbacks */
  url?: string
  /** Base64 for API (when sending) */
  base64?: string
}
