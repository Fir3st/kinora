---
layout: default
lang: en
chapter: gedcom
title: GEDCOM and backups
order: 3
---
# GEDCOM and backups

Use GEDCOM to transfer a family tree between genealogy applications. For a full backup including portraits, history and links between trees, keep a copy of the Kinora file.

## Try a sample import

1. Download the [sample rodina.ged file](https://raw.githubusercontent.com/Fir3st/kinora/main/tests/rodina.ged). If the browser displays plain text, save it as `rodina.ged`.
2. In Kinora, select **Import GEDCOM**. Choose the file under **Soubor GEDCOM** (GEDCOM file). Enter “Malí” under **Název rodokmenu** (Tree name).
3. Click **Zkontrolovat import** (Check import). Expect **3 people and 1 family**. Expand **Upozornění** (Warnings) if present and review them before saving.
4. Choose **Uložit hlavní soubor** (Save main file) or [direct Google Drive sharing](drive.md). **Stáhnout samostatný soubor** (Download standalone file) saves a separate copy that you need to open afterwards.
5. Find Zdeněk Malý, born in 1917. His parents are František Malý and Ludmila Malá. Check their family record for a marriage in 1916.

Each import creates a new tree with its own identity. Importing the same file twice creates two independent trees. You can [link a common ancestor across trees](drive.md).

## Prepare your own file

In the original application, export GEDCOM 5.5.x or 7 in UTF-8. Use a plain text `.ged`, `.gedcom` or `.txt` file. Unzip any archive first. Keep the original file and media separately.

- Check accented names, notes, places, sources and more complex family relationships. Dates can look like `14 MAR 1928` or `ABT 1928`.
- Kinora flags missing references, duplicate links and incomplete families. It may combine, add or omit links. If there are many issues, Kinora displays the first 50 warnings. Correct the source and export again before retrying.
- The input limit is 20 MiB, 500,000 nonempty lines and a maximum nesting level of 64. A tree can hold up to 50,000 people and 100,000 families. The resulting Kinora file, including history, must also fit within 20 MiB. If expanded notes or sources take it over the limit, export a smaller branch from the original app.

## Transfer records to another app

Choose **Další možnosti** (More options), then **Export GEDCOM**. Import the resulting UTF-8 GEDCOM 7 file, `rodokmen.ged`, into the other app. Compare the number of people and families and check a few individual records.

Kinora preserves additional GEDCOM structures. Editing and conversion can change the way a record is organized. Linked media are not downloaded. Portraits uploaded in Kinora stay in the Kinora file. Exports can contain personal notes and original citations. For a public website, use the [publication selection](sites.md).

## Back up and check a restore

Before a large edit, choose **Další možnosti** and **Stáhnout soubor Kinory** (Download Kinora file). Store the copy outside the web root and repository, for example as `Mali-2026-12-13.kinora.json`. Restrict access to older backups as well. History may include deleted information.

In a separate tab, open the backup using **Úložiště** (Storage) and **Otevřít jen pro čtení** (Open read-only). Check several profiles, including relationships, notes and portraits. The backup has the same tree ID as the original. Before restoring, stop publishing, save the current version too and coordinate with other editors. If reverting to an older history, check the [publication queue](sites.md).
