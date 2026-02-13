# FP-AI — Product Overview (High-Level)

FP-AI is an AI learning platform that helps people understand any subject through **first principles** without losing context. Traditional chatbots are linear: you ask, the response scrolls downward, and after a few turns you lose where each explanation came from. FP-AI fixes this by separating **conversation responses** (clarifications, setup questions, confirmations) from **knowledge blocks** (structured “mini-textbook” lessons), and organizing those blocks into a navigable system that stays coherent as you go deeper.

## The Big Idea: Blocks + Tree Navigation

A **Block** is a knowledge artifact—like a shortened textbook chapter tailored to the user’s situation. A block can be a **Main Block** (top-level lesson) or a **Subblock** (deeper dive into a highlighted section). Blocks form a **tree**:
- **Main Blocks** form a **thread** (vertical sequence): Main Block 1 → Main Block 2 → Main Block 3…  
  This is “continue learning” after finishing what you already learned.
- **Subblocks** branch from highlighted text inside a block (depth): Main Block → Subblock → Sub-subblock…  
  This is “dive deeper” into one specific part.

The UI uses **single-block focus**: you view one block at a time like a normal chat/article (scrollable top to bottom). You can open a **Map view** to see the full structure and jump anywhere instantly. This makes learning spatial and structured rather than buried in one long scroll.

## Frontend Workflow (Conceptual)

1) **Start a new session**: user types a topic/question.  
2) **Responses (not blocks)**: the system may ask clarifications (optional), then must ask background/context/objective/constraints (mandatory for first main block).  
3) **Generate first Main Block** (created in temporary state).  
4) **Confirmation gate** (asked once): user must confirm or request edits before proceeding.  
5) **Learning**:
   - If user understands: stop, or create Main Block 2 (thread continuation).
   - If user is confused: highlight text → “Dive deeper” → create a subblock (lower-level focused lesson).
   - This can recurse down into sub-subblocks as needed.

## Why it’s Different

- **0 → 1 understanding**: Main blocks provide a complete high-level plan and explanation before you drill down, so learning isn’t scattered.
- **Never lose context**: Subblocks branch horizontally (concept depth) while main blocks progress vertically (topic continuation). A map + breadcrumbs keep orientation clear.
- **Multi-modal learning**: blocks can include structured text, LaTeX, code, tables, images, YouTube embeds, diagrams, animations (math), audio, and 3D viewers—formatted like a modern learning module rather than a plain chat.

## What Counts as a “Block” vs a “Response”

- **Response**: clarification questions, background/context prompts, confirmation prompts, short conversational steps.
- **Block**: the actual lesson content (structured explanation) that the user reads as the knowledge artifact.

This distinction is fundamental to FP-AI’s interface and must be preserved in implementation.

## Demo Mode (Frontend Only)

For demos, the “AI” can be deterministic and template-driven:
- It should still follow the real workflow (responses → block → confirm/edit → learning).
- Blocks should incorporate user’s typed input into templates so the experience feels interactive on camera.
- Clicking “New Block” can reset and replay the scripted workflow from scratch.
