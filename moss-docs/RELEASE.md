# Moss Release Instructions

## Release

1. Before you run the release in CI, build Moss locally. Use `yarn setup:release`, not `yarn setup`, because the release build requires the whisper-server binary and the ASR model, which only `setup:release` fetches. Compile the zomes next, because the renderer imports `hrl_locator.wasm` and neither setup script builds it. Then run the build command for your platform from `package.json`. For Linux:

```
yarn setup:release
yarn build:zomes
yarn build:linux
```

The `release-check` workflow builds the installers, unsigned, on every platform. It runs on pull requests that change workflows, release build scripts, `electron-builder.yml`, `yarn.lock` or a `package.json`. You can also start it by hand from the Actions tab. It and `publish-dev` share the build steps in `.github/workflows/build-app.yaml`. The stable `publish` workflow (`release.yaml`) has its own steps, so `release-check` does not test it.

2. If Moss builds fine locally, set the version number in `package.json` to the number you want to release Moss under. Then create a draft release on github with a tag `v[version number]`, for example `v0.16.0`:

![alt text](./img/draft-release.png)

Then click **"Save Draft"** to save the release as a draft. The CI workflow will expect a _draft_ release with the correct tag to upload the assets.

3. Now check out the `release` branch locally, merge `main` into `release` and run `git push`. This should start the release workflow on github.

4. Once the release workflow has succeeded, verify that all the expected assets have been added to the draft release and download one that's compatible with your operating system in order to do a manual test run. If it works to your satisfaction, you can publish the release, as pre-release or "latest", depending on what's appropriate.

## Update to a new version of Holochain

The `main` branch does not use the stock Holochain binaries. It uses `holochain` and `hc` binaries from a release of the Lightningrod Labs fork, `lightningrodlabs/holochain`. These carry the hello/PoK access module and mDNS LAN discovery. The `binarySources` block in `holochain-checksums.json` points the fetch at the fork release. `lair-keystore` and `kitsune2-bootstrap-srv` have no entry in that block, so they still come from the stock `holochain/holochain` release.

### Move to a new fork release (`main`)

1. Cut the fork release in `lightningrodlabs/holochain`. Its tag has the form `holochain-<version>-mdns.<n>`.
2. In `holochain-checksums.json`, set `binariesTag` of the `holochain` and `hc` entries in `binarySources` to the new tag.
3. Replace the ten `holochain` and `hc` checksums with the values from the `checksums-sha256.txt` asset of the fork release. Make sure that each value matches the GitHub asset digest.
4. Update the `_FIELD_TEST_ONLY` note at the top of the file: the fork commit, the kitsune2 rev, the release tag, the workflow run, and one line that says what the release changes.
5. If the Holochain version changes, update it in `moss.config.json` too.
6. Run `yarn fetch:binaries`, `yarn fetch:hc` and `yarn check:binaries`. If you build locally, delete the old `resources/bins/*-mdns.*` files first, because the build packs every file in `resources/bins`.
7. Bump the versions of `@theweave/cli` and `@theweave/wdocker`, because both packages ship a copy of `holochain-checksums.json` and `moss.config.json`.
8. Follow the release process from the [Release](#release) section above.

Do not run `yarn update-hc-checksums` on `main`. It reads only the stock `holochain/holochain` release and rewrites the whole file, so it deletes the note, the `binarySources` block and the fork checksums.

### Move to a new stock release (`upstream-0.7`)

1. Go to https://github.com/holochain/holochain/releases and select the Holochain release you want to use.
2. Update the Holochain version in `moss.config.json`.
3. Run `yarn update-hc-checksums` locally to update the checksums in `holochain-checksums.json`.
4. Run `yarn fetch:binaries` locally to fetch the new binaries.
5. Follow the release process from the [Release](#release) section above.

## Update to a new version of group happ

Trigger the `publish-happ` workflow. It creates a draft release tagged `group-happ-v<version>`. The version is the workflow's `version` input. If you leave the input empty, the workflow uses the version in `package.json`. A version with no prerelease suffix, for example `0.16.0`, gives a release that is not marked as a prerelease.

Publish the draft, because the fetch script cannot download a draft asset. Then put the version and the sha256 hash of the happ bundle in `moss.config.json`.

## Releasing NPM packages

For the CLI, make sure the updated holochain binaries have been fetched (`yarn build:cli ; cd cli && npm run postinstall`)

When updating all packages, publish in this order:

1. @theweave/api
1. @theweave/moss-types
1. @theweave/tool-library-client
1. @theweave/group-client
1. @theweave/elements
1. @theweave/utils
1. @theweave/cli
1. @theweave/wdocker

### Publishing only some of them

A package whose source has changed since its last release must be bumped and
republished before anything that depends on it, even when that package is not
what you set out to publish. In the monorepo yarn links every `@theweave/*`
dependency to the workspace, so an import resolves against source that may
never have been released; an installed copy resolves the same import against
the registry and dies at module load with "does not provide an export named
…". The version number alone does not tell you — a package can sit at one
version for weeks while its source moves.

`scripts/publish-staleness.mjs` checks this and runs as a `prepublishOnly`
hook for every package with sibling `@theweave/*` dependencies. To check
before you start:

```
node scripts/publish-staleness.mjs <package-dir>
```

Set `PUBLISH_ALLOW_STALE_DEPS=1` to publish anyway (for example when the
changed source is irrelevant to the dependent, or the registry is
unreachable).

The gate is static; it cannot prove the tarball works. For anything with a
bin, install the packed tarball from the real registry and run it before
announcing the release — `wdocker/README.md` has the procedure.

## Freezing the developer docs for a version

The developer docs site (`docs/`, deployed from the `release-docs` branch) serves the current
Moss line at the site root and older lines under `/<version>/`. The version switcher in the nav
and the notice on old pages read `docs/.vitepress/versions.ts`.

When a new Moss line starts, freeze the docs of the line it replaces:

1. Copy `docs/build`, `docs/concepts`, `docs/index.md` and `docs/api-reference` from the last
   commit of the old line into `docs/<old version>/`.
2. In the copied `index.md`, prefix the hero `link:` values with `/<old version>` and name the
   version in the tagline.
3. Add the old version to `versions` in `docs/.vitepress/versions.ts`, with `current: false`.
4. In `docs/.vitepress/config.mts`, add a sidebar function for the frozen line (copy the current
   one and remove pages the old line did not have) and register it under its base path.
5. Run `yarn docs:build`. It fails on dead links, so fix any link in the frozen pages that
   pointed at a page the old line did not have.
