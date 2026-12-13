---
layout: default
lang: en
chapter: development
title: Development and testing
order: 8
---
# Development and testing

The browser, MCP server and publisher share a data model. Run them from a repository checkout without installing packages. Use Python 3 for the local preview and Node.js 24.4 or later for MCP, publishing and tests.

## Find the relevant code

| Path | Responsibility |
| --- | --- |
| `dist/index.html`, `app.mjs`, `view.mjs`, `style.css` | Browser interface, profiles and family view. |
| `dist/model.mjs`, `build.mjs` | Tree validation, revisions, name index, family relationships and events. |
| `dist/workspace.mjs`, `drive.mjs` | Open trees, drafts, local saves and Google Drive access. |
| `dist/gedcom.mjs` | GEDCOM reader and writer. |
| `mcp.mjs`, `dist/bridge.mjs`, `dist/tools.mjs` | Local server, browser connection and agent tools. |
| `cloud.mjs`, `mounts.mjs`, `skills/setup/SKILL.md` | Backup consent, folder discovery, the local watcher and transfer verification. |
| `publish.mjs`, `dist/public.mjs` | Selection of approved values, site builds and deployment queue. |

**The `dist` directory contains the web app's source files.** The repository's `dist/release.json` contains `null` to load the practice tree. Visitor builds go into a separate directory. See the [artwork and portrait sources](https://github.com/Fir3st/kinora/blob/main/artwork.md).

## Follow an edit through publication

1. The browser and [agent](mcp.md) both submit changes to `Workspace`. It checks access, the starting revision and relationships. The candidate tree becomes an in-memory draft in the tab.
2. Kinora writes the source file to the selected storage, reads it back and verifies the tree ID and revision. It rebuilds the indexes and clears the draft. A failed save can leave a [recoverable draft](tree.md).
3. The owner's publisher watches the synced file and the separate selection for publication. For each queued revision it builds a complete static site and hands it to an agent with the Sites plugin. The queue advances after deployment confirmation. The [publishing and recovery guide](sites.md) explains what happens to existing history on first launch.

A batch of up to 500 changes creates one revision. A tree can hold up to 50,000 previous revisions. In practice, the 20 MiB limit on the entire file can be reached sooner.

## Verify a change

Run the following command from the project root with local port `43187` free. If an MCP client is using the port, stop that client first.

```sh
node --test tests/*.test.mjs
```

The suite covers file access, write conflicts, GEDCOM, relationships, filtering for publication, publishing and the MCP connection. It uses fictional data. Google Drive responses and the publishing agent's replies are simulated.

- In a browser, try the [first edit](index.md) and [sample import](gedcom.md). Save a test file outside the repository and reopen it to check the change.
- Use test accounts to verify [Drive sharing and conflicts](drive.md). Include revoking edit access while a file is open.
- Check a [local build](sites.md) before publishing. On a separate test Site, verify two deployments after one web edit and one MCP edit. Inspect the downloaded `release.json` as well.

## Update the documentation

GitHub Pages uses Jekyll to build only `/docs` from `main`. Edit the Czech file `docs/name.md` and the English file `docs/en/name.md` together. Keep the same `chapter` and `order` in both. The layout lives in `docs/_layouts/default.html`. Link to the corresponding `.md` files in the text.

After a successful build, check both languages, switching languages within a chapter and loading the images. GitHub Pages hosts the guides only. Keep family files, real imports and publishing work directories outside the entire repository.
