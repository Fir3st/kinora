---
layout: default
lang: en
chapter: sites
title: Publishing to Sites
order: 6
---
# Publish a complete Kinora Site for each revision

The tree owner runs one local publisher per family tree. Edits from the hosted app, a local browser tab and MCP all create revisions in the same source file. The browser saves edits. Only the owner's publisher can deploy them.

Each deployment uses the owner's Codex allowance. Grant editing access with that in mind. For a bulk update, submit the changes in one MCP batch.

## Prepare the owner's computer

- Install Node.js 24.4 or later and keep the source file synced. With Google Drive for desktop, make the file available offline. You can also use another synced folder. Check that an edit made on the web reaches the exact file you plan to watch.
- For live publishing, sign in to the Codex CLI on this computer. The [Sites plugin](https://help.openai.com/en/articles/20001339-creating-and-using-chatgpt-sites) and permission to publish the target Site must be available in a non-interactive CLI session. Seeing the plugin in a desktop conversation does not establish CLI access. Publishing requires platform-managed Git authorization through `codex_auth` or `work_proxy`. Stop at the local preview if your setup requires handling secrets manually.
- Give each tree its own unshared working directory. Only the owner should be able to write to it. Keep it outside the synced folder, the source code checkout and the files served by the website.

Run the examples from the Kinora project directory. Replace `../rodina/rodokmen.kinora.json` with the path to your tree and `../vydani` with the owner's working directory. Supply only the specific tree file and its dedicated publishing directory.

## Choose what visitors can see

**Without `public.json`, the publisher includes no people.** Access to the Site and access to the source file are separate. A visitor needs permission to open the specific source file to see the full tree. Published names cannot be used to locate that file in Kinora.

1. Open the tree from storage. Choose **Další možnosti** (More options), then **Výběr pro zveřejnění** (Select for publication).
2. Use **Hledat osobu** (Search for a person) and select the names to include. Optionally select **Zahrnout roky** (Include years of birth and death) and **Zahrnout rodinné vazby** (Include family relationships).
3. Review the selection and choose **Stáhnout výběr** (Download selection). As the owner, save the file as `public.json` directly in your unshared working directory. Use only a selection you prepared and checked yourself. Editors cannot change these approvals through the shared tree.

If a name changes, that person disappears from subsequent releases until you approve the new name. A changed year is withheld individually. Relationships include only the approved people who still have the same roles in the selected families. Kinora leaves out places, exact dates, notes, sources, family photos, edit history, original IDs, links to other trees and the source filename.

To hide everyone, save an empty selection. Changes take effect after the next successful deployment. For urgent removal, restrict access to the Site as well. Earlier releases and copies that visitors have saved may still exist.

## Preview without deploying

```sh
node publish.mjs build ../rodina/rodokmen.kinora.json ../vydani
```

The command prints the path to a fresh `dist` directory. It contains the complete website and a filtered `release.json` with a name index, timeline and family relationships. A preview uses the latest saved tree and leaves the publishing queue untouched.

If Python 3 is available, replace `PATH_TO_DIST` with the printed path and start the local server.

```sh
python3 -m http.server 43820 --directory PATH_TO_DIST --bind 127.0.0.1
```

Open the [local preview](http://127.0.0.1:43820/). With an empty selection, expect a prompt to open a tree from storage. Check names, years and relationships before starting a live deployment.

![Published preview of the Malý family with approved names, years and relationships](../assets/release.webp)

## Start publishing

Start with a test family. **The following command launches an agent for a real deployment.** Use `new` to create a Site visible only to its owner.

```sh
node publish.mjs watch ../rodina/rodokmen.kinora.json ../vydani new
```

For an existing Kinora Site, replace `new` with its exact project ID. The agent replaces the entire static website. Double-check that the project belongs to Kinora. The agent is instructed to preserve the existing audience. If you want public access, change the audience separately after reviewing the deployed result.

**The first run publishes the saved history starting with the oldest revision.** For a large initial import, use **Import GEDCOM** to create the tree in one revision.

While idle, the publisher checks the source file and `public.json` for changes every five seconds. It processes queued revisions in order. It also detects direct changes to an existing revision, but can capture only the latest visible state of those manual edits. Use Kinora or MCP to retain every revision.

For each revision, `publish.mjs` creates `jobs/<id>/dist` with only Kinora's web assets and approved data. It runs `codex exec` in the job directory and sends instructions through standard input. The agent uses the Sites workflow to configure `dist` as the static directory, deploy the website and verify the final status. Editors' notes are never sent as instructions.

The publisher checks the agent's response for a successful status, project and deployment IDs, an HTTPS URL and the matching release ID. It relies on the agent for Sites verification. After the first confirmed deployment, `state.json` records the project ID. Restarting with the same working directory reuses that Site even with `new`. Keep a separate copy of the project ID. If you lose the state file, use the existing project ID when restarting.

## Verify ongoing publication

Make one edit in the web app and one through MCP. Check for two successful deployments to the same project in Sites. For each, check the signed-out experience, open the source file as an authorized user and confirm that a viewer cannot save edits.

In the hosted app, open the source tree and choose **Další možnosti** (More options), then **Stav nasazení** (Deployment status). This compares the source revision with the release served at that address. If you changed only the publication selection, inspect the published details separately.

Keep the computer running and syncing for continuous publication. After an interruption, restart the same watcher. The working directory retains individual builds and grows over time. Protect it like the family data. Never publish the whole working directory or project checkout.

## Recover a missing confirmation

If the source becomes unavailable or the build fails, fix the cause, verify the source and restart the watcher. If the deployment outcome is uncertain, `state.json` retains a `pending` entry and blocks further attempts. The publisher times out the local agent after 15 minutes. A remote deployment may still be running.

1. Confirm the original process has stopped. Check the agent's report and Sites for the project, deployment, final status and exact release matching `pending.release`. Leave the queue stopped if you cannot establish what happened.
2. For a verified successful deployment, save a JSON object in `receipt.json` in the owner's working directory. Include `status` set to `succeeded`, the verified `projectId`, `deploymentId`, HTTPS `url` and matching `release`. Only if you have verified that no deployment happened and none is in progress, write the single JSON value `null` instead.
3. Replace `PENDING_RELEASE` with the exact value of `pending.release` and record the outcome.

```sh
node publish.mjs resolve ../vydani PENDING_RELEASE
```

Restart `watch`. If the first attempt created a project without deploying it, supply that project ID in place of `new`. If a sync conflict interrupted the revision history, restore the correct branch from backup before restarting. Avoid resetting the queue without verifying its last confirmed release.
