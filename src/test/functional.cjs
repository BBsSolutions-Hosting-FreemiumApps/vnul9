// Functionele tests van de nieuwe index.html (draait tegen de lokale server).
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const T = path.join(__dirname, "..", "tools", "node_modules");
const jsQR = require(path.join(T, "jsqr"));
const { PNG } = require(path.join(T, "pngjs"));
const AXE = fs.readFileSync(path.join(T, "axe-core", "axe.min.js"), "utf8");
const BASE = "http://127.0.0.1:4173/vnul9/";
const OUT = process.env.OUT;
let pass = 0, fail = 0;
const ok = (cond, label, extra = "") => { if (cond) { pass++; console.log("  ✓", label); } else { fail++; console.log("  ✗", label, extra); } };
const errors = [];
/* Lettergrootte kiezen: op telefoon en tablet zit die achter het uitklapmenu, op een computer in de regel onder de kaart */
const setScale = async (page, level) => {
    const menu = await page.$(".sizemenu__btn");
    if (menu && await menu.isVisible()) { await menu.click(); await page.waitForTimeout(150); await page.click(`#size-menu [data-level="${level}"]`); }
    else await page.click(`[data-action="text-scale"][data-level="${level}"]:visible`);
};


async function newPage(browser, opts = {}) {
    const context = await browser.newContext({ viewport: { width: opts.w || 1280, height: opts.h || 900 }, deviceScaleFactor: opts.dpr || 1, acceptDownloads: true, isMobile: !!opts.mobile, hasTouch: !!opts.mobile, userAgent: opts.ua });
    await context.addInitScript(() => { try { localStorage.setItem("vcard:cookies", "test"); localStorage.setItem("vcard-pub:cookies", "test"); } catch {} });   // cookiemelding niet in de weg
    if (opts.clipboard) await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "http://127.0.0.1:4173" });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    return { context, page };
}
const ready = async (page, query = "") => { await page.goto(BASE + query, { waitUntil: "networkidle" }); await page.waitForSelector("#slot-identity h1"); await page.waitForTimeout(1500); };
const decode = (buf) => { const png = PNG.sync.read(buf); const r = jsQR(new Uint8ClampedArray(png.data), png.width, png.height); return r && r.data; };
const unfold = (text) => text.replace(/\r\n /g, "");

const pickTheme = async (page, mode, scope = "") => { await page.click(`${scope}[data-menu="theme"]:visible`); await page.waitForTimeout(350); await page.click(`${scope}[data-action="set-theme"][data-mode="${mode}"]:visible`); await page.waitForTimeout(900); };
(async () => {
    const browser = await chromium.launch();

    console.log("\n1. Contactbestand (.vcf)");
    {
        const { page, context } = await newPage(browser);
        await ready(page);
        const [dl] = await Promise.all([page.waitForEvent("download"), page.click('[data-action="save-contact"]')]);
        const file = path.join(OUT, "contact.vcf");
        await dl.saveAs(file);
        const raw = fs.readFileSync(file, "utf8");
        ok(dl.suggestedFilename() === "Peter-Vondeling.vcf", "bestandsnaam", dl.suggestedFilename());
        ok(raw.startsWith("BEGIN:VCARD\r\nVERSION:3.0\r\n") && raw.endsWith("END:VCARD\r\n"), "begin/einde en versie 3.0");
        ok(!/[^\r]\n/.test(raw), "alle regels eindigen op CRLF");
        const long = raw.split("\r\n").filter((l) => Buffer.byteLength(l) > 75);
        ok(long.length === 0, "geen fysieke regel langer dan 75 bytes", long[0]);
        const v = unfold(raw);
        for (const [re, label] of [
            [/^N:Vondeling;Peter;;;$/m, "N"], [/^FN:Peter Vondeling$/m, "FN"], [/^ORG:Funbedrukkingen$/m, "ORG"], [/^TITLE:Eigenaar$/m, "TITLE"],
            [/^TEL;TYPE=CELL:\+31685421725$/m, "TEL (mobiel)"], [/^EMAIL;TYPE=INTERNET,WORK:info@funbedrukkingen\.nl$/m, "EMAIL"],
            [/^URL:https:\/\/www\.funbedrukkingen\.nl\/$/m, "URL"], [/^ADR;TYPE=WORK:;;Westzijdeweg 4a;Hazerswoude-Dorp;;2391 JG;Nederland$/m, "ADR"],
            [/^item\d\.URL:https:\/\/www\.instagram\.com\/funbedrukkingen\/$/m, "Instagram als URL"], [/^item\d\.X-ABLabel:Instagram$/m, "label Instagram"],
            [/^CATEGORIES:Drukkerij,Promotie,Textielbedrukking$/m, "CATEGORIES"], [/^NOTE:.*Openingstijden: Ma–Vr 09:00–17:00\\, Za–Zo gesloten\./m, "NOTE met openingstijden"],
            [/^PHOTO;ENCODING=b;TYPE=JPEG:\/9j\//m, "PHOTO (JPEG, base64)"], [/^REV:\d{8}T\d{6}Z$/m, "REV"]
        ]) ok(re.test(v), label);
        const photo = Buffer.from(/^PHOTO;ENCODING=b;TYPE=JPEG:(.*)$/m.exec(v)[1], "base64");
        ok(photo[0] === 0xff && photo[1] === 0xd8 && photo.length > 3000 && photo.length < 60000, `foto is een geldige JPEG (${photo.length} bytes)`);
        await page.waitForSelector(".sheet", { timeout: 3000 });
        ok(await page.isVisible("text=Nog één stap"), "uitlegvenster na de download");
        await page.keyboard.press("Escape");
        await page.waitForTimeout(400);
        ok(await page.isHidden("#sheet-layer"), "Escape sluit het venster");
        ok(await page.evaluate(() => document.activeElement && document.activeElement.dataset.action === "save-contact"), "focus terug op de knop");
        await context.close();
    }

    console.log("\n2. QR-codes uitlezen");
    {
        const { page, context } = await newPage(browser, { dpr: 2, clipboard: true });
        await ready(page);
        await page.click('[data-action="share"]:not(.scan):visible');
        await page.waitForTimeout(800);
        const link = decode(await page.locator("#qr").screenshot());
        ok(link === BASE, "QR (link, met logo) leest de pagina-URL", link);
        await page.click('[data-action="qr-mode"][data-mode="contact"]');
        await page.waitForTimeout(700);
        const card = decode(await page.locator("#qr").screenshot());
        ok(!!card && card.startsWith("BEGIN:VCARD") && card.includes("FN:Peter Vondeling") && card.includes("TEL;TYPE=CELL:+31685421725"), "QR (contact) bevat een vCard", (card || "").slice(0, 80));
        await page.click('[data-action="copy-link"]');
        await page.waitForTimeout(300);
        ok((await page.evaluate(() => navigator.clipboard.readText())) === BASE, "Kopieer link zet de URL op het klembord");
        ok(await page.isVisible(".toast >> text=Link gekopieerd"), "toast na kopiëren");
        // focusval: Tab blijft in het venster
        for (let i = 0; i < 12; i++) await page.keyboard.press("Tab");
        ok(await page.evaluate(() => !!document.activeElement.closest(".sheet")), "Tab blijft binnen het deelvenster");
        await page.keyboard.press("Escape");
        await page.waitForTimeout(400);
        await page.evaluate(() => document.querySelector("#slot-handoff").classList.add("is-ready", "is-open")); await page.waitForTimeout(700);
        const handoff = decode(await page.locator(".handoff__big").screenshot());
        ok(handoff === BASE, "QR-code onder de kaart (desktop) leest de pagina-URL", handoff);
        await page.evaluate(() => document.querySelector("#slot-handoff").classList.remove("is-open")); await page.waitForTimeout(500);
        await page.click('.qa--call'); await page.waitForTimeout(300);
        await page.click('.qa-pop [data-action="copy"]');
        ok((await page.evaluate(() => navigator.clipboard.readText())) === "+31 6 85 42 17 25", "kopieerknop telefoonnummer (popover)");
        await context.close();
    }

    console.log("\n3. Openingstijden (vaste klok)");
    {
        const { page, context } = await newPage(browser);
        await page.clock.setFixedTime(new Date("2026-11-16T09:30:00Z")); // maandag 10:30 in Amsterdam
        await ready(page);
        ok((await page.textContent("#slot-hours .status")) === "Nu open" && (await page.textContent(".hours__detail")) === "Sluit om 17:00", "maandag 10:30: Nu open, sluit om 17:00");
        await page.clock.setFixedTime(new Date("2026-11-21T12:00:00Z")); // zaterdag
        await page.reload({ waitUntil: "networkidle" }); await page.waitForTimeout(800);
        ok((await page.textContent(".hours__detail")) === "Opent maandag om 09:00", "zaterdag: opent maandag om 09:00", await page.textContent(".hours__detail"));
        await page.clock.setFixedTime(new Date("2026-11-16T06:00:00Z")); // maandag 07:00
        await page.reload({ waitUntil: "networkidle" }); await page.waitForTimeout(800);
        ok((await page.textContent(".hours__detail")) === "Opent om 09:00", "maandag 07:00: opent om 09:00");
        await page.click(".hours__head");
        await page.waitForTimeout(500);
        ok((await page.getAttribute(".hours__head", "aria-expanded")) === "true" && (await page.isVisible(".hours__row.is-today")), "uitklappen toont tijden met vandaag gemarkeerd");
        await context.close();
    }

    console.log("\n4. Editor: live bewerken, opslaan, export, import, reset");
    {
        const { page, context } = await newPage(browser, { w: 1440 });
        await ready(page);
        await page.click('[data-action="open-editor"]:visible');
        await page.waitForTimeout(600);
        ok(await page.evaluate(() => document.body.classList.contains("is-editing")), "tandwiel opent de editor");
        await page.fill('[data-path="profile.firstName"]', "Petra");
        ok((await page.textContent("#slot-identity h1")) === "Petra Vondeling", "naam verandert direct op de kaart");
        ok((await page.textContent("#editor-state")) === "Niet opgeslagen" && !(await page.isDisabled("#save-button")), "status: niet opgeslagen");
        await page.click("#save-button");
        await page.waitForTimeout(300);
        const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("vcard:profile:default")));
        ok(stored && stored.config.profile.firstName === "Petra" && stored.savedAt, "opgeslagen in localStorage via StorageAdapter");
        ok(await page.isDisabled("#save-button"), "opslaanknop rust na opslaan");
        await page.goto(BASE, { waitUntil: "networkidle" }); await page.waitForTimeout(1000);
        ok((await page.textContent("#slot-identity h1")) === "Petra Vondeling", "na herladen blijft de wijziging staan");
        ok(await page.evaluate(() => !document.body.classList.contains("is-editing")), "zonder ?edit blijft de editor dicht");

        await page.goto(BASE + "?edit=true", { waitUntil: "networkidle" }); await page.waitForTimeout(800);
        ok(await page.evaluate(() => document.body.classList.contains("is-editing")), "?edit=true opent de editor");
        const [dl] = await Promise.all([page.waitForEvent("download"), page.click('#editor-foot [data-action="config-export"]')]);
        const exported = JSON.parse(fs.readFileSync(await dl.path(), "utf8"));
        ok(exported.profile.firstName === "Petra" && exported.schemaVersion === 1 && Array.isArray(exported.links), "export levert geldige config-JSON", dl.suggestedFilename());

        // import met kwaadaardige inhoud
        const evil = JSON.parse(JSON.stringify(exported));
        evil.profile.firstName = '<img src=x onerror="window.__xss=1">';
        evil.profile.lastName = "";
        evil.links = [{ title: "Klik", url: "javascript:window.__xss=2", icon: "link" }, { title: "Normaal", url: "voorbeeld.nl", icon: "globe", featured: true }];
        evil.socials = [{ platform: "onbekend", url: "https://example.com" }];
        evil.theme.primary = "red;}body{display:none";
        const evilFile = path.join(OUT, "evil.json");
        fs.writeFileSync(evilFile, JSON.stringify(evil));
        await page.setInputFiles("#import-file", evilFile);
        await page.waitForTimeout(700);
        ok((await page.textContent("#slot-identity h1")) === evil.profile.firstName, "HTML in de naam wordt als tekst getoond");
        ok((await page.evaluate(() => window.__xss)) === undefined, "geen script uitgevoerd");
        const hrefs = await page.$$eval("#slot-links .link", (els) => els.map((e) => e.getAttribute("href")));
        ok(hrefs[0] === null && hrefs[1] === "https://voorbeeld.nl/", "javascript:-link geblokkeerd, kaal domein krijgt https://", JSON.stringify(hrefs));
        ok((await page.$$eval("#slot-socials .social", (e) => e.length)) === 1, "onbekend platform valt terug op website");
        ok((await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--p").trim())) === "255 196 46", "ongeldige kleur valt terug op de standaard");
        ok((await page.textContent("#editor-state")) === "Niet opgeslagen", "import is nog niet opgeslagen");

        // ongeldige import
        const bad = path.join(OUT, "bad.json"); fs.writeFileSync(bad, "{niet geldig");
        await page.setInputFiles("#import-file", bad); await page.waitForTimeout(400);
        ok(await page.isVisible(".toast--error >> text=Dit is geen geldig JSON-bestand."), "foutmelding bij ongeldig bestand");

        // sluiten met onopgeslagen wijzigingen → vraag; niet opslaan → terug naar opgeslagen versie
        await page.click('[data-action="editor-close"]');
        ok(await page.isVisible(".confirm >> text=Je hebt wijzigingen die nog niet zijn opgeslagen."), "vraag bij sluiten met wijzigingen");
        await page.click('[data-action="confirm-no"]'); await page.waitForTimeout(600);
        ok((await page.textContent("#slot-identity h1")) === "Petra Vondeling" && (await page.evaluate(() => !document.body.classList.contains("is-editing"))), "niet opslaan herstelt de opgeslagen versie en sluit");
        ok(!(await page.evaluate(() => location.search.includes("edit"))), "?edit verdwijnt uit de adresbalk");

        // reset
        await page.click('[data-action="open-editor"]:visible'); await page.waitForTimeout(500);
        await page.click('#editor-foot [data-action="config-reset"]');
        await page.click('[data-action="confirm-yes"]'); await page.waitForTimeout(600);
        ok((await page.textContent("#slot-identity h1")) === "Peter Vondeling", "reset zet de standaard terug");
        ok((await page.evaluate(() => localStorage.getItem("vcard:profile:default"))) === null, "reset verwijdert het opgeslagen profiel");

        // links: toevoegen, herordenen met toetsenbord, uitlichten
        await page.click('[data-tab="links"]'); await page.waitForTimeout(400);
        await page.click('[data-action="list-add"][data-list="links"]');
        await page.keyboard.type("Agenda");   // het titelveld staat geselecteerd: typen vervangt "Nieuwe link"
        await page.fill('[data-path="links.2.url"]', "https://example.com/agenda");
        await page.waitForTimeout(200);
        let titles = await page.$$eval("#slot-links .link__title", (e) => e.map((n) => n.textContent));
        ok(titles[2] === "Agenda", "nieuwe link verschijnt live op de kaart", JSON.stringify(titles));
        await page.focus('[data-list="links"] > .item:nth-child(3) [data-grip]');
        await page.keyboard.press("ArrowUp"); await page.keyboard.press("ArrowUp");
        titles = await page.$$eval("#slot-links .link__title", (e) => e.map((n) => n.textContent));
        ok(titles[0] === "Agenda", "herordenen met pijltjestoetsen", JSON.stringify(titles));
        ok(await page.evaluate(() => document.activeElement.hasAttribute("data-grip")), "focus blijft op de greep na verplaatsen");
        await page.click('[data-action="link-featured"][data-index="0"]');
        ok((await page.getAttribute("#slot-links .link >> nth=0", "class")).includes("link--featured"), "ster licht een link uit");

        // slepen met de muis (eerst de uitgeklapte link inklappen)
        await page.click('[data-action="item-toggle"] >> nth=0'); await page.waitForTimeout(200);
        const g = await page.locator('[data-list="links"] > .item:nth-child(1) [data-grip]').boundingBox();
        await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await page.mouse.down();
        await page.mouse.move(g.x + g.width / 2, g.y + 160, { steps: 12 }); await page.mouse.up(); await page.waitForTimeout(300);
        titles = await page.$$eval("#slot-links .link__title", (e) => e.map((n) => n.textContent));
        ok(titles[2] === "Agenda", "herordenen door te slepen", JSON.stringify(titles));

        // foto-upload met compressie
        await page.click('[data-tab="profile"]'); await page.waitForTimeout(300);
        await page.setInputFiles('[data-upload="photo"]', "/home/user/vnul9/delen.jpg"); await page.waitForTimeout(1200);
        const photo = await page.evaluate(() => VCardApp.getConfig().profile.photo);
        ok(photo.base64.startsWith("data:image/jpeg") && photo.base64.length * .75 < 140000 && photo.fit === "cover" && photo.url === "", `foto gecomprimeerd naar JPEG (${Math.round(photo.base64.length * .75 / 1024)} kB), passend als foto`);
        ok((await page.getAttribute(".avatar__img", "src")).startsWith("data:image/jpeg"), "nieuwe foto staat direct op de kaart");
        await page.setInputFiles('[data-upload="photo"]', "/home/user/vnul9/logo.png"); await page.waitForTimeout(1200);
        const logo = await page.evaluate(() => VCardApp.getConfig().profile.photo);
        ok(/^data:image\/(webp|png)/.test(logo.base64) && logo.fit === "contain", "logo met transparantie blijft doorzichtig en past", logo.base64.slice(0, 20));

        // kleur via hex-veld, combo en kaartstijl
        await page.click('[data-tab="style"]'); await page.waitForTimeout(300);
        await page.fill('[data-path="theme.primary"][data-parse="hex"]', "#22c55e");
        ok((await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--p").trim())) === "34 197 94", "hex-kleur werkt live");
        await page.click('[data-path="theme.cardStyle"][data-value="bento"]');
        ok((await page.getAttribute("html", "data-card-style")) === "bento", "kaartstijl bento");
        await page.click('[data-path="theme.mode"][data-value="light"]');
        ok((await page.getAttribute("html", "data-theme")) === "light", "standaardthema licht");
        await page.keyboard.press("Escape");
        ok(await page.isVisible(".confirm"), "Escape vraagt eerst om te bevestigen bij wijzigingen");
        await context.close();
    }

    console.log("\n5. Voorkeuren en profielen");
    {
        const { page, context } = await newPage(browser);
        await page.goto(BASE); await page.evaluate(() => { localStorage.clear(); localStorage.setItem("bigText", "2"); });
        await ready(page);
        ok((await page.getAttribute("html", "data-text")) === "2", "lettergrootte van de oude kaart (bigText) wordt overgenomen");
        await setScale(page, 0);
        await pickTheme(page, "light");
        await page.reload({ waitUntil: "networkidle" }); await page.waitForTimeout(600);
        ok((await page.getAttribute("html", "data-theme")) === "light" && (await page.getAttribute("html", "data-text")) === "0", "thema en lettergrootte blijven bewaard");
        await page.evaluate(() => localStorage.setItem("vcard:profile:klant2", JSON.stringify({ schemaVersion: 1, savedAt: "x", config: { profile: { firstName: "Anna", lastName: "de Vries", company: "Bakkerij" }, theme: { primary: "#38BDF8" } } })));
        await ready(page, "?p=klant2");
        ok((await page.textContent("#slot-identity h1")) === "Anna de Vries" && (await page.$$("#slot-quick .qa")).length === 0, "?p=klant2 laadt een eigen profiel zonder gegevens van een ander");
        ok((await page.title()) === "Anna de Vries – Bakkerij", "paginatitel volgt het profiel");
        await context.close();
    }

    console.log("\n6. Geen horizontale scroll");
    for (const w of [320, 360, 390, 768, 1024, 1440]) {
        for (const style of ["glass", "bento", "minimal"]) {
            const { page, context } = await newPage(browser, { w, h: 800, mobile: w < 700 });
            await page.goto(BASE); await page.evaluate((s) => { localStorage.clear(); localStorage.setItem("vcard:profile:default", JSON.stringify({ config: Object.assign({}, { profile: { firstName: "Peter", lastName: "Vondeling" }, theme: { cardStyle: s } }) })); }, style);
            await ready(page);
            for (const scale of [0, 2]) {
                if (scale) { await setScale(page, 2); await page.waitForTimeout(300); }
                const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
                if (over > 0) ok(false, `${w}px ${style} A${scale ? "++" : ""}`, `${over}px te breed`);
            }
            await context.close();
        }
    }
    ok(true, "breedtes 320–1440 × glas/bento/minimaal × A en A++ gecontroleerd");

    console.log("\n7. Toegankelijkheid (axe-core, WCAG 2.1 AA)");
    {
        const { page, context } = await newPage(browser, { w: 1440 });
        const run = async (label) => {
            await page.addScriptTag({ content: AXE });
            const res = await page.evaluate(() => axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } }));
            const v = res.violations.map((x) => `${x.id} (${x.nodes.length}): ${x.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`);
            ok(v.length === 0, `axe: ${label}`, "\n      " + v.join("\n      "));
        };
        await ready(page); await run("kaart, donker");
        await pickTheme(page, "light"); await run("kaart, licht");
        await page.click('[data-action="share"]:not(.scan):visible'); await page.waitForTimeout(800); await run("deelvenster");
        await page.keyboard.press("Escape"); await page.waitForTimeout(400);
        await page.click('[data-action="open-editor"]:visible'); await page.waitForTimeout(700); await run("editor, profiel");
        await page.click('[data-tab="style"]'); await page.waitForTimeout(500); await run("editor, stijl");
        await page.click('[data-tab="links"]'); await page.waitForTimeout(500); await page.click('[data-action="item-toggle"] >> nth=0'); await page.waitForTimeout(300); await run("editor, links");
        await context.close();
    }

    await browser.close();
    console.log(`\nResultaat: ${pass} geslaagd, ${fail} mislukt`);
    console.log(errors.length ? "Console-/scriptfouten:\n" + [...new Set(errors)].join("\n") : "Geen console- of scriptfouten");
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("CRASH", e); process.exit(2); });
