/* ═══════════════════════════════════════════════════════════
 *  File upload utilities — supported types, validation, helpers
 *  Limits per OpenAI: 20MB images, 512MB per file
 * ═══════════════════════════════════════════════════════════ */

/** Max file size: 20MB (OpenAI image limit). API Gateway may have lower payload limits. */
export const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024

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

const ALL_EXTENSIONS = [
  ...SUPPORTED_EXTENSIONS.documents,
  ...SUPPORTED_EXTENSIONS.spreadsheets,
  ...SUPPORTED_EXTENSIONS.presentations,
  ...SUPPORTED_EXTENSIONS.images,
  ...SUPPORTED_EXTENSIONS.video,
  ...SUPPORTED_EXTENSIONS.code,
  ...SUPPORTED_EXTENSIONS.archives,
]

/** Accept string for <input type="file"> */
export const FILE_INPUT_ACCEPT = [
  ".pdf", ".doc", ".docx", ".txt", ".rtf", ".md", ".tex",
  ".csv", ".xlsx", ".xls",
  ".pptx",
  ".png", ".jpg", ".jpeg", ".webp", ".bmp", ".gif",
  ".mp4", ".mov", ".webm", ".mkv", ".avi",
  ".py", ".js", ".html", ".css", ".java", ".c", ".cpp", ".cs", ".sh", ".php", ".rb", ".ts", ".json",
  ".zip",
].join(",")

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
  const ext = file.name.split(".").pop()?.toLowerCase() ?? ""
  return (ALL_EXTENSIONS as readonly string[]).includes(ext)
}

/** Check file is under size limit (OpenAI: 20MB images, 512MB general) */
export function isWithinSizeLimit(file: File): boolean {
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

/** Check if file is an image (for preview) — accepts File or filename */
export function isImageFile(file: File | { name: string }): boolean {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? ""
  return (SUPPORTED_EXTENSIONS.images as readonly string[]).includes(ext)
}
