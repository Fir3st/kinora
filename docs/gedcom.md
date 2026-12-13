---
layout: default
lang: cs
chapter: gedcom
title: GEDCOM a zálohy
order: 3
---
# GEDCOM a zálohy

Soubor GEDCOM použijte pro přenos mezi genealogickými aplikacemi. Pro úplnou zálohu rodokmenu včetně fotografií, historie a propojení mezi stromy si uložte soubor Kinory.

## Vyzkoušet import

1. Stáhněte [cvičný soubor rodina.ged](https://raw.githubusercontent.com/Fir3st/kinora/main/tests/rodina.ged). Pokud se zobrazí jako text, uložte stránku jako `rodina.ged`.
2. V Kinoře zvolte **Import GEDCOM**. Do pole **Soubor GEDCOM** vložte soubor a jako **Název rodokmenu** zadejte „Malí“.
3. Klikněte na **Zkontrolovat import**. V přehledu očekávejte **3 osoby a 1 rodinu**. Případná **Upozornění** rozbalte a posuďte před uložením.
4. Zvolte **Uložit hlavní soubor** nebo [přímé sdílení přes Disk Google](drive.md). Volba **Stáhnout samostatný soubor** uloží kopii, kterou musíte následně otevřít.
5. Otevřete profil Zdeňka Malého, narozeného roku 1917. Jeho rodiči jsou František Malý a Ludmila Malá. V jejich rodině zkontrolujte sňatek z roku 1916.

Každý import vytvoří nový strom s vlastní identitou. Při opakovaném importu tedy vzniknou dva nezávislé rodokmeny. Společného předka lze [propojit mezi stromy](drive.md).

## Připravit vlastní soubor

V původní aplikaci vyberte výstup GEDCOM 5.5.x nebo 7 v kódování UTF-8. Použijte prostý text s příponou `.ged`, `.gedcom` nebo `.txt`. Archiv nejprve rozbalte. Původní soubor i média si ponechte stranou.

- Ověřte jména s diakritikou, poznámky, místa, prameny a složitější rodinné vazby. Datum může mít například podobu `14 MAR 1928` nebo `ABT 1928`.
- Kinora upozorní na chybějící odkazy, opakované vazby nebo neúplné rodiny. Některé vazby sloučí, doplní nebo vynechá. Při větším počtu problémů zobrazí prvních 50 upozornění. Před dalším pokusem opravte zdroj a vytvořte nový export.
- Vstup může mít nejvýše 20 MiB, 500 000 neprázdných řádků a úroveň zanoření 64. Strom pojme až 50 000 osob a 100 000 rodin. I výsledný soubor Kinory musí zůstat do 20 MiB včetně historie. Pokud po rozbalení poznámek či pramenů limit překročíte, vyberte v původní aplikaci menší větev.

## Předat data do jiné aplikace

V nabídce **Další možnosti** zvolte **Export GEDCOM**. Soubor `rodokmen.ged` je ve formátu GEDCOM 7 v UTF-8. Importujte ho do cílové aplikace a porovnejte počty osob a rodin i několik konkrétních záznamů.

Kinora uchovává i doplňkové struktury GEDCOM. Při úpravách a převodu se může změnit původní členění údajů. Odkazované soubory médií Kinora nestahuje. Portréty nahrané do Kinory zůstávají v souboru Kinory. Export může obsahovat i soukromé poznámky a původní citace. Pro veřejný web použijte [výběr pro zveřejnění](sites.md).

## Zálohovat a zkontrolovat obnovu

Před větší úpravou použijte **Další možnosti** a **Stáhnout soubor Kinory**. Kopii uložte mimo web a repozitář, například jako `Mali-2026-12-13.kinora.json`. Omezte přístup i ke starším zálohám, protože v historii mohou zůstat smazané údaje.

V jiné kartě otevřete zálohu přes **Úložiště** a **Otevřít jen pro čtení**. Ověřte několik profilů včetně vazeb, poznámek a portrétů. Záloha má stejnou identitu stromu jako originál. Před obnovou zastavte vydávání, uchovejte také současnou verzi a domluvte se s ostatními editory. Při návratu ke starší historii zkontrolujte [stav fronty vydání](sites.md).
