// Tests voor ronde 9: popover boven de contactknoppen, gecentreerde teksten, even grote iconen,
// galerij, offerteformulier, QR-downloads, feestdagen, op beginscherm, reviewknop en de editor daarvoor.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), { execFileSync } = require("child_process");
const T = path.join(__dirname, "..", "tools", "node_modules");
const jsQR = require(path.join(T, "jsqr"));
const { PNG } = require(path.join(T, "pngjs"));
const AXE = fs.readFileSync(path.join(T, "axe-core", "axe.min.js"), "utf8");
const PUBLIC = "http://127.0.0.1:4174/vb/", STUDIO = "http://127.0.0.1:4173/vnul9/";
const TMP = process.env.OUT || path.join(__dirname, "..", "out", "features");
fs.mkdirSync(TMP, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, label, extra = "") => { if (c) { pass++; console.log("  ✓", label); } else { fail++; console.log("  ✗", label, extra); } };
const errors = [];
const decode = (buf) => { const png = PNG.sync.read(buf); const r = jsQR(new Uint8ClampedArray(png.data), png.width, png.height); return r && r.data; };
const box = (page, sel) => page.evaluate((s) => { const n = document.querySelector(s); if (!n) return null; const r = n.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom }; }, sel);
const demoPhotos = () => ["#f0409a", "#38bdf8", "#ffc42e", "#4ade80", "#a78bfa", "#fb923c"].map((color, i) => {
    const c = document.createElement("canvas"); c.width = c.height = 400;
    const x = c.getContext("2d"); x.fillStyle = color; x.fillRect(0, 0, 400, 400);
    return { url: "", base64: c.toDataURL("image/jpeg", .8), caption: i === 0 ? "Shirts voor de voetbalclub" : "" };
});

async function open(browser, base, opts = {}, query = "") {
    const context = await browser.newContext({ viewport: { width: opts.w || 1440, height: opts.h || 900 }, isMobile: !!opts.mobile, hasTouch: !!opts.mobile, deviceScaleFactor: opts.dpr || 1, acceptDownloads: true, userAgent: opts.ua });
    await context.addInitScript(() => { try { localStorage.setItem("vcard:cookies", "test"); localStorage.setItem("vcard-pub:cookies", "test"); } catch {} });   // cookiemelding niet in de weg
    if (opts.scale != null) await context.addInitScript((s) => { localStorage.setItem("vcard-pub:prefs", JSON.stringify({ textScale: s })); localStorage.setItem("vcard:prefs", JSON.stringify({ textScale: s })); }, opts.scale);
    if (opts.spyOpen) await context.addInitScript(() => { window.__opened = []; window.open = (url) => { window.__opened.push(String(url)); return null; }; });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    if (opts.time) await page.clock.setFixedTime(new Date(opts.time));
    if (opts.config) {
        await page.goto(base, { waitUntil: "networkidle" });
        await page.evaluate(({ patch, code }) => {
            const cfg = window.VCardApp.getConfig();
            for (const [p, v] of Object.entries(patch)) { const k = p.split("."), last = k.pop(); k.reduce((o, x) => o[x], cfg)[last] = v === "@photos" ? (0, eval)(`(${code})`)() : v; }
            localStorage.setItem("vcard:profile:default", JSON.stringify({ schemaVersion: 1, savedAt: "x", config: cfg }));
        }, { patch: opts.config, code: demoPhotos.toString() });
    }
    await page.goto(base + query, { waitUntil: "networkidle" });
    await page.waitForSelector("#slot-identity h1");
    await page.waitForTimeout(1500);
    return { context, page };
}
const axeRun = async (page, label, selector = null) => {
    await page.addScriptTag({ content: AXE });
    const res = await page.evaluate((s) => axe.run(s ? document.querySelector(s) : document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } }), selector);
    ok(res.violations.length === 0, `axe: ${label}`, res.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`).join("; "));
};

(async () => {
    const browser = await chromium.launch();

    console.log("\n1. Popover, centreren en even grote iconen");
    {
        const { page, context } = await open(browser, PUBLIC);
        await page.click(".link--pop"); await page.waitForTimeout(500);
        const pop = await box(page, "#link-pop"), quick = await box(page, "#slot-more");   // ronde 14: onder de links staat nu Handige links
        const top = await page.evaluate(({ x, y }) => { const n = document.elementFromPoint(x, y); return n ? !!n.closest("#link-pop") : false; }, { x: pop.x + 40, y: Math.max(quick.y + 5, pop.b - 20) });
        ok(pop.b > quick.y && top, "de website-popover ligt over Handige links (en wat eronder staat) heen, niet eronder", JSON.stringify({ popB: Math.round(pop.b), moreY: Math.round(quick.y) }));
        await page.keyboard.press("Escape"); await page.waitForTimeout(200);
        const align = await page.evaluate(() => ["#slot-links .link__text", "#slot-more .more__text", ".hours__head"].map((s) => getComputedStyle(document.querySelector(s)).textAlign));
        ok(align.every((a) => a === "center"), "liggend: offerte, website, Handige links en openingstijden gecentreerd", JSON.stringify(align));
        // offsetWidth: zonder kantelen of hover-vergroting
        const size = async () => { await page.mouse.move(5, 5); await page.waitForTimeout(400); return page.evaluate(() => ({ s: [...document.querySelectorAll(".social")].map((n) => n.offsetWidth), q: [...document.querySelectorAll(".qa__ico")].map((n) => n.offsetWidth) })); };
        let z = await size();
        ok(new Set([...z.s, ...z.q]).size === 1 && z.s[0] >= 60, `liggend A+: social media en contactknoppen even groot (${z.s[0]} / ${z.q[0]} px)`, JSON.stringify(z));
        await page.click('#slot-toolbar [data-level="2"]'); await page.waitForTimeout(500);
        z = await size();
        const dir = await page.evaluate(() => getComputedStyle(document.querySelector(".qa")).flexDirection);
        ok(new Set([...z.s, ...z.q]).size === 1 && dir === "column", `liggend A++: even groot (${z.s[0]} px), label onder het icoon`, JSON.stringify({ z, dir }));
        await context.close();
    }
    for (const [w, scale] of [[390, 0], [390, 2], [320, 0]]) {
        const { page, context } = await open(browser, PUBLIC, { w, h: 844, mobile: true, scale });
        const z = await page.evaluate(() => ({ s: [...document.querySelectorAll(".social")].map((n) => n.offsetWidth), q: [...document.querySelectorAll(".qa__ico")].map((n) => n.offsetWidth), dir: getComputedStyle(document.querySelector(".qa")).flexDirection, rows: new Set([...document.querySelectorAll(".social")].map((n) => Math.round(n.getBoundingClientRect().top))).size, over: document.documentElement.scrollWidth - innerWidth, align: getComputedStyle(document.querySelector(".link__text")).textAlign }));
        ok(new Set([...z.s, ...z.q]).size === 1 && z.dir === "column" && z.rows === 1 && z.over <= 0 && z.align === "left", `telefoon ${w} px, ${["A", "A+", "A++"][scale]}: iconen even groot (${z.s[0]} px), label eronder, één rij, linktekst direct na het icoon (ronde 13)`, JSON.stringify(z));
        await context.close();
    }

    console.log("\n2. Reviewknop");
    {
        const { page, context } = await open(browser, PUBLIC);
        const href = await page.getAttribute(".review", "href");
        ok(href.startsWith("https://www.google.com/maps/search/?api=1&query=") && decodeURIComponent(href).includes("Funbedrukkingen, Westzijdeweg 4a, Hazerswoude-Dorp") && (await page.getAttribute(".review", "target")) === "_blank", "standaard: de bedrijfsvermelding op Google Maps (naam en adres)", href);
        ok((await page.textContent(".review__label")).includes("Laat een review achter") && (await page.$$(".review__stars .ico")).length === 5, "vijf sterren en de tekst");
        const a = await box(page, ".card__col--a"), r = await box(page, "#slot-reviews"), soc = await box(page, "#slot-socials"), cta = await box(page, "#slot-cta");
        const name = await box(page, "#slot-identity h1"), head = await box(page, "#slot-links > :first-child");
        ok(r.x >= a.x && r.x + r.w <= a.x + a.w && r.y >= cta.b && r.y - cta.b <= 14 && r.b <= soc.y, "liggend (ronde 16): links, direct onder opslaan (boven de social media)", JSON.stringify({ r, soc: soc.y, cta: cta.b }));
        ok(Math.abs((name.y + name.h / 2) - (head.y + head.h / 2)) <= 2, "bovenste link staat op de hoogte van de naam");
        await context.close();
    }
    {
        const { page, context } = await open(browser, STUDIO, { config: { "reviews.url": "https://g.page/r/ABC123/review", "reviews.label": "Beoordeel ons" } });
        ok((await page.getAttribute(".review", "href")) === "https://g.page/r/ABC123/review" && (await page.textContent(".review__label")).includes("Beoordeel ons op Google"), "eigen reviewlink en tekst");
        await page.evaluate(() => localStorage.clear()); await context.close();
    }
    {
        const { page, context } = await open(browser, STUDIO, { config: { "reviews.show": false } });
        ok(await page.isHidden("#slot-reviews"), "uit = geen knop");
        await page.evaluate(() => localStorage.clear()); await context.close();
    }

    console.log("\n2b. Vensters nooit breder dan het scherm (ook met een lang adres)");
    for (const [w, mobile] of [[320, true], [390, true], [768, true], [1440, false]]) {
        const long = "https://bbssolutions-hosting-freemiumapps.github.io/pasmit-test-visitekaart-met-een-heel-lang-adres/";
        const { page, context } = await open(browser, STUDIO, { w, h: 900, mobile, config: { "options.shareUrl": long } });
        const check = () => page.evaluate(() => { const s = document.querySelector(".sheet"), b = document.querySelector(".sheet__body"); return { sheet: s.scrollWidth - s.clientWidth, body: b.scrollWidth - b.clientWidth, page: document.documentElement.scrollWidth - innerWidth, right: Math.round(s.getBoundingClientRect().right - innerWidth) }; });
        await page.click('[data-action="share"]:not(.scan):visible'); await page.waitForTimeout(700);
        const a = await check();
        await page.keyboard.press("Escape"); await page.waitForTimeout(500);
        await page.click(".link--quote"); await page.waitForTimeout(600);
        const q = await check();
        ok([a, q].every((x) => x.sheet <= 0 && x.body <= 0 && x.page <= 0 && x.right <= 0), `${w} px: deelvenster en offerteformulier scrollen niet opzij`, JSON.stringify({ a, q }));
        await page.evaluate(() => localStorage.clear()); await context.close();
    }

    console.log("\n3. Ons werk (galerij)");
    {
        const { page, context } = await open(browser, PUBLIC);
        ok(await page.isHidden("#slot-gallery"), "zonder foto's: niets op de kaart");
        await context.close();
    }
    {
        const { page, context } = await open(browser, STUDIO, { config: { gallery: "@photos" } });
        ok((await page.textContent(".work__title")) === "Ons werk" && (await page.textContent(".work__count")) === "6 foto's" && (await page.$$(".work__item")).length === 4 && (await page.textContent(".work__more")) === "+2", "rij van vier foto's, op de laatste +2");
        ok((await page.getAttribute('.work__item[data-index="0"] img', "alt")) === "Shirts voor de voetbalclub", "bijschrift is de alt-tekst");
        await page.click('.work__item[data-index="3"]'); await page.waitForTimeout(600);
        ok(await page.evaluate(() => document.querySelector("#gallery").open) && (await page.textContent(".gallery__count")) === "4 / 6", "klik op +2 opent foto 4 van 6");
        await page.keyboard.press("ArrowRight"); await page.keyboard.press("ArrowRight"); await page.keyboard.press("ArrowRight"); await page.waitForTimeout(200);
        ok((await page.textContent(".gallery__count")) === "1 / 6" && (await page.textContent(".gallery__text")) === "Shirts voor de voetbalclub", "pijltjestoetsen bladeren rond, bijschrift eronder");
        await page.click(".gallery__nav--prev"); await page.waitForTimeout(200);
        ok((await page.textContent(".gallery__count")) === "6 / 6", "pijlknop vorige");
        await axeRun(page, "galerij open");
        await page.keyboard.press("Escape"); await page.waitForTimeout(300);
        ok(await page.evaluate(() => !document.querySelector("#gallery").open && document.activeElement.classList.contains("work__item")), "Escape sluit, focus terug op de foto");
        await page.click('.work__item[data-index="0"]'); await page.waitForTimeout(400); await page.mouse.click(200, 60); await page.waitForTimeout(300);
        ok(await page.evaluate(() => !document.querySelector("#gallery").open), "klik naast de foto sluit");
        await page.evaluate(() => localStorage.clear()); await context.close();
    }
    {
        const { page, context } = await open(browser, STUDIO, { w: 390, h: 844, mobile: true, scale: 0, config: { gallery: "@photos" } });
        const order = await page.evaluate(() => ["#slot-quick", "#slot-reviews", "#slot-links", "#slot-more", "#slot-hours", "#slot-gallery", "#slot-socials", "#slot-foot"].map((s) => Math.round(document.querySelector(s).getBoundingClientRect().top)));
        ok(order.every((v, i) => i === 0 || v > order[i - 1]), "telefoon (ronde 14): contactknoppen, review, links, Handige links, tijden, Ons werk, social media, voet", JSON.stringify(order));
        await page.tap('.work__item[data-index="1"]'); await page.waitForTimeout(500);
        const img = await box(page, ".gallery__img");
        await page.touchscreen.tap(img.x + img.w / 2, img.y + img.h / 2);   // tikken op de foto sluit niet
        await page.evaluate(({ x, y, w }) => {   // vegen naar links: volgende foto
            const dialog = document.querySelector("#gallery");
            const ev = (type, cx) => dialog.dispatchEvent(new PointerEvent(type, { pointerType: "touch", clientX: cx, clientY: y, bubbles: true }));
            ev("pointerdown", x + w * .8); ev("pointerup", x + w * .2);
        }, img);
        await page.waitForTimeout(300);
        ok(await page.evaluate(() => document.querySelector("#gallery").open) && (await page.textContent(".gallery__count")) === "3 / 6", "telefoon: vegen bladert, tikken op de foto sluit niet");
        await page.evaluate(() => localStorage.clear()); await context.close();
    }

    {
        // QR-code onder de kaart: met de muis erover meteen groot
        const { page, context } = await open(browser, PUBLIC);
        await page.evaluate(() => { const n = document.querySelector("#slot-handoff"); n.classList.add("is-ready"); });
        await page.waitForTimeout(600);
        const big = () => page.evaluate(() => getComputedStyle(document.querySelector(".handoff__pop")).visibility === "visible");
        await page.hover(".handoff__mini"); await page.waitForTimeout(600);
        ok(await big(), "muis over de kleine QR-code: de grote verschijnt meteen");
        await page.mouse.move(100, 100, { steps: 5 }); await page.waitForTimeout(800);
        ok(!(await big()), "muis weg: weer klein");
        await page.hover(".handoff__mini"); await page.waitForTimeout(400); await page.click(".handoff__mini"); await page.mouse.move(100, 100, { steps: 5 }); await page.waitForTimeout(800);
        ok(await big(), "klikken zet hem vast, ook als de muis weggaat");
        await page.keyboard.press("Escape"); await page.waitForTimeout(900);   // na de sluitanimatie
        ok(!(await big()), "Escape maakt hem weer klein", JSON.stringify(await page.evaluate(() => [document.activeElement.className, document.querySelector("#slot-handoff").className, !!document.querySelector("dialog[open]"), !!document.querySelector(".qa-pop:not([hidden])"), !!document.querySelector("#sheet-layer:not([hidden])")])));
        await context.close();
    }

    console.log("\n4. Offerteformulier");
    {
        const { page, context } = await open(browser, PUBLIC, { w: 390, h: 844, mobile: true, spyOpen: true });
        ok((await page.$("a.link >> text=Offerte aanvragen")) === null && (await page.$(".link--quote")) !== null && (await page.evaluate(() => getComputedStyle(document.querySelector(".link--quote")).opacity)) === "1", "Offerte aanvragen is een knop (niet doorzichtig), geen link");
        await page.tap(".link--quote"); await page.waitForTimeout(600);
        ok(await page.isVisible("#quote-form") && (await page.$$(".choice")).length === 7, "opent een formulier met zeven keuzes");
        await axeRun(page, "offerteformulier");
        await page.tap('#quote-form [data-via="whatsapp"]'); await page.waitForTimeout(200);
        ok((await page.textContent("#quote-error")) === "Kies wat je wilt laten maken." && (await page.evaluate(() => window.__opened.length)) === 0, "leeg versturen: eerst kiezen wat je wilt laten maken");
        await page.tap(".choice >> text=Mokken en bekers"); await page.tap('#quote-form [data-via="whatsapp"]'); await page.waitForTimeout(200);
        ok((await page.textContent("#quote-error")) === "Vul in hoeveel stuks je nodig hebt.", "daarna: hoeveel stuks");
        await page.fill('[name="amount"]', "50"); await page.fill('[name="date"]', "2026-12-11"); await page.fill('[name="notes"]', "Met ons logo"); await page.fill('[name="name"]', "Jan de Vries");
        await page.tap('#quote-form [data-via="whatsapp"]'); await page.waitForTimeout(300);
        const url = await page.evaluate(() => window.__opened[0] || "");
        const text = decodeURIComponent((url.split("?text=")[1] || ""));
        ok(url.startsWith("https://wa.me/31685421725?text=") && text.startsWith("Hallo Peter,\n\nIk wil graag een offerte voor:\n• Mokken en bekers: 50 stuks\n• Nodig op: vrijdag 11 december 2026\n• Toelichting: Met ons logo\n\nGroet,\nJan de Vries"), "WhatsApp met een kant-en-klaar bericht", JSON.stringify(text));
        await page.keyboard.press("Escape"); await page.waitForTimeout(500);
        await page.tap(".link--quote"); await page.waitForTimeout(500);
        ok((await page.inputValue('[name="amount"]')) === "50" && (await page.isChecked('input[value="Mokken en bekers"]')), "opnieuw openen: ingevulde antwoorden staan er nog");
        ok((await page.getAttribute(".quote__alt a", "href")) === "https://funbedrukkingen.nl/offerte-formulier/", "uitwijk naar het formulier op de website");
        await context.close();
    }

    console.log("\n5. QR-code downloaden");
    {
        const { page, context } = await open(browser, PUBLIC);
        await page.click('#slot-toolbar [data-action="share"]'); await page.waitForTimeout(700);
        const files = {};
        for (const format of ["png", "svg", "pdf"]) {
            const [dl] = await Promise.all([page.waitForEvent("download"), page.click(`[data-action="download-qr"][data-format="${format}"]`)]);
            files[format] = path.join(TMP, dl.suggestedFilename()); await dl.saveAs(files[format]); await page.waitForTimeout(300);
        }
        ok(Object.values(files).map((f) => path.basename(f)).join() === "qr-peter-vondeling-link.png,qr-peter-vondeling-link.svg,qr-peter-vondeling-link-a4.pdf", "drie bestanden: PNG, SVG en A4 (PDF)", JSON.stringify(Object.values(files).map((f) => path.basename(f))));
        const png = PNG.sync.read(fs.readFileSync(files.png));
        ok(png.width === 2048 && png.height === 2048, "PNG van 2048 × 2048 px");
        const svg = fs.readFileSync(files.svg, "utf8");
        ok(svg.startsWith('<?xml version="1.0" encoding="UTF-8"?>') && /<svg width="1000" height="1000" xmlns="http:\/\/www.w3.org\/2000\/svg"/.test(svg) && svg.includes("<image href=\"data:image/jpeg"), "SVG als vector, met het logo erin");
        const pdf = fs.readFileSync(files.pdf);
        ok(pdf.slice(0, 8).toString() === "%PDF-1.4" && pdf.slice(-6).toString().includes("%%EOF") && /\/MediaBox \[0 0 595\.28 841\.89\]/.test(pdf.toString("latin1")), "PDF van één A4-pagina");
        try {
            execFileSync("pdftoppm", ["-r", "120", "-png", "-singlefile", files.pdf, path.join(TMP, "a4")]);
            const page1 = fs.readFileSync(path.join(TMP, "a4.png"));
            ok(decode(page1) === PUBLIC, "QR-code op het A4 leest het adres van de kaart");
        } catch (error) { ok(false, "PDF omzetten met pdftoppm", error.message); }
        // contactmodus
        await page.click('[data-action="qr-mode"][data-mode="contact"]'); await page.waitForTimeout(400);
        const [dl] = await Promise.all([page.waitForEvent("download"), page.click('[data-action="download-qr"][data-format="pdf"]')]);
        ok(dl.suggestedFilename() === "qr-peter-vondeling-contact-a4.pdf", "ook voor de contact-QR");
        await axeRun(page, "deelvenster met downloads");
        await context.close();
    }

    console.log("\n6. Feestdagen en afwijkende dagen");
    const head = (page) => page.evaluate(() => document.querySelector(".hours__head").textContent.replace(/\s+/g, " ").trim());
    {
        const { page, context } = await open(browser, PUBLIC, { time: "2026-12-25T10:00:00+01:00" });
        ok((await head(page)) === "Openingstijden: Nu gesloten Eerste Kerstdag · opent maandag om 09:00", "Eerste Kerstdag (vrijdag): gesloten, opent maandag", await head(page));
        await context.close();
    }
    {
        const { page, context } = await open(browser, PUBLIC, { time: "2027-03-29T11:00:00+02:00" });
        ok((await head(page)).endsWith("Tweede Paasdag · opent morgen om 09:00"), "Tweede Paasdag 2027 (Pasen berekend): dicht, opent morgen", await head(page));
        await context.close();
    }
    {
        const { page, context } = await open(browser, PUBLIC, { time: "2026-12-18T10:00:00+01:00" });
        await page.click(".hours__head"); await page.waitForTimeout(600);
        const rows = await page.$$eval(".hours__row--special", (els) => els.map((e) => `${e.querySelector("dt").textContent} ${e.querySelector("dd").textContent}`));
        ok((await page.textContent(".hours__sub")) === "Afwijkende dagen" && rows.join("|") === "Eerste Kerstdag vr 25 dec: gesloten|Nieuwjaarsdag vr 1 jan: gesloten", "uitgeklapt: de komende feestdagen (zaterdag 26 dec valt weg, dan ben je toch dicht)", rows.join("|"));
        await context.close();
    }
    {
        const exceptions = [{ from: "2026-12-24", to: "", closed: false, open: "09:00", close: "14:00", note: "Kerstavond" }, { from: "2027-01-02", to: "2027-01-10", closed: true, note: "Wintersport" }];
        const { page, context } = await open(browser, STUDIO, { time: "2026-12-24T10:00:00+01:00", config: { "hours.exceptions": exceptions } });
        ok((await head(page)).endsWith("Nu open Sluit om 14:00 · Kerstavond"), "eigen uitzondering: andere tijden", await head(page));
        await page.clock.setFixedTime(new Date("2027-01-05T10:00:00+01:00")); await page.reload({ waitUntil: "networkidle" }); await page.waitForTimeout(800);
        ok((await head(page)).endsWith("Wintersport · opent maandag om 09:00"), "vakantie (2–10 jan): gesloten, opent maandag na de vakantie", await head(page));
        await page.clock.setFixedTime(new Date("2027-01-02T10:00:00+01:00")); await page.reload({ waitUntil: "networkidle" }); await page.waitForTimeout(800);
        ok((await head(page)).endsWith("Wintersport · opent ma 11 jan om 09:00"), "langer dan een week dicht: met datum", await head(page));
        await page.evaluate(() => localStorage.clear()); await context.close();
    }
    {
        const { page, context } = await open(browser, STUDIO, { time: "2026-12-25T10:00:00+01:00", config: { "hours.holidays": false } });
        ok((await head(page)).endsWith("Nu open Sluit om 17:00"), "feestdagen uit: gewoon de tijden van de week", await head(page));
        await page.evaluate(() => localStorage.clear()); await context.close();
    }

    console.log("\n7. Op beginscherm");
    {
        const { page, context } = await open(browser, PUBLIC);
        const m = await page.evaluate(async () => { const href = document.querySelector('link[rel="manifest"]').href; const json = await (await fetch(href)).json(); const icons = await Promise.all(json.icons.map(async (i) => (await fetch(new URL(i.src, href))).status)); return { json, icons, apple: (await fetch(document.querySelector('link[rel="apple-touch-icon"]').href)).status }; });
        ok(m.json.name === "Peter Vondeling – Funbedrukkingen" && m.json.short_name === "Funbedrukkingen" && m.json.display === "standalone" && m.json.start_url === "./", "manifest met naam, korte naam en standalone", JSON.stringify(m.json).slice(0, 120));
        ok(m.icons.every((s) => s === 200) && m.json.icons.some((i) => i.purpose === "maskable") && m.apple === 200, "iconen 192, 512, maskable en apple-touch-icon bestaan");
        await page.click('#slot-toolbar [data-action="share"]'); await page.waitForTimeout(500);
        ok((await page.$('[data-action="install"]')) === null, "zonder installatiemogelijkheid geen knop");
        await page.keyboard.press("Escape"); await page.waitForTimeout(400);
        await page.evaluate(() => { const e = new Event("beforeinstallprompt", { cancelable: true }); e.prompt = () => { window.__prompted = true; return Promise.resolve(); }; e.userChoice = Promise.resolve({ outcome: "accepted" }); window.dispatchEvent(e); });
        await page.click('#slot-toolbar [data-action="share"]'); await page.waitForTimeout(500);
        await page.click('[data-action="install"]'); await page.waitForTimeout(400);
        ok(await page.evaluate(() => window.__prompted === true), "Chrome/Edge: de knop opent het installatievenster");
        await context.close();
    }
    {
        const ios = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
        const { page, context } = await open(browser, PUBLIC, { w: 390, h: 844, mobile: true, ua: ios });
        await page.tap('#slot-foot [data-action="share"]'); await page.waitForTimeout(500);
        await page.tap('[data-action="install"]'); await page.waitForTimeout(600);
        ok(await page.isVisible(".sheet >> text=Zet op beginscherm") && (await page.$$(".steps li")).length === 3, "iPhone: uitleg in drie stappen");
        await context.close();
    }
    {
        const { page, context } = await open(browser, STUDIO);
        const json = await page.evaluate(async () => (await fetch("manifest.webmanifest")).json());
        ok(json.short_name === "Kaart bewerken", "bewerkversie: eigen naam op het beginscherm");
        await context.close();
    }

    console.log("\n8. Editor");
    {
        const { page, context } = await open(browser, STUDIO, { w: 1440, h: 1000 }, "?edit=true");
        await page.evaluate(() => localStorage.clear());
        // Werk
        await page.click('[data-tab="gallery"]'); await page.waitForTimeout(300);
        await page.setInputFiles('[data-upload="gallery"]', ["/home/user/vnul9/delen.jpg", "/home/user/vnul9/logo.png"]); await page.waitForTimeout(1800);
        ok((await page.$$('[data-list="gallery"] > .item')).length === 2 && (await page.textContent(".work__count")) === "2 foto's", "twee foto's tegelijk uploaden, meteen op de kaart");
        await page.fill('[data-path="gallery.0.caption"]', "Ons visitekaartje"); await page.waitForTimeout(200);
        ok((await page.getAttribute('.work__item[data-index="0"] img', "alt")) === "Ons visitekaartje", "bijschrift live");
        await page.click('[data-action="list-add"][data-list="gallery"]'); await page.waitForTimeout(200);
        await page.fill('[data-path="gallery.2.url"]', "logo.png"); await page.waitForTimeout(400);
        ok((await page.$$(".work__item")).length === 3 && (await page.$('[data-list="gallery"] > .item:nth-child(3) .photo-thumb img')) !== null, "foto via een adres, met voorbeeldje");
        await page.click('[data-action="item-remove"][data-list="gallery"][data-index="1"]'); await page.waitForTimeout(200);
        ok((await page.textContent(".work__count")) === "2 foto's", "foto verwijderen");
        // Tijden
        await page.click('[data-tab="hours"]'); await page.waitForTimeout(300);
        ok(await page.isChecked('[data-path="hours.holidays"]'), "feestdagen staan standaard aan");
        await page.click('[data-action="exception-add"]'); await page.waitForTimeout(200);
        await page.fill('[data-path="hours.exceptions.0.note"]', "Zomervakantie");
        await page.fill('[data-path="hours.exceptions.0.to"]', "2027-08-01");
        await page.locator('[data-path="hours.exceptions.0.to"]').dispatchEvent("input");
        const ex = await page.evaluate(() => window.VCardApp.getConfig().hours.exceptions[0]);
        ok(ex.note === "Zomervakantie" && ex.to === "2027-08-01" && ex.closed === true, "periode toevoegen en invullen", JSON.stringify(ex));
        const dates = await page.$$eval(".exrow__dates .input", (els) => els.map((e) => e.getBoundingClientRect()));
        ok(dates.length === 2 && dates[0].right <= dates[1].left, "datumvelden staan naast elkaar zonder te overlappen");
        // Links: offerte
        await page.click('[data-tab="links"]'); await page.waitForTimeout(300);
        ok((await page.inputValue('[data-path="quote.products"]')).split("\n").length === 7, "keuzes van het offerteformulier, één per regel");
        await page.fill('[data-path="quote.products"]', "Shirts\nMokken"); await page.waitForTimeout(200);
        ok(JSON.stringify(await page.evaluate(() => window.VCardApp.getConfig().quote.products)) === '["Shirts","Mokken"]', "keuzes aanpassen");
        // Socials: reviews
        await page.click('[data-tab="socials"]'); await page.waitForTimeout(300);
        await page.fill('[data-path="reviews.url"]', "https://g.page/r/XYZ/review"); await page.waitForTimeout(200);
        ok((await page.getAttribute(".review", "href")) === "https://g.page/r/XYZ/review", "reviewlink live aanpasbaar");
        await axeRun(page, "editor (Socials)");
        await page.click("#save-button"); await page.waitForTimeout(300);
        const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("vcard:profile:default")).config);
        ok(saved.gallery.length === 2 && saved.hours.exceptions.length === 1 && saved.quote.products.length === 2 && saved.reviews.url === "https://g.page/r/XYZ/review", "opslaan bewaart galerij, uitzonderingen, offertekeuzes en reviewlink");
        await page.evaluate(() => localStorage.clear());
        await context.close();
    }

    await browser.close();
    console.log(`\nResultaat: ${pass} geslaagd, ${fail} mislukt`);
    console.log(errors.length ? "Console-/scriptfouten:\n" + [...new Set(errors)].join("\n") : "Geen console- of scriptfouten");
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("CRASH", e); process.exit(2); });
