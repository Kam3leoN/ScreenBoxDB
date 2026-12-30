---
name: git-release-workflow
description: Safe Git workflow for ScreenBox DB. Use when inspecting status, preparing commits, or a release checklist. Never force-push. After a requested update, push and deploy to Vercel prod.
---

# Git

1. Vérifier `.git`. Sinon `NOT RUN`.
2. `git status` + diff. Conventional Commits.
3. Ne pas committer `.env.local`, `dist/`, secrets.
4. Après une mise à jour demandée : commit, `git push origin`, `npx vercel --prod --yes`.
   Migration en ligne / scrape massif / Git destructif : accord humain.
5. Jamais `--force`.
