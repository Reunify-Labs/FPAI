/* ═══════════════════════════════════════════════════════════
 *  Dummy Block Session — Logic-driven structure
 *
 *  Structure follows the block hierarchy from the flowchart:
 *  - Pre-block: Response x3 (clarification flow)
 *  - Main blocks: thread (Main 1 → Response → Main 2)
 *  - Sub-blocks: from highlight + parent summary
 *  - Sub-sub-blocks: from highlight + parent summary
 *
 *  Only DATA is hard-coded. Structure (parentId, depth, threadId,
 *  displayedBlocks, breadcrumbs) is derived by existing SessionView logic.
 * ═══════════════════════════════════════════════════════════ */

import type { Block, PreBlockMessage, Session } from "@/types/block"

/** Minimal block spec — data only. Structure derived by buildSession. */
interface BlockSpec {
  id: string
  title: string
  summary?: string
  content: string
  /** For root blocks: user question that created this block */
  originQuestion?: string
  /** For sub-blocks: text highlighted in parent that triggered this block */
  highlightContext?: string
  /** Threaded responses (Q&A within this block) — uses all block types in content */
  messages?: { role: "user" | "assistant"; text: string }[]
  children?: BlockSpec[]
}

/** Flatten tree to blocks with parentId, depth, threadId. Logic, not hard-coded. */
function flattenSpec(
  specs: BlockSpec[],
  parentId: string | null,
  depth: number,
  threadId: string,
  out: Block[],
): void {
  for (const spec of specs) {
    const block: Block = {
      id: spec.id,
      title: spec.title,
      depth,
      parentId,
      threadId,
      status: "confirmed",
      summary: spec.summary,
      content: spec.content,
      media: [],
      messages: (spec.messages ?? []).map((m, i) => ({
        id: `${spec.id}-msg-${i}`,
        role: m.role,
        text: m.text,
        createdAt: new Date().toISOString(),
      })),
      ...(spec.originQuestion && { originQuestion: spec.originQuestion }),
      ...(spec.highlightContext && parentId && {
        highlightContext: spec.highlightContext,
        sourceBlockId: parentId,
      }),
    }
    out.push(block)
    const childThreadId = `thread-${spec.id}`
    if (spec.children?.length) {
      flattenSpec(spec.children, spec.id, depth + 1, childThreadId, out)
    }
  }
}

/** Build Session from declarative spec. Structure logic lives here. */
function buildSession(spec: {
  id: string
  question: string
  preBlock: PreBlockMessage[]
  mainBlocks: BlockSpec[]
}): Session {
  const blocks: Block[] = []
  flattenSpec(spec.mainBlocks, null, 0, "thread-root", blocks)
  const firstId = blocks[0]?.id ?? ""
  return {
    id: spec.id,
    question: spec.question,
    createdAt: new Date().toISOString(),
    blocks,
    activeBlockId: firstId,
    preBlockConversation: spec.preBlock,
  }
}

/* ── Sample content demonstrating block types (paragraph, list, table, code, image ref, etc.) ── */
const SAMPLE_MAIN_CONTENT = `# Introduction to the Topic

This is a **paragraph** with mixed formatting. It demonstrates how content flows in a main block.

## Section A: Core Concepts

- Bullet point one
- Bullet point two
- Bullet point three

| Column 1 | Column 2 |
|----------|----------|
| Data A   | Data B    |
| Data C   | Data D    |

\`\`\`python
def example():
    return "code block"
\`\`\`

Inline \`code\` and $E = mc^2$ math.
`

const SAMPLE_SUB_CONTENT = `# Focused Deep-Dive

A **sub-block** provides targeted explanation using highlighted context from the parent.

- Step 1
- Step 2
- Step 3
`

const SAMPLE_SUBSUB_CONTENT = `# Narrow Focus

Sub-sub-blocks go even deeper, using highlighted context + parent summary.
`

/* ── Dummy data: matches flowchart structure ── */
const DUMMY_SPEC = {
  id: "demo-structure",
  question: "Explain how the block hierarchy works",
  preBlock: [
    { role: "user" as const, text: "I want to understand the block structure." },
    { role: "assistant" as const, text: "What's your background with learning platforms?" },
    { role: "user" as const, text: "I've used Notion and ChatGPT." },
    { role: "assistant" as const, text: "What specifically do you want to learn?" },
    { role: "user" as const, text: "How main blocks, sub-blocks, and threaded responses connect." },
    { role: "assistant" as const, text: "Got it. Here's the structure." },
  ],
  mainBlocks: [
    {
      id: "main-1",
      title: "Main Block 1 — Overview",
      summary: "High-level structure and context flow.",
      content: SAMPLE_MAIN_CONTENT,
      originQuestion: "Explain how the block hierarchy works",
      children: [
        {
          id: "sub-1-1",
          title: "Sub Block 1-1 — First Branch",
          summary: "Uses highlighted context from Main 1.",
          content: SAMPLE_SUB_CONTENT,
          highlightContext: "core concepts and section structure",
          messages: [
            { role: "user" as const, text: "Can you elaborate on the bullet points?" },
            { role: "assistant" as const, text: "The bullets represent key takeaways. Each maps to a concept." },
            { role: "user" as const, text: "What about the table?" },
            { role: "assistant" as const, text: "Tables compare structured data. Use them for parameters or comparisons." },
            { role: "user" as const, text: "And the code block?" },
            { role: "assistant" as const, text: "Code blocks show syntax. You can add language tags for highlighting." },
          ],
          children: [
            {
              id: "subsub-1-1-1",
              title: "Sub-Sub Block 1-1-1",
              content: SAMPLE_SUBSUB_CONTENT,
              highlightContext: "bullet points",
              messages: [
                { role: "user" as const, text: "Why use bullets here?" },
                { role: "assistant" as const, text: "Bullets improve scannability for lists of items or steps." },
              ],
            },
            {
              id: "subsub-1-1-2",
              title: "Sub-Sub Block 1-1-2",
              content: SAMPLE_SUBSUB_CONTENT,
              highlightContext: "table structure",
              messages: [
                { role: "user" as const, text: "When to use tables?" },
                { role: "assistant" as const, text: "Tables work best for comparisons, parameters, or structured data." },
              ],
            },
          ],
        },
        {
          id: "sub-1-2",
          title: "Sub Block 1-2 — Second Branch",
          summary: "Another branch from Main 1.",
          content: SAMPLE_SUB_CONTENT,
          highlightContext: "code and math formatting",
          messages: [
            { role: "user" as const, text: "How does inline code work?" },
            { role: "assistant" as const, text: "Use backticks for \`inline code\`. For blocks, use triple backticks." },
            { role: "user" as const, text: "And LaTeX?" },
            { role: "assistant" as const, text: "Use $...$ for inline and $$...$$ for block math." },
          ],
          children: [
            {
              id: "subsub-1-2-1",
              title: "Sub-Sub Block 1-2-1",
              content: SAMPLE_SUBSUB_CONTENT,
              highlightContext: "LaTeX math",
              messages: [
                { role: "user" as const, text: "Show more math examples." },
                { role: "assistant" as const, text: "You can use \\frac{a}{b}, \\sum, \\int, and more." },
              ],
            },
          ],
        },
      ],
    },
    {
      id: "main-2",
      title: "Main Block 2 — Thread Continuation",
      summary: "Same thread as Main 1. Uses session context.",
      content: SAMPLE_MAIN_CONTENT.replace("# Introduction", "# Part Two").replace("Section A", "Section B"),
      originQuestion: "Continue to the next topic",
    },
  ],
}

export const DUMMY_BLOCK_SESSION = buildSession(DUMMY_SPEC)
