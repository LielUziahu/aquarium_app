# Workspace Rules — Mevo'ot Yam Aquarium Management App

## Mandatory Documentation Sync on Every Commit

Before creating **any** git commit in this repository, you MUST:

1. **Update `build_ver.md`:**
   - Record the new commit entry in the chronological commit log (with sequential number, date/time in `Asia/Jerusalem`, and a concise Hebrew description of the change).
   - If the previous row used a placeholder hash (e.g. `*(קומיט נוכחי)*`), backfill its actual short SHA from `git log` so every prior entry has its exact commit hash.
   - Update the version / milestone summary table and commit count header whenever a new feature, fix wave, or release milestone is added.
2. **Update `README.md`:**
   - Whenever a commit adds, modifies, or removes any user-facing feature, role/permission rule, Hash route, Firestore collection/security rule, GitHub Actions workflow, external integration/connection, secret/env var, or build/test step, update the corresponding section(s) in `README.md` so it stays completely accurate.
3. **Stage and commit together:**
   - Include `build_ver.md` (and `README.md` when updated) in the same commit.
   - Never leave `build_ver.md` or `README.md` out of date after committing changes.
