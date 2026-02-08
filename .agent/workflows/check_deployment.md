---
description: Check the status of the latest GitHub Actions workflow run and deployment
---

1. List the most recent workflow runs to get the ID of the latest run
// turbo
```bash
gh run list --limit 1
```

2. Get the detailed status of jobs for the latest run (replace RUN_ID with the actual ID from step 1 if needed, or use the latest)
// turbo
```bash
gh run view $(gh run list --limit 1 --json databaseId --jq '.[0].databaseId') --json jobs --jq '.jobs[] | {name: .name, status: .status, conclusion: .conclusion}'
```

3. Check the status of the 'deploy' job specifically
// turbo
```bash
gh run view $(gh run list --limit 1 --json databaseId --jq '.[0].databaseId') --json jobs --jq '.jobs[] | select(.name == "deploy") | {name: .name, status: .status, conclusion: .conclusion}'
```

4. If the deployment failed, retrieve the last 50 lines of the deploy job log to diagnose
```bash
RUN_ID=$(gh run list --limit 1 --json databaseId --jq '.[0].databaseId')
JOB_ID=$(gh run view $RUN_ID --json jobs --jq '.jobs[] | select(.name == "deploy") | .databaseId')
gh run view $RUN_ID --log --job=$JOB_ID | tail -n 50
```

5. View any CloudFormation stack events if there was a deployment failure (grep for "UPDATE_FAILED" or "CREATE_FAILED")
```bash
RUN_ID=$(gh run list --limit 1 --json databaseId --jq '.[0].databaseId')
JOB_ID=$(gh run view $RUN_ID --json jobs --jq '.jobs[] | select(.name == "deploy") | .databaseId')
gh run view $RUN_ID --log --job=$JOB_ID | grep -C 5 "FAILED"
```
