# Release

Pushing a `vX.Y.Z` tag publishes `@laskaridis/skills-evals` to npm. The
[publish workflow](../.github/workflows/publish.yml) runs the CI checks first
and publishes only if they pass.

## Release a new version

1. Start from an up-to-date, clean `main`.

   ```bash
   git switch main && git pull
   ```

2. Run the checks.

   ```bash
   pnpm check
   ```

3. Bump the version without tagging. Use `patch`, `minor` or `major`.

   ```bash
   npm version patch --no-git-tag-version
   ```

4. Commit and push.

   ```bash
   git commit -am "Release vX.Y.Z"
   git push origin main
   ```

5. Tag and push the tag. The tag must equal `v` plus the `package.json`
   version, or the workflow fails.

   ```bash
   git tag vX.Y.Z
   git push origin vX.Y.Z
   ```

6. Watch the **Publish** run under the repository's Actions tab. If the `npm`
   environment has required reviewers, approve the run.

7. Verify the release.

   ```bash
   npm view @laskaridis/skills-evals version
   ```

## Troubleshooting

- **`ENEEDAUTH`:** the trusted publisher fields do not match. Check the
  workflow filename, repository and environment name. They are case-sensitive.
- **Tag does not match package version:** delete the tag, fix the version,
  then tag again.

  ```bash
  git tag -d vX.Y.Z && git push origin :refs/tags/vX.Y.Z
  ```
