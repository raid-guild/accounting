# Release Tagging Workflow

RaidGuild Accounting releases use [Semantic Versioning](https://semver.org/)
with a `v`-prefixed Git tag, such as `v0.1.0`.

## Policy

- Release tags point only to reviewed commits on `main`.
- The version in `package.json` must match the tag without the `v` prefix.
- Release tags are annotated and treated as immutable after they are pushed.
- Tags are created intentionally for releases, not automatically for every
  merge to `main`.
- Push the exact release tag rather than using `git push --tags`, which can
  publish unrelated local tags.

While the project is on `0.x` versions:

- increment the patch version for backward-compatible fixes and documentation;
- increment the minor version for new product capabilities or breaking
  changes;
- use prerelease identifiers such as `v0.2.0-rc.1` when a release needs testing
  before it becomes final.

The initial `v0.1.0` tag records the pre-workflow production baseline at commit
`1e3f823`.

## Prepare a Release

1. Choose the next version and update `package.json` on a release branch.
2. Include any release notes or migration instructions required by the change.
3. Pass the normal review gate:
   - `pnpm lint`
   - `pnpm build`
   - the relevant Playwright tests
4. Merge the reviewed release commit to `main`.
5. Fast-forward a clean local `main`:

   ```bash
   git switch main
   git pull --ff-only origin main
   ```

6. Confirm that `package.json`, `HEAD`, and the intended version agree. Also
   confirm that the tag does not already exist locally or on the remote:

   ```bash
   TAG=v0.2.0
   test "$(git branch --show-current)" = "main"
   test "$(node -p "require('./package.json').version")" = "${TAG#v}"
   test "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)"
   test -z "$(git tag --list "$TAG")"
   test -z "$(git ls-remote --tags origin "refs/tags/$TAG")"
   ```

   Each command exits nonzero when a release precondition is not satisfied.

## Create and Verify the Tag

Create an annotated tag on the reviewed `main` commit:

```bash
git tag -a v0.2.0 -m "Release v0.2.0"
```

Verify both the annotation and its target before publishing:

```bash
git show --no-patch --decorate v0.2.0
git rev-list -n 1 v0.2.0
git rev-parse HEAD
```

The final two commands must return the same commit.

## Publish

Push `main` first, followed by the exact tag:

```bash
git push origin main
git push origin refs/tags/v0.2.0
```

After the tag is visible on GitHub, create a GitHub Release from that tag when
human-readable release notes or packaged artifacts are useful.

## Correcting Mistakes

If an incorrect tag has not been pushed, delete it locally and create it again:

```bash
git tag -d v0.2.0
```

Do not silently move or force-push a published release tag. If released code
needs a correction, make a new reviewed commit and publish the next patch
version. If exceptional circumstances require removing a published tag,
coordinate the change with the team and document why.
