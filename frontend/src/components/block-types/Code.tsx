"use client"

import React, { useCallback, useState } from "react"
import { Highlight, themes } from "prism-react-renderer"
import "@/lib/prismLanguages"
import { FONTS } from "@/lib/constants"
import { useIsDark } from "@/context/ThemeContext"
import type { BlockVariant } from "@/types/block-types"
import type { ThemeColors } from "@/context/ThemeContext"

interface CodeBlockProps {
  code: string
  language: string
  variant: BlockVariant
  COLORS: ThemeColors
}

const codeFontSizeMap: Record<BlockVariant, string> = {
  view: "13px",
  card: "11px",
  chat: "13px",
  textbook: "13.5px",
}

/** Map common aliases / fence labels to the canonical Prism language id. */
const LANG_ALIASES: Record<string, string> = {
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  cs: "csharp",
  "c#": "csharp",
  dotnet: "csharp",
  "c++": "cpp",
  "objective-c": "objectivec",
  rb: "ruby",
  hs: "haskell",
  rs: "rust",
  kt: "kotlin",
  kts: "kotlin",
  tex: "latex",
  dockerfile: "docker",
  yml: "yaml",
  md: "markdown",
  py: "python",
  ts: "typescript",
  js: "javascript",
  jsonc: "json",
  mjs: "javascript",
  cjs: "javascript",
  mts: "typescript",
  cts: "typescript",
  tf: "hcl",
  terraform: "hcl",
  proto: "protobuf",
  sol: "solidity",
  wat: "wasm",
  ps1: "powershell",
  psm1: "powershell",
  ex: "elixir",
  exs: "elixir",
  erl: "erlang",
  clj: "clojure",
  scm: "scheme",
  el: "lisp",
  emacs: "lisp",
}

/** Pretty display name for the language label. */
const LANG_DISPLAY: Record<string, string> = {
  bash: "Bash",
  javascript: "JavaScript",
  typescript: "TypeScript",
  python: "Python",
  rust: "Rust",
  go: "Go",
  java: "Java",
  ruby: "Ruby",
  php: "PHP",
  csharp: "C#",
  cpp: "C++",
  c: "C",
  swift: "Swift",
  kotlin: "Kotlin",
  dart: "Dart",
  scala: "Scala",
  perl: "Perl",
  lua: "Lua",
  haskell: "Haskell",
  elixir: "Elixir",
  erlang: "Erlang",
  clojure: "Clojure",
  scheme: "Scheme",
  lisp: "Lisp",
  r: "R",
  sql: "SQL",
  html: "HTML",
  css: "CSS",
  scss: "SCSS",
  sass: "Sass",
  less: "Less",
  json: "JSON",
  yaml: "YAML",
  toml: "TOML",
  ini: "INI",
  xml: "XML",
  markdown: "Markdown",
  latex: "LaTeX",
  graphql: "GraphQL",
  docker: "Docker",
  makefile: "Makefile",
  nginx: "Nginx",
  cmake: "CMake",
  protobuf: "Protobuf",
  glsl: "GLSL",
  wasm: "WASM",
  zig: "Zig",
  solidity: "Solidity",
  diff: "Diff",
  git: "Git",
  http: "HTTP",
  powershell: "PowerShell",
  vim: "Vim",
  jsx: "JSX",
  tsx: "TSX",
  objectivec: "Objective-C",
  markup: "HTML",
  text: "Text",
  plain: "Text",
  plaintext: "Text",
}

function resolveLang(raw: string): string {
  const lower = raw.toLowerCase().trim()
  return LANG_ALIASES[lower] ?? lower
}

function displayLang(resolved: string): string {
  return LANG_DISPLAY[resolved] ?? resolved.charAt(0).toUpperCase() + resolved.slice(1)
}

export const CodeBlock = React.memo(function CodeBlock({ code, language, variant, COLORS }: CodeBlockProps) {
  const isDark = useIsDark()
  const [copied, setCopied] = useState(false)
  const theme = isDark ? themes.vsDark : themes.vsLight
  const codeFontSize = codeFontSizeMap[variant]
  const resolved = resolveLang(language || "text")
  const label = displayLang(resolved)
  const trimmedCode = code.trim()

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(trimmedCode)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* Ignore */
    }
  }, [trimmedCode])

  return (
    <div style={{ position: "relative", margin: "10px 0" }}>
      {/* Language label */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "6px 12px",
          borderRadius: "8px 8px 0 0",
          border: `1px solid ${COLORS.border}`,
          borderBottom: "none",
          background: isDark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.03)",
        }}
      >
        <span
          style={{
            fontFamily: FONTS.mono,
            fontSize: "11px",
            color: COLORS.textTertiary,
            textTransform: "lowercase",
          }}
        >
          {label}
        </span>
        <button
          onClick={handleCopy}
          aria-label={copied ? "Copied!" : "Copy code"}
          title={copied ? "Copied!" : "Copy code"}
          style={{
            width: "28px",
            height: "28px",
            borderRadius: "5px",
            border: "none",
            background: "transparent",
            color: copied ? COLORS.accent : COLORS.textTertiary,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            transition: "color 0.15s",
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.color = COLORS.textPrimary
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.color = copied ? COLORS.accent : COLORS.textTertiary
          }}
        >
          {copied ? (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
            </svg>
          )}
        </button>
      </div>
      <Highlight theme={theme} code={trimmedCode} language={resolved}>
        {({ className, style, tokens, getLineProps, getTokenProps }) => (
          <pre
            className={className}
            style={{
              ...style,
              margin: 0,
              padding: "14px 16px",
              borderRadius: "0 0 8px 8px",
              overflow: "auto",
              fontSize: codeFontSize,
              fontFamily: FONTS.mono,
              lineHeight: 1.5,
              border: `1px solid ${COLORS.border}`,
              background: isDark ? "rgba(0,0,0,0.35)" : "rgba(0,0,0,0.06)",
            }}
          >
            {tokens.map((line, i) => (
              <div key={i} {...getLineProps({ line })}>
                {line.map((token, j) => (
                  <span key={j} {...getTokenProps({ token })} />
                ))}
              </div>
            ))}
          </pre>
        )}
      </Highlight>
    </div>
  )
})
