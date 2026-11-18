// Tests voor de publieke versie (vb): alles van de kaart werkt, er is geen enkele weg naar bewerken.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const T = path.join(__dirname, "..", "tools", "node_modules");
const jsQR = require(path.join(T, "jsqr"));
const { PNG } = require(path.join(T, "pngjs"));
const AXE = fs.readFileSync(path.join(T, "axe-core", "axe.min.js"), "utf8");
const BASE = "http://127.0.0.1:4174/vb/";
let pass = 0, fail = 0;
const ok = (c, label, extra = "") => { if (c) { pass++; console.log("  ✓", label); } else { fail++; console.log("  ✗", label, extra); } };
const errors = [];
/* Lettergrootte kiezen: op telefoon en tablet zit die achter het uitklapmenu, op een computer in de regel onder de kaart */
const setScale = async (page, level) => {
    const menu = await page.$(".sizemenu__btn");
    if (menu && await menu.isVisible()) { await menu.click(); await page.waitForTimeout(150); await page.click(`#size-menu [data-level="${level}"]`); }
    else await page.click(`[data-action="text-scale"][data-level="${level}"]:visible`);
};

const decode = (buf) => { const png = PNG.sync.read(buf); const r = jsQR(new Uint8ClampedArray(png.data), png.width, png.height); return r && r.data; };

async function open(browser, opts = {}, query = "") {
    const context = await browser.newContext({ viewport: { width: opts.w || 1280, height: opts.h || 900 }, deviceScaleFactor: opts.dpr || 1, acceptDownloads: true, isMobile: !!opts.mobile, hasTouch: !!opts.mobile });
    await context.addInitScript(() => { try { localStorage.setItem("vcard:cookies", "test"); localStorage.setItem("vcard-pub:cookies", "test"); } catch {} });   // cookiemelding niet in de weg
    if (opts.clipboard) await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "http://127.0.0.1:4174" });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    page.on("response", (r) => { if (r.status() >= 400) errors.push(`http ${r.status()} ${r.url()}`); });
    if (opts.init) await page.addInitScript(opts.init);
    await page.goto(BASE + query, { waitUntil: "networkidle" });
    await page.waitForSelector("#slot-identity h1");
    await page.waitForTimeout(1500);
    return { context, page };
}

const pickTheme = async (page, mode, scope = "") => { await page.click(`${scope}[data-menu="theme"]:visible`); await page.waitForTimeout(350); await page.click(`${scope}[data-action="set-theme"][data-mode="${mode}"]:visible`); await page.waitForTimeout(900); };
(async () => {
    const browser = await chromium.launch();

    console.log("\n1. Geen weg naar bewerken");
    {
        const { page, context } = await open(browser, {}, "?edit=true");
        ok((await page.$$('[data-action="open-editor"]')).length === 0, "geen tandwiel op de kaart");
        ok((await page.$("#editor")) === null, "geen editor-element in de pagina");
        ok(await page.evaluate(() => !document.body.classList.contains("is-editing")), "?edit=true opent niets");
        const source = await page.content();
        ok(!/\bEditor\b|config-save|config-import/.test(source), "geen editorcode in de pagina");
        ok((await page.textContent("#slot-identity h1")) === "Peter Vondeling", "kaart toont de standaardgegevens");
        await context.close();
    }
    {
        // Een concept uit de bewerkversie (zelfde github.io-domein, dus zelfde opslag) mag de publieke kaart niet beïnvloeden.
        const init = () => {
            localStorage.setItem("vcard:profile:default", JSON.stringify({ schemaVersion: 1, savedAt: "x", config: { profile: { firstName: "Concept", lastName: "Versie" }, theme: { primary: "#22c55e" } } }));
            localStorage.setItem("vcard:theme:default", JSON.stringify({ mode: "light", cardStyle: "minimal", vars: { "--p": "34 197 94" } }));
        };
        const { page, context } = await open(browser, { init });
        ok((await page.textContent("#slot-identity h1")) === "Peter Vondeling", "concept uit de bewerkversie wordt genegeerd");
        const p = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--p").trim());
        ok((await page.getAttribute("html", "data-card-style")) === "glass" && p === "255 196 46", "themacache van de bewerkversie wordt genegeerd", p);
        await context.close();
    }

    console.log("\n2. Kaartfuncties");
    {
        const { page, context } = await open(browser, { dpr: 2, clipboard: true });
        const [dl] = await Promise.all([page.waitForEvent("download"), page.click('[data-action="save-contact"]')]);
        const vcf = fs.readFileSync(await dl.path(), "utf8").replace(/\r\n /g, "");
        ok(dl.suggestedFilename() === "Peter-Vondeling.vcf" && /^FN:Peter Vondeling$/m.test(vcf) && /^PHOTO;ENCODING=b;TYPE=JPEG:\/9j\//m.test(vcf) && /^ADR;TYPE=WORK:;;Westzijdeweg 4a;/m.test(vcf), "contactbestand met naam, foto en adres");
        await page.waitForSelector(".sheet");
        ok(await page.isVisible("text=Nog één stap"), "uitleg na downloaden");
        await page.keyboard.press("Escape"); await page.waitForTimeout(400);
        await page.click('[data-action="share"]:not(.scan):visible'); await page.waitForTimeout(800);
        ok(decode(await page.locator("#qr").screenshot()) === BASE, "QR met logo leest het adres van de publieke kaart");
        await page.click('[data-action="qr-mode"][data-mode="contact"]'); await page.waitForTimeout(600);
        const card = decode(await page.locator("#qr").screenshot());
        ok(!!card && card.includes("FN:Peter Vondeling"), "QR met contactgegevens");
        await page.click('[data-action="copy-link"]'); await page.waitForTimeout(200);
        ok((await page.evaluate(() => navigator.clipboard.readText())) === BASE, "link kopiëren");
        await page.keyboard.press("Escape"); await page.waitForTimeout(400);
        await page.evaluate(() => document.querySelector("#slot-handoff").classList.add("is-ready", "is-open")); await page.waitForTimeout(700);
        ok(decode(await page.locator(".handoff__big").screenshot()) === BASE, "QR-code onder de kaart op desktop");
        await page.evaluate(() => document.querySelector("#slot-handoff").classList.remove("is-open")); await page.waitForTimeout(500);
        await pickTheme(page, "light");
        await setScale(page, 1);
        await page.reload({ waitUntil: "networkidle" }); await page.waitForTimeout(800);
        ok((await page.getAttribute("html", "data-theme")) === "light" && (await page.getAttribute("html", "data-text")) === "1", "thema en lettergrootte van de bezoeker blijven bewaard");
        await page.click(".qa--whatsapp"); await page.waitForTimeout(300);
        ok((await page.getAttribute(".qa-pop__go", "href")).startsWith("https://wa.me/31685421725?text=Hallo%20Peter"), "WhatsApp met vooraf ingevuld bericht");
        await page.keyboard.press("Escape");
        const og = await page.getAttribute('meta[property="og:image"]', "content");
        ok(og === "https://bbssolutions-hosting-freemiumapps.github.io/vb/delen.jpg", "deelafbeelding wijst naar de vb-site", og);
        const assets = await page.evaluate(() => Promise.all(["logo.png", "delen.jpg"].map((f) => fetch(f).then((r) => r.status))));
        ok(assets.every((s) => s === 200), "logo.png en delen.jpg staan naast de pagina", JSON.stringify(assets));
        await context.close();
    }
    {
        const { page, context } = await open(browser);
        await page.clock.setFixedTime(new Date("2026-11-21T12:00:00Z"));
        await page.reload({ waitUntil: "networkidle" }); await page.waitForTimeout(800);
        ok((await page.textContent(".hours__detail")) === "Opent maandag om 09:00", "openingstijden (zaterdag)");
        await context.close();
    }

    console.log("\n3. Layout en toegankelijkheid");
    const over = [];
    for (const w of [320, 360, 390, 768, 1440]) {
        const { page, context } = await open(browser, { w, h: 800, mobile: w < 700 });
        for (const scale of [0, 2]) {
            if (scale) { await setScale(page, 2); await page.waitForTimeout(300); }
            const o = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
            if (o > 0) over.push(`${w}px A${scale}: ${o}px`);
        }
        await context.close();
    }
    ok(over.length === 0, "geen horizontale scroll van 320 tot 1440 px (A en A++)", over.join(", "));
    {
        const { page, context } = await open(browser, { w: 1440 });
        const run = async (label) => {
            await page.addScriptTag({ content: AXE });
            const res = await page.evaluate(() => axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } }));
            ok(res.violations.length === 0, `axe: ${label}`, res.violations.map((v) => v.id).join(", "));
        };
        await run("kaart, donker");
        await pickTheme(page, "light"); await run("kaart, licht");
        await page.click('[data-action="share"]:not(.scan):visible'); await page.waitForTimeout(800); await run("deelvenster");
        await context.close();
    }

    await browser.close();
    console.log(`\nResultaat: ${pass} geslaagd, ${fail} mislukt`);
    console.log(errors.length ? "Console-/netwerkfouten:\n" + [...new Set(errors)].join("\n") : "Geen console- of netwerkfouten");
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("CRASH", e); process.exit(2); });
