// Tests voor ronde 12: aankondiging, omslag-uitsnede, QR met rond logo + stickervel, ontwerp bij de offerte,
// en statistiek zonder cookies.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), { execFileSync } = require("child_process");
const T = path.join(__dirname, "..", "tools", "node_modules");
const jsQR = require(path.join(T, "jsqr"));
const { PNG } = require(path.join(T, "pngjs"));
const AXE = fs.readFileSync(path.join(T, "axe-core", "axe.min.js"), "utf8");
const PUBLIC = "http://127.0.0.1:4174/vb/", STUDIO = "http://127.0.0.1:4173/vnul9/";
const OUT = path.join(__dirname, "..", "out", "r12");
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, label, extra = "") => { if (c) { pass++; console.log("  ✓", label); } else { fail++; console.log("  ✗", label, extra); } };
const errors = [];
const box = (page, sel) => page.evaluate((s) => { const n = document.querySelector(s); if (!n) return null; const r = n.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom }; }, sel);
const decodePng = (png) => { const r = jsQR(new Uint8ClampedArray(png.data), png.width, png.height); return r && r.data; };
const decode = (buf) => decodePng(PNG.sync.read(buf));
const crop = (png, x, y, w, h) => { const out = new PNG({ width: w, height: h }); PNG.bitblt(png, out, x, y, w, h, 0, 0); return out; };
const coverImage = () => { const c = document.createElement("canvas"); c.width = 1600; c.height = 900; const x = c.getContext("2d"); const g = x.createLinearGradient(0, 0, 0, 900); g.addColorStop(0, "#38bdf8"); g.addColorStop(1, "#f0409a"); x.fillStyle = g; x.fillRect(0, 0, 1600, 900); return c.toDataURL("image/jpeg", .85); };
const LOGO = fs.readFileSync("/home/user/vb/logo.png");
const ANN = (over = {}) => ({ id: "a1", text: "Kerstactie: 10% korting op relatiegeschenken met je logo", from: "2026-11-01", to: "2026-12-20", link: "", linkUrl: "", active: true, ...over });

async function open(browser, base, opts = {}) {
    const context = await browser.newContext({ viewport: { width: opts.w || 1440, height: opts.h || 900 }, isMobile: !!opts.mobile, hasTouch: !!opts.mobile, deviceScaleFactor: 1, acceptDownloads: true });
    if (!opts.cookies) await context.addInitScript(() => { try { localStorage.setItem("vcard:cookies", "test"); localStorage.setItem("vcard-pub:cookies", "test"); } catch {} });
    if (opts.init) await context.addInitScript(opts.init);
    if (opts.route) await opts.route(context);
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error" && !/ERR_|Failed to load resource/.test(m.text())) errors.push(m.text()); });
    if (opts.time) await page.clock.setFixedTime(new Date(opts.time));
    if (opts.clock) await page.clock.install({ time: new Date(opts.clock) });
    if (opts.config) {
        await page.goto(base, { waitUntil: opts.clock ? "load" : "networkidle" });
        await page.evaluate(({ patch, coverCode }) => {
            const cfg = window.VCardApp.getConfig();
            for (const [p, v] of Object.entries(patch)) { const k = p.split("."), last = k.pop(); k.reduce((o, x) => o[x], cfg)[last] = v === "@cover" ? (0, eval)(`(${coverCode})`)() : v; }
            localStorage.setItem("vcard:profile:default", JSON.stringify({ schemaVersion: 1, savedAt: "x", config: cfg }));
        }, { patch: opts.config, coverCode: coverImage.toString() });
    }
    await page.goto(base + (opts.query || ""), { waitUntil: opts.clock ? "load" : "networkidle" });
    await page.waitForSelector("#slot-identity h1");
    if (!opts.clock) await page.waitForTimeout(opts.wait ?? 2000);
    return { context, page };
}
const done = async (page, context) => { try { await page.evaluate(() => localStorage.clear()); } catch {} await context.close(); };
const axeRun = async (page, label, selector = null) => {
    await page.addScriptTag({ content: AXE });
    const res = await page.evaluate((s) => axe.run(s ? document.querySelector(s) : document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } }), selector);
    ok(res.violations.length === 0, `axe: ${label}`, res.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`).join("; "));
};
const download = async (page, selector, file) => {
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click(selector)]);
    const target = path.join(OUT, file);
    await dl.saveAs(target);
    return { target, name: dl.suggestedFilename() };
};

(async () => {
    const browser = await chromium.launch();

    console.log("\n1. Aankondiging bovenaan");
    {
        const { page, context } = await open(browser, PUBLIC);
        ok((await page.isHidden("#slot-notice")) && !(await page.evaluate(() => document.querySelector("#tilt").classList.contains("has-notice"))), "standaard (vb): geen aankondiging");
        await context.close();
    }
    {
        const { page, context } = await open(browser, STUDIO, { time: "2026-12-10T10:00:00+01:00", config: { announcements: [ANN({ link: "quote" })] }, wait: 2600 });
        const pill = await box(page, ".announce__pill"), card = await box(page, "#card"), avatar = await box(page, "#slot-avatar .avatar");
        ok(pill && (await page.textContent(".announce__text")) === ANN().text, "binnen de datums: het label staat er, met de tekst");
        ok(Math.abs(pill.y + pill.h / 2 - card.y) <= 2 && Math.abs(pill.x + pill.w / 2 - (card.x + card.w / 2)) <= 2, "hangt precies op het midden van de bovenrand van de kaart", JSON.stringify({ pill, cardY: card.y }));
        ok(pill.b < avatar.y && pill.y >= 0, "niet over het logo heen en binnen beeld");
        ok((await page.evaluate(() => document.querySelector(".announce__pill").tagName)) === "BUTTON", "link ‘offerte’: het label is een knop");
        await axeRun(page, "kaart met aankondiging");
        await page.click(".announce__pill"); await page.waitForTimeout(700);
        ok(await page.isVisible("#quote-form"), "klik opent het offerteformulier");
        await page.keyboard.press("Escape"); await page.waitForTimeout(400);
        await done(page, context);
    }
    for (const [label, time, list, expect] of [
        ["vóór de begindatum: nog niets", "2026-10-20T10:00:00+01:00", [ANN()], null],
        ["na de einddatum: weg", "2026-12-21T09:00:00+01:00", [ANN()], null],
        ["op de laatste dag: nog zichtbaar", "2026-12-20T23:30:00+01:00", [ANN()], ANN().text],
        ["oogje uit: weg", "2026-12-10T10:00:00+01:00", [ANN({ active: false })], null],
        ["meer klaar: de eerste die geldt", "2026-12-10T10:00:00+01:00", [ANN({ id: "x", text: "Oud nieuws", to: "2026-11-30" }), ANN({ id: "y", text: "Vakantie: 24 t/m 26 december gesloten", from: "", to: "" })], "Vakantie: 24 t/m 26 december gesloten"],
    ]) {
        const { page, context } = await open(browser, STUDIO, { time, config: { announcements: list }, wait: 1200 });
        const text = await page.evaluate(() => { const n = document.querySelector("#slot-notice"); return n.hidden ? null : n.textContent.trim(); });
        ok(text === expect, label, String(text));
        await done(page, context);
    }
    {
        const { page, context } = await open(browser, STUDIO, { time: "2026-12-10T10:00:00+01:00", config: { announcements: [ANN({ link: "website" }), ANN({ id: "z" })] } });
        ok((await page.getAttribute(".announce__pill", "href")) === "https://funbedrukkingen.nl/" || /funbedrukkingen\.nl/.test(await page.getAttribute(".announce__pill", "href")), "link ‘website’: naar de website");
        ok((await page.getAttribute(".announce__pill", "target")) === "_blank", "opent in een nieuw tabblad");
        await done(page, context);
    }
    {
        const { page, context } = await open(browser, STUDIO, { w: 390, h: 844, mobile: true, time: "2026-12-10T10:00:00+01:00", config: { announcements: [ANN({ link: "quote" })] }, wait: 2600 });
        const pill = await box(page, ".announce__pill"), card = await box(page, "#card");
        const clipped = await page.evaluate(() => { const t = document.querySelector(".announce__text"); return t.scrollHeight > t.clientHeight + 1; });
        ok(pill.x >= 0 && pill.r <= 390 && pill.y >= 0, "telefoon: het label past in beeld", JSON.stringify(pill));
        ok(!clipped, "telefoon: de hele tekst is te lezen (niet afgekapt)");
        ok(Math.abs(pill.y + pill.h / 2 - card.y) <= 2, "telefoon: hangt over de bovenrand, de kaart schuift iets omlaag");
        await page.screenshot({ path: path.join(OUT, "aankondiging-telefoon.png") });
        await axeRun(page, "telefoon met aankondiging");
        await done(page, context);
    }
    {
        const { page, context } = await open(browser, STUDIO, { query: "?edit=true", time: "2026-12-10T10:00:00+01:00" });
        await page.click('[data-tab="notice"]'); await page.waitForTimeout(400);
        ok(await page.isVisible('[data-action="list-add"][data-list="announcements"]'), "editor: tabblad Aankondiging");
        await page.click('[data-action="list-add"][data-list="announcements"]'); await page.waitForTimeout(400);
        ok((await page.inputValue('[data-path="announcements.0.from"]')) === "2026-12-10" && (await page.evaluate(() => document.activeElement.dataset.path)) === "announcements.0.text", "toevoegen: begint vandaag, de cursor staat in de tekst");
        await page.keyboard.type("Zomeractie: 2 halen, 1 betalen"); await page.waitForTimeout(500);
        ok((await page.textContent(".announce__text")) === "Zomeractie: 2 halen, 1 betalen" && /Nu op de kaart/.test(await page.textContent("[data-chip]")), "typen: staat meteen op de kaart, status ‘Nu op de kaart’");
        await page.fill('[data-path="announcements.0.from"]', "2026-12-24"); await page.waitForTimeout(400);
        ok(await page.isHidden("#slot-notice") && /Gepland vanaf/.test(await page.textContent("[data-chip]")), "begindatum later: van de kaart, status ‘Gepland vanaf …’");
        await page.fill('[data-path="announcements.0.from"]', "2026-12-01"); await page.fill('[data-path="announcements.0.to"]', "2026-12-05"); await page.waitForTimeout(400);
        ok(await page.isHidden("#slot-notice") && /Afgelopen/.test(await page.textContent("[data-chip]")), "einddatum voorbij: weg, status ‘Afgelopen’");
        await page.fill('[data-path="announcements.0.to"]', ""); await page.waitForTimeout(400);
        await page.click('[data-action="item-active"][data-list="announcements"]'); await page.waitForTimeout(400);
        ok(await page.isHidden("#slot-notice") && /Verborgen/.test(await page.textContent("[data-chip]")), "oogje: tijdelijk weg");
        await page.click('[data-action="item-active"][data-list="announcements"]'); await page.waitForTimeout(400);
        await page.selectOption('[data-path="announcements.0.link"]', "custom"); await page.waitForTimeout(400);
        ok(await page.isVisible('[data-path="announcements.0.linkUrl"]'), "‘Naar een eigen link’ toont een veld voor het adres");
        await page.fill('[data-path="announcements.0.linkUrl"]', "https://example.com/actie"); await page.waitForTimeout(400);
        ok((await page.getAttribute(".announce__pill", "href")) === "https://example.com/actie", "de kaart gebruikt die link");
        await axeRun(page, "editor, tabblad Aankondiging", "#editor");
        const cfg = await page.evaluate(() => window.VCardApp.getConfig().announcements);
        ok(cfg.length === 1 && cfg[0].text === "Zomeractie: 2 halen, 1 betalen" && cfg[0].link === "custom", "staat in de config (export)");
        await done(page, context);
    }

    console.log("\n2. Omslagfoto: uitsnede");
    {
        const { page, context } = await open(browser, STUDIO, { config: { "profile.cover.base64": "@cover", "profile.cover.focusY": 10 } });
        ok((await page.evaluate(() => document.querySelector("#slot-cover img").style.objectPosition)) === "50% 10%", "de kaart toont het deel dat is ingesteld (50% / 10%)");
        await done(page, context);
    }
    {
        const { page, context } = await open(browser, STUDIO, { query: "?edit=true", config: { "profile.cover.base64": "@cover" } });
        ok(await page.isVisible(".focuspick"), "editor: uitsnede-kiezer bij een omslagfoto");
        await page.evaluate(() => document.querySelector(".focuspick").scrollIntoView({ block: "center" })); await page.waitForTimeout(300);
        const b = await page.locator(".focuspick img").boundingBox();
        await page.mouse.click(b.x + b.width * .25, b.y + b.height * .9); await page.waitForTimeout(500);
        const s = await page.evaluate(() => ({ cfg: (({ focusX, focusY }) => ({ focusX, focusY }))(window.VCardApp.getConfig().profile.cover), pos: document.querySelector("#slot-cover img").style.objectPosition, x: document.querySelector('input[data-path="profile.cover.focusX"]').value, y: document.querySelector('input[data-path="profile.cover.focusY"]').value, dot: document.querySelector(".focuspick__dot").style.top }));
        ok(Math.abs(s.cfg.focusX - 25) <= 2 && Math.abs(s.cfg.focusY - 90) <= 2 && s.pos === `${s.cfg.focusX}% ${s.cfg.focusY}%`, "klik op de foto: middelpunt gezet, de kaart past zich aan", JSON.stringify(s));
        ok(Number(s.x) === s.cfg.focusX && Number(s.y) === s.cfg.focusY && s.dot === `${s.cfg.focusY}%`, "schuifjes en stip lopen mee");
        await page.$eval('input[data-path="profile.cover.focusY"]', (el) => { el.value = 30; el.dispatchEvent(new Event("input", { bubbles: true })); }); await page.waitForTimeout(300);
        ok((await page.evaluate(() => document.querySelector(".focuspick__dot").style.top)) === "30%" && /30%$/.test(await page.evaluate(() => document.querySelector("#slot-cover img").style.objectPosition)), "schuifje: stip en kaart volgen");
        await page.setInputFiles('input[data-upload="cover"]', { name: "nieuw.png", mimeType: "image/png", buffer: LOGO }); await page.waitForTimeout(1200);
        const c2 = await page.evaluate(() => window.VCardApp.getConfig().profile.cover);
        ok(c2.focusX === 50 && c2.focusY === 50, "nieuwe omslag: uitsnede weer in het midden");
        await axeRun(page, "editor, profiel met uitsnede", "#editor");
        await done(page, context);
    }
    {
        const { page, context } = await open(browser, STUDIO, { query: "?edit=true" });
        ok((await page.$(".focuspick")) === null, "zonder omslagfoto: geen uitsnede-kiezer");
        await context.close();
    }

    console.log("\n3. QR-code met rond logo, stickervel");
    {
        const { page, context } = await open(browser, PUBLIC);
        await page.click('#slot-toolbar [data-action="share"]'); await page.waitForTimeout(900);
        const svg = await page.innerHTML("#qr");
        ok(/<circle[^>]+fill="#fff"/.test(svg) && /<clipPath[^>]*><circle/.test(svg) && svg.includes("<image"), "deelvenster: rond logo in het midden (zoals de profielfoto)");
        ok((await decode(await page.locator("#qr svg").screenshot())) === PUBLIC, "en hij scant");
        ok(await page.isVisible("#qr-logo") && (await page.isChecked("#qr-logo input")), "keuze ‘Logo in het midden’, staat aan");
        await axeRun(page, "deelvenster met logokeuze", "#sheet-layer");
        const png = await download(page, '[data-format="png"]', "qr-logo.png");
        const view = await browser.newPage({ viewport: { width: 700, height: 700 } });
        await view.setContent(`<body style="margin:0;background:#fff"><img id="i" src="data:image/png;base64,${fs.readFileSync(png.target).toString("base64")}" style="width:560px;height:560px;display:block"></body>`);
        ok(decode(await view.locator("#i").screenshot()) === PUBLIC, "PNG met logo scant");
        await view.close();
        const svgFile = await download(page, '[data-format="svg"]', "qr-logo.svg");
        const svgText = fs.readFileSync(svgFile.target, "utf8");
        ok(svgText.includes("<image href=\"data:image/jpeg") && /<circle/.test(svgText), "SVG met rond logo");
        const a4 = await download(page, '[data-format="pdf"]', "a4.pdf");
        execFileSync("pdftoppm", ["-r", "100", "-png", "-singlefile", a4.target, path.join(OUT, "a4")]);
        ok(decodePng(PNG.sync.read(fs.readFileSync(path.join(OUT, "a4.png")))) === PUBLIC && fs.readFileSync(a4.target).includes("/Subtype /Form"), "A4: code als vector (Form XObject) en scant");
        const st = await download(page, '[data-format="stickers"]', "stickers.pdf");
        const bytes = fs.readFileSync(st.target), text = bytes.toString("latin1");
        ok(st.name.endsWith("-stickervel.pdf") && (text.match(/\/Code Do/g) || []).length === 12 && text.includes("/MediaBox [0 0 595.28 841.89]"), "stickervel: A4 met 12 keer dezelfde code", st.name);
        execFileSync("pdftoppm", ["-r", "150", "-png", "-singlefile", st.target, path.join(OUT, "stickers")]);
        const sheet = PNG.sync.read(fs.readFileSync(path.join(OUT, "stickers.png")));
        const mm = 150 / 25.4, cell = Math.round(60 * mm), left = Math.round(((595.28 - (3 * 170.08 + 2 * 14.17)) / 2) / 72 * 150), top = Math.round(30 * mm);
        const firsts = [[0, 0], [2, 3]].map(([c, r]) => decodePng(crop(sheet, left + c * Math.round(65 * mm), top + r * Math.round(65 * mm), cell, cell)));
        ok(firsts.every((v) => v === PUBLIC), "stickervel: eerste en laatste sticker scannen", JSON.stringify(firsts));
        await page.click("#qr-logo"); await page.waitForTimeout(400);
        const plain = await page.innerHTML("#qr");
        ok(!plain.includes("<image") && (await decode(await page.locator("#qr svg").screenshot())) === PUBLIC, "logo uit: gewone code, scant ook");
        const a4b = await download(page, '[data-format="pdf"]', "a4-zonder.pdf");
        ok(!fs.readFileSync(a4b.target).toString("latin1").includes("/Logo"), "logo uit: ook de PDF zonder logo");
        await page.click("#qr-logo"); await page.waitForTimeout(300);
        await page.click('[data-action="qr-mode"][data-mode="contact"]'); await page.waitForTimeout(400);
        ok(await page.isHidden("#qr-logo"), "contact-QR: geen logokeuze (te vol)");
        await page.keyboard.press("Escape"); await page.waitForTimeout(500);
        await page.evaluate(() => document.querySelector("#slot-handoff").classList.add("is-ready", "is-open")); await page.waitForTimeout(700);
        ok((await page.innerHTML(".handoff__big")).includes("<image") && decode(await page.locator(".handoff__big").screenshot()) === PUBLIC, "QR onder de kaart: met logo, scant op 148 px");
        await context.close();
    }
    {
        const { page, context } = await open(browser, STUDIO, { config: { "profile.photo.shape": "rounded" } });
        await page.click('#slot-toolbar [data-action="share"]'); await page.waitForTimeout(900);
        const svg = await page.innerHTML("#qr");
        ok(/<clipPath[^>]*><rect/.test(svg) && decode(await page.locator("#qr svg").screenshot()) === STUDIO, "afgeronde profielfoto: afgerond vierkant logo, scant");
        await done(page, context);
    }

    console.log("\n4. Ontwerp meesturen bij de offerte");
    const spyOpen = () => { window.__opened = []; window.open = (url) => { window.__opened.push(String(url)); return null; }; };
    {
        const { page, context } = await open(browser, PUBLIC, { w: 390, h: 844, mobile: true, init: spyOpen });
        await page.tap(".link--quote"); await page.waitForTimeout(700);
        const input = page.getByLabel("Logo of ontwerp (optioneel)");
        ok((await input.count()) === 1 && (await input.getAttribute("type")) === "file", "veld ‘Logo of ontwerp’ (met label, ook voor schermlezers)");
        await input.setInputFiles({ name: "ontwerp.png", mimeType: "image/png", buffer: LOGO }); await page.waitForTimeout(400);
        const chosen = await page.evaluate(() => { const b = document.querySelector("#quote-file"); return { hidden: b.hidden, text: b.textContent.replace(/\s+/g, " ").trim(), thumb: !!b.querySelector("img.filepick__thumb"), cta: document.querySelector(".filepick__cta").textContent }; });
        ok(!chosen.hidden && /ontwerp\.png/.test(chosen.text) && /kB/.test(chosen.text) && chosen.thumb && chosen.cta === "Ander bestand kiezen", "gekozen: voorbeeldje, naam en grootte", JSON.stringify(chosen));
        await axeRun(page, "offerteformulier met bestand", "#sheet-layer");
        await page.tap('[data-action="quote-file-clear"]'); await page.waitForTimeout(300);
        ok((await page.isHidden("#quote-file")) && (await page.textContent(".filepick__cta")) === "Kies een bestand" && (await input.inputValue()) === "", "kruisje: bestand weer weg");
        await input.setInputFiles({ name: "ontwerp.png", mimeType: "image/png", buffer: LOGO }); await page.waitForTimeout(300);
        await page.tap(".choice >> nth=0"); await page.fill('[name="amount"]', "50");
        await page.tap('[data-via="whatsapp"]'); await page.waitForTimeout(800);
        const url = await page.evaluate(() => window.__opened[0] || "");
        ok(decodeURIComponent(url).includes("• Bestand: ontwerp.png (stuur ik hierna mee)"), "de aanvraag noemt het bestand", decodeURIComponent(url).slice(0, 120));
        ok((await page.isVisible("#quote-step")) && (await page.isHidden("#quote-form")) && /paperclip/.test(await page.textContent("#quote-step")), "stap 2: uitleg om het bestand mee te sturen (paperclip)");
        ok((await page.evaluate(() => document.activeElement.classList.contains("quote-step__title"))), "focus op de kop van stap 2");
        await axeRun(page, "offerte stap 2", "#sheet-layer");
        await page.tap('[data-action="quote-back"]'); await page.waitForTimeout(300);
        ok((await page.isVisible("#quote-form")) && (await page.inputValue('[name="amount"]')) === "50" && !(await page.isHidden("#quote-file")), "terug: formulier met alles nog ingevuld");
        await context.close();
    }
    {
        const share = () => { navigator.canShare = () => true; navigator.share = async (d) => { window.__shared = { n: d.files ? d.files.length : 0, name: d.files && d.files[0] ? d.files[0].name : "", text: d.text }; }; };
        const { page, context } = await open(browser, PUBLIC, { w: 390, h: 844, mobile: true, init: () => { window.open = () => null; navigator.canShare = () => true; navigator.share = async (d) => { window.__shared = { n: d.files ? d.files.length : 0, name: d.files && d.files[0] ? d.files[0].name : "", text: d.text }; }; } });
        await page.tap(".link--quote"); await page.waitForTimeout(700);
        await page.getByLabel("Logo of ontwerp (optioneel)").setInputFiles({ name: "ontwerp.png", mimeType: "image/png", buffer: LOGO }); await page.waitForTimeout(300);
        await page.tap(".choice >> nth=0"); await page.fill('[name="amount"]', "20");
        await page.tap('[data-via="whatsapp"]'); await page.waitForTimeout(800);
        ok(await page.isVisible('[data-action="quote-share-file"]') && /WhatsApp/.test(await page.textContent("#quote-step")), "telefoon met deelmenu: knop ‘Ontwerp versturen’");
        await page.tap('[data-action="quote-share-file"]'); await page.waitForTimeout(400);
        const shared = await page.evaluate(() => window.__shared);
        ok(shared && shared.n === 1 && shared.name === "ontwerp.png", "het bestand gaat via het deelmenu mee", JSON.stringify(shared));
        await context.close();
    }
    {
        const { page, context } = await open(browser, PUBLIC, { init: spyOpen });
        await page.click(".link--quote"); await page.waitForTimeout(700);
        await page.getByLabel("Logo of ontwerp (optioneel)").setInputFiles({ name: "groot-ontwerp.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(17 * 1024 * 1024, 37) }); await page.waitForTimeout(400);
        ok(/17,0 MB/.test(await page.textContent("#quote-file")), "grootte in MB", await page.textContent("#quote-file"));
        await page.click(".choice >> nth=1"); await page.fill('[name="amount"]', "10");
        await page.click('[data-via="mail"]'); await page.waitForTimeout(900);
        const step = await page.textContent("#quote-step");
        ok(/bijlage/.test(step) && /mail die nu openstaat/.test(step), "via mail: uitleg om het als bijlage toe te voegen");
        ok(await page.isVisible('#quote-step a[href="https://wetransfer.com/"]'), "groter dan 16 MB: tip om WeTransfer te gebruiken");
        await context.close();
    }
    {
        const { page, context } = await open(browser, PUBLIC, { init: spyOpen });
        await page.click(".link--quote"); await page.waitForTimeout(700);
        await page.click(".choice >> nth=0"); await page.fill('[name="amount"]', "5");
        await page.click('[data-via="whatsapp"]'); await page.waitForTimeout(700);
        ok((await page.$("#quote-step")) === null && !decodeURIComponent(await page.evaluate(() => window.__opened[0])).includes("Bestand"), "zonder bestand: geen stap 2, zoals voorheen");
        await context.close();
    }

    console.log("\n5. Statistiek zonder cookies");
    const external = async (context) => {
        await context.route("https://gc.zgo.at/count.js", (r) => r.fulfill({ contentType: "text/javascript", body: "window.goatcounter = { count: function (v) { (window.__gc = window.__gc || []).push(v.path); } };" }));
        await context.route("https://cloud.umami.is/script.js", (r) => r.fulfill({ contentType: "text/javascript", body: "window.umami = { track: function (n) { (window.__um = window.__um || []).push(n); } };" }));
        await context.route(/^https:\/\/(wa\.me|www\.instagram\.com|instagram\.com|www\.google\.com|maps\.apple\.com)\//, (r) => r.fulfill({ contentType: "text/html", body: "<p>ok</p>" }));
    };
    {
        const { page, context } = await open(browser, PUBLIC, { route: external });
        ok((await page.$('script[src*="goatcounter"], script[src*="gc.zgo.at"], script[src*="umami"]')) === null, "standaard: uit, er wordt niets geladen");
        await context.close();
    }
    {
        const { page, context } = await open(browser, STUDIO, { route: external, config: { "stats.provider": "goatcounter", "stats.site": "funbedrukkingen" } });
        const src = await page.evaluate(() => { const s = document.querySelector('script[src="https://gc.zgo.at/count.js"]'); return s ? s.dataset.goatcounter : null; });
        ok(src === "https://funbedrukkingen.goatcounter.com/count", "GoatCounter: script met de juiste code", String(src));
        await page.click('[data-action="save-contact"]'); await page.waitForTimeout(600);
        await page.keyboard.press("Escape"); await page.waitForTimeout(300);
        await page.click(".qa--whatsapp"); await page.waitForTimeout(400);
        const [pop] = await Promise.all([context.waitForEvent("page"), page.click("#qa-pop .qa-pop__go")]); await pop.close();
        await page.click(".qa--call"); await page.waitForTimeout(400);
        await page.click("#qa-pop .qa-pop__go").catch(() => {}); await page.waitForTimeout(300);
        const [pop2] = await Promise.all([context.waitForEvent("page"), page.click(".social--instagram")]); await pop2.close();
        await page.click(".link--quote"); await page.waitForTimeout(600); await page.keyboard.press("Escape"); await page.waitForTimeout(400);
        await page.click('#slot-toolbar [data-action="share"]'); await page.waitForTimeout(700);
        await Promise.all([page.waitForEvent("download"), page.click('[data-format="png"]')]); await page.waitForTimeout(300);
        await page.keyboard.press("Escape"); await page.waitForTimeout(400);
        const gc = await page.evaluate(() => window.__gc || []);
        const want = ["Opslaan in contacten", "WhatsApp", "Bellen", "Social: Instagram", "Offerte geopend", "Delen", "QR gedownload (png)"];
        ok(want.every((w) => gc.includes(w)), "kliks geteld met leesbare namen", JSON.stringify(gc));
        await page.click('[data-action="open-editor"]:visible'); await page.waitForTimeout(600);
        const before = (await page.evaluate(() => window.__gc.length));
        await page.click('[data-tab="links"]').catch(() => {}); await page.waitForTimeout(200);
        await page.evaluate(() => document.querySelector(".social--facebook").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
        ok((await page.evaluate(() => window.__gc.length)) === before, "tijdens het bewerken telt niets");
        await done(page, context);
    }
    {
        const { page, context } = await open(browser, STUDIO, { route: external, config: { "stats.provider": "goatcounter", "stats.site": "funbedrukkingen" }, query: "?edit=true" });
        ok((await page.$('script[src="https://gc.zgo.at/count.js"]')) === null, "met ?edit=true wordt de teller niet eens geladen");
        await done(page, context);
    }
    {
        const { page, context } = await open(browser, STUDIO, { route: external, init: () => { Object.defineProperty(Navigator.prototype, "doNotTrack", { get: () => "1" }); }, config: { "stats.provider": "goatcounter", "stats.site": "funbedrukkingen" } });
        ok((await page.$('script[src="https://gc.zgo.at/count.js"]')) === null, "bezoeker met ‘niet volgen’ (DNT): niet geteld");
        await done(page, context);
    }
    {
        const id = "94db1cb1-74f4-4a40-ad6c-962362670409";
        const { page, context } = await open(browser, STUDIO, { route: external, config: { "stats.provider": "umami", "stats.site": id } });
        ok((await page.evaluate(() => { const s = document.querySelector('script[src="https://cloud.umami.is/script.js"]'); return s && s.dataset.websiteId; })) === id, "Umami: script met de website-ID");
        await page.click(".review").catch(() => {}); await page.waitForTimeout(500);
        ok((await page.evaluate(() => window.__um || [])).includes("Review"), "Umami telt de klik op de reviewknop");
        await done(page, context);
    }
    {
        const { page, context } = await open(browser, STUDIO, { route: external, config: { "stats.provider": "umami", "stats.site": "geen-geldige-id" } });
        ok((await page.$('script[src*="umami"]')) === null, "ongeldige ID: niets geladen");
        await done(page, context);
    }
    {
        const { page, context } = await open(browser, STUDIO, { route: external, cookies: true, clock: "2026-12-10T10:00:00+01:00", config: { "stats.provider": "goatcounter", "stats.site": "funbedrukkingen" } });
        await page.clock.runFor(15000); await page.waitForTimeout(500);
        ok(/anoniem/.test(await page.textContent("#cookies")), "cookiemelding vertelt eerlijk dat er anoniem geteld wordt");
        await done(page, context);
    }
    {
        const { page, context } = await open(browser, STUDIO, { query: "?edit=true" });
        await page.click('[data-tab="more"]'); await page.waitForTimeout(300);
        await page.selectOption('[data-path="stats.provider"]', "goatcounter"); await page.waitForTimeout(400);
        ok(await page.isVisible('[data-path="stats.site"]') && /GoatCounter-code/.test(await page.textContent("#editor-body")), "editor (Overig): kies een dienst, dan het veld voor de code");
        await page.selectOption('[data-path="stats.provider"]', "umami"); await page.waitForTimeout(400);
        ok(/Website-ID/.test(await page.textContent("#editor-body")), "bij Umami: website-ID");
        await axeRun(page, "editor, statistiek", "#editor");
        await done(page, context);
    }

    console.log("\n6. Publieke versie");
    {
        const html = fs.readFileSync("/home/user/vb/index.html", "utf8");
        ok(!/cover-focus|noticeItem|focusPick/.test(html) && /"announcements": \[\]/.test(html) && /"stats": \{ "provider": "", "site": "" \}/.test(html), "geen editorcode; aankondiging leeg en statistiek uit in de config");
    }

    console.log(`\nfouten op de pagina: ${errors.length ? errors.join(" | ") : "geen"}`);
    ok(errors.length === 0, "geen fouten in de console");
    console.log(`\n${pass} geslaagd, ${fail} mislukt`);
    await browser.close();
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("CRASH", e); process.exit(2); });
