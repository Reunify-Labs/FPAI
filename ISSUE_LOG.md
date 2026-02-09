# Issue Log

## 1. **Cold Start / Long-Running Operation Timeouts**
**Status**: ⚠️ Known limitation
**Severity**: Medium (UX Impact)
**Affected Endpoint**: `POST /chat`, `POST /continue` (when triggering complex tools like `generate_math_animation`)

### Description
Requests involving `generate_math_animation` often exceed the **29-second hard timeout** of API Gateway, resulting in a `504 Gateway Timeout` error for the client. This is exacerbated by Lambda cold starts (~10s initialization).

### Current Behavior
1.  Client sends request.
2.  Lambda starts, calls Manim.
3.  API Gateway times out after 29s and returns `504` to client.
4.  **Lambda continues running** in the background (configured timeout: 15 mins).
5.  Lambda successfully renders video and updates DynamoDB session.

### Workaround (Frontend)
The frontend must handle `504` errors by:
1.  Ignoring the error if it was a complex request.
2.  Polling `GET /session?id=...` every few seconds to check if the new block/subblock has appeared in the session history.

### Long-term Solution
Architectural change required for robust long-running jobs:
1.  **Asynchronous API**: `POST /chat` returns `202 Accepted` + `job_id` immediately.
2.  **Queue**: Request is sent to SQS.
3.  **Worker**: Separate Lambda processes the queue.
4.  **Notification**: Frontend polls status or uses WebSockets.
