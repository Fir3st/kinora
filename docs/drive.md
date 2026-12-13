---
layout: default
lang: cs
chapter: drive
title: Disk Google a sdílení
order: 6
---
# Disk Google pro Kinoru

Každý rodokmen má vlastní soubor `.kinora.json`. Stránka může být veřejná, soubory rodiny zůstávají na Disku jednotlivých vlastníků. Přístup kontroluje Google na každém požadavku. Propojení osob ve dvou stromech samo o sobě nikomu nedá přístup k druhému souboru.

Pro druhou kopii rodokmenu použijte [zálohu přes agenta bez vývojářských klíčů](backup.md). Následující nastavení využijete pro přímé sdílení a úpravy společného souboru z webu.

## Jednorázové nastavení pro provozovatele

1. V [Google Cloud Console](https://console.cloud.google.com/) vyberte projekt a povolte Google Drive API a Google Picker API.
2. V Google Auth Platform nastavte název aplikace, kontaktní údaje, cílové uživatele a [rozsah oprávnění `drive.file`](https://developers.google.com/workspace/drive/api/guides/api-specific-auth). Pro zkoušku s externími uživateli v testovacím režimu přidejte všechny jejich účty mezi testovací uživatele. U veřejného nasazení zkontrolujte požadavky Googlu na zveřejnění a ověření aplikace.
3. Vytvořte [OAuth klienta typu Web application](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid). Do *Authorized JavaScript origins* přidejte přesný origin každé důvěryhodné instalace, včetně případného portu, bez cesty. Například `https://rodina.example.org`. Pro lokální běh použijte adresu s portem, na které skutečně otevíráte Kinoru. Každý provozovatel může mít i samostatný projekt.
4. Ve stejném projektu připravte [klíč pro Google Picker v prohlížeči](https://developers.google.com/workspace/drive/picker/guides/web-picker). Omezte jej na Google Picker API a webové adresy důvěryhodných instalací, například `https://rodina.example.org/*`. ID klienta musí začínat číslem projektu. Soukromý klíč OAuth klienta ani přístupové údaje k účtu do aplikace nepatří.
5. Stránku otevírejte přímo v prohlížeči. Hosting musí umožnit načtení Google Identity Services a Google Picker, komunikaci s `https://www.googleapis.com` a otevření přihlašovacího okna Google. Při nastavení hlavičky Cross-Origin-Opener-Policy zvolte `same-origin-allow-popups`. Pro omezení klíče podle webu musí prohlížeč posílat origin v hlavičce Referer. Použijte například `strict-origin-when-cross-origin`.

## Připojení a výběr souboru

1. V nabídce **Úložiště** rozbalte **Přímé sdílení na Disku Google** a zvolte **Připojit Disk Google**. Vyplňte **OAuth Client ID** a **Klíč Google Picker** pro svou instalaci. Pokud používáte i [místní MCP](mcp.md), povolte pro něj adresu `http://127.0.0.1:43187`.
2. Stiskněte **Přihlásit přes Google**. Přihlaste se vlastním účtem a povolte práci s vybranými soubory.
3. Pro existující soubor zvolte **Otevřít z Disku Google** a vyberte soubor s příponou `.kinora.json`. Pro nový strom zvolte **Nový rodokmen**, vyplňte název a přes **Vybrat úložiště** pokračujte na **Disk Google**. Stejnou možnost máte po [importu GEDCOM](gedcom.md).

## Spolupráce tří rodin

1. Anna, Boris a Cyril otevřou každý svoji instalaci. V připojení Disku zadají ID webového klienta a omezený klíč pro Picker, poté se u Googlu přihlásí svým vlastním účtem. Povolí přístup k vybraným souborům. Nikdo nesdílí přihlášení s jiným uživatelem ani s agentem.
2. Každý uloží na svůj Disk svůj strom. Kinora vytvoří [soukromý soubor](https://developers.google.com/workspace/drive/api/reference/rest/v2/Visibility) v kořeni osobního Disku a pro nový soubor zakáže editorům další sdílení. Po přesunu do sdílené složky se mohou uplatnit i zděděná práva.
3. Anna otevře **Sdílet**, zadá Borisův e-mail, zvolí **Editor** a **Odeslat pozvánku**. Cyrila pozve jako **Čtenář**. Google pošle pozvaným e-mail. Boris a Cyril udělí potřebná práva ke svým stromům samostatně. Přístup se týká celého souboru včetně poznámek, zdrojů, propojení a doplňkových údajů z GEDCOM. Čtenář, který dokáže data otevřít, si může informace zkopírovat.
4. V každé instalaci otevřete příslušné sdílené soubory přes výběr na Disku. V [režimu `drive.file`](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) tím udělíte dané aplikaci přístup ke konkrétním souborům. V profilu společného předka v zapisovatelném stromu zvolte **Propojit s jiným stromem**, druhý strom a v něm tutéž osobu. Opačný odkaz vyžaduje samostatný zápis do druhého stromu. Chcete-li dostávat nové změny, pracujte se stejným souborem na Disku. Stažená kopie se mění nezávisle.
5. Vlastník v nabídce **Sdílet** klikne na současnou roli a vybere novou roli nebo **Odebrat přístup**. Potvrdí volbou **Uložit**. [Oprávnění skupin, organizace a nadřazených složek](https://developers.google.com/workspace/drive/api/guides/manage-sharing) zkontrolujte přímo na Disku. Odebrání individuálního oprávnění nemusí zrušit zděděný přístup a neodstraní dříve stažená data. Obecný přístup ponechte omezený. Pokud Disk v metadatech vrátí veřejné oprávnění `anyone`, Kinora pro tento soubor zakáže zápis obsahu. U sdílených disků může Google [seznam práv v metadatech vynechat](https://developers.google.com/workspace/drive/api/reference/rest/v2/files).

## Relace a konflikty

Pro načtení poslední verze otevřete **Další možnosti** a vyberte **Načíst aktuální verzi**. Pokud předtím selhal zápis, nejdřív si v téže nabídce [uložte dostupný koncept](tree.md) přes **Zachránit neuložené změny**. Změny na Disku se na webu objeví až po [úspěšném vydání](sites.md) v rozsahu výběru vlastníka.

Přístup aplikace k Disku je [časově omezený](https://developers.google.com/identity/oauth2/web/guides/use-token-model). Připojení pracuje v paměti stránky. Po odpojení, vypršení přístupu nebo obnovení stránky se připojte znovu a soubory otevřete z Disku. Odpojení Kinory ukončí aktuální relaci aplikace. Trvalý souhlas můžete odebrat ve svém účtu Google.

Jeden soubor má limit 20 MiB v UTF-8. Před zápisem Kinora zkontroluje identitu stromu, poslední verzi obsahu a aktuální možnost úprav. Na [upload nové revize](https://developers.google.com/workspace/drive/api/reference/rest/v2/files/update) pošle podmínku `If-Match` s hodnotou ETag z metadat. Při zjištěném konfliktu načtěte nejnovější verzi a změnu proveďte znovu. Současné změny dvou editorů se automaticky neslučují. Při chybě během zápisu zkontrolujte na Disku poslední uloženou verzi a stav sdílení před opakováním akce. Kinora zápisy automaticky neopakuje.

## Kontrola před použitím skutečných dat

Testy v `tests/drive.test.mjs` ověřují klienta na simulovaných HTTP odpovědích. Přihlášení, výběr souboru, skutečné doručení pozvánky, uplatnění podmínky ETag a pravidla organizace závisejí na nasazení a vyžadují zkoušku s testovacími účty.

Na fiktivním rodokmenu ověřte, že nepřihlášený návštěvník soubor nevidí, Boris změnu uloží a Cyril ji po novém načtení uvidí, ale sám nezapíše nic. Změňte Borisovi roli na čtenáře a zkuste zapsat změnu z již otevřeného okna. Nakonec porovnejte dvě současné úpravy stejné verze dvěma editory a ověřte, že se jedna z nich zastaví na konfliktu. Před prací s osobními údaji si ověřte také chování při odpojení sítě.
