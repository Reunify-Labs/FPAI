/**
 * Registers additional language grammars with prism-react-renderer's Prism.
 * Import this module for side effects before using <Highlight>.
 *
 * prismGlobal.ts sets globalThis.Prism = prism-react-renderer's Prism,
 * so the prismjs component IIFEs register on the correct instance.
 */
import "@/lib/prismGlobal"

/* ── Group 0: utility grammars needed by Group 1+ ── */
import "prismjs/components/prism-markup-templating" // needed by PHP

/* ── Group 1: languages with no deps beyond what prism-react-renderer bundles ── */
import "prismjs/components/prism-bash"
import "prismjs/components/prism-java"
import "prismjs/components/prism-ruby"
import "prismjs/components/prism-php"
import "prismjs/components/prism-csharp"
import "prismjs/components/prism-dart"
import "prismjs/components/prism-perl"
import "prismjs/components/prism-lua"
import "prismjs/components/prism-haskell"
import "prismjs/components/prism-r"
import "prismjs/components/prism-elixir"
import "prismjs/components/prism-erlang"
import "prismjs/components/prism-clojure"
import "prismjs/components/prism-scheme"
import "prismjs/components/prism-lisp"
import "prismjs/components/prism-diff"
import "prismjs/components/prism-docker"
import "prismjs/components/prism-makefile"
import "prismjs/components/prism-ini"
import "prismjs/components/prism-toml"
import "prismjs/components/prism-latex"
import "prismjs/components/prism-nginx"
import "prismjs/components/prism-http"
import "prismjs/components/prism-git"
import "prismjs/components/prism-protobuf"
import "prismjs/components/prism-cmake"
import "prismjs/components/prism-glsl"
import "prismjs/components/prism-zig"
import "prismjs/components/prism-solidity"
import "prismjs/components/prism-scss"
import "prismjs/components/prism-sass"
import "prismjs/components/prism-less"
import "prismjs/components/prism-powershell"
import "prismjs/components/prism-vim"
import "prismjs/components/prism-wasm"

/* ── Group 2: languages that depend on Group 1 ── */
import "prismjs/components/prism-scala" // extends java
