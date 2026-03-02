# FP-AI Frontend Internal Knowledge Base
**Purpose:** Internal systems design reference and AI-readable knowledge base  
**Status:** Current source of truth based only on the provided specification  
**Scope:** Frontend behavior and UI logic

---

## 1. Document Purpose

This document is the internal source of truth for the **FP-AI frontend demo**, designed for two audiences:

1. **Internal product/design/engineering use**
   - To align workflow, UI behavior, navigation, and rendering expectations
2. **AI/model consumption**
   - To act as the canonical knowledge base for answering questions about the FP-AI frontend
   - All answers derived from this document must stay within the truths defined here

This document does **not** define backend behavior, model orchestration, or real AI generation requirements.  
All AI outputs may be deterministic placeholders driven by frontend state, as long as the interaction feels real.

---

## 2. Source-of-Truth Rule

This document is the **known truth** for the FP-AI frontend demo.

### AI Answering Rule
Any AI or custom model using this document as a knowledge base must:
- Answer only from information contained here
- Avoid inventing missing behaviors
- Treat this document as authoritative when describing frontend workflow or UX
- Distinguish clearly between required behavior and optional/demo-only behavior

If a question cannot be answered from this document, the correct behavior is to state that the document does not specify it.

---

## 3. Scope

### Included
- Session structure
- Chat/block concepts
- Workflow states
- Main block and subblock behavior
- Confirmation rules
- Navigation behavior
- Map view behavior
- Rendering requirements
- Rich content rules
- Session utilities
- Input affordances
- Demo constraints

### Excluded
- Backend implementation
- Real LLM orchestration
- Database/storage design
- Auth or permissions
- API contracts
- Search/retrieval systems
- Actual PDF generation implementation
- Non-frontend infrastructure

---

## 4. Core Definitions

### 4.1 Session
A **Session** is a “chat” in the sidebar.  
It contains:
- one user topic
- its full block tree
- all related conversational responses and knowledge blocks

A session is the top-level container for the user’s learning flow.

---

### 4.2 Response vs Block
This distinction is critical.

#### Response
A **Response** is conversational system output that is **not** a knowledge block.

Examples:
- Clarification questions
- “What do you mean?”
- Requests for user background/context/objective
- “Pick depth/length”
- “Confirm or request edits?”
- Edit-related conversational steps

#### Block
A **Block** is a structured knowledge artifact that reads like a short lesson or textbook fragment.

Examples:
- The first generated lesson
- A continued main lesson block
- A focused subblock created from a highlight

### Hard Rule
Clarification, background/context questions, and confirmations are always **Responses**, not blocks.

---

## 5. High-Level UX Model

### 5.1 Single-Block Focus View
The main content area shows **one active item at a time**.

That active item is either:
- a conversational **Response thread** during pre-block workflow
- or an active **Block**

A block should be scrollable like a normal article or chat page.

---

### 5.2 Full Structure Visibility
The user can access the full structure through:
- a **Map** overlay / graph view
- breadcrumbs
- navigation controls

---

### 5.3 Never Lose Context
The interface must preserve context across both thread progression and concept branching.

#### Structure model
- Main blocks form a **vertical thread**
- Subblocks form **horizontal depth branches**
- Users must always be able to navigate across ancestry

#### Required navigation understanding
Users can move across:
- parent
- child
- deepest descendant

### Truth View
The **Map** view is the canonical visual representation of the entire session structure.

---

## 6. Workflow Overview

The frontend workflow has a required sequence for the first block and separate rules for later main blocks and subblocks.

### First-block sequence
1. Start new session
2. User enters initial query
3. Optional clarification
4. Mandatory background/context/objective/constraints questions
5. Generate first main block in temp/draft state
6. Run one-time confirmation gate
7. Allow reading and further exploration

---

## 7. Authoritative Workflow

## 7.0 Start New Session
User clicks:
- **New Block**
- or another create-chat entry point

### Resulting frontend state
The app resets into a **pre-block conversation** state:
- no blocks exist yet
- the UI shows the home prompt:
  - **“What do you want to explore?”**
- a chat input is available

---

## 7.1 User Enters Initial Query
The user types an initial message.

### If input is too vague
Examples:
- “SS”
- “help”
- “idk”

Then the system must:
- ask for clarification as a **Response**
- remain in pre-block conversation mode

### If input is sufficiently clear
Then the system should:
- proceed directly to background/context questions as a **Response**

---

## 7.2 Optional Clarification
If needed, the AI asks **1–2 short clarification questions**.

Examples:
- “What exactly do you want to learn?”
- “Is this about the physical robot or programming?”

The user replies, then the flow moves forward.

### Hard Rule
Clarification is:
- optional
- response-only
- never a block

After clarification, the system must proceed to the mandatory background/context step.

---

## 7.3 Mandatory Background / Context / Objective / Constraints
Before creating **any first block** in a session, the AI must ask for:

- **Background level** in the topic
- **Context** (why the user is learning this / what it is for)
- **Objective** (example: midterm study, project-building, curiosity)
- **Constraints**, including:
  - desired depth
  - length preset: short / medium / long
  - any special requests

### Hard Rule
This step is mandatory before the first block is created.

### Content Type
This step is a **Response**, not a block.

---

## 7.4 Generate First Main Block
After the user answers the background/context questions:

### Required behavior
- Create the first **Main Block**
- The first main block begins as a **temp/draft block**
- It is the first knowledge artifact in the session

### Rendering requirement
The block should render like:
- a short textbook lesson
- a GPT-style instructional response
- not a boxed card

---

## 7.5 Confirmation Gate for First Main Block
Immediately after the first main block is shown, the AI must ask:

**“Confirm or request edits?”**

### Confirmation gate rules
- This happens **once**
- The user must do one of the following:
  - **Confirm**
  - **Request edits**

### Progression constraint
The user cannot proceed until one of those actions is completed.

---

### 7.5.1 If User Requests Edits
If the user provides edit instructions:

#### Transcript behavior
The edit instruction appears in the transcript between:
- the background/context response
- and the final edited main block

#### Block behavior
- The block is regenerated or updated
- Deterministic templates are allowed
- After editing, the block becomes confirmed

---

### 7.5.2 If User Confirms
If the user confirms immediately:
- the block becomes confirmed

---

## 7.6 Reading and Learning Phase
After confirmation, the user reads the main block.

The user may then choose one of three paths:
1. **Stop and leave**
2. **Continue learning by creating a new main block**
3. **Highlight part of a block and dive deeper into a subblock**

---

## 8. Main Blocks

## 8.1 Main Blocks as a Vertical Thread
Main blocks form a vertical sequence within a session.

Example:
- Main Block 1
- Main Block 2
- Main Block 3

Each main block is part of the same session thread.

---

## 8.2 Thread Continuation Rule
Creating a later main block assumes the user has already learned:
- the previous main block
- and its related subblocks

This means new main blocks continue the learning thread forward.

---

## 8.3 Creating a New Main Block
When the user clicks:
- **Add Block**
- or **Continue**

the system should:
- ask optional clarification if needed
- ask confirmation once for the new main block

### Important restriction
Do **not** ask background/context again.

The background/context requirement applies only to the first block in a session.

---

## 8.4 Main-Block Confirmation Rule
For new main blocks after the first:
- confirmation is still asked once
- background/context is not repeated

---

## 8.5 Main-Block Ownership Rule
Only **main blocks** can continue the thread vertically.

### Hard Rule
Subblocks cannot create thread continuation blocks.

---

## 9. Subblocks

## 9.1 What a Subblock Is
A subblock is a focused knowledge block created from highlighted text inside an existing block.

This is the mechanism for diving deeper into a concept.

---

## 9.2 Creating a Subblock
Creation flow:
1. User highlights text inside a block
2. User clicks **Dive deeper**
3. A new subblock is created

### Required top-of-subblock behavior
The following should appear at the top of the new subblock:
- the highlight context
- the user’s follow-up input

This helps preserve why the subblock was created.

---

## 9.3 Subblock Content Behavior
Subblock content should be:
- more focused than the parent
- lower-level / deeper in concept detail than the parent

### Default size expectation
Subblocks are generally shorter than the parent, but they may expand if requested.

---

## 9.4 Subblock Rules
- Subblocks do **not** create thread blocks
- Subblocks may create deeper subblocks recursively
- Recursion happens via:
  - highlight
  - then dive deeper

So subblocks can have children, but they do not continue the main vertical thread.

---

## 9.5 Confirmation Rule for Subblocks
By default:
- subblocks do **not** use the confirm/edit gate

### Allowed behavior
- subblocks may ask clarification if needed
- but they should **not** run the confirm/edit gate unless explicitly configured for demo

---

## 9.6 Subblock Navigation
When moving into a subblock, the active view shifts conceptually **to the right**.

Users must be able to move:
- parent ↔ child
- across ancestry through breadcrumbs or left/right navigation

### Highlight context rule
The highlighted snippet should remain visible or referenced so users understand what triggered the subblock.

---

## 10. Navigation Model

### 10.1 Supported Navigation Concepts
The system should support navigation across:
- main thread progression
- conceptual depth
- ancestry

### 10.2 Means of Navigation
Supported navigation includes:
- breadcrumbs
- left/right navigation
- map node jumping

### 10.3 Context Preservation
At no point should the user lose understanding of:
- where they are
- which block they are reading
- what parent/child relationship exists
- which highlighted snippet led to a deeper explanation

---

## 11. Rendering Requirements for Blocks

Blocks must render like a **short textbook** or **structured GPT-style lesson**.

### Allowed content structures
- headings
- subheadings
- paragraphs
- bullets
- numbered steps
- quotes
- callouts
- code blocks
- tables
- LaTeX math
- inline references
- references section
- embedded links
- media elements

### Media/content support
Blocks may contain:
- images
- YouTube embeds
- diagrams
- animations (math only)
- audio players
- 3D model viewer placeholders

---

## 12. Input Affordances

The frontend should support these input controls or options:

### 12.1 Length preset
- short
- medium
- long

### 12.2 Model selector
- **Polaris Union** (default)
- **GPT-5.2** (web search)
- **Grok 4.1 Fast**

### 12.3 Special command
- `@animation`

This command allows the user to request a math animation.

---

## 13. Thinking Process UI

For each user input and before the AI output, the UI should show:

1. A small animated **“Thinking…”** indicator
2. A dropdown labeled **“Reasoning / Plan”**

### Reasoning/Plan requirement
This dropdown should show a:
- human-readable outline
- high-level plan

It should **not** expose raw hidden chain-of-thought.

---

## 14. Map View

Each session includes a **Map** view.

### Map contents
The map should show:
- all main blocks
- all subblocks
- all depths across the session

### Connection types
The map draws:
- vertical connections for main block thread continuation
- horizontal/depth connections for parent → child subblock relationships

### Interaction
Clicking a node should jump the user directly to that block.

### Truth rule
The map is the visual truth view of the entire structure.

---

## 15. Session Utilities

The frontend should support the following utilities:

- Rename chat
- Delete chat
- Share session link
- Download PDF
- Sidebar recents

### Share behavior
For demo purposes, sharing may be implemented as:
- a shareable URL
- or a copyable JSON blob

### Download PDF rule
PDF download applies to **main blocks only**.

### Sidebar behavior
The sidebar should show recent sessions.

### Demo reset behavior
In demo mode, clicking **New Block** should restart the workflow from the beginning.

---

## 16. Critical Rendering Principle: Rich, Inline, Adaptive

Blocks must **not** default to:
- “text first”
- followed by a separate media section stacked at the bottom

Instead, blocks should support **inline, interleaved content**.

### Meaning
Media should appear near the text that references it, not detached from it.

---

## 17. Supported Content Types

A block may contain any mix of the following content types:

- Text
  - bold
  - italic
  - light
  - regular
  - headings
  - subheadings
  - paragraphs
- LaTeX math
  - inline
  - block
- Bullets
- Numbered steps
- Images
- YouTube embeds
- Tables
- Code blocks
- Quotes
- Callouts
- Definitions of key terms
- Translation blocks
- References
- Embedded links
- Interactive diagrams (placeholder)
- Math animation engine
- Audio player (placeholder)
- 3D model viewer (placeholder)

---

## 18. Formatting Expectations by Content Type

### 18.1 Images
Images should appear as inline figures with captions where relevant.

### 18.2 References
References should appear in two ways:
- inline citation markers near the claim
- a References section at the bottom

### 18.3 Links
Links should be embedded in text and remain distinct from the references section.

### 18.4 Definitions
Definitions of key terms should appear only when critical.

### 18.5 Translation blocks
Translation blocks appear only when the user requests them.

### 18.6 Math animation
The math animation engine is only for math and is triggered by `@animation`.

---

## 19. Composition Rules

Blocks should feel like a **shortened textbook chapter**.

### Required qualities
- clear title
- short introduction
- logically flowing sections
- minimal clutter
- easy to scan

### Non-rigidity rule
Blocks should not be locked into a single rigid template.

This means:
- different questions may produce different section mixes
- different questions may use different media mixes
- media should only be included when it genuinely helps explanation

---

## 20. Layout Rules for Inline Media

If an image, video, or diagram explains a concept, it should appear:

- immediately after the paragraph or step that mentions it
- or inside the relevant section

### Hard rule
Media should not be separated far away from the text it supports.

---

## 21. References Behavior

References must:
- appear inline when used
- be collected at the bottom in a References section

### Inline style
Use a small marker or footnote-like style similar to OpenAI-style inline citations.

---

## 22. Frontend Implementation Note

For the frontend-only demo, block content should be represented as a:

**sequence of typed content nodes**

### Do not represent blocks as:
- one giant markdown string
- plus a separate media array

### Required rendering approach
Rendering should iterate through content nodes and display them inline in order.

This is necessary to support:
- interleaved text and media
- adaptive layouts
- richer textbook-like rendering

---

## 23. Hard Invariants

These are non-optional truths that should remain stable across the frontend demo.

### Workflow invariants
- A new session begins in pre-block conversation mode
- No first block may be created before mandatory background/context/objective/constraints are collected
- Clarification, background/context, and confirmations are Responses, not blocks
- The first main block starts in temp/draft state
- The first main block must pass through a confirm-or-edit gate
- User cannot proceed past the first-block gate until confirm or edit occurs

### Main block invariants
- Main blocks form a vertical thread
- Only main blocks can continue the thread
- Later main blocks do not re-ask background/context
- Later main blocks may ask clarification if needed
- Later main blocks still use a one-time confirmation step

### Subblock invariants
- Subblocks originate from highlights
- Subblocks include highlight context and follow-up input at the top
- Subblocks represent deeper, more focused content
- Subblocks do not continue the main thread
- Subblocks may recursively generate deeper subblocks
- Subblocks do not use confirm/edit by default

### Rendering invariants
- Blocks are lesson-like, not boxed cards
- Rich content is inline and interleaved
- References are both inline and collected at the bottom
- Thinking UI appears before AI output
- Reasoning/Plan is human-readable and not raw chain-of-thought

### Navigation invariants
- Users must not lose context
- Breadcrumbs/navigation/map must preserve ancestry awareness
- The map is the truth view of the full structure

---

## 24. State Interpretation Model

A useful internal model is to interpret the UI as switching among these high-level states:

1. **Pre-block conversation**
   - no blocks yet
   - clarification/background gathering
2. **Draft main block**
   - first block generated
   - awaiting confirm/edit
3. **Confirmed main block**
   - readable knowledge artifact
   - can stop, continue, or dive deeper
4. **Subblock view**
   - focused concept child block
   - navigable via ancestry and map
5. **Continued main thread**
   - later main block in same session thread

This state model is descriptive and derived from the workflow defined above.

---

## 25. AI Retrieval / QA Interpretation Layer

If an AI system uses this document to answer product questions, it should interpret the system as follows:

### 25.1 What the product is
A frontend demo for structured learning interactions that combines:
- chat-like conversational setup
- textbook-like knowledge blocks
- thread continuation
- concept branching through subblocks
- map-based structure awareness

### 25.2 What the first interaction requires
The first block cannot be generated immediately unless the system has completed:
- clarification if needed
- mandatory background/context/objective/constraints questions

### 25.3 What distinguishes Responses from Blocks
Responses are conversational control steps.  
Blocks are lesson artifacts.

### 25.4 What continuation means
Vertical continuation means creating another main block in the session thread.

### 25.5 What depth means
Horizontal depth means diving into child subblocks created from highlights.

---

## 26. Questions This Document Can Reliably Answer

An AI using this knowledge base should be able to answer questions such as:

- What is a session?
- What is the difference between a response and a block?
- What happens after a user starts a new session?
- When does the first main block get created?
- What questions must be asked before the first block?
- Is confirmation required?
- Can the user proceed without confirming the first block?
- How do main blocks relate to each other?
- Can subblocks continue the main thread?
- How are subblocks created?
- Do subblocks require confirmation?
- What content types can a block contain?
- How should media be rendered?
- What is the map view for?
- What utilities should a session support?
- What does the thinking UI show?
- How should references appear?

---

## 27. Questions This Document Does Not Fully Specify

This document does not fully specify:
- backend logic
- persistence/storage
- exact styling details
- exact component hierarchy
- permission model
- mobile responsiveness
- exact share format schema
- exact PDF format
- actual model execution logic
- how deterministic templates are authored
- whether subblock clarification uses fixed prompts
- exact animation implementation
- exact node schema for content rendering

If asked about these areas, the correct answer is that the document does not define them.

---

## 28. Canonical Summary

The FP-AI frontend demo is a session-based learning interface where a user starts in a conversational setup flow, answers background/context questions before the first block, receives a draft first main block, confirms or edits it once, and then continues learning either vertically through new main blocks or horizontally through subblocks created from highlighted text. The UI shows one active item at a time, preserves context through navigation and a map view, and renders blocks as rich, inline, textbook-like sequences of typed content nodes rather than plain text followed by detached media.

---

## 29. Final Knowledge-Base Rule

For any internal user or AI model using this document:

- Treat this file as the authoritative frontend spec in scope
- Do not add unstated product behavior
- Do not confuse Responses with Blocks
- Do not assume subblocks can continue the main thread
- Do not skip the first-block background/context step
- Do not separate rich media from the text it explains by default

If uncertain, prefer the more conservative interpretation that matches the explicit wording of this document.

---