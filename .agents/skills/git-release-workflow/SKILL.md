---
name: git-release-workflow
description: Safe Git workflow for ScreenBox DB. Use when inspecting status, preparing commits, or a release checklist. Never push or deploy without explicit human approval.
---

# Git

1. Vérifier `.git`. Sinon `NOT RUN`.
2. `git status` + diff. Conventional Commits.
3. Ne pas committer `.env.local`, `dist/`, secrets.
4. Commit / push / deploy / migrate production : accord humain explicite.
5. Jamais `--force`.
