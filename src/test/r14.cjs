// Tests voor ronde 14: volgorde van de contactknoppen instelbaar, nieuwe volgorde per indeling
// (review, Handige links, openingstijden, KvK, Ons werk), KvK-gegevens in het midden.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const T = path.join(__dirname, "..", "tools", "node_modules");
const AXE = fs.readFileSync(path.join(T, "axe-core", "axe.min.js"), "utf8");
const STUDIO = "http://127.0.0.1:4173/vnul9/";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
let pass = 0, fail = 0;
const ok = (c, label, extra = "") => { if (c) { pass++; console.log("  ✓", label); } else { fail++; console.log("  ✗", label, extra); } };
const errors = [];
const photos = () => ["#f0409a", "#38bdf8", "#ffc42e", "#4ade80"].map((color) => { const c = document.createElement("canvas"); c.width = c.height = 200; const x = c.getContext("2d"); x.fillStyle = color; x.fillRect(0, 0, 200, 200); return { url: "", base64: c.toDataURL("image/jpeg", .8), caption: "" }; });
const FULL = { business: { show: true, kvk: "12345678", vat: "NL001234567B01", iban: "NL91 ABNA 0417 1643 00" }, gallery: "@photos" };

async function open(browser, opts = {}) {
    const context = await browser.newContext({ viewport: { width: opts.w || 1440, height: opts.h || 900 }, isMobile: !!opts.mobile, hasTouch: !!opts.mobile, userAgent: opts.mobile ? IPHONE : undefined, deviceScaleFactor: 1 });
    await context.addInitScript(() => { try { localStorage.setItem("vcard:cookies", "t"); } catch {} });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await page.goto(STUDIO, { waitUntil: "networkidle" });
    await page.evaluate(({ patch, code }) => {
        const cfg = window.VCardApp.getConfig();
        for (const [p, v] of Object.entries(patch)) { const k = p.split("."), last = k.pop(); k.reduce((o, x) => o[x], cfg)[last] = v === "@photos" ? (0, eval)(`(${code})`)() : v; }
        localStorage.setItem("vcard:profile:default", JSON.stringify({ schemaVersion: 1, savedAt: "x", config: cfg }));
    }, { patch: { ...FULL, ...(opts.config || {}) }, code: photos.toString() });
    await page.goto(STUDIO + (opts.query || ""), { waitUntil: "networkidle" });
    await page.waitForSelector("#slot-identity h1");
    await page.waitForTimeout(opts.wait ?? 2200);
    if (!opts.mobile) { await page.mouse.move(5, 5); await page.waitForTimeout(600); }
    return { context, page };
}
const done = async (page, context) => { try { await page.evaluate(() => localStorage.clear()); } catch {} await context.close(); };
const axeRun = async (page, label, selector = null) => {
    await page.addScriptTag({ content: AXE });
    const res = await page.evaluate((s) => axe.run(s ? document.querySelector(s) : document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } }), selector);
    ok(res.violations.length === 0, `axe: ${label}`, res.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`).join("; "));
};
const tops = (page, sels) => page.evaluate((s) => s.map((x) => { const n = document.querySelector(x); return n && n.getClientRects().length ? Math.round(n.getBoundingClientRect().top) : null; }), sels);
const quickOrder = (page) => page.$$eval("#slot-quick .qa", (els) => els.map((e) => e.className.match(/qa--(\w+)/)[1]).join());

(async () => {
    const browser = await chromium.launch();

    console.log("\n1. Volgorde van de contactknoppen");
    {
        const { page, context } = await open(browser, { config: { "contact.order": ["route", "mail", "whatsapp", "call"] } });
        ok((await quickOrder(page)) === "route,mail,whatsapp,call", "de kaart volgt de ingestelde volgorde", await quickOrder(page));
        await done(page, context);
    }
    {
        const { page, context } = await open(browser, { mobile: true, w: 390, h: 844, config: { "contact.order": ["whatsapp", "call", "route", "mail"] } });
        ok((await quickOrder(page)) === "whatsapp,call,route,mail", "telefoon: dezelfde volgorde");
        await done(page, context);
    }
    {
        const { page, context } = await open(browser, { query: "?edit=true" });
        await page.click('[data-tab="contact"]'); await page.waitForTimeout(400);
        const labels = await page.$$eval('[data-list="contact.order"] .order__text strong', (els) => els.map((e) => e.textContent).join());
        ok(labels === "Bellen,WhatsApp,Mail,Route", "editor: lijst met de vier knoppen, in de huidige volgorde", labels);
        ok((await page.$$('[data-list="contact.order"] [data-grip]')).length === 4 && (await page.$$('[data-list="contact.order"] [data-action="toggle-flag"]')).length === 4, "elke knop heeft een greep en een oogje");
        // pijltjestoetsen: Route twee plaatsen omhoog
        await page.focus('[data-list="contact.order"] > .item:nth-child(4) [data-grip]');
        await page.keyboard.press("ArrowUp"); await page.waitForTimeout(250); await page.keyboard.press("ArrowUp"); await page.waitForTimeout(350);
        const cfg = await page.evaluate(() => window.VCardApp.getConfig().contact.order.join());
        ok(cfg === "call,route,whatsapp,mail" && (await quickOrder(page)) === "call,route,whatsapp,mail", "pijltje omhoog: Route schuift op, ook op de kaart", cfg);
        ok((await page.evaluate(() => document.activeElement.closest(".item").textContent.includes("Route"))), "de focus blijft op de greep van Route");
        // slepen: Mail naar boven
        const grip = await page.locator('[data-list="contact.order"] > .item:nth-child(4) [data-grip]').boundingBox(), first = await page.locator('[data-list="contact.order"] > .item:nth-child(1)').boundingBox();
        await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2); await page.mouse.down();
        for (let i = 1; i <= 12; i++) { await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2 - (grip.y - first.y + 10) * i / 12); await page.waitForTimeout(25); }
        await page.mouse.up(); await page.waitForTimeout(500);
        const dragged = await page.evaluate(() => window.VCardApp.getConfig().contact.order.join());
        ok(dragged.startsWith("mail"), "slepen aan de greep: Mail bovenaan", dragged);
        // oogje
        await page.click('[data-action="toggle-flag"][data-path="contact.buttons.whatsapp"]'); await page.waitForTimeout(400);
        ok(!(await quickOrder(page)).includes("whatsapp") && (await page.$('[data-list="contact.order"] .item.is-off')), "oogje: WhatsApp tijdelijk weg, de regel staat uit");
        await page.click('[data-action="toggle-flag"][data-path="contact.buttons.whatsapp"]'); await page.waitForTimeout(400);
        await axeRun(page, "editor, contact met volgorde", "#editor");
        await done(page, context);
    }
    {
        const { page, context } = await open(browser, { query: "?edit=true", config: { "contact.phone": "" } });
        await page.click('[data-tab="contact"]'); await page.waitForTimeout(400);
        const note = await page.textContent('[data-list="contact.order"] > .item:nth-child(1)');
        ok(/Nog niet ingevuld/.test(note) && !(await quickOrder(page)).includes("call"), "zonder telefoonnummer: ‘Nog niet ingevuld’, en geen belknop op de kaart");
        await done(page, context);
    }
    {
        const { page, context } = await open(browser, { config: { "contact.order": ["mail", "mail", "x", "route"] } });
        ok((await quickOrder(page)) === "mail,route,call,whatsapp", "rommel in de config: dubbele en onbekende weg, ontbrekende achteraan", await quickOrder(page));
        await done(page, context);
    }

    console.log("\n2. Volgorde per indeling");
    {
        const { page, context } = await open(browser, { mobile: true, w: 390, h: 844 });
        const order = ["#slot-cta", "#slot-quick", "#slot-reviews", "#slot-links", "#slot-more", "#slot-hours", "#slot-business", "#slot-gallery", "#slot-socials", "#slot-foot"];
        const t = await tops(page, order);
        ok(t.every((v, i) => v !== null && (i === 0 || v > t[i - 1])), "telefoon: opslaan, contactknoppen, review, links, Handige links, tijden, KvK, Ons werk, social media, voet", JSON.stringify(t));
        await axeRun(page, "telefoon, nieuwe volgorde");
        await done(page, context);
    }
    {
        const { page, context } = await open(browser, { config: { "theme.desktopLayout": "wide" } });
        const order = ["#slot-cta", "#slot-quick", "#slot-links", "#slot-more", "#slot-hours", "#slot-business", "#slot-gallery", "#slot-socials", "#slot-reviews"];
        const t = await tops(page, order);
        ok(t.every((v, i) => v !== null && (i === 0 || v > t[i - 1])), "breed: … tijden, KvK, Ons werk, social media en dan de review", JSON.stringify(t));
        await done(page, context);
    }
    {
        const { page, context } = await open(browser, {});
        const r = await page.evaluate(() => {
            const b = document.querySelector(".card__col--b"), a = document.querySelector(".card__col--a");
            const inB = (s) => b.contains(document.querySelector(s)), inA = (s) => a.contains(document.querySelector(s));
            const top = (s) => Math.round(document.querySelector(s).getBoundingClientRect().top);
            return { gallery: inB("#slot-gallery"), socials: inA("#slot-socials") && inA("#slot-reviews"), orderB: ["#slot-links", "#slot-more", "#slot-hours", "#slot-business", "#slot-gallery", ".quick-wrap"].map(top), orderA: ["#sec-hero", "#slot-cta", "#slot-reviews", "#slot-socials"].map(top) };
        });
        ok(r.gallery && r.socials, "liggend: Ons werk in de rechterkolom, review en social media links");
        ok(r.orderB.every((v, i) => i === 0 || v > r.orderB[i - 1]), "liggend rechts: links, Handige links, tijden, KvK, Ons werk, contactknoppen", JSON.stringify(r.orderB));
        ok(r.orderA.every((v, i) => i === 0 || v > r.orderA[i - 1]), "liggend links: logo en naam, opslaan, review, social media", JSON.stringify(r.orderA));
        const m = await page.evaluate(() => { const mid = (s) => { const x = document.querySelector(s).getBoundingClientRect(); return x.top + x.height / 2; }; return { name: mid("#slot-identity h1"), first: mid("#slot-links > :first-child"), socials: mid("#slot-socials"), quick: mid("#slot-quick") }; });
        ok(Math.abs(m.name - m.first) <= 2, "bovenste link nog steeds op de hoogte van de naam");
        ok(Math.abs(m.socials - m.quick) <= 2, "social media en contactknoppen onderaan op één lijn", JSON.stringify(m));
        await axeRun(page, "liggend, nieuwe volgorde");
        await done(page, context);
    }

    console.log("\n3. KvK-gegevens in het midden");
    for (const [label, opts] of [["computer", {}], ["telefoon", { mobile: true, w: 390, h: 844 }]]) {
        const { page, context } = await open(browser, opts);
        const rows = await page.evaluate(() => [...document.querySelectorAll("#slot-business .row--fact")].map((r) => {
            const box = r.getBoundingClientRect(), t = r.querySelector(".row__text"), range = document.createRange();
            const lines = [...t.childNodes].map((n) => { range.selectNodeContents(n); const b = range.getBoundingClientRect(); return (b.left + b.right) / 2; });
            const copy = r.querySelector(".row__copy").getBoundingClientRect();
            return { off: Math.max(...lines.map((m) => Math.abs(m - (box.left + box.width / 2)))), copyRight: Math.round(box.right - copy.right), inside: copy.left > box.left + box.width / 2 && copy.top >= box.top - 1 && copy.bottom <= box.bottom + 1 };
        }));
        ok(rows.length === 3 && rows.every((r) => r.off <= 2), `${label}: KvK, btw en IBAN in het midden`, JSON.stringify(rows));
        ok(rows.every((r) => r.inside && r.copyRight <= 10), `${label}: kopieerknop rechts in de regel`);
        await done(page, context);
    }

    console.log(`\nfouten op de pagina: ${errors.length ? errors.join(" | ") : "geen"}`);
    ok(errors.length === 0, "geen fouten in de console");
    console.log(`\n${pass} geslaagd, ${fail} mislukt`);
    await browser.close();
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("CRASH", e); process.exit(2); });
