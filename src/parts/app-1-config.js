/* ==========================================================================
   DEFAULT_CONFIG — alle klantdata op één plek
   --------------------------------------------------------------------------
   • Dit is het enige blok dat je per klant aanpast; de rest van het bestand is UI.
   • De inhoud is geldige JSON (dubbele aanhalingstekens, geen functies). Een
     export uit de editor ("Exporteer") kun je hier dus rechtstreeks overheen plakken.
   • Een lege waarde ("" of []) betekent: dit onderdeel wordt niet getoond.
   • Wat een bezoeker in de editor opslaat, komt via StorageAdapter in de opslag
     terecht en gaat vóór op deze standaard.
   ========================================================================== */
const DEFAULT_CONFIG = {
    // Versie van deze structuur. Verhoog het getal als je velden hernoemt of verplaatst
    // en vang oudere versies op in normalizeConfig().
    "schemaVersion": 1,

    // ── 1. PROFIEL ─────────────────────────────────────────────────────────
    "profile": {
        "firstName": "Peter",
        "lastName": "Vondeling",
        "company": "Funbedrukkingen",
        "jobTitle": "Eigenaar",
        "tagline": "Opvallen met bedrukking en gadgets",   // korte slogan onder de naam
        "bio": "",                                          // optioneel: een paar zinnen, onder de slogan
        "photo": {
            "url": "logo.png",          // profielfoto of logo. Relatief pad of volledige https-URL.
            // "base64" is de terugval als de URL niet laadt. Hij staat ook meteen in beeld (geen laadflits)
            // en gaat mee in het .vcf-bestand. Hieronder: logo.png van 270 × 270 px.
            "base64": "__LOGO_BASE64__",
            "fit": "contain",           // "cover" = vullend (portretfoto) | "contain" = passend met marge (logo)
            "shape": "circle",          // "circle" | "rounded"
            "background": "#1e293b",    // kleur achter een transparant logo
            // Klik op de foto zet hem groot in beeld, met eronder een knop naar: "" (geen knop) | "website" |
            // een social uit "socials" ("instagram", "linkedin", …) | "custom" (dan "linkUrl" invullen)
            "link": "instagram",
            "linkUrl": ""
        },
        "cover": {
            "url": "",                  // omslagfoto bovenaan de kaart; op desktop (liggend) over de hele breedte. Leeg = inktvlakken in de merkkleuren.
            "base64": "",
            "focusX": 50,               // uitsnede: welk deel van de foto in beeld blijft, in % van links (0–100) …
            "focusY": 50,               // … en in % van boven (0 = bovenkant). In de editor: klik op de foto.
            "link": "website",          // knop onder de vergrote omslag, net als bij de foto
            "linkUrl": ""
        }
    },

    // ── 2. BRANDING & THEMA ────────────────────────────────────────────────
    "theme": {
        "primary": "#FFC42E",           // accentkleur: hoofdknop, uitgelichte link, iconen
        "secondary": "#F0409A",         // tweede inkt: verloop, omslag, achtergrond
        "font": "bricolage",            // "bricolage" | "jakarta" | "sora" | "outfit" | "space" | "manrope" | "fraunces" | "playfair" | "system"
        "mode": "dark",                 // "dark" | "light" | "warm" | "auto" (volgt het toestel). Bezoekers kunnen zelf kiezen.
        "cardStyle": "glass",           // "glass" | "bento" | "minimal"
        "desktopLayout": "landscape",   // groot scherm: "landscape" = liggend, twee kolommen met omslag bovenaan | "wide" = één brede kolom
        "background": {                 // achtergrond achter de kaart; vooral zichtbaar op desktop
            "mode": "ink",              // "ink" = inktwolken in de merkkleuren | "color" = eigen kleur | "photo" = eigen foto
            "color": "#1B1640",         // bij "color"
            "url": "",                  // bij "photo": bestand naast index.html (bijv. "achtergrond.jpg") of een https-URL
            "base64": "",               // bij "photo": ingebouwde foto; zo zet de editor een upload neer
            "dim": 35,                  // 0–80: hoeveel procent de foto wordt gedimd, zodat de kaart leesbaar blijft
            "blur": 0                   // 0–24: vervaging van de foto in pixels
        }
    },

    // ── 3. DIRECTE CONTACTACTIES ───────────────────────────────────────────
    "contact": {
        "phone": "+31685421725",        // internationaal formaat, met + en landcode
        "whatsapp": {
            "number": "+31685421725",
            "message": "Hallo Peter, ik kom via je digitale visitekaartje en heb een vraag."   // staat klaar in WhatsApp; de bezoeker kan het aanpassen
        },
        "email": {
            "address": "info@funbedrukkingen.nl",
            "subject": ""               // optioneel: vooraf ingevuld onderwerp
        },
        "website": "https://www.funbedrukkingen.nl",
        "address": {
            "street": "Westzijdeweg 4a",
            "postalCode": "2391 JG",
            "city": "Hazerswoude-Dorp",
            "country": "Nederland",
            "googleMapsUrl": "",        // leeg = automatisch een routelink op basis van het adres
            "appleMapsUrl": ""
        },
        // De vier contactknoppen; false = tijdelijk verborgen (de gegevens blijven bewaard)
        "buttons": { "call": true, "whatsapp": true, "mail": true, "route": true },
        "order": ["call", "whatsapp", "mail", "route"]   // volgorde van de knoppen (in de editor: slepen)
    },

    // ── 4. OPENINGSTIJDEN ──────────────────────────────────────────────────
    // Bepaalt ook het label "Nu open" / "Nu gesloten". Altijd zeven dagen, maandag eerst.
    "hours": {
        "show": true,
        "timezone": "Europe/Amsterdam", // tijdzone van het bedrijf (niet die van de bezoeker)
        "days": [
            { "day": "mon", "open": "09:00", "close": "17:00", "closed": false },
            { "day": "tue", "open": "09:00", "close": "17:00", "closed": false },
            { "day": "wed", "open": "09:00", "close": "17:00", "closed": false },
            { "day": "thu", "open": "09:00", "close": "17:00", "closed": false },
            { "day": "fri", "open": "09:00", "close": "17:00", "closed": false },
            { "day": "sat", "open": "09:00", "close": "17:00", "closed": true },
            { "day": "sun", "open": "09:00", "close": "17:00", "closed": true }
        ],
        // Officiële feestdagen dicht: Nieuwjaarsdag, Pasen, Koningsdag, Hemelvaart, Pinksteren en Kerst.
        // Elk jaar automatisch, zonder iets in te vullen. false = gewoon de tijden van de week.
        "holidays": true,
        // Vakanties en afwijkende dagen. Gaat voor de feestdagen. "to" leeg = één dag.
        // Voorbeeld: { "from": "2027-07-19", "to": "2027-08-01", "closed": true, "note": "Zomervakantie" }
        //            { "from": "2026-12-24", "closed": false, "open": "09:00", "close": "14:00", "note": "Kerstavond" }
        "exceptions": []
    },

    // ── 5. DYNAMISCHE BLOKKEN / LINKS ──────────────────────────────────────
    // Vrij aan te vullen, te verwijderen en te herordenen. "icon" is een naam uit LINK_ICONS;
    // "featured": true geeft de knop de accentkleur; "popover": true toont bij een tik eerst
    // een venster met het adres, "Open" en "Kopieer" (zoals bij e-mail).
    "links": [
        {
            "id": "offerte",
            "title": "Offerte aanvragen",
            "subtitle": "In een minuut, via WhatsApp of mail",
            "icon": "file-text",
            "url": "https://funbedrukkingen.nl/offerte-formulier/",   // blijft als uitwijk onder het formulier
            "featured": true,
            "quote": true
        },
        {
            "id": "website",
            "title": "Bekijk de website",
            "subtitle": "funbedrukkingen.nl",
            "icon": "globe",
            "url": "https://www.funbedrukkingen.nl",
            "featured": false,
            "popover": true
        }
    ],

    // ── 5a. OFFERTEFORMULIER ───────────────────────────────────────────────
    // Een link met "quote": true opent een kort formulier in de kaart (wat, hoeveel, wanneer,
    // toelichting, naam). De aanvraag staat daarna kant-en-klaar in WhatsApp of de mail.
    // "products" zijn de keuzes bij "Wat wil je laten maken?". Leeg = een vrij tekstveld.
    "quote": {
        "products": ["T-shirts en kleding", "Hoodies en sweaters", "Mokken en bekers", "Tassen", "Gadgets en relatiegeschenken", "Stickers en drukwerk", "Iets anders"]
    },

    // ── 5b. UITKLAPBARE LINKS ──────────────────────────────────────────────
    // Eén knop ("labels.moreLinks") die openklapt met extra websites: tips, partners,
    // eigen pagina's. Leeg laten ([]) = de knop verdwijnt van de kaart.
    // "active": false = de website staat klaar in de editor, maar niet op de kaart.
    "moreLinks": [
        {
            "id": "wetransfer",
            "title": "Ontwerp aanleveren",
            "subtitle": "Grote bestanden sturen via WeTransfer",
            "icon": "paper-plane-tilt",
            "url": "https://wetransfer.com",
            "active": true
        },
        {
            "id": "canva",
            "title": "Zelf een ontwerp maken",
            "subtitle": "Gratis aan de slag met Canva",
            "icon": "palette",
            "url": "https://www.canva.com",
            "active": true
        },
        {
            "id": "pantone",
            "title": "Kleuren kiezen",
            "subtitle": "Pantone-kleuren opzoeken",
            "icon": "swatches",
            "url": "https://www.pantone.com",
            "active": false
        },
        {
            "id": "kvk",
            "title": "Bedrijfsgegevens",
            "subtitle": "Inschrijving controleren bij de KvK",
            "icon": "buildings",
            "url": "https://www.kvk.nl",
            "active": false
        }
    ],

    // ── 6. SOCIAL MEDIA ────────────────────────────────────────────────────
    // "platform" is een sleutel uit SOCIALS (linkedin, instagram, facebook, x, tiktok, youtube, github, …).
    "socials": [
        { "platform": "instagram", "url": "https://www.instagram.com/funbedrukkingen/" },
        { "platform": "facebook", "url": "https://www.facebook.com/profile.php?id=61571652566299" },
        { "platform": "telegram", "url": "https://t.me/+31685421725" },   // chat via het telefoonnummer
        { "platform": "linkedin", "url": "https://www.linkedin.com/search/results/all/?keywords=Funbedrukkingen" }   // vervang door de link naar je eigen profiel of bedrijfspagina
    ],

    // ── 6b. ONS WERK ───────────────────────────────────────────────────────
    // Foto's van gemaakt werk: een rij op de kaart, een tik zet ze groot in beeld. Leeg = niets op de kaart.
    // Per foto "url" (een bestand naast index.html, bijv. "werk-1.jpg", of een volledige https-link)
    // of "base64" (geüpload in de editor), en een bijschrift. Maximaal 12.
    // Voorbeeld: { "url": "werk-1.jpg", "caption": "50 shirts voor VV Hazerswoude" }
    "gallery": [],

    // ── 6c. REVIEWS ────────────────────────────────────────────────────────
    // Knop die bezoekers naar Google stuurt om een review te schrijven. "url" leeg = automatisch de
    // bedrijfsvermelding op Google Maps (bedrijfsnaam en adres). Beter: je eigen reviewlink uit
    // Google Bedrijfsprofiel ("Vraag om reviews", link kopiëren), bijvoorbeeld https://g.page/r/…/review
    "reviews": {
        "show": true,
        "url": "",
        "label": "Laat een review achter"
    },

    // ── 7. BEDRIJFSGEGEVENS ────────────────────────────────────────────────
    // Staan uit tot ze zijn ingevuld én "show" op true staat.
    "business": {
        "show": false,
        "kvk": "",
        "vat": "",
        "iban": ""
    },

    // ── 8. EXTRA'S VOOR HET CONTACTBESTAND (.vcf) ──────────────────────────
    "vcard": {
        "note": "Alles voor bedrukking en promotie.",   // de openingstijden worden er automatisch achter gezet
        "categories": ["Drukkerij", "Promotie", "Textielbedrukking"]
    },

    // ── 9. TEKSTEN & OPTIES ────────────────────────────────────────────────
    "labels": {
        "saveContact": "Opslaan in contacten",
        "saveHint": "Zet naam, nummer, e-mail en adres in één keer in je contacten.",
        "moreLinks": "Handige links",           // titel van de uitklapbare knop met extra websites
        "gallery": "Ons werk"                   // titel boven de foto's
    },
    // ── 9a. AANKONDIGING ───────────────────────────────────────────────────
    // Een opvallend label bovenaan de kaart, voor een actie, vakantie of nieuws. Het staat er van "from"
    // tot en met "to" (JJJJ-MM-DD; leeg = meteen / geen einde; tijdzone van de openingstijden).
    // Staan er meer klaar, dan toont de kaart de eerste die geldt. "active": false = tijdelijk uit.
    // "link": "" (alleen tekst) | "quote" (opent het offerteformulier) | "website" | "custom" (dan "linkUrl")
    // Voorbeeld: { "text": "Vakantie: 21 juli t/m 3 augustus gesloten", "from": "2027-07-07", "to": "2027-08-03", "link": "" }
    "announcements": [],
    // ── 9b. STATISTIEK ─────────────────────────────────────────────────────
    // Telt anoniem bezoeken en kliks (WhatsApp, bellen, offerte, social media …), zonder cookies.
    // "provider": "" (uit) | "goatcounter" (gratis voor kleine bedrijven, goatcounter.com)
    //           | "umami" (Umami Cloud, gratis tot 100.000 per maand, umami.is)
    // "site": bij GoatCounter je code (bijv. "funbedrukkingen" van funbedrukkingen.goatcounter.com),
    //         bij Umami de website-ID.
    "stats": { "provider": "", "site": "" },
    // ── 9c. ZICHTBAAR ──────────────────────────────────────────────────────
    // Onderdelen tijdelijk verbergen zonder ze te wissen (in de editor: het oogje). Losse links,
    // social media en foto's hebben daarvoor elk "active": false.
    "visible": {
        "tagline": true,                // de slogan onder de naam
        "bio": true,                    // de korte bio onder de slogan
        "saveHint": true,               // de uitleg onder de opslaan-knop
        "cover": true,                  // de omslagfoto
        "gallery": true,                // Ons werk
        "moreLinks": true,              // de knop Handige links
        "handoff": true                 // computer: de QR-code onder de kaart om hem op de telefoon te openen
    },
    "options": {
        "shareUrl": "",                 // leeg = het adres van deze pagina. Vul in als de kaart via een eigen domein gedeeld wordt.
        "showTextSize": true,           // knoppen A / A+ / A++ onderaan de kaart
        "showEditButton": true,         // tandwiel onderaan de kaart. Uit = de editor opent alleen nog via ?edit=true
        "cookieNotice": true            // korte cookiemelding na 14 seconden (één keer per bezoeker)
    }
};

/* --------------------------------------------------------------------------
   APP — technische instellingen (geen klantdata)
   -------------------------------------------------------------------------- */
const APP = {
    storagePrefix: "vcard",     // voorvoegsel van alle sleutels in de opslag
    profileParam: "p",          // ?p=<naam> kiest een ander profiel (multi-tenant). Zonder parameter: "default".
    editParam: "edit",          // ?edit=true opent de editor
    storage: {
        driver: "local",        // "local" = localStorage van deze browser | "rest" = eigen API (zie StorageAdapter)
        rest: { baseUrl: "" }   // bijv. "https://api.jouwdomein.nl/v1" → GET/PUT/DELETE {baseUrl}/profiles/{id}
    }
};

