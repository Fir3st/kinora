---
layout: default
lang: cs
chapter: index
title: Začínáme
order: 1
---
# Začínáme s Kinorou

Rodokmen můžete upravovat v prohlížeči i přes AI agenta. Nejdřív si vyzkoušejte práci se třemi generacemi rodiny Novákových. K tomu nepotřebujete účet ani vlastní rodinná data.

![Cvičný strom Novákových s portréty tří generací](assets/kinora.webp)

## Začít s agentem

[Spusťte nastavení Kinory](backup.md) a požádejte agenta, aby nabídl připojená úložiště. Schválíte konkrétní místo pro zálohu. Vývojářské klíče nepotřebujete. Změny na webu můžete mezitím dál ukládat do hlavního souboru.

## Spuštění na počítači

[Stáhněte Kinoru z GitHubu](https://github.com/Fir3st/kinora/archive/refs/heads/main.zip) a rozbalte archiv. Ve složce s `README.md` a adresářem `dist` spusťte tento příkaz. Stačí Python 3.

```sh
python3 -m http.server 43819 --directory dist --bind 127.0.0.1
```

Otevřete [Kinoru v prohlížeči](http://127.0.0.1:43819/). Okno terminálu nechte otevřené. Po práci server zastavíte klávesami `Ctrl+C`. Pokud už máte nasazenou Kinoru, na její adrese uvidíte vydanou verzi. V tom případě můžete přeskočit cvičení a rovnou otevřít vlastní rodokmen.

## První úprava

1. Vyberte **Petr Novák**. V profilu uvidíte rodiče, partnerku a děti.
2. Zvolte **Příbuzný**. Vyberte vztah **Sourozenec** u rodičů Josefa a Marie a klikněte na **Nová osoba**.
3. Zadejte jméno Věra Nováková, rok narození 1958 a zvolte **Přidat osobu**.
4. Najděte Věru zadáním `vera` do hledání. V profilu zkontrolujte rodiče a bratra Petra.

**Cvičné změny po obnovení stránky zmizí.** Chcete-li si příklad ponechat, zvolte **Další možnosti** a **Stáhnout soubor Kinory**. Pro vlastní rodinu založte samostatný strom.

## Vlastní rodokmen

V nabídce **Úložiště** zvolte **Nový rodokmen**, zadejte název a vyberte úložiště. Pokud už máte rodokmen z jiné aplikace, použijte [import GEDCOM](gedcom.md).

- **Uložit hlavní soubor** ukládá změny do vybraného souboru `.kinora.json` v desktopovém Chromu nebo Edge. Uložte jej mimo složku projektu a mimo webový adresář.
- **Disk Google** umožní [spolupráci s příbuznými](drive.md) s vlastními účty a různými právy.
- **Stáhnout samostatný soubor** vytvoří oddělenou kopii. Pro další přímé úpravy ji otevřete znovu pro zápis.

## Práce s agentem

[Připojte MCP v Codexu nebo Claude](mcp.md) k otevřenému souboru. Agent pracuje přímo s vašimi oprávněními. Na vlastním zkušebním stromu ho nechte nejprve vyhledat osobu a potom přidat pramen. Ověřte změnu v jejím profilu.

## Co uvidí návštěvník

Po uložení se změní zdrojový soubor. Chcete-li vydávat samostatný rodinný web, nastavte u vlastníka [nasazování přes Sites](sites.md). Vlastník určí, která jména, roky a vazby mohou do vydání. Tato dokumentace na GitHub Pages zůstává oddělená od rodinného webu.
