# Merge Instructions: Co-founder's Changes + Your Frontend

Run these commands **in your terminal** (you have auth there). After completing, you can `git add`, `git commit`, and `git push` yourself.

## Step 1: Fetch and merge

```bash
cd "/Users/justin-liao/Reunify Labs/FPAI"
git fetch origin
git merge origin/main
```

## Step 2: If there are NO conflicts

If the merge completes cleanly, you're done. Skip to **Step 6**.

## Step 3: If there ARE conflicts

Git will list conflicted files. Resolve them as follows:

### For `frontend/` files (keep your changes)

Your frontend has the copy-paste, thumbs up/down, etc. Keep your version:

```bash
# For each conflicted frontend file, keep yours:
git checkout --ours frontend/path/to/file
git add frontend/path/to/file
```

Or open each file, resolve conflicts manually (keep your copy-paste + feedback logic), then `git add` it.

### For non-frontend files (take co-founder's)

```bash
# For each conflicted non-frontend file, take theirs:
git checkout --theirs backend/path/to/file   # or whatever path
git add backend/path/to/file
```

## Step 4: After resolving all conflicts

```bash
git add .
git status   # verify all conflicts resolved
```

## Step 5: Complete the merge

```bash
git commit -m "Merge origin/main: keep frontend (copy-paste, feedback), integrate co-founder updates"
```

## Step 6: Push

```bash
git push origin main
```

---

**Quick reference:**
- `--ours` = your local version
- `--theirs` = remote (co-founder's) version
- For frontend: prefer `--ours` to keep your UI changes
- For backend/other: prefer `--theirs` to get co-founder's latest
