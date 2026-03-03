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
  /** Plain-text preview provided by backend (used by documents view) */
  previewText?: string
  /** Pre-send preparation status (when enabled) */
  prepareStatus?: "local_selected" | "uploading_s3" | "preparing_index" | "ready" | "failed"
  /** Friendly preparation failure message */
  prepareError?: string
  /** Backend prep metadata */
  s3_key?: string
  s3_bucket?: string
  session_id?: string
  upload_id?: string
  bundle_id?: string
  file_search_file_id?: string
}
