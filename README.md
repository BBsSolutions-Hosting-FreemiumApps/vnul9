# vnul9

Digitale visitekaart van Funbedrukkingen (Peter Vondeling): **de bewerkversie, met editor**. De openbare kaart voor bezoekers staat in [`vb`](https://github.com/BBsSolutions-Hosting-FreemiumApps/vb) (dezelfde kaart, zonder editor).

## Zo werk je ermee (kort)
1. Open de kaart en klik op het **tandwiel** (of zet `?edit=true` achter het adres). De editor gaat open: rechts op een computer, onderin op een telefoon.
2. Pas alles aan in de tabbladen (Profiel, Aankondiging, Stijl, Contact, Tijden, Links, Socials, Werk, Bedrijf, Overig). Je ziet het meteen op de kaart.
3. **Let op:** wat je in de editor opslaat, staat alleen in **deze browser** op dit apparaat. Bezoekers zien het niet.
4. Om het op de openbare kaart te krijgen: exporteer de instellingen (knop onderin de editor, of Overig) en zet ze als `DEFAULT_CONFIG` in `src/parts/app-1-config.js`; bouw daarna `index.html` opnieuw voor vnul9 en vb (zie [`src/README.md`](src/README.md)).

## Bestanden
- `index.html`: de complete kaart met editor (gebouwd uit `src/`, niet met de hand aanpassen als je de build gebruikt).
- `src/`: de bron (delen, bouwscript, tests), met uitleg in `src/README.md`.
- `manifest.webmanifest`, `icon-*.png`, `apple-touch-icon.png`: voor "Beginscherm".
- `logo.png`, `delen.jpg`: logo en het plaatje bij het delen van de link.

## Alles wat de kaart kan
Hieronder dezelfde uitleg als in de README van `vb`.

| Repo | Voor wie | Bewerken |
| --- | --- | --- |
| `vnul9` | het bedrijf zelf | ja, via het tandwiel of `?edit=true` |
| `vb` | bezoekers | nee |

## De kaart bijwerken

1. Open de bewerkversie (`vnul9`) met `?edit=true` achter het adres.
2. Pas de kaart aan en klik op **Exporteer**. Je krijgt dan een JSON-bestand.
3. Open `index.html` in deze repo en plak de inhoud van dat bestand over het object `DEFAULT_CONFIG` heen.
4. Wijzigt de deelafbeelding of de naam? Pas dan ook de `og:`-regels bovenaan `index.html` aan en vervang eventueel `delen.jpg`. WhatsApp en social media lezen die regels zonder JavaScript.

## Indeling en achtergrond

Op een computer is de kaart twee keer zo breed (880 px). In de editor (tabblad Stijl) kies je:

- **Liggend** (standaard): twee kolommen. De omslagfoto loopt over de hele breedte. Links staan naam, opslaan-knop, direct daaronder de reviewknop, en onderaan de social media. Rechts staan van boven naar beneden de links (Offerte aanvragen en de website, de bovenste op de hoogte van de naam), Handige links, de openingstijden, de bedrijfsgegevens (KvK), Ons werk en onderaan de contactknoppen, op één lijn met de social media.
- **Breed**: alles onder elkaar in één brede kolom: opslaan, contactknoppen, links, Handige links, openingstijden, KvK, Ons werk, social media en als laatste de reviewknop.

Op een telefoon staat alles onder elkaar: opslaan, contactknoppen, reviewknop, links, Handige links, openingstijden, KvK, Ons werk en de social media.

De iconen van de links, Handige links en de websites daarin staan recht onder elkaar in één kolom. Op een telefoon en tablet staat die kolom links, met de tekst direct na het icoon. Op een computer schuift de kolom naar rechts, zo ver dat links van het icoon evenveel ruimte is als rechts na de langste tekst; alle tekst staat dan in het midden. De KvK-gegevens staan in het midden. Titels en beschrijvingen van de knoppen staan op telefoon en computer in het midden.

**Nieuwe regel.** In de editor geeft Enter een nieuwe regel in de slogan en in de titels en ondertitels van links en Handige links; op de kaart staat de tekst dan ook op meerdere regels. In de config is dat `\n`, bijvoorbeeld `"tagline": "Opvallen met bedrukking\nen gadgets"`.

Bij beide indelingen staan op een computer de knoppen in een regel onder de kaart: weergave links, lettergrootte in het midden en delen rechts. Een regel daaronder verschijnt na 7 seconden de QR-code om de kaart op een telefoon te openen: eerst 3 seconden groot, daarna als kleine QR-code: met de muis erover of erop klikken maakt hem weer groot. Blijft de muis even op **Deel**, dan opent het deelvenster vanzelf.

**Weergave**: een bezoeker kiest tussen **Licht**, **Warm** (zachte crèmetinten, rustig voor de ogen) en **Donker**. Op een computer klapt de keuze met uitleg open zodra de muis over de knop gaat; op een telefoon tik je erop. De standaard staat in de config bij `theme.mode` (`"dark"`, `"light"`, `"warm"` of `"auto"`).

Op een computer start de kaart met iets grotere letters (A+), op een telefoon met normale letters (A); een bezoeker die zelf kiest, houdt zijn keuze. Op een telefoon en tablet staat alles onder elkaar en zitten de knoppen onderin de kaart: weergave links, lettergrootte in het midden (één knop die A, A+ en A++ onder elkaar openklapt) en delen rechts.

De ronde iconen van de social media en de contactknoppen zijn even groot.

De achtergrond achter de kaart is de standaard (inktwolken in de merkkleuren), een eigen kleur of een eigen foto, die je kunt dimmen en vervagen. Een geüploade foto komt als lange tekst in de export terecht. Wil je `index.html` klein houden, zet de foto dan als `achtergrond.jpg` in deze repo en vul in de config bij `theme.background.url` de waarde `"achtergrond.jpg"` in. Laat `base64` dan leeg. Voor de omslagfoto werkt dit hetzelfde, via `profile.cover.url`.

## Logo en omslagfoto vergroten

Een klik op het logo of de omslagfoto zet die groot in beeld, met eronder een knop: bij het logo standaard naar Instagram (met het Instagram-rondje), bij de omslag naar de website. Kiezen kan in de editor (tabblad **Profiel**) of in de config bij `profile.photo.link` en `profile.cover.link`:

- `""`: geen knop;
- `"website"`: de website uit `contact.website`;
- een social uit de lijst, zoals `"instagram"` of `"linkedin"`: de knop krijgt dan ook de kleur en het icoon daarvan;
- `"custom"`: een eigen adres, in te vullen bij `linkUrl`.

**Uitsnede van de omslag.** Op een telefoon en een computer wordt de omslag anders bijgesneden. Klik in de editor (Profiel, Omslagafbeelding) op het belangrijkste deel van de foto, of gebruik de schuifjes; dat deel blijft dan overal in beeld. In de config: `profile.cover.focusX` en `profile.cover.focusY` (0 tot 100 procent, standaard 50). Voor een eigen omslag werkt een brede foto het best (bijvoorbeeld 1600 × 500 px), als `omslag.jpg` in deze repo met `profile.cover.url` op `"omslag.jpg"`.

## Aankondiging

Een geel label dat over de bovenrand van de kaart hangt, voor een actie, een vakantie of nieuws. Het staat er alleen tussen de begin- en einddatum en verdwijnt daarna vanzelf, dus je kunt er ook alvast een plannen. Staan er meer klaar, dan toont de kaart de eerste die op dat moment geldt. In de editor: tabblad **Aankondiging**, met per regel een status (nu op de kaart, gepland, afgelopen). In de config:

```js
"announcements": [
    { "text": "Vakantie: 21 juli t/m 3 augustus gesloten", "from": "2027-07-07", "to": "2027-08-03", "link": "" }
]
```

Bij `link` kies je wat een klik doet: `""` (niets), `"quote"` (het offerteformulier), `"website"` of `"custom"` met een `linkUrl`. Met `"active": false` staat hij tijdelijk uit. Zet een vakantie ook bij de openingstijden (`hours.exceptions`), dan staat de kaart die dagen op gesloten.

## Tijdelijk verbergen

Alles op de kaart kan tijdelijk uit, zonder dat de gegevens verdwijnen. In de editor gaat dat overal met het oogje; in de config zo:

- een link, handige link, social of foto: `"active": false`;
- de vier contactknoppen: `contact.buttons` (`"call"`, `"whatsapp"`, `"mail"`, `"route"`). De volgorde staat in `contact.order`, bijvoorbeeld `["whatsapp", "call", "route", "mail"]`; in de editor (tabblad Contact) sleep je ze, net als de social media;
- slogan, bio, uitleg onder de opslaan-knop, omslagfoto, Ons werk, de knop Handige links en de QR-code onder de kaart: `visible` (`"tagline"`, `"bio"`, `"saveHint"`, `"cover"`, `"gallery"`, `"moreLinks"`, `"handoff"`);
- openingstijden, reviewknop en bedrijfsgegevens: `"show": false` in dat onderdeel.

Een verborgen social staat ook niet in het contactbestand, en een verborgen Instagram geeft ook geen knop onder het vergrote logo.

## Cookiemelding

Na 14 seconden verschijnt één keer een korte melding: de kaart gebruikt geen tracking- of advertentiecookies, alleen de eigen keuzes (weergave en lettergrootte) worden in de browser bewaard, en het lettertype komt van Google Fonts. Na **Oké, prima** komt hij bij die bezoeker niet meer terug. Uitzetten: `options.cookieNotice` op `false`.

## Handige links

De knop **Handige links** klapt open met extra websites. Standaard staan er twee op de kaart (WeTransfer en Canva). Pantone en KvK staan klaar maar zijn uit: in de config is dat `"active": false`, in de editor het oogje. Klapt een bezoeker Handige links open, dan gaan de openingstijden dicht, en andersom.

## Ons werk (foto's)

Een rij van maximaal vier foto's; staan er meer in, dan staat op de vierde `+2` (enzovoort). Een tik zet ze groot in beeld, met bladeren (pijlen, vegen of pijltjestoetsen). Zonder foto's staat er niets op de kaart, en zo staat de kaart nu: er zijn nog geen foto's van gemaakt werk.

Foto's toevoegen:

- In de bewerkversie, tabblad **Werk**: uploaden (ze worden verkleind) of **Foto via een adres**.
- Of hier in de repo: zet de foto's naast `index.html` (bijvoorbeeld `werk-1.jpg`) en vul `gallery` in de config, zo:

```js
"gallery": [
    { "url": "werk-1.jpg", "caption": "50 shirts voor de voetbalclub" },
    { "url": "werk-2.jpg", "caption": "" }
]
```

Bestanden houden `index.html` klein; geüploade foto's komen als lange tekst in de export.

## Offerte aanvragen

De knop **Offerte aanvragen** opent een kort formulier: wat (keuzes uit `quote.products`), hoeveel, wanneer nodig, toelichting en naam. De aanvraag staat daarna kant-en-klaar in WhatsApp of in de mail; de bezoeker hoeft alleen nog op versturen te tikken. Onderaan blijft de link naar het formulier op de website staan. Een link doet dit als hij `"quote": true` heeft.

Een bezoeker kan er een logo of ontwerp bij kiezen. Een website kan zelf geen bijlage in WhatsApp of een mail zetten, dus dat gaat in twee stappen: eerst de aanvraag (die het bestand noemt), daarna het bestand. Op een telefoon gaat het met één tik via het deelmenu naar hetzelfde WhatsApp-gesprek, dat dan bovenaan staat. Anders legt de kaart uit hoe het moet: met de paperclip in WhatsApp, of als bijlage bij de mail die openstaat. Bij bestanden groter dan 16 MB wijst de kaart op WeTransfer. Het bestand gaat niet via een server; het blijft in de browser van de bezoeker.

## Reviews

De reviewknop (vijf sterren; liggend links direct onder de opslaan-knop, breed onder de social media, op een telefoon direct onder de contactknoppen) gaat standaard naar de vermelding van Funbedrukkingen op Google Maps. Beter is de eigen reviewlink: in Google Bedrijfsprofiel op **Vraag om reviews** tikken, de link kopiëren (zoiets als `https://g.page/r/…/review`) en die bij `reviews.url` invullen. Dan opent meteen het venster om een review te schrijven.

## Openingstijden, feestdagen en vakanties

- Op officiële feestdagen staat de kaart vanzelf op gesloten (Nieuwjaarsdag, Pasen, Koningsdag, Hemelvaart, Pinksteren en Kerst, elk jaar opnieuw berekend). Uitzetten: `"holidays": false`.
- Vakanties en dagen met andere tijden staan in `hours.exceptions`, bijvoorbeeld `{ "from": "2027-07-19", "to": "2027-08-01", "closed": true, "note": "Zomervakantie" }`.
- In het uitgeklapte deel staan de komende afwijkende dagen onder **Afwijkende dagen**.

## QR-code en op beginscherm

Op een computer staat onder de kaart een kleine QR-code; een klik erop laat hem groot in het midden van het scherm verschijnen (met het logo), en bij sluiten schuift hij terug naar het knopje. In het deelvenster (knop **Deel**) staat de QR-code met het logo in het midden, rond zoals de profielfoto; met **Logo in het midden** zet je het uit. Met logo gebruikt de code de hoogste foutcorrectie, zodat hij ook met een kras of vlek nog scant. Downloaden kan als afbeelding (PNG, 2048 px), als vector (SVG, voor drukwerk), als A4 om te printen en als **stickervel**: twaalf stickers van 6 × 6 cm met snijlijnen. De PDF's hebben de code als vector; print ze op ware grootte (100 %). Met de knop **Beginscherm** zet een bezoeker de kaart als app op de telefoon (Android en computer via het installatievenster, iPhone met uitleg). Daarvoor zijn `manifest.webmanifest` en de iconen nodig.

## Statistiek (zonder cookies)

De kaart kan anoniem tellen hoe vaak hij bekeken wordt en waarop mensen tikken: WhatsApp, bellen, mail, route, offerte, social media, de website, delen en QR-downloads. Zonder cookies. Standaard staat dit uit. Aanzetten:

1. Maak een gratis account op [goatcounter.com](https://www.goatcounter.com/) (gratis voor kleine bedrijven) en kies een code, bijvoorbeeld `funbedrukkingen`.
2. Vul in de editor bij **Overig, Statistiek** GoatCounter en die code in, of zet in de config `"stats": { "provider": "goatcounter", "site": "funbedrukkingen" }`.
3. De cijfers staan dan op `funbedrukkingen.goatcounter.com`.

Umami Cloud (gratis tot 100.000 per maand) kan ook: `"provider": "umami"` met de website-ID. Tijdens het bewerken en bij bezoekers die ‘niet volgen’ (Do Not Track) aan hebben, telt de kaart niet. Staat de statistiek aan, dan zegt de cookiemelding er eerlijk bij dat er anoniem geteld wordt.

## Bestanden

- `index.html`: de complete kaart. CSS, JavaScript, iconen en QR-code zitten in het bestand zelf; alleen het lettertype komt van Google Fonts.
- `logo.png`: het logo, en het icoon van de pagina.
- `delen.jpg`: de afbeelding die verschijnt als de link wordt gedeeld.
- `manifest.webmanifest`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png`: naam en iconen voor op het beginscherm.
