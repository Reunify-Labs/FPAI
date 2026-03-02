/* ═══════════════════════════════════════════════════════════
 *  File upload utilities — validation + helpers
 *  Limits: 50MB images, 500MB per file
 *  Policy: allow broad file input; indexability is decided server-side.
 * ═══════════════════════════════════════════════════════════ */

/** Max file size: 50MB per image */
export const MAX_IMAGE_SIZE_BYTES = 50 * 1024 * 1024
/** Max file size for non-image files: 500MB */
export const MAX_FILE_SIZE_BYTES = 500 * 1024 * 1024

/** Supported file extensions (lowercase) by category */
export const SUPPORTED_EXTENSIONS = {
  documents: ["pdf", "doc", "docx", "txt", "rtf", "md", "tex"],
  spreadsheets: ["csv", "xlsx", "xls"],
  presentations: ["pptx"],
  images: ["png", "jpg", "jpeg", "webp", "bmp", "gif"],
  video: ["mp4", "mov", "webm", "mkv", "avi"],
  code: ["py", "js", "html", "css", "java", "c", "cpp", "cs", "sh", "php", "rb", "ts", "json"],
  archives: ["zip"],
} as const

/** Accept string for <input type="file"> (broad input policy). */
export const FILE_INPUT_ACCEPT = "*/*"

/** Human-readable type label for display */
export function getFileTypeLabel(filename: string): string {
  const ext = filename.split(".").pop()?.toLowerCase() ?? ""
  const labels: Record<string, string> = {
    pdf: "PDF",
    doc: "Word",
    docx: "Word",
    txt: "Plain Text",
    rtf: "RTF",
    md: "Markdown",
    tex: "LaTeX",
    csv: "CSV",
    xlsx: "Excel",
    xls: "Excel",
    pptx: "PowerPoint",
    png: "PNG",
    jpg: "JPEG",
    jpeg: "JPEG",
    webp: "WebP",
    bmp: "BMP",
    gif: "GIF",
    py: "Python",
    js: "JavaScript",
    html: "HTML",
    css: "CSS",
    java: "Java",
    c: "C",
    cpp: "C++",
    cs: "C#",
    sh: "Shell",
    php: "PHP",
    rb: "Ruby",
    ts: "TypeScript",
    json: "JSON",
    zip: "ZIP",
    mp4: "MP4",
    mov: "QuickTime",
    webm: "WebM",
    mkv: "MKV",
    avi: "AVI",
  }
  return labels[ext] ?? (ext ? ext.toUpperCase() : "File")
}

export function isSupportedFile(file: File): boolean {
  return Boolean(file)
}

/** Check file is under size limit (50MB images, 500MB general) */
export function isWithinSizeLimit(file: File): boolean {
  if (isImageFile(file)) {
    return file.size <= MAX_IMAGE_SIZE_BYTES
  }
  return file.size <= MAX_FILE_SIZE_BYTES
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

export function fileToBase64(file: File): Promise<string> {
  return fileToDataUrl(file).then((dataUrl) => {
    const base64 = dataUrl.split(",")[1]
    if (!base64) throw new Error("Failed to read file")
    return base64
  })
}

/** Check if file is an image (for preview/limits) — accepts File or filename-like objects. */
export function isImageFile(file: File | { name: string; type?: string }): boolean {
  const mime = typeof (file as { type?: string }).type === "string"
    ? (file as { type?: string }).type!.toLowerCase()
    : ""
  if (mime.startsWith("image/")) return true

  const ext = file.name.split(".").pop()?.toLowerCase() ?? ""
  return (SUPPORTED_EXTENSIONS.images as readonly string[]).includes(ext)
}
