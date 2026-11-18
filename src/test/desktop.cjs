// Tests voor de desktopindelingen (liggend en breed) en de eigen achtergrond.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const T = path.join(__dirname, "..", "tools", "node_modules");
const jsQR = require(path.join(T, "jsqr"));
const { PNG } = require(path.join(T, "pngjs"));
const AXE = fs.readFileSync(path.join(T, "axe-core", "axe.min.js"), "utf8");
const PUBLIC = "http://127.0.0.1:4174/vb/", STUDIO = "http://127.0.0.1:4173/vnul9/";
let pass = 0, fail = 0;
const ok = (c, label, extra = "") => { if (c) { pass++; console.log("  ✓", label); } else { fail++; console.log("  ✗", label, extra); } };
const errors = [];
const decode = (buf) => { const png = PNG.sync.read(buf); const r = jsQR(new Uint8ClampedArray(png.data), png.width, png.height); return r && r.data; };
const box = (page, sel) => page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom }; }, sel);

async function open(browser, base, opts = {}, query = "") {
    const context = await browser.newContext({ viewport: { width: opts.w || 1440, height: opts.h || 900 }, isMobile: !!opts.mobile, hasTouch: !!opts.mobile, deviceScaleFactor: opts.dpr || 1 });
    await context.addInitScript(() => { try { localStorage.setItem("vcard:cookies", "test"); localStorage.setItem("vcard-pub:cookies", "test"); } catch {} });   // cookiemelding niet in de weg
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    if (opts.config) {
        await page.goto(base, { waitUntil: "networkidle" });
        await page.evaluate((patch) => {
            const cfg = window.VCardApp.getConfig();
            for (const [p, v] of Object.entries(patch)) { const k = p.split("."), last = k.pop(); k.reduce((o, x) => o[x], cfg)[last] = v; }
            localStorage.setItem("vcard:profile:default", JSON.stringify({ schemaVersion: 1, savedAt: "x", config: cfg }));
        }, opts.config);
    }
    await page.goto(base + query, { waitUntil: "networkidle" });
    await page.waitForSelector("#slot-identity h1");
    await page.waitForTimeout(1500);
    return { context, page };
}
const axeRun = async (page, label) => {
    await page.addScriptTag({ content: AXE });
    const res = await page.evaluate(() => axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } }));
    ok(res.violations.length === 0, `axe: ${label}`, res.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`).join("; "));
};

const pickTheme = async (page, mode, scope = "") => { await page.click(`${scope}[data-menu="theme"]:visible`); await page.waitForTimeout(350); await page.click(`${scope}[data-action="set-theme"][data-mode="${mode}"]:visible`); await page.waitForTimeout(900); };
(async () => {
    const browser = await chromium.launch();

    console.log("\n1. Liggend (standaard) op een laptop van 1440 × 900");
    {
        const { page, context } = await open(browser, PUBLIC, { dpr: 2 });
        const card = await box(page, "#card"), a = await box(page, ".card__col--a"), b = await box(page, ".card__col--b");
        ok(Math.round(card.w) === 880, `kaart is 2× zo breed (${Math.round(card.w)} px)`);
        ok(a.r <= b.x + 1 && Math.abs(a.y - b.y) < 2, "twee kolommen naast elkaar");
        ok((await box(page, "#slot-toolbar")).b <= 900, "kaart en de regel eronder passen op 1440 × 900 (de kleine QR-code mag eronder)");
        const cover = await box(page, "#slot-cover");
        ok(Math.abs(cover.w - card.w) <= 2 && Math.abs(cover.y - card.y) <= 2, `omslag over de hele breedte bovenaan (${Math.round(cover.w)}×${Math.round(cover.h)})`);
        const avatar = await box(page, ".avatar");
        ok(avatar.y < cover.b && avatar.b > cover.b, "logo staat half over de omslag");
        const socials = await box(page, "#slot-socials"), cta = await box(page, "#slot-cta");
        ok(socials.r <= a.r + 1 && socials.y >= cta.b, "social media staan links, onder de opslaan-knop");
        ok((await page.$("#card #slot-scan, #card .handoff")) === null, "geen QR-vak meer in de kaart");
        const quick = await box(page, "#slot-quick");
        ok(quick.x >= b.x && quick.y > cover.b, "contactknoppen rechts, onder de omslag");
        const mid = (r) => r.y + r.h / 2;
        ok(Math.abs(mid(quick) - mid(socials)) <= 2 && b.b - quick.b <= 32, `contactknoppen onderaan, op één lijn met de social media (${Math.round(mid(quick))}/${Math.round(mid(socials))})`);
        // regel onder de kaart: licht/donker helemaal links, delen en lettergrootte rechts; niets meer bovenin of onderin de kaart
        const bar = await box(page, "#slot-toolbar"), crop = await box(page, ".crop--bl");
        const theme = await box(page, '#slot-toolbar [data-menu="theme"]'), share = await box(page, '#slot-toolbar [data-action="share"]'), size = await box(page, "#slot-toolbar .textsize");
        ok(bar.h > 0 && bar.y >= crop.b, "regel staat onder de kaart, onder de snijtekens");
        ok(Math.abs(theme.x - card.x) <= 2 && Math.abs((size.x + size.w / 2) - (card.x + card.w / 2)) <= 2 && Math.abs(share.r - card.r) <= 2, "licht/donker links, A A+ A++ precies in het midden, delen rechts");
        ok((await page.getAttribute("html", "data-text")) === "1" && (await page.getAttribute('#slot-toolbar [data-level="1"]', "aria-pressed")) === "true", "computer: standaard A+");
        const so = await page.$$eval(".social", (els) => els.map((e) => { const r = e.getBoundingClientRect(); return [e.className.split(" ")[1], Math.round(r.top), Math.round(r.width)]; }));
        ok(so.length === 4 && so.map((s) => s[0]).join() === "social--instagram,social--facebook,social--telegram,social--linkedin" && new Set(so.map((s) => s[1])).size === 1, "vier social media (ook Telegram en LinkedIn) op één rij", JSON.stringify(so));
        const nameBox = await box(page, "#slot-identity h1"), hoursBox = await box(page, "#slot-links > :first-child"), timesBox = await box(page, "#slot-hours"), linksBox = await box(page, "#slot-links");
        ok(Math.abs((nameBox.y + nameBox.h / 2) - (hoursBox.y + hoursBox.h / 2)) <= 2, `bovenste link (Offerte) op dezelfde hoogte als de naam (${Math.round(nameBox.y + nameBox.h / 2)}/${Math.round(hoursBox.y + hoursBox.h / 2)})`);
        ok(timesBox.y > linksBox.b - 1, "openingstijden staan onder de links", JSON.stringify({ links: linksBox, hours: timesBox }));
        ok((await page.$(".hero__tools")) === null && (await box(page, "#slot-foot")).h === 0, "geen knoppen meer bovenin en onderin de kaart");
        const head = await page.evaluate(() => { const h = document.querySelector(".hours__head"), s = h.querySelector(".status").getBoundingClientRect(), d = h.querySelector(".hours__detail").getBoundingClientRect(), r = h.getBoundingClientRect(); return { left: Math.round(s.left - r.left), right: Math.round(r.right - d.right) }; });
        ok(Math.abs(head.left - head.right) <= 2, "“Nu open/gesloten” staat in het midden van het vak", JSON.stringify(head));
        ok((await page.$$('#slot-toolbar [data-action="open-editor"]')).length === 0, "publieke kaart: geen tandwiel in de regel");
        // logo vergroten
        await page.click("button.avatar"); await page.waitForTimeout(700);
        const zoom = await page.evaluate(() => { const d = document.querySelector("#zoom"); const r = d.querySelector(".zoom__img").getBoundingClientRect(); return { open: d.open, w: Math.round(r.width), name: d.querySelector(".zoom__caption strong").textContent }; });
        ok(zoom.open && zoom.w >= 300 && zoom.name === "Peter Vondeling", "klik op het logo: groot in beeld", JSON.stringify(zoom));
        await axeRun(page, "logo vergroot");
        await page.keyboard.press("Escape"); await page.waitForTimeout(300);
        ok(await page.evaluate(() => !document.querySelector("#zoom").open && document.activeElement.classList.contains("avatar")), "Escape sluit, focus terug op het logo");
        await page.click("button.avatar"); await page.waitForTimeout(500); await page.mouse.click(200, 200); await page.waitForTimeout(300);
        ok(await page.evaluate(() => !document.querySelector("#zoom").open), "klik ernaast sluit ook");
        // popovers blijven binnen de kaart
        for (const sel of [".qa--route", ".link--pop"]) {
            await page.click(sel); await page.waitForTimeout(400);
            const pop = await box(page, sel === ".link--pop" ? "#link-pop" : "#qa-pop"), c = await box(page, "#card");
            ok(pop.b <= c.b && pop.y >= c.y && pop.x >= c.x && pop.r <= c.r, `popover van ${sel} valt binnen de kaart`);
            if (sel === ".qa--route") ok(pop.b <= (await box(page, sel)).y, "popover van de contactknoppen opent omhoog");
            await page.keyboard.press("Escape"); await page.waitForTimeout(200);
        }
        await page.click(".more__head"); await page.waitForTimeout(600);
        await page.click(".link--pop"); await page.waitForTimeout(400);
        const up = await page.evaluate(() => document.querySelector("#link-pop").classList.contains("qa-pop--up"));
        const pop2 = await box(page, "#link-pop"), c2 = await box(page, "#card");
        ok(pop2.b <= c2.b, `met Handige links open blijft de website-popover binnen de kaart${up ? " (opent omhoog)" : ""}`);
        await axeRun(page, "liggend, donker, uitgeklapt met popover");
        await page.keyboard.press("Escape");
        await pickTheme(page, "light", "#slot-toolbar ");
        ok((await page.getAttribute("html", "data-theme")) === "light" && (await page.evaluate(() => !!document.activeElement.closest("#slot-toolbar"))), "licht/donker onder de kaart werkt, focus blijft op de knop");
        await axeRun(page, "liggend, licht");
        await context.close();
    }
    {
        const { page, context } = await open(browser, PUBLIC, { w: 1440, h: 900 });
        // QR-code: na 7 seconden even groot, na 3 seconden klein onder de lettergrootte, klik = weer groot
        const hs = () => page.evaluate(() => { const n = document.querySelector("#slot-handoff"), m = n.querySelector(".handoff__mini"), p = n.querySelector(".handoff__pop"); return { mini: getComputedStyle(m).visibility === "visible" && getComputedStyle(m).opacity === "1", big: getComputedStyle(p).visibility === "visible" }; });
        let st = await hs();
        ok(!st.mini && !st.big, "QR-code eerst niet te zien");
        const sizeBox = await box(page, "#slot-toolbar .textsize"), hand = await box(page, "#slot-handoff");
        ok(hand.y >= sizeBox.b && Math.abs((hand.x + hand.w / 2) - (sizeBox.x + sizeBox.w / 2)) <= 2, "plek: een regel onder A A+ A++, in het midden");
        await page.waitForTimeout(7300 - 1500); st = await hs();
        ok(st.big && !st.mini, "na 7 seconden springt de grote QR-code op");
        ok(decode(await page.locator(".handoff__big").screenshot()) === PUBLIC, "grote QR-code leest het adres van de kaart");
        await page.waitForTimeout(3600); st = await hs();
        ok(!st.big && st.mini, "na 3 seconden wordt het een kleine QR-code");
        await page.click(".handoff__mini"); await page.waitForTimeout(700); st = await hs();
        ok(st.big && (await page.getAttribute(".handoff__mini", "aria-expanded")) === "true", "klik op de kleine QR-code: de grote komt terug");
        await page.waitForTimeout(3600);
        ok((await hs()).big, "na een klik blijft hij staan");
        await page.keyboard.press("Escape"); await page.waitForTimeout(600);
        ok(!(await hs()).big && (await page.getAttribute(".handoff__mini", "aria-expanded")) === "false", "Escape: weer klein");
        await page.click('#slot-toolbar [data-action="text-scale"][data-level="2"]'); await page.waitForTimeout(400);
        const t = await page.evaluate(() => ({ level: document.documentElement.dataset.text, pressed: document.querySelector('#slot-toolbar [data-level="2"]').getAttribute("aria-pressed"), inBar: !!document.activeElement.closest("#slot-toolbar") }));
        ok(t.level === "2" && t.pressed === "true" && t.inBar, "A++ onder de kaart werkt, focus blijft in de regel", JSON.stringify(t));
        ok((await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, "A++ op desktop: niets steekt uit");
        await context.close();
    }

    console.log("\n2. Breed (C) en andere schermen");
    {
        const { page, context } = await open(browser, STUDIO, { config: { "theme.desktopLayout": "wide" } });
        const card = await box(page, "#card"), a = await box(page, ".card__col--a");
        ok(Math.round(card.w) === 880 && a.w === 0, "breed: één kolom van 880 px");
        const cover = await box(page, "#slot-cover");
        ok(Math.abs(cover.w - card.w) <= 2, "breed: omslag over de hele breedte");
        ok((await box(page, "#slot-handoff")).w > 0, "breed: QR-code onder de kaart");
        const wide = await page.evaluate(() => [".link__text", ".more__text", ".hours__head"].map((s) => getComputedStyle(document.querySelector(s)).textAlign));
        ok(wide.every((a) => a === "center"), "breed: teksten van openingstijden, offerte, website en Handige links in het midden", JSON.stringify(wide));
        await axeRun(page, "breed");
        await page.evaluate(() => localStorage.clear());
        await context.close();
    }
    {
        const { page, context } = await open(browser, PUBLIC, { w: 390, h: 844, mobile: true });
        const order = await page.evaluate(() => {
            const items = ["#sec-hero", "#slot-cta", "#slot-quick", "#slot-reviews", "#slot-links", "#slot-more", "#slot-hours", "#slot-socials", "#slot-foot"];   // ronde 14
            return items.map((s) => Math.round(document.querySelector(s).getBoundingClientRect().top));
        });
        ok(order.every((v, i) => i === 0 || v > order[i - 1]), "telefoon: contactknoppen, review, links, Handige links, openingstijden, social media onderaan", JSON.stringify(order));
        ok((await box(page, "#card")).w <= 440 && (await box(page, "#slot-handoff")).w === 0, "telefoon: smalle kaart, geen QR-code");
        ok((await box(page, "#slot-toolbar")).h === 0 && (await page.$(".hero__tools")) === null && (await box(page, "#slot-foot")).h > 0, "telefoon: geen knoppen rechtsboven, geen regel eronder");
        ok((await page.getAttribute("html", "data-text")) === "0", "telefoon: standaard gewone letters (A)");
        const card = await box(page, "#card");
        const th = await box(page, '#slot-foot [data-menu="theme"]'), sm = await box(page, "#slot-foot .sizemenu__btn"), sh = await box(page, '#slot-foot [data-action="share"]');
        ok(th.x < sm.x && Math.abs((sm.x + sm.w / 2) - (card.x + card.w / 2)) <= 3 && sh.x > sm.r, "telefoon onderin: licht/donker links, lettergrootte in het midden, delen rechts");
        ok((await page.isHidden("#size-menu")) && (await page.getAttribute(".sizemenu__btn", "aria-expanded")) === "false", "lettergrootte eerst dichtgeklapt");
        await page.tap(".sizemenu__btn"); await page.waitForTimeout(400);
        const items = await page.$$eval("#size-menu .sizemenu__item", (els) => els.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; }));
        ok(items.length === 3 && items.every((it) => it[0] === items[0][0]) && items[1][1] > items[0][1] && items[2][1] > items[1][1], "tik: A, A+ en A++ klappen onder elkaar open", JSON.stringify(items));
        await axeRun(page, "telefoon, lettergrootte open");
        await page.tap('#size-menu [data-level="2"]'); await page.waitForTimeout(400);
        ok((await page.getAttribute("html", "data-text")) === "2" && (await page.isHidden("#size-menu")) && (await page.textContent(".sizemenu__now")) === "A++", "keuze A++: lijstje klapt dicht, knop toont A++");
        const tag = await page.evaluate(() => { const t = document.querySelector(".hero__tagline"); return { align: getComputedStyle(t).textAlign, lines: Math.round(t.getBoundingClientRect().height / parseFloat(getComputedStyle(t).lineHeight)) }; });
        ok(tag.align === "center" && tag.lines >= 2, "A++ op de telefoon: de regel “Opvallen met …” loopt over twee regels en staat gecentreerd", JSON.stringify(tag));
        const rows = await page.$$eval(".social", (els) => new Set(els.map((e) => Math.round(e.getBoundingClientRect().top))).size);
        ok(rows === 1, "A++ op de telefoon: social media blijven op één rij");
        await context.close();
    }
    {
        const { page, context } = await open(browser, PUBLIC, { w: 1024, h: 768, mobile: true });
        ok((await box(page, ".card__col--a")).w > 0 && (await box(page, "#slot-handoff")).w === 0, "tablet liggend: twee kolommen, geen QR-code (je tikt al)");
        await context.close();
    }
    {
        const { page, context } = await open(browser, STUDIO, { w: 390, h: 844, mobile: true, config: { "labels.saveHint": "Tik, open het bestand en bevestig = klaar!" } });
        ok((await page.textContent(".cta__hint")) === "Zet naam, nummer, e-mail en adres in één keer in je contacten.", "oude zin uit een eerder opgeslagen versie wordt de nieuwe");
        await page.evaluate(() => localStorage.clear());
        await context.close();
    }
    // bewerkversie: tandwiel in de regel onder de kaart; na sluiten staat de focus weer op het zichtbare tandwiel
    for (const w of [1440, 1100]) {
        const { page, context } = await open(browser, STUDIO, { w });
        await page.click('#slot-toolbar [data-action="open-editor"]'); await page.mouse.move(5, 5); await page.waitForTimeout(700);   // muis weg: geen hover-popover onder de muis
        ok(await page.evaluate(() => document.body.classList.contains("is-editing")), `${w} px: tandwiel onder de kaart opent de editor`);
        await page.keyboard.press("Escape"); await page.waitForTimeout(1000);
        const f = await page.evaluate(() => ({ editing: document.body.classList.contains("is-editing"), action: document.activeElement.dataset.action, inBar: !!document.activeElement.closest("#slot-toolbar") }));
        ok(!f.editing && f.action === "open-editor" && f.inBar, `${w} px: na sluiten staat de focus op het tandwiel onder de kaart`, JSON.stringify(f));
        await context.close();
    }
    {
        const { page, context } = await open(browser, PUBLIC, { w: 900, h: 900 });
        ok((await box(page, "#card")).w <= 440, "klein venster (900 px): gewone smalle kaart");
        await context.close();
    }

    console.log("\n3. Editor: indeling en achtergrond");
    {
        const { page, context } = await open(browser, STUDIO, {}, "?edit=true");
        await page.evaluate(() => localStorage.clear());
        await page.click('[data-tab="style"]'); await page.waitForTimeout(400);
        await page.click('[data-path="theme.desktopLayout"][data-value="wide"]'); await page.waitForTimeout(300);
        ok((await page.getAttribute("html", "data-desktop")) === "wide" && (await box(page, ".card__col--a")).w === 0, "keuze Breed werkt live");
        await page.click('[data-path="theme.desktopLayout"][data-value="landscape"]'); await page.waitForTimeout(300);
        ok((await page.getAttribute("html", "data-desktop")) === "landscape", "keuze Liggend werkt live");
        // kleur
        await page.click('[data-path="theme.background.mode"][data-value="color"]'); await page.waitForTimeout(300);
        await page.click('[data-color="theme.background.color"] .swatch[data-value="#38BDF8"]'); await page.waitForTimeout(300);
        const color = await page.evaluate(() => ({ bg: document.documentElement.dataset.bg, c: getComputedStyle(document.documentElement).getPropertyValue("--bg-color").trim() }));
        ok(color.bg === "color" && color.c === "56 189 248", "achtergrondkleur kiezen werkt live", JSON.stringify(color));
        // foto
        await page.click('[data-path="theme.background.mode"][data-value="photo"]'); await page.waitForTimeout(300);
        ok((await page.getAttribute("html", "data-bg")) === "ink", "foto gekozen maar nog geen foto: standaardachtergrond blijft");
        await page.setInputFiles('[data-upload="background"]', "/home/user/vnul9/delen.jpg"); await page.waitForTimeout(1400);
        const photo = await page.evaluate(() => ({ bg: document.documentElement.dataset.bg, img: getComputedStyle(document.querySelector(".backdrop__photo")).backgroundImage.slice(0, 30), size: window.VCardApp.getConfig().theme.background.base64.length }));
        ok(photo.bg === "photo" && photo.img.startsWith('url("data:image/jpeg') && photo.size * .75 < 380000, `eigen foto als achtergrond (${Math.round(photo.size * .75 / 1024)} kB)`, JSON.stringify(photo));
        await page.fill('[data-path="theme.background.dim"]', "60");
        await page.locator('[data-path="theme.background.dim"]').dispatchEvent("input");
        await page.locator('[data-path="theme.background.blur"]').fill("8");
        await page.locator('[data-path="theme.background.blur"]').dispatchEvent("input");
        await page.waitForTimeout(200);
        const sliders = await page.evaluate(() => ({ dim: getComputedStyle(document.documentElement).getPropertyValue("--bg-dim").trim(), blur: getComputedStyle(document.documentElement).getPropertyValue("--bg-blur").trim(), out: document.querySelector('output[data-echo="theme.background.dim"]').textContent }));
        ok(sliders.dim === "0.6" && sliders.blur === "8px" && sliders.out === "60", "dimmen en vervagen werken live", JSON.stringify(sliders));
        await page.click("#save-button"); await page.waitForTimeout(300);
        await page.goto(STUDIO, { waitUntil: "networkidle" }); await page.waitForTimeout(1200);
        const after = await page.evaluate(() => ({ bg: document.documentElement.dataset.bg, desk: document.documentElement.dataset.desktop, img: getComputedStyle(document.querySelector(".backdrop__photo")).backgroundImage.length }));
        ok(after.bg === "photo" && after.desk === "landscape" && after.img > 1000, "na opslaan en herladen blijft de foto staan");
        await axeRun(page, "liggend met eigen achtergrondfoto");
        await page.goto(STUDIO + "?edit=true", { waitUntil: "networkidle" }); await page.waitForTimeout(800);
        const [dl] = await Promise.all([page.waitForEvent("download"), page.click('#editor-foot [data-action="config-export"]')]);
        const exported = JSON.parse(fs.readFileSync(await dl.path(), "utf8"));
        ok(exported.theme.desktopLayout === "landscape" && exported.theme.background.mode === "photo" && exported.theme.background.dim === 60 && exported.theme.background.base64.startsWith("data:image/jpeg"), "export bevat indeling en achtergrond");
        await page.click('[data-tab="style"]'); await page.waitForTimeout(300);
        await page.click('[data-target="background"][data-action="remove-image"]'); await page.waitForTimeout(300);
        ok((await page.getAttribute("html", "data-bg")) === "ink", "foto verwijderen: terug naar de standaardachtergrond");
        await page.evaluate(() => localStorage.clear());
        await context.close();
    }
    {
        // ongeldige waarden uit een import worden netjes afgevangen
        const { page, context } = await open(browser, STUDIO, { config: { "theme.desktopLayout": "zigzag", "theme.background": { mode: "photo", url: "javascript:alert(1)", dim: 500, blur: -3 } } });
        const v = await page.evaluate(() => ({ desk: document.documentElement.dataset.desktop, bg: document.documentElement.dataset.bg, dim: getComputedStyle(document.documentElement).getPropertyValue("--bg-dim").trim(), blur: getComputedStyle(document.documentElement).getPropertyValue("--bg-blur").trim() }));
        ok(v.desk === "landscape" && v.bg === "ink" && v.dim === "0.8" && v.blur === "0px", "onzin in de config: veilige standaardwaarden", JSON.stringify(v));
        await page.evaluate(() => localStorage.clear());
        await context.close();
    }

    await browser.close();
    console.log(`\nResultaat: ${pass} geslaagd, ${fail} mislukt`);
    console.log(errors.length ? "Console-/scriptfouten:\n" + [...new Set(errors)].join("\n") : "Geen console- of scriptfouten");
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("CRASH", e); process.exit(2); });
