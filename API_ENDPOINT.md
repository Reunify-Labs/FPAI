# FPAI Backend Deployment Info

**Status**: 🟢 Deployed Successfully
**Last Updated**: 2026-02-09 07:30 UTC

## API Endpoint
**Base URL**: `https://sfc3x4krb1.execute-api.us-east-1.amazonaws.com/prod`

## Authentication
All API endpoints require Firebase Authentication.

Include this header in every request:

```http
Authorization: Bearer <firebase-id-token>
```

## Available Routes

### **GET** `/health`
Check service status.

### **POST** `/chat`
Start a new personalized tutoring session.

**Request Body:**
```json
{
    "question": "What is machine learning?",
    "user_profile": {
        "user_role": "Software Engineer",
        "knowledge_level": "Beginner|Intermediate|Advanced",
        "learning_goal": "Academic|Practical",
        "learning_style": "Code-heavy|Visual|Textual|Mixed",
        "chosen_vibe": "Friendly and encouraging",
        "other_context": "I prefer concise answers"
    },
    "topic_name": "Machine Learning",
    "system_prompt": "Optional: Override tutor profile with custom prompt",
    "model": "Optional: Specify LLM model"
}
```

**Response:**
```json
{
    "success": true,
    "session_id": "uuid",
    "block": {
        "id": "uuid",
        "content": "response text",
        "block_type": "text",
        "subblocks": [],
        "metadata": {},
        "created_at": "iso timestamp"
    },
    "user_profile": { ... }
}
```

### **POST** `/continue`
Continue an existing chat session. Optionally drill down into a concept by providing `parent_block_id`.

**Request Body:**
```json
{
    "session_id": "uuid",
    "question": "Can you explain that differently?",
    "parent_block_id": "Optional: Block ID to drill down into (creates subblock)",
    "topic_name": "Optional: New topic for calibration",
    "update_profile": {
        "knowledge_level": "Advanced"
    }
}
```

**Response:**
```json
{
    "success": true,
    "session_id": "uuid",
    "parent_block_id": "uuid (if drilling down)",
    "block": {
        "id": "uuid",
        "content": "response text",
        "block_type": "text",
        "subblocks": [],
        "metadata": {
            "tool_results": [
                {
                    "tool_name": "search_wiki_images",
                    "images": [...]
                }
            ],
            "parent_block_id": "uuid (if this is a subblock)"
        }
    },
    "user_profile": { ... }
}
```

### **GET** `/session?id=...`
Retrieve chat history and session details.

### **GET** `/tools`
List available tools for the AI agent.

### **GET/POST** `/images`
Search for images on Wikipedia.

---

## User Profile Fields

| Field | Description | Options |
|-------|-------------|---------|
| `user_role` | User's occupation/role | Any string (e.g., "Student", "Software Engineer") |
| `knowledge_level` | Current expertise level | `Beginner`, `Intermediate`, `Advanced` |
| `learning_goal` | Learning focus | `Academic` (theory), `Practical` (application) |
| `learning_style` | Preferred content format | `Code-heavy`, `Visual`, `Textual`, `Mixed` |
| `chosen_vibe` | AI personality/tone | Any string (e.g., "Friendly", "Sarcastic but helpful") |
| `other_context` | Additional preferences | Any string |

## Topic Calibration

When you provide a `topic_name`, the tutor will ask 3 calibration questions:
1. **Current Familiarity** - How familiar you are with this specific topic
2. **Use Case/Context** - Why you're learning this (stuck on bug, writing essay, etc.)
3. **Barrier** - What specifically confuses you or is most difficult

---

## 🤖 Agent-Driven Profile Updates (NEW!)

The AI tutor can **autonomously update the user's profile** based on conversation cues using the `update_learner_profile` tool.

### When the agent updates your profile:

| Trigger | Example | Profile Change |
|---------|---------|----------------|
| Uses advanced terminology | "What about backpropagation's gradient flow?" | `knowledge_level` → Advanced |
| Struggles with basics | "Wait, what's a variable?" | `knowledge_level` → Beginner |
| Asks for code | "Show me the code" | `learning_style` → Code-heavy |
| Asks for visuals | "Can you draw a diagram?" | `learning_style` → Visual |
| Wants implementation | "How do I actually do this?" | `learning_goal` → Practical |
| Wants theory | "Explain the math behind it" | `learning_goal` → Academic |
| Requests tone change | "Be more casual" | `chosen_vibe` → (updated) |

### Response includes profile updates:

When the agent updates your profile, the response will contain:
```json
{
    "success": true,
    "block": {
        "subblocks": [
            {
                "block_type": "tool_result",
                "metadata": {
                    "tool_name": "update_learner_profile",
                    "success": true
                },
                "content": "{\"message\": \"Profile updated: User demonstrates advanced understanding\", \"updates\": {\"knowledge_level\": {\"from\": \"Beginner\", \"to\": \"Advanced\"}}}"
            }
        ]
    },
    "user_profile": {
        "knowledge_level": "Advanced",
        ...
    }
}
```

The tutor adapts seamlessly without interrupting the learning flow!
