// Tests voor ronde 11: openingstijden na de links, bredere editor, weergavemenu (licht/warm/donker),
// cookiemelding na 14 s, delen bij hover, foto's en omslag vergroten met een knop naar een link,
// en overal tijdelijk verbergen (oogjes).
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const T = path.join(__dirname, "..", "tools", "node_modules");
const AXE = fs.readFileSync(path.join(T, "axe-core", "axe.min.js"), "utf8");
const PUBLIC = "http://127.0.0.1:4174/vb/", STUDIO = "http://127.0.0.1:4173/vnul9/";
let pass = 0, fail = 0;
const ok = (c, label, extra = "") => { if (c) { pass++; console.log("  ✓", label); } else { fail++; console.log("  ✗", label, extra); } };
const errors = [];
const box = (page, sel) => page.evaluate((s) => { const n = document.querySelector(s); if (!n) return null; const r = n.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom }; }, sel);
const mid = (r) => r.y + r.h / 2;
const coverImage = () => { const c = document.createElement("canvas"); c.width = 1200; c.height = 400; const x = c.getContext("2d"); const g = x.createLinearGradient(0, 0, 1200, 0); g.addColorStop(0, "#f0409a"); g.addColorStop(1, "#38bdf8"); x.fillStyle = g; x.fillRect(0, 0, 1200, 400); return c.toDataURL("image/jpeg", .85); };
const photos = () => ["#f0409a", "#38bdf8", "#ffc42e"].map((color) => { const c = document.createElement("canvas"); c.width = c.height = 300; const x = c.getContext("2d"); x.fillStyle = color; x.fillRect(0, 0, 300, 300); return { url: "", base64: c.toDataURL("image/jpeg", .8), caption: "" }; });

async function open(browser, base, opts = {}) {
    const context = await browser.newContext({ viewport: { width: opts.w || 1440, height: opts.h || 900 }, isMobile: !!opts.mobile, hasTouch: !!opts.mobile, deviceScaleFactor: 1 });
    if (!opts.cookies) await context.addInitScript(() => { try { localStorage.setItem("vcard:cookies", "test"); localStorage.setItem("vcard-pub:cookies", "test"); } catch {} });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    if (opts.clock) await page.clock.install({ time: new Date("2026-11-18T10:30:00+01:00") });
    if (opts.config) {
        await page.goto(base, { waitUntil: "networkidle" });
        await page.evaluate(({ patch, coverCode, photosCode }) => {
            const cfg = window.VCardApp.getConfig();
            for (const [p, v] of Object.entries(patch)) {
                const k = p.split("."), last = k.pop();
                k.reduce((o, x) => o[x], cfg)[last] = v === "@cover" ? (0, eval)(`(${coverCode})`)() : v === "@photos" ? (0, eval)(`(${photosCode})`)() : v;
            }
            localStorage.setItem("vcard:profile:default", JSON.stringify({ schemaVersion: 1, savedAt: "x", config: cfg }));
        }, { patch: opts.config, coverCode: coverImage.toString(), photosCode: photos.toString() });
    }
    await page.goto(base + (opts.query || ""), { waitUntil: opts.clock ? "load" : "networkidle" });
    await page.waitForSelector("#slot-identity h1");
    if (!opts.clock) await page.waitForTimeout(opts.wait ?? 1500);
    return { context, page };
}
const axeRun = async (page, label, selector = null) => {
    await page.addScriptTag({ content: AXE });
    const res = await page.evaluate((s) => axe.run(s ? document.querySelector(s) : document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } }), selector);
    ok(res.violations.length === 0, `axe: ${label}`, res.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`).join("; "));
};
const visibleMenu = (page) => page.evaluate(() => { const l = [...document.querySelectorAll(".thememenu__list")].find((n) => !n.hidden && n.getClientRects().length); return l ? l.id : null; });

(async () => {
    const browser = await chromium.launch();

    console.log("\n1. Openingstijden na de links, bovenste link op de hoogte van de naam");
    for (const base of [PUBLIC, STUDIO]) {
        const { page, context } = await open(browser, base);
        const name = await box(page, "#slot-identity h1"), links = await box(page, "#slot-links"), first = await box(page, "#slot-links > :first-child"), hours = await box(page, "#slot-hours"), more = await box(page, "#slot-more"), review = await box(page, "#slot-reviews");
        ok(links.b <= more.y + 1 && more.b <= hours.y + 1, `${base === PUBLIC ? "vb" : "vnul9"}: links, dan Handige links, dan openingstijden (ronde 14)`, JSON.stringify({ links: links.b, more: [more.y, more.b], hours: hours.y }));
        ok(review.x + review.w <= links.x && Math.abs(mid(name) - mid(first)) <= 2, `${base === PUBLIC ? "vb" : "vnul9"}: reviewknop in de linkerkolom (ronde 15), Offerte op de hoogte van de naam (${Math.round(mid(name))}/${Math.round(mid(first))})`);
        await context.close();
    }
    {
        const { page, context } = await open(browser, STUDIO, { config: { "links.0.active": false, "links.1.active": false } });
        const name = await box(page, "#slot-identity h1"), head = await box(page, ".more__head");
        ok((await page.isHidden("#slot-links")) && Math.abs(mid(name) - mid(head)) <= 2, "alle links verborgen: dan staat Handige links (de bovenste rij) op de hoogte van de naam");
        await page.evaluate(() => localStorage.clear()); await context.close();
    }

    console.log("\n2. Editor breder");
    {
        const { page, context } = await open(browser, STUDIO, { query: "?edit=true" });
        const ed = await box(page, "#editor"), card = await box(page, "#card");
        ok(Math.round(ed.w) === 480, `zijbalk is 480 px breed (${Math.round(ed.w)})`);
        ok(card.r <= ed.x, "kaart blijft volledig naast de editor");
        const overflow = await page.evaluate(() => { const e = document.querySelector("#editor"); return [...e.querySelectorAll("*")].filter((n) => n.getClientRects().length && n.getBoundingClientRect().right > e.getBoundingClientRect().right + 1 && !n.closest(".tabs")).length; });
        ok(overflow === 0, "niets steekt buiten de zijbalk", String(overflow));
        await context.close();
    }

    console.log("\n3. Weergavemenu: licht, warm, donker");
    {
        const { page, context } = await open(browser, PUBLIC);
        const btn = '#slot-toolbar [data-menu="theme"]';
        await page.hover(btn); await page.waitForTimeout(450);
        ok((await visibleMenu(page)) === "theme-menu-bar" && (await page.getAttribute(btn, "aria-expanded")) === "true", "computer: met de muis erover klapt de uitleg open");
        const items = await page.$$eval("#theme-menu-bar .thememenu__item", (els) => els.map((e) => [e.dataset.mode, e.querySelector("strong").textContent, e.querySelector("small").textContent.length > 10, e.getAttribute("aria-pressed")]));
        ok(items.map((i) => i[0]).join() === "light,warm,dark" && items.map((i) => i[1]).join() === "Licht,Warm,Donker" && items.every((i) => i[2]), "drie keuzes met uitleg: Licht, Warm, Donker", JSON.stringify(items));
        ok(items[2][3] === "true" && items[0][3] === "false", "huidige keuze (donker) staat aan");
        await axeRun(page, "weergavemenu open (donker)", "#slot-toolbar");
        await page.mouse.move(700, 450); await page.waitForTimeout(600);
        ok((await visibleMenu(page)) === null && (await page.getAttribute(btn, "aria-expanded")) === "false", "muis weg: menu klapt weer dicht");
        await page.hover(btn); await page.waitForTimeout(450);
        await page.click('#theme-menu-bar [data-mode="warm"]'); await page.waitForTimeout(1000);
        const meta = await page.getAttribute('meta[name="theme-color"]', "content");
        ok((await page.getAttribute("html", "data-theme")) === "warm" && meta.toLowerCase() === "#f6ecdc", "warm gekozen: warme kleuren en bijpassende adresbalk", meta);
        await page.mouse.move(700, 880); await page.waitForTimeout(600);
        ok((await visibleMenu(page)) === null, "na de keuze gaat het menu dicht");
        const bg = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--bg").trim());
        ok(bg.replace(/\s+/g, " ") === "246 236 220", "warme achtergrond", bg);
        await axeRun(page, "kaart in warm");
        await page.reload({ waitUntil: "networkidle" }); await page.waitForTimeout(800);
        ok((await page.getAttribute("html", "data-theme")) === "warm" && /Weergave: warm/.test(await page.getAttribute(btn, "aria-label")), "keuze blijft bewaard (ook na herladen), de knop noemt hem");
        // toetsenbord
        await page.focus(btn); await page.keyboard.press("Enter"); await page.waitForTimeout(400);
        const focusIn = await page.evaluate(() => !!document.activeElement.closest(".thememenu__list"));
        ok((await visibleMenu(page)) === "theme-menu-bar" && focusIn, "toetsenbord: Enter opent het menu, de focus gaat erin");
        await page.keyboard.press("Escape"); await page.waitForTimeout(300);
        ok((await visibleMenu(page)) === null && (await page.evaluate(() => document.activeElement.dataset.menu)) === "theme", "Escape sluit, de focus gaat terug naar de knop");
        await page.click(btn); await page.waitForTimeout(300);
        await page.mouse.click(1300, 120); await page.waitForTimeout(400);
        ok((await visibleMenu(page)) === null, "klik ernaast sluit het menu");
        await page.click(btn); await page.waitForTimeout(300);
        await page.click('#theme-menu-bar [data-mode="light"]'); await page.waitForTimeout(1000);
        ok((await page.getAttribute("html", "data-theme")) === "light", "licht kiezen werkt");
        await axeRun(page, "kaart in licht");
        await context.close();
    }
    {
        const { page, context } = await open(browser, PUBLIC, { w: 390, h: 844, mobile: true });
        const btn = '#slot-foot [data-menu="theme"]';
        await page.tap(btn); await page.waitForTimeout(450);
        ok((await visibleMenu(page)) === "theme-menu-foot", "telefoon: tik op de knop opent het menu");
        const menu = await box(page, "#theme-menu-foot"), card = await box(page, "#card");
        ok(menu.x >= card.x - 1 && menu.r <= card.r + 1 && menu.y >= 0, "menu past binnen de kaart en het scherm", JSON.stringify(menu));
        await axeRun(page, "telefoon, weergavemenu open", "#slot-foot");
        await page.tap('#theme-menu-foot [data-mode="warm"]'); await page.waitForTimeout(1000);
        ok((await page.getAttribute("html", "data-theme")) === "warm" && (await visibleMenu(page)) === null, "telefoon: warm gekozen, menu dicht");
        await context.close();
    }
    {
        const { page, context } = await open(browser, STUDIO, { query: "?edit=true" });
        await page.click('[data-tab="style"]'); await page.waitForTimeout(300);
        const seg = await page.$$eval('[data-path="theme.mode"] option, input[name="theme.mode"], [data-path="theme.mode"]', (els) => els.map((e) => e.value || e.dataset.value || e.textContent).join("|"));
        ok(/warm/i.test(seg), "editor: Warm staat bij de standaardweergave", seg);
        await context.close();
    }

    console.log("\n4. Cookiemelding na 14 seconden");
    {
        const { page, context } = await open(browser, PUBLIC, { cookies: true, clock: true });
        await page.clock.runFor(13000); await page.waitForTimeout(100);
        ok((await page.$("#cookies")) === null, "na 13 seconden nog niets");
        await page.clock.runFor(1500); await page.waitForTimeout(500);
        ok(await page.isVisible("#cookies"), "na 14 seconden verschijnt de melding");
        const text = await page.textContent("#cookies");
        ok(/Cookies/.test(text) && /tracking/.test(text) && /Oké/.test(text), "korte uitleg en een knop", text.trim().slice(0, 80));
        const c = await box(page, "#cookies"), card = await box(page, "#card"), theme = await box(page, '#slot-toolbar [data-menu="theme"]');
        ok(c.r <= card.x && c.b <= 900, "1440 px: links naast de kaart, de knoppen eronder blijven vrij", JSON.stringify({ c, card: card.x }));
        ok(!(c.r > theme.x && c.x < theme.r && c.b > theme.y && c.y < theme.b), "ligt niet over de knop licht/donker");
        await axeRun(page, "cookiemelding", "#cookies");
        await page.click('#cookies [data-action="cookies-ok"]'); await page.clock.runFor(800); await page.waitForTimeout(300);
        ok((await page.$("#cookies")) === null && (await page.evaluate(() => !!localStorage.getItem("vcard-pub:cookies"))), "Oké: weg, en onthouden");
        await page.reload({ waitUntil: "load" }); await page.clock.runFor(16000); await page.waitForTimeout(300);
        ok((await page.$("#cookies")) === null, "na herladen niet nog eens");
        await context.close();
    }
    {
        const { page, context } = await open(browser, PUBLIC, { cookies: true, clock: true, w: 390, h: 844, mobile: true });
        await page.clock.runFor(14500); await page.waitForTimeout(500);
        const c = await box(page, "#cookies");
        ok(c && Math.round(c.w) === 390 - 32 && c.b <= 844, "telefoon: onderaan over de breedte", JSON.stringify(c));
        await context.close();
    }
    {
        const { page, context } = await open(browser, PUBLIC, { cookies: true, clock: true });
        await page.clock.runFor(12000);
        await page.click('#slot-toolbar [data-action="share"]'); await page.clock.runFor(3000); await page.waitForTimeout(300);
        ok((await page.$("#cookies.is-in")) === null, "met het deelvenster open wacht de melding");
        await page.keyboard.press("Escape"); await page.clock.runFor(5000); await page.waitForTimeout(500);
        ok(await page.isVisible("#cookies"), "deelvenster dicht: daarna komt hij alsnog");
        await context.close();
    }
    {
        const { page, context } = await open(browser, STUDIO, { cookies: true, clock: true, config: { "options.cookieNotice": false } });
        await page.clock.runFor(16000); await page.waitForTimeout(300);
        ok((await page.$("#cookies")) === null, "uit te zetten in de editor (Overig)");
        await page.evaluate(() => localStorage.clear()); await context.close();
    }

    console.log("\n5. Delen opent bij hover (computer)");
    {
        const sheetOpen = (page) => page.evaluate(() => { const l = document.querySelector("#sheet-layer"); return !!l && !l.hidden; });
        const { page, context } = await open(browser, PUBLIC);
        const share = '#slot-toolbar [data-action="share"]';
        const b = await box(page, share), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
        await page.mouse.move(cx, cy); await page.waitForTimeout(150); await page.mouse.move(700, 450); await page.waitForTimeout(500);
        ok(!(await sheetOpen(page)), "even langs de knop: niets");
        await page.mouse.move(cx, cy); await page.waitForTimeout(700);
        ok(await sheetOpen(page), "even op de knop blijven: het deelvenster gaat open");
        await page.keyboard.press("Escape"); await page.waitForTimeout(1000);
        ok(!(await sheetOpen(page)), "Escape: dicht, en het gaat niet vanzelf weer open (muis staat nog op Deel)");
        await page.mouse.move(cx + 4, cy + 2); await page.waitForTimeout(800);
        ok(!(await sheetOpen(page)), "beetje bewegen op de knop: blijft dicht");
        await page.mouse.move(700, 450); await page.waitForTimeout(200); await page.mouse.move(cx, cy); await page.waitForTimeout(700);
        ok(await sheetOpen(page), "van de knop af en terug: weer open");
        await page.keyboard.press("Escape"); await page.waitForTimeout(600);
        await page.mouse.move(700, 450); await page.waitForTimeout(200);
        await page.click(share); await page.waitForTimeout(700);
        ok(await sheetOpen(page), "klikken werkt ook");
        await page.keyboard.press("Escape"); await page.waitForTimeout(1000);
        ok(!(await sheetOpen(page)), "na klik en Escape niet nog eens vanzelf open");
        await context.close();
    }
    {
        const sheetOpen = (page) => page.evaluate(() => { const l = document.querySelector("#sheet-layer"); return !!l && !l.hidden; });
        const { page, context } = await open(browser, STUDIO, { query: "?edit=true" });
        await page.fill('[data-path="profile.firstName"]', "Petra");
        // sluit de editor zonder op te slaan; de kaart schuift terug, de muis blijft staan
        await page.click('[data-action="editor-close"]'); await page.waitForTimeout(300);
        await page.click('[data-action="confirm-no"]'); await page.waitForTimeout(400);
        const d = await box(page, '#slot-toolbar [data-action="share"]');
        await page.evaluate(() => 0);
        await page.waitForTimeout(800);
        ok(!(await sheetOpen(page)), "editor dicht met de muis toevallig op Deel: geen deelvenster", JSON.stringify(d));
        await page.evaluate(() => localStorage.clear()); await context.close();
    }
    {
        const sheetOpen = (page) => page.evaluate(() => { const l = document.querySelector("#sheet-layer"); return !!l && !l.hidden; });
        const { page, context } = await open(browser, PUBLIC, { w: 390, h: 844, mobile: true });
        await page.tap('#slot-foot [data-action="share"]'); await page.waitForTimeout(700);
        ok(await sheetOpen(page), "telefoon: tikken opent het deelvenster (zoals altijd)");
        await context.close();
    }

    console.log("\n6. Foto en omslag vergroten, met een knop naar een link");
    {
        const { page, context } = await open(browser, PUBLIC);
        const ig = await page.getAttribute(".social--instagram", "href");
        await page.click("#slot-avatar .avatar"); await page.waitForTimeout(700);
        ok(await page.isVisible("#zoom"), "klik op het logo: groot in beeld");
        const link = await page.$eval("#zoom .zoom__link", (a) => ({ href: a.href, text: a.textContent.trim(), target: a.target, badge: a.querySelector(".zoom__badge").className, fill: getComputedStyle(a.querySelector(".zoom__badge")).backgroundImage }));
        ok(link.href === ig && /Bekijk op Instagram/.test(link.text) && link.target === "_blank", "eronder een knop naar Instagram", JSON.stringify(link));
        ok(/zoom__badge--instagram/.test(link.badge) && /gradient/.test(link.fill), "met het Instagram-rondje in de merkkleuren");
        await axeRun(page, "vergroot logo met link", "#zoom");
        await page.keyboard.press("Escape"); await page.waitForTimeout(500);
        ok(!(await page.isVisible("#zoom")) && (await page.evaluate(() => document.activeElement.classList.contains("avatar"))), "Escape sluit, focus terug op het logo");
        ok((await page.getAttribute("#slot-cover", "aria-hidden")) === "true" && (await page.$("#slot-cover .cover__zoom")) === null, "zonder omslagfoto: geen knop in de omslag (alleen inktvlakken)");
        await context.close();
    }
    {
        const { page, context } = await open(browser, STUDIO, { config: { "profile.cover.base64": "@cover" }, wait: 400 });
        const cover = await box(page, "#slot-cover"), card = await box(page, "#card");
        ok(Math.abs(cover.w - card.w) <= 4, `omslag loopt meteen over de hele breedte, ook tijdens het binnenkomen (${Math.round(cover.w)}/${Math.round(card.w)})`);
        await page.waitForTimeout(1500);
        ok((await page.getAttribute("#slot-cover", "aria-hidden")) === null && (await page.$("#slot-cover .cover__zoom")), "met omslagfoto: een knop om te vergroten");
        const z = await box(page, "#slot-cover .cover__zoom");
        const hit = await page.evaluate(({ x, y }) => { const n = document.elementFromPoint(x, y); return !!(n && n.closest(".cover__zoom")); }, { x: z.x + z.w - 60, y: z.y + 40 });
        ok(hit, "ook rechts in de omslag (boven de rechterkolom) is hij aan te klikken");
        await page.click("#slot-cover .cover__zoom", { position: { x: 60, y: 40 } }); await page.waitForTimeout(700);
        const zoom = await page.evaluate(() => { const d = document.querySelector("#zoom"); const a = d.querySelector(".zoom__link"); return { open: d.open, img: !!d.querySelector(".zoom__img--cover img"), href: a && a.href, text: a && a.textContent.trim() }; });
        ok(zoom.open && zoom.img, "klik op de omslag: groot in beeld");
        ok(/funbedrukkingen\.nl/.test(zoom.href) && /Bekijk de website/.test(zoom.text), "eronder: Bekijk de website", JSON.stringify(zoom));
        const zi = await box(page, "#zoom .zoom__img--cover"), zl = await box(page, "#zoom .zoom__link");
        ok(zi.r <= 1440 && zi.b < zl.y && zl.b <= 900, "omslag en knop passen samen in beeld");
        await axeRun(page, "vergrote omslag met link", "#zoom");
        await page.mouse.click(20, 20); await page.waitForTimeout(500);
        ok(!(await page.evaluate(() => document.querySelector("#zoom").open)), "klik ernaast sluit");
        await page.evaluate(() => localStorage.clear()); await context.close();
    }
    {
        const { page, context } = await open(browser, STUDIO, { config: { "profile.cover.base64": "@cover" }, w: 390, h: 844, mobile: true });
        await page.tap("#slot-cover .cover__zoom"); await page.waitForTimeout(700);
        const zi = await box(page, "#zoom .zoom__img--cover"), zl = await box(page, "#zoom .zoom__link");
        ok(zi && zl && zi.x >= 0 && zi.r <= 390 && zl.r <= 390 && zl.b <= 844, "telefoon: vergrote omslag en knop passen in beeld", JSON.stringify({ zi, zl }));
        await page.evaluate(() => localStorage.clear()); await context.close();
    }
    for (const [label, patch, expect] of [
        ["foto naar LinkedIn", { "profile.photo.link": "linkedin" }, (l) => l && /linkedin\.com/.test(l.href) && /Bekijk op LinkedIn/.test(l.text) && /zoom__badge--linkedin/.test(l.badge)],
        ["foto naar de website", { "profile.photo.link": "website" }, (l) => l && /funbedrukkingen\.nl/.test(l.href) && /Bekijk de website/.test(l.text)],
        ["foto naar een eigen link", { "profile.photo.link": "custom", "profile.photo.linkUrl": "https://example.com/portfolio" }, (l) => l && l.href === "https://example.com/portfolio" && /Open de link/.test(l.text) && /example\.com\/portfolio/.test(l.text)],
        ["foto zonder knop", { "profile.photo.link": "" }, (l) => l === null],
        ["Instagram verborgen: dan ook geen knop", { "socials.0.active": false }, (l) => l === null],
    ]) {
        const { page, context } = await open(browser, STUDIO, { config: patch });
        await page.click("#slot-avatar .avatar"); await page.waitForTimeout(600);
        const l = await page.evaluate(() => { const a = document.querySelector("#zoom .zoom__link"); return a ? { href: a.href, text: a.textContent.trim(), badge: a.querySelector(".zoom__badge").className } : null; });
        ok(expect(l), label, JSON.stringify(l));
        await page.evaluate(() => localStorage.clear()); await context.close();
    }
    {
        const { page, context } = await open(browser, STUDIO, { query: "?edit=true" });
        const opts = await page.$$eval('[data-path="profile.photo.link"] option', (els) => els.map((e) => e.value));
        ok(opts.join() === ",website,instagram,facebook,telegram,linkedin,custom", "editor: keuze voor de knop onder de foto (ook elke social)", opts.join());
        ok((await page.$eval('[data-path="profile.photo.link"]', (s) => s.value)) === "instagram" && (await page.$eval('[data-path="profile.cover.link"]', (s) => s.value)) === "website", "standaard: foto naar Instagram, omslag naar de website");
        await page.selectOption('[data-path="profile.photo.link"]', "custom"); await page.waitForTimeout(400);
        ok(await page.isVisible('[data-path="profile.photo.linkUrl"]'), "“Een eigen link” toont een veld voor het adres");
        await page.fill('[data-path="profile.photo.linkUrl"]', "https://example.com/x"); await page.waitForTimeout(400);
        await page.evaluate(() => document.querySelector("#slot-avatar .avatar").click()); await page.waitForTimeout(600);
        ok((await page.getAttribute("#zoom .zoom__link", "href")) === "https://example.com/x", "de kaart gebruikt de eigen link meteen");
        await page.keyboard.press("Escape"); await page.waitForTimeout(400);
        await axeRun(page, "editor, profiel met foto-link", "#editor");
        await page.evaluate(() => localStorage.clear()); await context.close();
    }

    console.log("\n7. Tijdelijk verbergen (oogjes)");
    {
        const { page, context } = await open(browser, STUDIO, { config: {
            "visible.tagline": false, "profile.bio": "Al 15 jaar drukwerk.", "visible.bio": false, "visible.saveHint": false,
            "contact.buttons.whatsapp": false, "contact.buttons.route": false, "socials.1.active": false, "links.0.active": false,
            "visible.moreLinks": false, "gallery": "@photos", "visible.gallery": false, "profile.cover.base64": "@cover", "visible.cover": false,
            "hours.show": false, "reviews.show": false, "visible.handoff": false } });
        const st = await page.evaluate(() => ({
            tagline: !!document.querySelector(".hero__tagline"), bio: !!document.querySelector(".hero__bio"), hint: !!document.querySelector(".cta__hint"),
            quick: [...document.querySelectorAll("#slot-quick .qa")].map((q) => q.className.match(/qa--(\w+)/)[1]).join(),
            socials: [...document.querySelectorAll(".social")].map((s) => s.className.match(/social--(\w+)/)[1]).join(),
            quote: !!document.querySelector(".link--quote"), links: document.querySelectorAll("#slot-links .link").length,
            more: document.querySelector("#slot-more").hidden, gallery: document.querySelector("#slot-gallery").hidden, cover: !!document.querySelector("#slot-cover img"),
            hours: document.querySelector("#slot-hours").hidden, reviews: document.querySelector("#slot-reviews").hidden, handoff: document.querySelector("#slot-handoff").hidden
        }));
        ok(!st.tagline && !st.bio && !st.hint, "slogan, bio en uitleg onder de knop verborgen", JSON.stringify(st));
        ok(st.quick === "call,mail", "contactknoppen: WhatsApp en Route verborgen", st.quick);
        ok(st.socials === "instagram,telegram,linkedin", "Facebook verborgen", st.socials);
        ok(!st.quote && st.links === 1, "Offerte verborgen, de website-link blijft");
        ok(st.more && st.gallery && !st.cover && st.hours && st.reviews && st.handoff, "Handige links, Ons werk, omslag, openingstijden, reviewknop en QR-code verborgen", JSON.stringify(st));
        const [dl] = await Promise.all([page.waitForEvent("download"), page.click('[data-action="save-contact"]')]);
        const vcf = fs.readFileSync(await dl.path(), "utf8");
        ok(!/facebook\.com/i.test(vcf) && /instagram\.com/i.test(vcf), "contactbestand: verborgen social media ook niet in je contacten");
        const cfg = await page.evaluate(() => window.VCardApp.getConfig());
        ok(cfg.profile.bio === "Al 15 jaar drukwerk." && cfg.gallery.length === 3 && cfg.links.length >= 2 && cfg.contact.whatsapp, "de gegevens zelf blijven bewaard");
        await axeRun(page, "kaart met veel verborgen");
        await page.evaluate(() => localStorage.clear()); await context.close();
    }
    {
        const { page, context } = await open(browser, STUDIO, { query: "?edit=true" });
        const eye = (p) => `[data-action="toggle-flag"][data-path="${p}"]`;
        // profiel
        ok((await page.$$(eye("visible.tagline"))).length === 1 && (await page.$$(eye("visible.bio"))).length === 1 && (await page.$$(eye("visible.cover"))).length === 1, "Profiel: oogjes bij slogan, bio en omslag");
        await page.click(eye("visible.tagline")); await page.waitForTimeout(400);
        ok(!(await page.$(".hero__tagline")) && (await page.getAttribute(eye("visible.tagline"), "aria-pressed")) === "false" && (await page.evaluate(() => document.activeElement.dataset.path)) === "visible.tagline", "oogje: slogan weg van de kaart, focus blijft op het oogje");
        await page.click(eye("visible.tagline")); await page.waitForTimeout(400);
        ok(!!(await page.$(".hero__tagline")) && (await page.getAttribute(eye("visible.tagline"), "aria-pressed")) === "true", "nog eens: slogan terug");
        // contact
        await page.click('[data-tab="contact"]'); await page.waitForTimeout(300);
        ok((await page.$$('[data-action="toggle-flag"][data-path^="contact.buttons."]')).length === 4, "Contact: een oogje per contactknop");
        await page.click(eye("contact.buttons.whatsapp")); await page.waitForTimeout(400);
        ok((await page.$$("#slot-quick .qa")).length === 3 && !(await page.$("#slot-quick .qa--whatsapp")), "WhatsApp-knop tijdelijk weg");
        await axeRun(page, "editor, contact met oogjes", "#editor");
        await page.click(eye("contact.buttons.whatsapp")); await page.waitForTimeout(400);
        ok((await page.$$("#slot-quick .qa")).length === 4, "en weer terug");
        // tijden
        await page.click('[data-tab="hours"]'); await page.waitForTimeout(300);
        await page.click(eye("hours.show")); await page.waitForTimeout(400);
        ok(await page.isHidden("#slot-hours"), "Tijden: oogje verbergt de openingstijden");
        await page.click(eye("hours.show")); await page.waitForTimeout(400);
        // links
        await page.click('[data-tab="links"]'); await page.waitForTimeout(300);
        const linkEyes = await page.$$eval('[data-action="item-active"][data-list="links"]', (els) => els.length);
        const moreEyes = await page.$$eval('[data-action="item-active"][data-list="moreLinks"]', (els) => els.length);
        ok(linkEyes >= 2 && moreEyes === 4 && (await page.$$(eye("visible.moreLinks"))).length === 1, `Links: oogje bij elke link (${linkEyes}), elke handige link (${moreEyes}) en bij de knop Handige links`);
        await page.click('[data-action="item-active"][data-list="links"][data-index="1"]'); await page.waitForTimeout(400);
        ok((await page.$$("#slot-links .link")).length === 1 && (await page.evaluate(() => document.activeElement.dataset.action)) === "item-active", "website-link tijdelijk weg, focus blijft op het oogje");
        await page.click('[data-action="item-active"][data-list="links"][data-index="1"]'); await page.waitForTimeout(400);
        await page.click(eye("visible.moreLinks")); await page.waitForTimeout(400);
        ok(await page.isHidden("#slot-more"), "knop Handige links tijdelijk weg");
        await page.click(eye("visible.moreLinks")); await page.waitForTimeout(400);
        // socials
        await page.click('[data-tab="socials"]'); await page.waitForTimeout(300);
        ok((await page.$$('[data-action="item-active"][data-list="socials"]')).length === 4 && (await page.$$(eye("reviews.show"))).length === 1, "Socials: oogje per social en bij de reviewknop");
        await page.click('[data-action="item-active"][data-list="socials"][data-index="2"]'); await page.waitForTimeout(400);
        ok(!(await page.$(".social--telegram")) && (await page.$$(".social")).length === 3, "Telegram tijdelijk weg");
        await page.click('[data-action="item-active"][data-list="socials"][data-index="2"]'); await page.waitForTimeout(400);
        // werk en overig
        await page.click('[data-tab="gallery"]'); await page.waitForTimeout(300);
        ok((await page.$$(eye("visible.gallery"))).length === 1, "Werk: oogje bij Ons werk");
        await page.click('[data-tab="business"]'); await page.waitForTimeout(300);
        ok((await page.$$(eye("business.show"))).length === 1, "Bedrijf: oogje bij de bedrijfsgegevens");
        await page.click('[data-tab="more"]'); await page.waitForTimeout(300);
        ok((await page.$$(eye("visible.saveHint"))).length === 1 && (await page.$$(eye("visible.handoff"))).length === 1 && (await page.$$('[data-path="options.cookieNotice"]')).length === 1, "Overig: oogjes bij de uitleg en de QR-code, schakelaar voor de cookiemelding");
        const cfg = await page.evaluate(() => window.VCardApp.getConfig());
        ok(cfg.visible.tagline && cfg.contact.buttons.whatsapp && cfg.links[1].active !== false && cfg.socials[2].active !== false, "alles staat weer aan");
        await page.evaluate(() => localStorage.clear()); await context.close();
    }

    console.log("\n8. Publieke kaart (vb)");
    {
        const html = fs.readFileSync("/home/user/vb/index.html", "utf8");
        ok(!/toggle-flag|item-active|Field\.eye/.test(html), "geen editor-oogjes in de publieke versie");
        ok(/"visible": \{/.test(html) && /"buttons": \{ "call": true/.test(html), "config met zichtbaar-instellingen staat erin");
    }

    console.log(`\nfouten op de pagina: ${errors.length ? errors.join(" | ") : "geen"}`);
    ok(errors.length === 0, "geen fouten in de console");
    console.log(`\n${pass} geslaagd, ${fail} mislukt`);
    await browser.close();
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("CRASH", e); process.exit(2); });
