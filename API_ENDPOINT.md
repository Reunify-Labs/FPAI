# FPAI Backend Deployment Info

**Status**: 🟢 Deployed Successfully
**Last Updated**: 2026-02-08 16:15 UTC

## API Endpoint
**Base URL**: `https://sfc3x4krb1.execute-api.us-east-1.amazonaws.com/prod`

## Available Routes
- **GET** `/health`: Check service status
- **POST** `/chat`: Chat with the AI Agent
  - Body: `{"messages": [{"role": "user", "content": "..."}]}`
- **GET** `/session?id=...`: Retrieve chat history
- **POST** `/continue`: Continue a chat session
- **GET** `/tools`: List available tools
- **GET** `/images`: Proxy image search (if implemented)
