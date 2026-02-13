/* ═══════════════════════════════════════════════════════════
 *  File upload utilities — supported types, validation, helpers
 *  Text-only uploads for chat context.
 * ═══════════════════════════════════════════════════════════ */

/** Max file size: 1MB to keep request payloads manageable. */
export const MAX_FILE_SIZE_BYTES = 1 * 1024 * 1024

/** Supported file extensions (lowercase) by category */
export const SUPPORTED_EXTENSIONS = {
  documents: ["txt", "md", "markdown", "rst", "log", "ini", "cfg", "conf", "env"],
  data: ["json", "jsonl", "yaml", "yml", "toml", "csv", "tsv", "xml", "sql"],
  web: ["html", "htm", "css", "scss", "sass", "less"],
  code: [
    "py", "python", "js", "jsx", "mjs", "cjs", "ts", "tsx",
    "c", "cc", "cpp", "cxx", "h", "hpp", "java", "kt", "kts",
    "go", "rs", "php", "rb", "swift", "scala", "r",
    "sh", "bash", "zsh", "ps1", "bat", "lua", "pl", "ipynb",
  ],
  images: [],
} as const

const ALL_EXTENSIONS = [
  ...SUPPORTED_EXTENSIONS.documents,
  ...SUPPORTED_EXTENSIONS.data,
  ...SUPPORTED_EXTENSIONS.web,
  ...SUPPORTED_EXTENSIONS.code,
]

/** Accept string for <input type="file"> */
export const FILE_INPUT_ACCEPT = [
  ".txt", ".md", ".markdown", ".rst", ".log",
  ".json", ".jsonl", ".yaml", ".yml", ".toml", ".csv", ".tsv", ".xml", ".sql",
  ".ini", ".cfg", ".conf", ".env",
  ".html", ".htm", ".css", ".scss", ".sass", ".less",
  ".py", ".python", ".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx",
  ".c", ".cc", ".cpp", ".cxx", ".h", ".hpp", ".java", ".kt", ".kts",
  ".go", ".rs", ".php", ".rb", ".swift", ".scala", ".r",
  ".sh", ".bash", ".zsh", ".ps1", ".bat", ".lua", ".pl", ".ipynb",
].join(",")

/** Human-readable type label for display */
export function getFileTypeLabel(filename: string): string {
  const ext = filename.split(".").pop()?.toLowerCase() ?? ""
  const labels: Record<string, string> = {
    txt: "Plain Text",
    md: "Markdown",
    markdown: "Markdown",
    rst: "ReStructuredText",
    log: "Log",
    ini: "INI",
    cfg: "Config",
    conf: "Config",
    env: "Environment",
    csv: "CSV",
    tsv: "TSV",
    yaml: "YAML",
    yml: "YAML",
    toml: "TOML",
    jsonl: "JSON Lines",
    py: "Python",
    python: "Python",
    js: "JavaScript",
    jsx: "JavaScript",
    mjs: "JavaScript",
    cjs: "JavaScript",
    ts: "TypeScript",
    tsx: "TypeScript",
    html: "HTML",
    htm: "HTML",
    xml: "XML",
    sql: "SQL",
    css: "CSS",
    scss: "SCSS",
    sass: "Sass",
    less: "Less",
    java: "Java",
    c: "C",
    cc: "C++",
    cpp: "C++",
    cxx: "C++",
    h: "C Header",
    hpp: "C++ Header",
    kt: "Kotlin",
    kts: "Kotlin Script",
    go: "Go",
    rs: "Rust",
    sh: "Shell",
    bash: "Shell",
    zsh: "Shell",
    ps1: "PowerShell",
    bat: "Batch",
    php: "PHP",
    rb: "Ruby",
    swift: "Swift",
    scala: "Scala",
    r: "R",
    lua: "Lua",
    pl: "Perl",
    ipynb: "Notebook",
    json: "JSON",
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
