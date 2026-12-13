---
layout: default
lang: cs
chapter: development
title: Vývoj a ověření
order: 8
---
# Vývoj a ověření Kinory

Prohlížeč, server MCP a proces vydávání sdílejí stejný datový model. Vše spustíte ze stažené kopie repozitáře bez instalace balíčků. K místnímu náhledu stačí Python 3, pro MCP, vydávání a testy použijte Node.js 24.4 nebo novější.

## Kde hledat v kódu

| Cesta | Úloha |
| --- | --- |
| `dist/index.html`, `app.mjs`, `view.mjs`, `style.css` | Webové rozhraní, profily a zobrazení rodiny. |
| `dist/model.mjs`, `build.mjs` | Kontroly rodokmenu, revize, rejstřík jmen, rodinné vztahy a události. |
| `dist/workspace.mjs`, `drive.mjs` | Otevřené stromy, dočasné změny, zápis do souboru a přístup k Disku Google. |
| `dist/gedcom.mjs` | Čtení a zápis GEDCOM. |
| `mcp.mjs`, `dist/bridge.mjs`, `dist/tools.mjs` | Místní server, spojení s kartou a nástroje agenta. |
| `cloud.mjs`, `mounts.mjs`, `skills/setup/SKILL.md` | Souhlas se zálohou, vyhledání složek, sledování souborů a ověření přenosu. |
| `publish.mjs`, `dist/public.mjs` | Výběr schválených údajů, sestavení webu a fronta nasazení. |

**Adresář `dist` obsahuje přímo zdrojové soubory webu.** V repozitáři má `dist/release.json` hodnotu `null` pro cvičný strom. Sestavení určená pro návštěvníky vznikají jinde. [Původ grafiky a portrétů](https://github.com/Fir3st/kinora/blob/main/artwork.md) je popsaný samostatně.

## Od změny k vydání

1. Web i [agent](mcp.md) předávají změny společné vrstvě `Workspace`. Ta ověří práva, výchozí revizi a platnost vztahů. Uloží koncept do paměti karty.
2. Kinora zapíše zdrojový soubor do zvoleného úložiště. Načte ho zpět, ověří identitu a revizi, sestaví nové rejstříky a uvolní koncept. Neúspěšný zápis může zanechat [obnovitelný koncept](tree.md).
3. Proces vlastníka sleduje synchronizovaný soubor a oddělený výběr pro zveřejnění. Pro každou čekající revizi sestaví kompletní statický web a předá jej agentovi s pluginem Sites. Poslední potvrzené vydání se posune až po potvrzení nasazení. [Postup vydání a řešení výpadku](sites.md) popisuje i první spuštění se starší historií.

Jedna dávka změn tvoří jednu revizi a zahrnuje nejvýše 500 položek. Strom uchová až 50 000 předchozích revizí. V praxi může dříve dojít prostor kvůli limitu 20 MiB na celý soubor.

## Ověřit změnu

Spusťte z kořenového adresáře projektu na počítači s volným místním portem `43187`. Pokud port používá klient MCP, nejprve ho ukončete.

```sh
node --test tests/*.test.mjs
```

Sada kontroluje soubory, konflikty zápisu, GEDCOM, vztahy, výběr údajů pro veřejnost, vydávání a spojení s MCP. Používá smyšlené údaje. Odpovědi Disku Google a vydávajícího agenta jsou simulované.

- V prohlížeči projděte [první úpravu](index.md) a [import vzorku](gedcom.md). Změnu uložte do zkušebního souboru mimo repozitář a ověřte ji po novém otevření.
- S testovacími účty projděte [sdílení a konflikty na Disku](drive.md). Ověřte i odebrání práva zápisu za běhu.
- Před živou publikací ověřte [místní sestavení](sites.md). Na samostatné zkušební Site pak ověřte dvě vydání po změně z webu a z MCP. Zkontrolujte i obsah staženého `release.json`.

## Aktualizovat dokumentaci

GitHub Pages sestavuje pomocí Jekyllu jen složku `/docs` z větve `main`. Upravte společně český soubor `docs/nazev.md` a anglický `docs/en/nazev.md`. Zachovejte společnou hodnotu `chapter` a pořadí `order`. Rozložení je v `docs/_layouts/default.html`. Odkazy v textech vedou na odpovídající soubory `.md`.

Po úspěšném sestavení ověřte obě jazykové verze, přepnutí jazyka na stejné kapitole a načtení obrázků. GitHub Pages slouží pouze pro návody. Rodinné soubory, skutečné importy a pracovní adresáře vydavatele uchovávejte mimo celý repozitář.
