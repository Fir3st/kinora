---
layout: default
lang: en
chapter: drive
title: Google Drive and sharing
order: 6
---
# Use Google Drive with Kinora

Each family tree lives in its own `.kinora.json` file on the owner's Google Drive. Visitors to a public Kinora site can see its published edition. To work with the source, each person signs in to Google and opens a file they have permission to access. Linking two people across trees grants no access to the other file.

For a second copy, [back up with an agent without developer keys](backup.md). The following setup is for sharing a single file and editing it directly from the web app.

## Set up Google access for a deployment

The site operator sets this up once. Independent installations can use separate Google Cloud projects.

1. Select a project in the [Google Cloud Console](https://console.cloud.google.com/) and enable the Google Drive API and Google Picker API.
2. In Google Auth Platform, set the application name, contact details, audience and [`drive.file` scope](https://developers.google.com/workspace/drive/api/guides/api-specific-auth). For an external app in testing, add each participant's account as a test user. Before a public rollout, check Google's publishing and verification requirements.
3. Create a [Web application OAuth client](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid). Under **Authorized JavaScript origins**, add the exact origin of each trusted installation, including the port if applicable. Omit the path. For example, enter `https://family.example.org`. For the [local MCP connection](mcp.md), also authorize `http://127.0.0.1:43187`.
4. In the same project, create a [Google Picker browser API key](https://developers.google.com/workspace/drive/picker/guides/web-picker). Restrict it to the Google Picker API and the trusted sites that use it, such as `https://family.example.org/*` and, for local MCP, `http://127.0.0.1:43187/*`. Kinora derives the project number from the numeric prefix of the client ID. Never enter an OAuth client secret or a Google account password in Kinora.
5. Open Kinora directly in a browser tab. The host must allow Google Identity Services, Google Picker, requests to `https://www.googleapis.com` and the Google sign-in popup. If you set `Cross-Origin-Opener-Policy`, use `same-origin-allow-popups`. Website restrictions on the Picker key require a `Referer` header that includes the origin. A suitable referrer policy is `strict-origin-when-cross-origin`.

## Connect and open a tree

1. Select **Úložiště** (Storage), expand **Přímé sdílení na Disku Google** (Direct Google Drive sharing), then select **Připojit Disk Google** (Connect Google Drive).
2. Enter the deployment's **OAuth Client ID** and **Klíč Google Picker** (Google Picker key). Select **Přihlásit přes Google** (Sign in with Google). Sign in with your own account and allow access to selected files.
3. To open an existing tree, select **Otevřít z Disku Google** (Open from Google Drive) and choose its `.kinora.json` file. With [`drive.file`](https://developers.google.com/workspace/drive/api/guides/api-specific-auth), choosing the file grants that installation access within your own permissions.
4. To start a tree instead, select **Nový rodokmen** (New family tree), enter a name, choose **Vybrat úložiště** (Choose storage) and select **Disk Google** (Google Drive). You can also use **Import GEDCOM**, review the import and choose **Disk Google**.

Kinora creates a [private file](https://developers.google.com/workspace/drive/api/reference/rest/v2/Visibility) at the root of My Drive and disables resharing by editors on that new file. Moving the file to a shared folder can give others inherited access.

## Share and link trees across three installations

Suppose Anna, Boris and Cyril each run Kinora and own a tree. **Sharing gives access to the entire source file**, including notes, sources, portraits, links, history and original GEDCOM details. Even a viewer can copy information they can read.

1. Anna opens her tree and selects **Sdílet** (Share). She enters Boris's email, chooses **Editor** and selects **Odeslat pozvánku** (Send invitation). She repeats this for Cyril with **Čtenář** (Viewer). Google emails each invitee. Boris and Cyril control access to their own trees separately.
2. Boris opens Anna's shared file from Drive in the same tab as his own tree. He switches trees by selecting the current tree title. To keep seeing each other's changes, everyone should open the same Drive file. A downloaded copy is independent.
3. In a tree he can edit, Boris opens a person's profile and selects **Propojit s jiným stromem** (Link to another tree). He selects the other tree and the matching person. The link is stored in the first tree. A link back requires a separate edit in the second tree.
4. To change a role, Anna opens **Sdílet**, selects the person's current role and chooses the new role or **Odebrat přístup** (Remove access). She selects **Uložit** (Save).

Use **Spravovat na Disku Google** (Manage in Google Drive) to review [group, organization and inherited permissions](https://developers.google.com/workspace/drive/api/guides/manage-sharing). Removing a direct grant may leave inherited access in place. It cannot remove copies already downloaded.

Keep general access restricted. Kinora blocks content edits when Drive reports an `anyone` permission in file metadata. On shared drives, Google can [omit the permissions list](https://developers.google.com/workspace/drive/api/reference/rest/v2/files), so check access in Drive itself.

## Refresh, recover a draft or reconnect

For the latest saved tree, select **Další možnosti** (More options), then **Načíst aktuální verzi** (Load current version). Publishing is separate. The owner's publishing process needs the same file available locally through synchronization. A saved change reaches the site only after deployment and only within the owner's approved selection.

Each UTF-8 file can be up to 20 MiB, including history. Before writing, Kinora checks the tree ID, the latest content revision and the user's current editing rights. It sends the file's metadata ETag in `If-Match` when [uploading a new revision](https://developers.google.com/workspace/drive/api/reference/rest/v2/files/update). Concurrent edits are not merged automatically.

If a save fails, check the latest file and sharing settings in Drive before retrying. Kinora never retries writes automatically. If **Zachránit neuložené změny** (Recover unsaved changes) appears under **Další možnosti**, download the draft before closing the tree, disconnecting or refreshing the page. After a conflict, load the latest version and reapply the relevant changes.

[Google access expires](https://developers.google.com/identity/oauth2/web/guides/use-token-model). Kinora keeps its connection in page memory. After expiry, disconnection or a page reload, reconnect and reopen the files. **Odpojit Disk Google** (Disconnect Google Drive) ends the current session. You can revoke the app's authorization separately in your Google account.

## Check the deployment with test accounts

The tests in `tests/drive.test.mjs` use simulated HTTP responses. Use a fictional tree and three test accounts to verify sign-in, file selection, email delivery and your organization's policies.

- Check that a signed-out visitor cannot read the source file. Have Boris save a change and Cyril reload it. Confirm Cyril cannot write.
- Change Boris to a viewer while he has the tree open. Verify he cannot save another edit from that tab.
- Give two accounts editing rights and try saving changes to the same revision simultaneously. Verify one save stops with a conflict. This checks how Drive handles the ETag condition in your deployment.
- Disconnect the network during a test save. Verify the file's actual state and recover any draft before retrying.
