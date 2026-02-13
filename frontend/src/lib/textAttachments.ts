import type { UploadedTextAttachment } from "@/types/chat"

const TEXT_EXTENSIONS = new Set<string>([
  "txt",
  "md",
  "markdown",
  "rst",
  "json",
  "jsonl",
  "yaml",
  "yml",
  "toml",
  "ini",
  "cfg",
  "conf",
  "env",
  "csv",
  "tsv",
  "xml",
  "html",
  "htm",
  "css",
  "scss",
  "sass",
  "less",
  "js",
  "jsx",
  "mjs",
  "cjs",
  "ts",
  "tsx",
  "py",
  "python",
  "c",
  "cc",
  "cpp",
  "cxx",
  "h",
  "hpp",
  "java",
  "kt",
  "kts",
  "go",
  "rs",
  "php",
  "rb",
  "swift",
  "scala",
  "r",
  "sql",
  "sh",
  "bash",
  "zsh",
  "ps1",
  "bat",
  "lua",
  "pl",
  "ipynb",
  "log",
])

const TEXT_MIME_TYPES = new Set<string>([
  "application/json",
  "application/ld+json",
  "application/xml",
  "application/javascript",
  "application/x-javascript",
  "application/sql",
  "application/x-sh",
  "application/x-httpd-php",
  "application/x-yaml",
  "application/yaml",
  "application/toml",
  "application/csv",
])

const MAX_FILE_BYTES = 300_000
const MAX_FILE_CHARS = 150_000

export const TEXT_FILE_INPUT_ACCEPT = [
  ".txt",
  ".md",
  ".markdown",
  ".rst",
  ".json",
  ".jsonl",
  ".yaml",
  ".yml",
  ".toml",
  ".ini",
  ".cfg",
  ".conf",
  ".env",
  ".csv",
  ".tsv",
  ".xml",
  ".html",
  ".htm",
  ".css",
  ".scss",
  ".sass",
  ".less",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".ts",
  ".tsx",
  ".py",
  ".python",
  ".c",
  ".cc",
  ".cpp",
  ".cxx",
  ".h",
  ".hpp",
  ".java",
  ".kt",
  ".kts",
  ".go",
  ".rs",
  ".php",
  ".rb",
  ".swift",
  ".scala",
  ".r",
  ".sql",
  ".sh",
  ".bash",
  ".zsh",
  ".ps1",
  ".bat",
  ".lua",
  ".pl",
  ".ipynb",
  ".log",
  "text/*",
  "application/json",
  "application/xml",
].join(",")

function extensionOf(fileName: string): string {
  const parts = fileName.toLowerCase().split(".")
  if (parts.length < 2) return ""
  return parts[parts.length - 1] || ""
}

export function isAllowedTextFile(fileName: string, mimeType?: string): boolean {
  const extension = extensionOf(fileName)
  if (extension && TEXT_EXTENSIONS.has(extension)) return true

  const normalizedMime = (mimeType || "").toLowerCase()
  if (!normalizedMime) return false
  if (normalizedMime.startsWith("text/")) return true
  return TEXT_MIME_TYPES.has(normalizedMime)
}

export interface ParsedTextAttachments {
  accepted: UploadedTextAttachment[]
  rejectedNames: string[]
}

export async function parseTextAttachments(files: File[]): Promise<ParsedTextAttachments> {
  const accepted: UploadedTextAttachment[] = []
  const rejectedNames: string[] = []

  for (const file of files) {
    if (!isAllowedTextFile(file.name, file.type)) {
      rejectedNames.push(file.name)
      continue
    }

    if (file.size > MAX_FILE_BYTES) {
      rejectedNames.push(file.name)
      continue
    }

    const raw = await file.text()
    const content = raw.length > MAX_FILE_CHARS ? raw.slice(0, MAX_FILE_CHARS) : raw
    accepted.push({
      name: file.name,
      type: file.type || "text/plain",
      content,
    })
  }

  return { accepted, rejectedNames }
}
