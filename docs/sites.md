---
layout: default
lang: cs
chapter: sites
title: Vydávání na Sites
order: 6
---
# Publikace celé Site z každé změny

Vlastník provozuje jeden místní proces pro jeden strom. Zdroj se může měnit v hostované aplikaci, v místní kartě nebo přes MCP. Všechny tyto cesty zapíšou do stejného souboru novou revizi. Prohlížeč nemá oprávnění k publikaci. Vydávání probíhá pod účtem vlastníka a spotřebovává jeho použití Codexu. Zvažte proto, komu udělíte zápis. Při hromadné úpravě použijte jednu dávku přes MCP.

## Co je potřeba

- Node.js 24.4+ a počítač s běžící synchronizací. U Drivu nastavte v aplikaci Disk Google pro počítače zpřístupnění souboru offline. Alternativou je vlastní synchronizovaná složka. Zkontrolujte, že úprava na webu opravdu dorazí do sledovaného souboru.
- Pro živé vydávání musí mít uživatel na tomto počítači přihlášený Codex CLI, dostupný plugin [Sites](https://help.openai.com/en/articles/20001339-creating-and-using-chatgpt-sites) a oprávnění vydat příslušnou Site i v neinteraktivním běhu. Samotná dostupnost pluginu v desktopové konverzaci to nedokládá. Proces očekává autorizaci Git spravovanou platformou v režimu `codex_auth` nebo `work_proxy`. Pokud prostředí poskytuje jen přístupové údaje vyžadující ruční práci s tajnými hodnotami, nepokračujte v této cestě.
- Pro každý strom vytvořte samostatný nesdílený pracovní adresář mimo veřejné soubory webu, mimo synchronizovanou složku a mimo adresář zdrojového kódu. Zápis do něj smí mít pouze vlastník. Příklady níže předpokládají aktuální adresář projektu, soubor `../rodina/rodokmen.kinora.json` a pracovní adresář `../vydani`. Cesty upravte pro svůj počítač. Nezadávejte složku účtu ani cestu k přístupovým údajům.

## Sestavení bez nasazení

```sh
node publish.mjs build ../rodina/rodokmen.kinora.json ../vydani
```

Příkaz vypíše novou cestu k sestavenému adresáři `dist`. Pro lokální kontrolu spusťte `python3 -m http.server 43820 --directory CESTA_K_DIST --bind 127.0.0.1` a otevřete [náhled vydání](http://127.0.0.1:43820/). Vydání obsahuje kompletní web a zkompilovaný soubor `release.json` s rejstříkem jmen, časovou osou a indexem rodinných vztahů. Je-li výběr prázdný, uvidíte výzvu k otevření soukromého stromu. Sestavení bez nasazení používá poslední uloženou verzi. Neposune frontu.

![Náhled vydání rodiny Malých pouze se schválenými jmény, roky a vazbami](assets/release.webp)

## Rozhodnutí vlastníka o zveřejnění

Bez souboru `public.json` se nezveřejní žádné osoby. V otevřeném zapisovatelném nebo sdíleném rodokmenu vyberte **Další možnosti / Výběr pro zveřejnění**. Přes **Hledat osobu** vyberte jména. Podle potřeby zvolte **Zahrnout roky** a **Zahrnout rodinné vazby**. Ověřte výběr, klikněte na **Stáhnout výběr** a jako vlastník uložte výsledek pod názvem `public.json` přímo do nesdíleného pracovního adresáře. Používejte pouze výběr, který jste vytvořili a zkontrolovali sami. Sdílený zdrojový soubor tuto volbu neřídí.

Zveřejňují se jen nezměněné vybrané hodnoty. Nové jméno vyžaduje nový souhlas. Změna roku skryje dotčený rok. Vztahy se omezují na výslovně povolené členství ve vybraných rodinách. Místa, přesné datum, zdroje, fotografie, historie, původní ID, propojení na další stromy a název soukromého souboru zůstanou mimo vydání. Web zdrojové soubory nevyhledává podle zveřejněných jmen. Pro plný přístup je nutné otevřít konkrétní soubor s oprávněním.

Prázdný výběr vydá verzi bez osob. Změna výběru se promítne po úspěšném novém nasazení. Při naléhavém odvolání publikace omezte i přístup k samotné Site. Starší vydání a již pořízené kopie se tím nesmažou.

## První spuštění a běžný provoz

Začněte s testovací rodinou. Pro novou soukromou Site spusťte následující příkaz. Tento krok spouští agenta pro skutečnou publikaci.

```sh
node publish.mjs watch ../rodina/rodokmen.kinora.json ../vydani new
```

Pro již existující Site Kinory použijte místo `new` přesné ID jejího projektu. Nepoužívejte ID jiné aplikace, protože se mění celý statický web. Agent má u stávající Site zachovat publikum. Pokud chcete veřejný přístup, změňte ho samostatně až po ověření výsledku.

- Proces každých pět sekund kontroluje metadata zdroje a výběru. Čekající revize čte v pořadí od posledního potvrzeného vydání. Při úplně prvním spuštění se vydá i dosavadní historie, od nejstarší revize. Pro rozsáhlý import použijte GEDCOM, který vytvoří jednu výchozí revizi. Proces rozpozná i změnu obsahu bez nové revize, ale u takových ručních zásahů zachytí jen poslední viditelný stav. Pro úplnou historii používejte Kinoru nebo MCP.
- Pro každou revizi sestaví nový adresář `jobs/<id>/dist`. Do něj kopíruje pouze vlastní soubory webu a schválenou projekci. Příkaz `codex exec` spouští ze složky daného sestavení, standardním vstupem předává pokyn pro Sites. Agent má vytvořit nebo aktualizovat statickou Site, zapsat manifest pro `dist`, použít oficiální postup publikace a ověřit koncový stav nasazení. Editorovy poznámky se nepředávají jako instrukce. Podrobnosti jsou v [publish.mjs](https://github.com/Fir3st/kinora/blob/main/publish.mjs).
- Proces čeká na odpověď agenta s výsledkem, ID projektu a nasazení, adresou HTTPS a identifikátorem sestavení. Kontroluje shodu údajů, sám k API Sites nepřistupuje. Po prvním potvrzeném nasazení uloží ID Site do `state.json`. Při restartu se stejnou složkou i s argumentem `new` pokračuje na stejné Site. Uložte si ID i mimo tento soubor. Při ztrátě stavu nepoužívejte `new` pro existující Site.
- Počítač musí být zapnutý pro průběžné vydávání. Po výpadku spusťte stejný příkaz. Pracovní složka obsahuje sestavení po jednotlivých vydáních a může růst. Chraňte ji stejně jako ostatní data rodiny. Nezveřejňujte celý projekt ani složku procesu.
- Zkuste jednu úpravu z webu a jednu přes MCP. Zkontrolujte v Sites dvě různá úspěšná nasazení na tentýž projekt. V každém případě ověřte samostatně anonymní stránku, otevření zvoleného souboru oprávněným účtem a pokus o zápis účtem čtenáře.

## Pokud chybí potvrzení

Při chybě sestavení či nedostupnosti zdroje proces skončí. Opravte příčinu, zkontrolujte zdroj a znovu jej spusťte. Při nejistém výsledku agentova pokusu zůstane v `state.json` záznam `pending`. Další publikace jsou zablokovány, aby se stejná operace neopakovala bez ověření. Po 15 minutách proces pokus ukončuje. Vzdálená operace může mezitím pokračovat.

1. Zjistěte u agenta a v Sites projekt, nasazení, jeho konečný stav a shodu přesného vydání s `pending.release`. Ověřte, že původní proces už neběží. Pokud výsledek nelze prokázat, ponechte frontu zastavenou.
2. Pokud bylo přesné vydání úspěšně publikované, vytvořte v pracovním adresáři `receipt.json` s ověřenými poli `status` (hodnota `succeeded`), `projectId`, `deploymentId`, `url` a `release`. Pokud je potvrzeno, že k nasazení nedošlo a neprobíhá, zapište do tohoto souboru pouze JSON hodnotu `null`. Pokud se při prvním pokusu projekt vytvořil bez nasazení, při restartu zadejte jeho ID místo `new`.
3. Použijte `node publish.mjs resolve ../vydani HODNOTA_PENDING_RELEASE`. Poté spusťte původní příkaz `watch`. V případě kolize synchronizace nejprve obnovte správnou větev historie ze zálohy. Frontu neresetujte naslepo.
