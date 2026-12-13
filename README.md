# Kinora

[Česká dokumentace](https://fir3st.github.io/kinora/) · [English documentation](https://fir3st.github.io/kinora/en/)

Kinora lets a family maintain its own family tree in a browser or through an AI agent. Each tree lives in a file on Google Drive or in a folder of your choice. The app interface is in Czech. The English guide includes the Czech button labels.

![Kinora showing three generations of a fictional Czech family](docs/assets/kinora.webp)

## Česky

Chcete zálohovat bez vývojářských klíčů? V pluginu Kinora zvolte **Setup** nebo požádejte agenta „Spusť Kinoru a nabídni mi připojená úložiště pro zálohu.“ [Návod k instalaci a záloze](docs/backup.md) vysvětluje, jak schválit složku nebo účet a ověřit první kopii.

V Kinoře můžete sestavit rodokmen, importovat GEDCOM a propojit záznamy společného předka ve stromech různých vlastníků. Přes MCP můžete totéž úložiště zpřístupnit agentovi v Codexu nebo Claude. Pro veřejný web vybírá vlastník jednotlivá jména, roky a vazby.

V kořeni projektu spusťte místní náhled pomocí Pythonu 3. Na [místní adrese](http://127.0.0.1:43819/) se otevře cvičný strom Novákových. Vyzkoušejte [soubor GEDCOM se třemi osobami](tests/rodina.ged).

```sh
python3 -m http.server 43819 --directory dist --bind 127.0.0.1
```

**Rodinná data ukládejte mimo repozitář.** Zdroj obsahuje také poznámky, fotografie a historii smazaných údajů. Na GitHub Pages je jen dokumentace. Rodokmen se vydává samostatně přes agenta vlastníka.

## English

For backups without developer keys, run **Setup** in the Kinora plugin or ask your agent “Start Kinora and offer my connected storage services for a backup.” The [installation and backup guide](docs/en/backup.md) explains how to approve a folder or account and verify the first copy.

Start the local preview with the Python 3 command above from the project root. Open [Kinora locally](http://127.0.0.1:43819/) and explore the fictional Novák family. The browser app requires no package installation. Try importing the [three-person GEDCOM sample](tests/rodina.ged).

**Keep real family data outside this repository.** The source includes notes, portraits and historical values, including deleted records. GitHub Pages hosts the documentation. The owner's separate publisher builds a complete Site for each saved revision using only the approved selection.

## Návody / Guides

| Česky | English |
| --- | --- |
| [Začínáme](docs/index.md) | [Getting started](docs/en/index.md) |
| [Práce s rodokmenem](docs/tree.md) | [Managing a tree](docs/en/tree.md) |
| [GEDCOM a zálohy](docs/gedcom.md) | [GEDCOM and backups](docs/en/gedcom.md) |
| [Agenti přes MCP](docs/mcp.md) | [Agents and MCP](docs/en/mcp.md) |
| [Záloha přes agenta](docs/backup.md) | [Back up with an agent](docs/en/backup.md) |
| [Disk Google a sdílení](docs/drive.md) | [Google Drive and sharing](docs/en/drive.md) |
| [Vydávání na Sites](docs/sites.md) | [Publishing to Sites](docs/en/sites.md) |
| [Vývoj a ověření](docs/development.md) | [Development and testing](docs/en/development.md) |

## Testy / Tests

Pro testy potřebujete Node.js 24.4+ a volný port 43187. Testy používají fiktivní rodiny. Pro přístup k Disku Google a vydávání na Sites je potřeba ověřit konkrétní nastavení účtu.

Tests require Node.js 24.4+ and a free local port 43187. The tests use fictional families. Google Drive requests and the Sites agent's deployment response are simulated. Check both integrations with disposable data in your own setup.

```sh
node --test tests/*.test.mjs
```
