---
layout: default
lang: en
chapter: backup
title: Back up with an agent
order: 5
---
# Back up your tree with an agent

Your main file stays on your computer. An agent helps you choose a private location for a second copy, such as Google Drive or Dropbox. You can set up backups without developer keys.

## Add Kinora to your agent

If Kinora already appears in your agent, continue to the first connection. The local plugin requires Node.js 24.4 or newer. Run only one MCP server on port 43187.

- **Codex** supports [custom plugin catalogs](https://developers.openai.com/plugins/build/plugins). Run `codex plugin marketplace add Fir3st/kinora` once. In the desktop app’s plugin directory, select and install Kinora.
- For **Claude Code**, [download and unzip the project](https://github.com/Fir3st/kinora/archive/refs/heads/main.zip). Run `claude --plugin-dir .` in its root folder, then enter `/kinora:setup` in chat. See [local plugins in Claude Code](https://code.claude.com/docs/en/plugins).
- Other clients can use [the standalone MCP server](mcp.md). If yours cannot load plugin skills, ask the agent to follow the [backup procedure](https://github.com/Fir3st/kinora/blob/main/skills/setup/SKILL.md).

## Connect for the first time

Run **Setup** in the installed Kinora plugin. If you already [use Kinora over MCP](mcp.md), you can start with this message in chat.

> Start Kinora and show me which connected storage services I can use for a backup. Ask me where to save it first.

1. The agent checks which services it can use in this session. Kinora also looks for common synced folders on your computer. If your provider uses a different location, select its existing synced folder and confirm the exact location with your agent. If you need to sign in, do so with the provider. Keep passwords and keys out of chat.
2. Select a local `.kinora.json` file. If your client cannot pass its location to the agent, give the agent the full path. To start from scratch, give the tree a name and approve its creation. Kinora saves the new file in the `Kinora` folder in your home directory and returns its exact path.
3. Check the source file, destination folder and account the agent proposes. Choose a location outside shared folders. You can set one destination per tree or keep your file local only.
4. Before you approve, remember that **the copy contains the entire tree**, including portraits, sources, notes and the history of deleted records. After the first transfer, ask the agent for the backup filename and the verification result.

To edit, open [local Kinora](http://127.0.0.1:43187/) while the MCP server is running. Select **Úložiště** (Storage), then **Otevřít soubor pro úpravy** (Open file for editing) and choose the main file. For edits in chat, choose **AI agent**, then **Připojit přes MCP** (Connect via MCP). Point the [Sites publisher](sites.md) at the same main file.

## When changes reach the cloud

**A synced folder on your computer** is the easiest option for ongoing backups. Keep the main file outside that folder. The running MCP server checks for changes every five seconds and updates the copy in the folder. The provider's desktop app uploads it. The `folder` status confirms a write to the folder. Check the provider's app to see whether the upload finished.

If you close your MCP client and want to keep updating the copy in the folder, you can start a separate watcher from the Kinora directory after setup. It runs until you press `Ctrl+C`.

```sh
node cloud.mjs watch
```

**Storage connected only through your agent** requires an active agent turn. Edits you save while the agent is away stay in the main file. When you return to chat, say “Check my Kinora backups and finish any pending transfers.” Kinora uses the latest saved version. Opening the chat alone does not guarantee a transfer.

For safe updates, the agent needs to upload a local file unchanged, create a file only if absent, update an existing file only if its version still matches and verify the resulting SHA-256 or Dropbox content hash. If the connected service lacks those capabilities, use its synced desktop folder.

## Handle differences or missing confirmation

| Status | What to do |
| --- | --- |
| `queued` | Local changes are waiting. Reconnect storage and ask the agent to finish the backup. |
| `verified` | At the last check, the remote copy's checksum matched the uploaded version. |
| `offline` | Check the main file, destination folder and account access. |
| `unconfirmed` | The upload may have succeeded. Ask the agent to check the remote file first. Approve a retry only after confirming the prior write did not happen and is no longer running. |
| `conflict` | Keep both versions. Compare them with the owner, choose the correct one and add any missing details to the main file. Kinora does not automatically merge differences. |

If Kinora repeatedly reports another sync in progress after a crash, stop the MCP client and the separate watcher. Only after verifying that no backup process is running should an administrator remove a stale `~/.kinora/sync.lock`. Then check the transfer status again.

## Change accounts or stop backups

Ask the agent to disconnect the backup for the specific tree. If a transfer is unconfirmed, check its outcome first. Once disconnected, you can choose a new destination. The old copy remains in storage. To revoke the app's account access, use the provider's settings.

Backup works in one direction. For a file the family edits together, use [Google Drive sharing](drive.md). Before a large correction, also keep a [separate copy for recovery](gedcom.md).
