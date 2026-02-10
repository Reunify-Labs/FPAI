# FP-AI Block Interface — Frontend Context

This file gives you (the AI assistant in Cursor) a persistent, high-level understanding of the FP-AI “block tree” learning interface. Every time you work on this project, you should read and respect this file before making changes.

## Product Idea (Short Version)

FP-AI is a **first-principles learning interface**.  
Instead of one long linear chat (like ChatGPT, Gemini, Claude, etc.), FP-AI represents understanding as a **tree of chat blocks**:

- A **Main Block** at the root, which gives a structured explanation of a topic.
- **Sub Blocks** that branch horizontally to the right, each acting as a focused mini-chat about a specific part of the parent block.
- **Threads** that extend vertically within the same depth, representing “next steps” once the learner has finished a block and its children.

The UI goal:  
> Take a user from high-level “0 → 1” understanding down to fundamental truths, **without ever losing context**.

For now, this is **frontend-only** with **fake data**. No backend, no real profile system yet.

---

## Core Concepts and Data Model

We are modeling everything client-side. Suggested types (TypeScript-ish):

```ts
type BlockStatus = 'draft' | 'confirmed' | 'learning' | 'completed';

type MediaType = 'image' | 'video' | 'diagram' | 'animation';

interface MediaItem {
  id: string;
  type: MediaType;
  source: string;       // URL or local placeholder
  label?: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
}

interface Block {
  id: string;
  title: string;
  depth: number;              // 0 = main block
  parentId: string | null;    // null for main block
  threadId: string;           // blocks in same vertical thread share this
  status: BlockStatus;
  summary?: string;           // 1–2 line recap
  content: string;            // rich text (Markdown/HTML for now)
  media?: MediaItem[];
  messages: ChatMessage[];    // local chat history for this block only
}
A Session is just:

interface Session {
  id: string;
  question: string;        // e.g. "How does Clawdbot work?"
  createdAt: string;
  blocks: Block[];         // forms a tree via parentId + depth + threadId
  activeBlockId: string;   // which block the user is currently focused on
}


Right now we will hard-code one demo session in state. Later it can be dynamic.

UX Principles
1. 0 → 1 First-Principles Learning

The Main Block is a structured “mini-textbook” for the topic:

Clear title (auto-derived from the question).

High-level sections (concept1, concept2, concept3, …).

Short, digestible paragraphs.

Multi-modal content (images, diagrams, video embeds, animations).

The learner edits/accepts this main block before diving deeper.

Sub blocks represent ever more focused / lower-level understanding.

As depth increases, blocks tend to become more focused and shorter (though user actions can override this).

2. Never Lose Context (Tree, Not Scroll)

Layout is column-based:

Leftmost column: main block + its thread (depth 0).

Next columns to the right: sub blocks (depth 1, 2, 3, …).

Horizontally = deeper into the concept.
Vertically = forward progression at the same level.

Each block header shows:

Title

Depth

Status

Breadcrumb path (e.g. Clawdbot → Drive System → Motor Control → Encoder Feedback).

There are navigation controls:

Back to parent

Next / previous in thread

Jump to root

Jump to first child

3. Multi-Modal Learning

For now, we use placeholder components for multi-modal:

Text sections (headings, bullet lists, quotes).

ImagePlaceholder for instructional images (e.g. from Wikimedia).

VideoEmbedPlaceholder for YouTube.

DiagramPlaceholder for schematics.

AnimationPlaceholder for process animations.

In real implementation these will be wired to APIs; for now we just demonstrate structure.

Example Demo Scenario — “How does Clawdbot work?”

We will use one fake session to demonstrate the entire workflow.

Main Session Question:

“How does Clawdbot work?”

Main Block (depth = 0)

Title: “How Clawdbot Works – High-Level Overview”

Content (simplified example):

Concept 1: The mechanical claw (joints, linkages, grip)

Concept 2: The drive system (motors, gears, wheels)

Concept 3: The brain (microcontroller, sensors, program loop)

Concept 4: Power and safety

Media:

One image placeholder of Clawdbot robot.

One diagram placeholder of its main components.

One video placeholder “Clawbot in action”.

Sub Block Example 1 (depth = 1)

Parent: Main Block

Title: “Claw Mechanism – From Motor to Grip”

Content:

Explains how rotational motion becomes opening/closing of the claw.

Mentions linkages, torque, and friction.

Media:

Diagram placeholder of claw linkage.

Sub-Sub Block Example 1.1 (depth = 2)

Parent: Sub Block 1

Title: “Torque and Gear Ratios in the Claw”

Content: Short, focused explanation of torque, gear ratio, why the claw can grip heavier objects.

This block is smaller and more focused than its parent.

Thread Example

Main Block 1 (Overview).

Main Block 1.1 (later in the thread: “How to program Clawdbot’s pick-and-place routine”).

Each of these can have their own sub blocks (e.g. deeper dive into programming logic).

We want the UI to make this tree visible and let the user click into any block quickly.

Frontend Implementation Notes

Scope right now:

Frontend only.

No profile creation UI yet → ignore or stub out profile-related copy.

No real AI calls yet → use fake data for blocks + simple local state updates when adding new blocks.

No need for complex editor; Markdown / simple JSX content is enough in v1.

Stack (recommended):

React + TypeScript.

Tailwind CSS (or a basic utility-first style).

Component structure (suggested, can be adjusted):

App – top-level provider and layout.

SessionView – loads a Session and manages activeBlockId.

BlockColumn – renders all blocks for a given depth.

BlockCard – renders one Block (header, content, local chat input).

MapView – optional overlay showing tree graph (v2, but we’ll prototype a simple version).

MediaPlaceholder components.

Key interactions to support in early versions:

Selecting Active Block

Clicking a block sets it as activeBlockId.

Active block is visually highlighted.

Add Block to Thread

Button on a block creates a new block at same depth, same parent, same thread.

For now, content is dummy text (“Fake next step for Clawdbot…”).

Create Sub Block

Button on a block creates a new block at depth+1 with parentId set to the current block.

For now, content is dummy text describing a deeper concept (“Fake deeper explanation of X…”).

Map View

Simple graph/list view of all blocks by depth + parent.

Clicking a node selects that block.

Design Principles to Keep in Mind While Coding

Tree first, chat second. The main conceptual object is the block tree, not the message stream.

Readable at a glance. Each block should be a tidy, card-like unit with a clear title and limited width.

Always know where you are. Breadcrumbs + columns + highlighting should make position obvious.

Composable. Data structures and components should make it easy to add real AI later (replace fake content with streamed responses).

No profile for now. Ignore profile creation logic while implementing UI; it will be wired in later.

## View Model: Single-Block Focus

IMPORTANT: The primary learning view should show **only one block at a time**, not multiple columns.

- The active block is rendered like a normal chat session:
  - Scrollable from top to bottom.
  - Shows the block’s structured content + local chat history.
- Navigation between blocks happens via:
  - Breadcrumb/path in the header (clickable segments).
  - Previous/next buttons for:
    - Parent vs child blocks.
    - Previous/next block in the same thread.
  - A separate **Block Map** / overview screen.

The **Block Map** is the only place where we see multiple blocks at once. It must visually indicate:

- Parent–child relationships.
- Thread relationships (blocks at the same depth with the same `threadId`).

All future frontend changes should respect this “single active block + separate map view” design.
