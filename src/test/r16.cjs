// Tests voor ronde 16: op de computer de iconen in één kolom, zo ver naar rechts dat links van het icoon
// evenveel ruimte is als rechts na de langste tekst (tekst gecentreerd); liggend de review direct onder
// opslaan; in de editor op de telefoon nooit opzij schuiven.
const { chromium, devices } = require("playwright");
const fs = require("fs"), path = require("path");
const T = path.join(__dirname, "..", "tools", "node_modules");
const AXE = fs.readFileSync(path.join(T, "axe-core", "axe.min.js"), "utf8");
const STUDIO = "http://127.0.0.1:4173/vnul9/";
const PUBLIC = "http://127.0.0.1:4174/vb/";
const IPHONE = devices["iPhone 13"].userAgent;
let pass = 0, fail = 0;
const ok = (c, label, extra = "") => { if (c) { pass++; console.log("  ✓", label); } else { fail++; console.log("  ✗", label, extra); } };
const errors = [];
const LONG = [
    { id: "a", title: "IC Intentional Communities ONLINE", subtitle: "Meer gericht op Amerika", url: "https://ic.org", icon: "globe", active: true },
    { id: "b", title: "Eurotopia", subtitle: "Ecovillage-Gids", url: "https://eurotopia.de", icon: "globe", active: true },
    { id: "c", title: "nu.nl", subtitle: "Nieuws", url: "https://nu.nl", icon: "globe", active: true }];
const SHORT = [{ id: "c", title: "nu.nl", subtitle: "Nieuws", url: "https://nu.nl", icon: "globe", active: true }];

async function open(browser, opts = {}) {
    const context = await browser.newContext({ viewport: { width: opts.w || 1440, height: opts.h || 1200 }, isMobile: !!opts.mobile, hasTouch: !!opts.mobile, userAgent: opts.mobile ? IPHONE : undefined, deviceScaleFactor: 1 });
    await context.addInitScript((ts) => { try { localStorage.setItem("vcard:cookies", "t"); if (ts) localStorage.setItem("vcard:prefs", JSON.stringify({ textScale: ts })); } catch {} }, opts.text || 0);
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await page.goto(STUDIO, { waitUntil: "networkidle" });
    await page.evaluate((patch) => {
        const cfg = window.VCardApp.getConfig();
        for (const [p, v] of Object.entries(patch)) { const k = p.split("."), last = k.pop(); k.reduce((o, x) => o[x], cfg)[last] = v; }
        localStorage.setItem("vcard:profile:default", JSON.stringify({ schemaVersion: 1, savedAt: "x", config: cfg }));
    }, { moreLinks: LONG, ...(opts.config || {}) });
    await page.goto((opts.base || STUDIO) + (opts.query || ""), { waitUntil: "networkidle" });
    await page.waitForSelector("#slot-identity h1");
    await page.waitForTimeout(1800);
    if (opts.openMore !== false && await page.$(".more__head")) { await page.click(".more__head"); }
    if (!opts.mobile) await page.mouse.move(5, 5);
    await page.waitForTimeout(1300);
    return { context, page };
}
const done = async (page, context) => { try { await page.evaluate(() => localStorage.clear()); } catch {} await context.close(); };
const axeRun = async (page, label) => {
    await page.addScriptTag({ content: AXE });
    const res = await page.evaluate(() => axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } }));
    ok(res.violations.length === 0, `axe: ${label}`, res.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`).join("; "));
};
/* per knop: midden van het icoon, ruimte links van het icoon, ruimte rechts na de tekst, midden van de tekst (alles t.o.v. de tegel) */
const geometry = (page) => page.evaluate(() => { const rowsAll = [...document.querySelectorAll("#slot-links .link, #slot-more .more__head, #slot-more .more__link")]; const colW = Math.max(...rowsAll.map((row) => row.querySelector(".link__ico, .more__badge, .more__ico").offsetWidth)); return rowsAll.map((row) => {
    const tile = (row.closest(".more") || row).getBoundingClientRect();
    const ico = row.querySelector(".link__ico, .more__badge, .more__ico");
    const icoL = ico.offsetParent === row ? row.getBoundingClientRect().left + row.clientLeft + ico.offsetLeft : ico.getBoundingClientRect().left;
    const lines = [...row.querySelectorAll(".link__title, .link__sub, .more__label, .more__count, .more__title, .more__sub")].map((el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect(); });
    const l = Math.min(...lines.map((x) => x.left)), r = Math.max(...lines.map((x) => x.right));
    const colLeft = icoL - (colW - ico.offsetWidth) / 2;
    return { t: (row.querySelector(".link__title, .more__label, .more__title") || {}).textContent, icoMid: icoL + ico.offsetWidth / 2, left: colLeft - tile.left, right: tile.right - r, textMid: (l + r) / 2, textL: l, icoR: icoL + ico.offsetWidth, tileL: tile.left };
}); });
const spread = (list) => Math.max(...list) - Math.min(...list);
async function checkColumn(page, label) {
    const g = await geometry(page);
    ok(g.length >= 4, `${label}: knoppen gevonden (${g.length})`);
    ok(spread(g.map((x) => x.icoMid)) <= 1.2, `${label}: iconen recht onder elkaar`, JSON.stringify(g.map((x) => x.icoMid.toFixed(1))));
    ok(spread(g.map((x) => x.textMid)) <= 1.2, `${label}: alle tekst in het midden van één kolom (ook nu.nl)`, JSON.stringify(g.map((x) => x.textMid.toFixed(1))));
    const mainLeft = g[0].left, minRight = Math.min(...g.map((x) => x.right));
    ok(Math.abs(mainLeft - minRight) <= 1.5, `${label}: links van het icoon (${mainLeft.toFixed(1)}) = rechts na de langste tekst (${minRight.toFixed(1)})`);
    ok(mainLeft >= 46, `${label}: iconen niet helemaal links (${mainLeft.toFixed(1)} px)`);
    return g;
}

(async () => {
    const browser = await chromium.launch();

    console.log("\n1. Computer: iconen in één kolom, links evenveel ruimte als rechts na de langste tekst");
    let longLeft = 0;
    {
        const { page, context } = await open(browser);
        const g = await checkColumn(page, "liggend, lange namen");
        longLeft = g[0].left;
        ok(await page.evaluate(() => document.querySelector("#card").classList.contains("rows-col")), "kaart in kolomstand (rows-col)");
        // kantelen met de muis mag niets verschuiven
        const before = await page.evaluate(() => [...document.querySelectorAll("#slot-links .link, #slot-more .more__link")].map((r) => r.style.paddingLeft).join());
        const card = await page.evaluate(() => { const r = document.querySelector("#card").getBoundingClientRect(); return { x: r.left + r.width * .85, y: r.top + 160 }; });
        await page.mouse.move(card.x, card.y, { steps: 6 }); await page.waitForTimeout(500);
        await page.evaluate(() => { const c = document.querySelector("#card"); c.style.width = c.style.width; }); await page.waitForTimeout(300);
        await page.evaluate(() => window.dispatchEvent(new Event("resize"))); await page.waitForTimeout(300);
        const after = await page.evaluate(() => [...document.querySelectorAll("#slot-links .link, #slot-more .more__link")].map((r) => r.style.paddingLeft).join());
        ok(before === after, "kantelen met de muis verandert de maten niet", `${before} | ${after}`);
        await axeRun(page, "liggend, iconen in een kolom");
        await done(page, context);
    }
    {
        const { page, context } = await open(browser, { config: { moreLinks: SHORT, "links.0.subtitle": "Snel geregeld" } });
        const g = await checkColumn(page, "liggend, korte namen");
        ok(g[0].left > longLeft + 4, `korte namen: de iconen staan verder naar rechts (${g[0].left.toFixed(1)} > ${longLeft.toFixed(1)})`);
        await done(page, context);
    }
    {
        const { page, context } = await open(browser, { config: { "theme.desktopLayout": "wide" } });
        await checkColumn(page, "breed");
        await done(page, context);
    }
    {
        const { page, context } = await open(browser, { text: 2 });
        await checkColumn(page, "grootste tekst (A++)");
        await done(page, context);
    }
    {
        const { page, context } = await open(browser, { openMore: false });
        await checkColumn(page, "Handige links dicht");
        const closed = (await geometry(page))[0].icoMid;
        await page.click(".more__head"); await page.waitForTimeout(900);
        ok(Math.abs((await geometry(page))[0].icoMid - closed) <= .5, "openklappen verschuift de iconen niet");
        await done(page, context);
    }
    {
        const { page, context } = await open(browser, { base: PUBLIC });
        const g = await geometry(page);
        ok(g.length >= 4 && spread(g.map((x) => x.icoMid)) <= 1.2 && spread(g.map((x) => x.textMid)) <= 1.2 && g[0].left >= 46, "vb (zonder editor): ook iconen in een kolom en tekst in het midden", JSON.stringify(g.map((x) => [x.icoMid.toFixed(1), x.textMid.toFixed(1)])));
        await done(page, context);
    }
    {
        const { page, context } = await open(browser, { query: "?edit=true" });
        await page.click('[data-tab="links"]'); await page.waitForTimeout(400);
        await page.click('[data-list="links"] [data-action="item-toggle"]'); await page.waitForTimeout(400);
        const field = await page.evaluate(() => { const el = document.querySelector('[data-path="links.0.title"]'); if (!el) return false; el.value = "Een heel lange titel voor de offerte die over twee regels gaat"; el.dispatchEvent(new Event("input", { bubbles: true })); return true; });
        await page.waitForTimeout(800); await page.mouse.move(5, 5); await page.waitForTimeout(500);
        ok(field && (await page.textContent("#slot-links .link__title")).startsWith("Een heel lange titel"), "editor: titel van de eerste link live aangepast");
        await checkColumn(page, "na het aanpassen van een titel in de editor");
        await done(page, context);
    }
    {
        const { page, context } = await open(browser, { config: { "theme.cardStyle": "bento" } });
        ok(await page.evaluate(() => !document.querySelector("#card").classList.contains("rows-col") && !document.querySelector("#slot-links .link").style.paddingLeft), "bento-stijl: ongewijzigd (geen kolomstand)");
        await done(page, context);
    }

    console.log("\n2. Telefoon: ongewijzigd (icoon links, tekst er direct achter)");
    {
        const { page, context } = await open(browser, { mobile: true, w: 390, h: 844 });
        const g = await geometry(page);
        ok(await page.evaluate(() => !document.querySelector("#card").classList.contains("rows-col")), "geen kolomstand op de telefoon");
        ok(g.every((x) => x.icoMid - x.tileL < 40) && await page.evaluate(() => [...document.querySelectorAll(".link__text, .more__text")].every((t) => getComputedStyle(t).textAlign === "center")), "iconen links, tekst in het midden (ronde 18)");
        await done(page, context);
    }

    console.log("\n3. Liggend: review direct onder opslaan, social media onderaan");
    for (const more of [LONG, SHORT]) {
        const { page, context } = await open(browser, { config: { moreLinks: more } });
        const m = await page.evaluate(() => { const b = (s) => document.querySelector(s).getBoundingClientRect(); return { cta: b("#slot-cta").bottom, rev: b("#slot-reviews"), soc: b("#slot-socials"), quick: b("#slot-quick") }; });
        ok(m.rev.top - m.cta <= 14 && m.rev.top >= m.cta, `review direct onder de zin onder opslaan (${Math.round(m.rev.top - m.cta)} px)`);
        ok(Math.abs((m.soc.top + m.soc.height / 2) - (m.quick.top + m.quick.height / 2)) <= 2, "social media onderaan, op één lijn met de contactknoppen");
        await done(page, context);
    }
    {
        const { page, context } = await open(browser, { config: { "reviews.show": false } });
        const m = await page.evaluate(() => { const b = (s) => document.querySelector(s).getBoundingClientRect(); return { soc: b("#slot-socials"), quick: b("#slot-quick") }; });
        ok(Math.abs((m.soc.top + m.soc.height / 2) - (m.quick.top + m.quick.height / 2)) <= 2, "zonder review: social media nog steeds onderaan");
        await done(page, context);
    }

    console.log("\n4. Editor op de telefoon: nergens opzij schuiven");
    for (const [w, text] of [[320, 0], [320, 2], [360, 1], [390, 0], [390, 2], [414, 0]]) {
        const context = await browser.newContext({ viewport: { width: w, height: 800 }, isMobile: true, hasTouch: true, userAgent: IPHONE });
        await context.addInitScript((ts) => { localStorage.setItem("vcard:cookies", "x"); if (ts) localStorage.setItem("vcard:prefs", JSON.stringify({ textScale: ts })); }, text);
        const page = await context.newPage();
        await page.goto(STUDIO + "?edit=true", { waitUntil: "networkidle" }); await page.waitForTimeout(900);
        const tabs = await page.$$eval("[data-tab]", (els) => els.map((e) => e.dataset.tab));
        const bad = [];
        const tabsFit = await page.evaluate(() => getComputedStyle(document.querySelector(".tabs")).overflowX === "auto");   // ronde 18: tabbladen zijn een veegbare strook
        for (const tab of tabs) {
            await page.evaluate((t) => document.querySelector(`[data-tab="${t}"]`).click(), tab); await page.waitForTimeout(250);
            await page.evaluate(() => document.querySelectorAll(".editor details:not([open])").forEach((d) => d.open = true));
            const r = await page.evaluate((vw) => {
                const wide = [...document.querySelectorAll(".editor *")].filter((el) => !el.closest(".tabs")).filter((el) => el.getClientRects().length && getComputedStyle(el).visibility !== "hidden" && el.getBoundingClientRect().width > 0 && (el.getBoundingClientRect().right > vw + .5 || el.getBoundingClientRect().left < -.5));
                const scroll = [...document.querySelectorAll(".editor, .editor *")].filter((el) => !el.matches(".tabs")).filter((el) => el.scrollWidth > el.clientWidth + 1 && ["auto", "scroll"].includes(getComputedStyle(el).overflowX));
                return wide.length + scroll.length + (document.scrollingElement.scrollWidth > vw + .5 ? 1 : 0);
            }, w);
            if (r) bad.push(tab);
        }
        ok(tabsFit && !bad.length, `${w} px, tekst ${["A", "A+", "A++"][text]}: alle tabbladen in beeld en niets breder dan het scherm`, bad.join());
        await context.close();
    }

    console.log(`\n${errors.length ? "Fouten: " + [...new Set(errors)].join(" | ") : "Geen console- of scriptfouten"}`);
    console.log(`Resultaat: ${pass} geslaagd, ${fail} mislukt`);
    await browser.close();
    process.exit(fail || errors.length ? 1 : 0);
})();
