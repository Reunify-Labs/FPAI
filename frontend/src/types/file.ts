/* ═══════════════════════════════════════════════════════════
 *  File attachment types — used across inputs and messages
 * ═══════════════════════════════════════════════════════════ */

export interface AttachedFile {
  id: string
  name: string
  type: string
  size?: number
  /** Data URL for display/preview (images) */
  dataUrl?: string
  /** Base64 for API (when sending) */
  base64?: string
}
