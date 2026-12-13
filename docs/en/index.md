---
layout: default
lang: en
chapter: index
title: Getting started
order: 1
---
# Getting started with Kinora

Edit a family tree in your browser or through an AI agent. Start with three generations of the fictional Novák family. You can try it without an account or any family records of your own.

![The sample Novák tree with portraits of three generations](../assets/kinora.webp)

## Start with an agent

[Run Kinora setup](backup.md) and ask the agent to offer connected storage. Approve a specific backup destination without generating developer keys. You can keep saving edits to the main file in the meantime.

## Run Kinora locally

[Download Kinora from GitHub](https://github.com/Fir3st/kinora/archive/refs/heads/main.zip) and unzip it. Open a terminal in the folder containing `README.md` and `dist`. Run the following command using Python 3.

```sh
python3 -m http.server 43819 --directory dist --bind 127.0.0.1
```

Open [Kinora in your browser](http://127.0.0.1:43819/). Keep the terminal open while you work and use `Ctrl+C` to stop the server. A deployed Kinora site opens the published edition. If you are using one, skip the practice edit and go straight to your own tree. The app uses Czech labels, which appear in bold throughout this guide.

## Make your first edit

1. Select **Petr Novák**. His profile shows his parents, partner and children.
2. Choose **Příbuzný** (Relative), select **Sourozenec** (Sibling) under Josef and Marie and click **Nová osoba** (New person).
3. Enter Věra Nováková as the name and 1958 as the birth year. Select **Přidat osobu** (Add person).
4. Search for `vera`. Open Věra's profile and check that it lists her parents and her brother Petr.

**Refreshing the page clears your practice edits.** To keep a copy, select **Další možnosti** (More options) and **Stáhnout soubor Kinory** (Download Kinora file). Create a separate tree for your own family.

## Start your own tree

Choose **Úložiště** (Storage), select **Nový rodokmen** (New tree), name it and choose where to save it. If you already have a tree in another app, [import a GEDCOM file](gedcom.md).

- **Uložit hlavní soubor** (Save main file) saves changes to a selected `.kinora.json` file in desktop Chrome or Edge. Store the file outside the project and any web directory.
- **Disk Google** (Google Drive) lets you [collaborate with relatives](drive.md) who have their own accounts and permissions.
- **Stáhnout samostatný soubor** (Download a standalone file) makes an independent copy. Reopen it with write access to edit it in place.

## Work with an agent

[Connect Codex or Claude using MCP](mcp.md) to a file you have opened. The agent uses your permissions to edit it directly. On a test tree, ask the agent to find a person and add a source. Verify the change in the person's profile.

## What visitors see

Saving updates the source file. To publish a separate family website, the owner can [set up publishing through Sites](sites.md) and choose the names, years and relationships to include. This documentation on GitHub Pages stays separate from the family's website.
