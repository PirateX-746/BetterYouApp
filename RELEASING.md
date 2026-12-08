# Releasing BetterYou

`main` is always exactly what is live. Railway deploys every push to `main`
(frontend, backend and gateway). Each `DEV` → `main` pull request is one
release, and is recorded as a GitHub Release with a version tag.

```
feature work ──► DEV ──(pull request)──► main ──► Railway deploys
                                            └───► GitHub Release vX.Y.Z
```

## Version numbers

`vMAJOR.MINOR.PATCH`, the same for frontend and backend.

| Bump | When | Command |
|---|---|---|
| patch `1.1.0 → 1.1.1` | Bug fixes only | `scripts/bump-version.sh patch` |
| minor `1.1.0 → 1.2.0` | A new feature, nothing breaks | `scripts/bump-version.sh minor` |
| major `1.x → 2.0.0` | Users or data must adapt (e.g. a migration that changes how data is stored) | `scripts/bump-version.sh major` |

The running version is shown at the bottom of practitioner **Settings**, e.g.
`BetterYou v1.1.0 · 49f6eb1` (the commit it was built from).

## Steps

1. **On `DEV`, check it is ready.** CI green (typecheck, lint, tests, build).
   Look at what changed: `git diff --stat origin/main origin/DEV`.
   Anything touching the database? Plan the migration and take a backup first.
2. **Bump the version** on `DEV` and commit it:
   `scripts/bump-version.sh minor` → commit `Release v1.2.0`.
3. **Open the `DEV` → `main` pull request.** Its description becomes the
   release notes (the template has the headings). Write it for practitioners.
   The **Release / version-check** job fails if the version wasn't bumped.
4. **Merge.** Railway builds and deploys. The **Release** workflow tags the
   merge commit and publishes the GitHub Release.
5. **Check live.** Log in, try the new feature, open a patient, book an
   appointment. Settings should show the new version.

## When something goes wrong

- **Broken right after a deploy:** Railway → the service → Deployments →
  redeploy the previous one (about a minute, no code change). Then fix on `DEV`.
- **Urgent small fix:** fix on `DEV`, `scripts/bump-version.sh patch`, and
  release as above.
- **Releases that touch data:** back up first (`~/Documents/BetterYou-backups`).
  Keep migrations additive so the previous version still works after a rollback.

## Notes

- A merged pull request whose version already has a tag deploys but makes no
  release (the workflow leaves a warning). Bump the version to record it.
- Tags are permanent history: don't move or delete a published one. If a
  release was bad, ship the fix as the next patch version.
