---
layout: default
lang: cs
chapter: backup
title: Záloha přes agenta
order: 5
---
# Záloha rodokmenu přes agenta

Hlavní soubor zůstává u vás v počítači. Agent vám pomůže vybrat soukromé místo pro druhou kopii, třeba na Disku Google nebo v Dropboxu. K zálohování nepotřebujete vývojářské klíče.

## Přidat Kinoru do agenta

Pokud už v agentovi Kinoru vidíte, pokračujte k prvnímu připojení. Pro místní plugin potřebujete Node.js 24.4 nebo novější. Použijte jen jednu instalaci serveru MCP na portu 43187.

- **Codex** podporuje [vlastní katalogy pluginů](https://developers.openai.com/plugins/build/plugins). Pro přidání katalogu spusťte jednou `codex plugin marketplace add Fir3st/kinora`. V nabídce pluginů počítačové aplikace vyberte Kinoru a nainstalujte ji.
- V **Claude Code** otevřete [rozbalený projekt](https://github.com/Fir3st/kinora/archive/refs/heads/main.zip) a spusťte z něj `claude --plugin-dir .`. V chatu zadejte `/kinora:setup`. Viz [místní pluginy v Claude Code](https://code.claude.com/docs/en/plugins).
- Pro další klienty je k dispozici [samostatný server MCP](mcp.md). Pokud klient nenačítá postupy pluginů, požádejte agenta, aby se řídil [postupem pro zálohu](https://github.com/Fir3st/kinora/blob/main/skills/setup/SKILL.md).

## První připojení

V nainstalovaném pluginu Kinora spusťte **Setup**. Pokud už máte [připojenou Kinoru přes MCP](mcp.md), stačí v chatu napsat třeba toto.

> Spusť Kinoru a nabídni mi připojená úložiště pro zálohu. Nejdřív se mě zeptej, kam ji chci ukládat.

1. Agent zjistí, které služby může v této relaci používat. Kinora vyhledá také běžné synchronizované složky v počítači. Pokud váš poskytovatel používá jinou složku, vyberte ji a potvrďte agentovi její přesné umístění. Pokud je třeba přihlášení, potvrďte ho u poskytovatele. Do chatu nepatří hesla ani klíče.
2. Vyberte místní soubor s příponou `.kinora.json`. Pokud klient neumí předat jeho umístění, sdělte agentovi úplnou cestu. Pokud začínáte, stačí zadat název a schválit vytvoření stromu. Kinora uloží nový soubor do složky `Kinora` ve vašem domovském adresáři a vrátí přesnou cestu.
3. Zkontrolujte, který soubor chce agent zálohovat, do jaké složky a pod kterým účtem. Vybírejte místo mimo sdílené složky. Pro každý strom můžete nastavit jeden cíl. Můžete také zůstat jen u místního souboru.
4. Před potvrzením počítejte s tím, že **kopie obsahuje celý rodokmen** včetně portrétů, pramenů, poznámek a historie smazaných údajů. Po prvním přenosu si nechte od agenta ukázat název kopie a výsledek kontroly.

Pro úpravy otevřete [místní Kinoru](http://127.0.0.1:43187/) při běžícím serveru MCP. Přes **Úložiště** a **Otevřít soubor pro úpravy** vyberte hlavní soubor. Pokud chcete upravovat i přes chat, zvolte **AI agent** a **Připojit přes MCP**. [Vydávání na Sites](sites.md) nastavte nad stejným hlavním souborem.

## Kdy se změny přenesou

**Synchronizovaná složka v počítači** je nejjednodušší pro průběžné zálohy. Hlavní soubor uložte mimo ni. Běžící server MCP kontroluje změny každých pět sekund a aktualizuje kopii ve složce. Na internet ji odesílá aplikace poskytovatele. Stav `folder` potvrzuje uložení do složky. Dokončení přenosu ověřte v aplikaci poskytovatele.

Pokud vypínáte klienta MCP a chcete dál aktualizovat kopii ve složce, můžete po nastavení spustit z adresáře Kinory samostatné sledování. Poběží do stisknutí `Ctrl+C`.

```sh
node cloud.mjs watch
```

**Služba připojená jen v agentovi** vyžaduje aktivní práci agenta. Změny uložené bez něj zůstanou v hlavním souboru. Po návratu do chatu napište „Zkontroluj zálohy Kinory a dokonči čekající přenosy.“ Kinora použije poslední uloženou verzi. Samotné otevření chatu žádný přenos nezaručuje.

Aby agent mohl kopii bezpečně aktualizovat, potřebuje přenést místní soubor beze změny, vytvořit nový jen při neexistenci cíle, upravit existující jen při shodě verze a ověřit výsledek kontrolním součtem SHA-256 nebo Dropboxu. Pokud to připojená služba neumožňuje, zvolte její synchronizovanou složku.

## Když se kopie liší nebo chybí potvrzení

| Stav | Jak pokračovat |
| --- | --- |
| `queued` | Místní změny čekají na přenos. Připojte úložiště a požádejte agenta o dokončení zálohy. |
| `verified` | Při posledním ověření souhlasil kontrolní součet vzdálené kopie s odeslanou verzí. |
| `offline` | Ověřte dostupnost hlavního souboru, vybrané složky a přístup k účtu. |
| `unconfirmed` | Přenos mohl proběhnout. Nechte agenta nejdřív ověřit vzdálený soubor. Další pokus schvalte až po potvrzení, že předchozí zápis neproběhl a už neběží. |
| `conflict` | Uchovejte obě verze. Porovnejte je s vlastníkem, vyberte správnou a případné chybějící údaje doplňte do hlavního souboru. Kinora rozdíly automaticky neslučuje. |

Pokud Kinora opakovaně hlásí jinou probíhající synchronizaci i po pádu programu, ukončete klienta MCP i samostatné sledování. Teprve po ověření, že žádný proces zálohy neběží, může správce odstranit osiřelý zámek `~/.kinora/sync.lock`. Poté znovu zkontrolujte stav přenosu.

## Změna účtu nebo ukončení zálohování

Požádejte agenta o odpojení zálohy konkrétního stromu. Pokud některý přenos nemá potvrzení, nejdřív prověřte jeho výsledek. Po odpojení můžete vybrat nový cíl. Původní kopie zůstane v úložišti. Případné odebrání přístupu aplikace k účtu vyřiďte u poskytovatele.

Záloha je jednosměrná. Pokud má rodina společně upravovat jeden soubor, použijte [sdílení přes Disk Google](drive.md). Před větší opravou se hodí také [samostatná záloha pro obnovu](gedcom.md).
