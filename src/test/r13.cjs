// Tests voor ronde 13: iconen in één kolom (telefoon: tekst erachter; computer: tekst in het midden van de rest),
// QR-vak met vaste maten (niets eroverheen), schakelaars in de editor groeien mee met hun uitleg.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const T = path.join(__dirname, "..", "tools", "node_modules");
const AXE = fs.readFileSync(path.join(T, "axe-core", "axe.min.js"), "utf8");
const PUBLIC = "http://127.0.0.1:4174/vb/", STUDIO = "http://127.0.0.1:4173/vnul9/";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
let pass = 0, fail = 0;
const ok = (c, label, extra = "") => { if (c) { pass++; console.log("  ✓", label); } else { fail++; console.log("  ✗", label, extra); } };
const errors = [];

async function open(browser, base, opts = {}) {
    const context = await browser.newContext({ viewport: { width: opts.w || 1440, height: opts.h || 900 }, isMobile: !!opts.mobile, hasTouch: !!opts.mobile, userAgent: opts.mobile ? IPHONE : undefined, deviceScaleFactor: 1 });
    await context.addInitScript((s) => { try { localStorage.setItem("vcard:cookies", "t"); localStorage.setItem("vcard-pub:cookies", "t"); if (s != null) { localStorage.setItem("vcard:prefs", JSON.stringify({ textScale: s })); localStorage.setItem("vcard-pub:prefs", JSON.stringify({ textScale: s })); } } catch {} }, opts.scale ?? null);
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    if (opts.config) {
        await page.goto(base, { waitUntil: "networkidle" });
        await page.evaluate((patch) => { const cfg = window.VCardApp.getConfig(); for (const [p, v] of Object.entries(patch)) { const k = p.split("."), last = k.pop(); k.reduce((o, x) => o[x], cfg)[last] = v; } localStorage.setItem("vcard:profile:default", JSON.stringify({ schemaVersion: 1, savedAt: "x", config: cfg })); }, opts.config);
    }
    await page.goto(base + (opts.query || ""), { waitUntil: "networkidle" });
    await page.waitForSelector("#slot-identity h1");
    await page.waitForTimeout(opts.wait ?? 1800);
    return { context, page };
}
const axeRun = async (page, label, selector = null) => {
    await page.addScriptTag({ content: AXE });
    const res = await page.evaluate((s) => axe.run(s ? document.querySelector(s) : document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } }), selector);
    ok(res.violations.length === 0, `axe: ${label}`, res.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`).join("; "));
};
/* meet per rij: middelpunt van het icoon, begin en midden van de tekst, het tekstvak (tussen icoon en pijltje) */
const measure = (page) => page.evaluate(() => {
    const rows = [...document.querySelectorAll("#slot-links .link, #slot-more .more__head, #slot-more .more__link")].filter((r) => r.getClientRects().length);
    return rows.map((r) => {
        const icoEl = r.querySelector(".link__ico, .more__badge, .more__ico"), box = icoEl.getBoundingClientRect();
        const mid = box.left + box.width / 2, half = icoEl.offsetWidth / 2;   // zonder de draaiing van het open Handige links-icoon
        const ico = { left: mid - half, right: mid + half, width: half * 2 };
        const text = r.querySelector(".link__text, .more__text");
        const lines = [...text.children].map((c) => { const range = document.createRange(); range.selectNodeContents(c); const b = range.getBoundingClientRect(); return { l: b.left, r: b.right }; });
        const tb = text.getBoundingClientRect();
        return { name: (r.querySelector(".link__title, .more__label, .more__title") || {}).textContent, ico: mid, icoL: ico.left, rowL: r.getBoundingClientRect().left, icoR: ico.right, textL: Math.min(...lines.map((x) => x.l)), lineMids: lines.map((x) => (x.l + x.r) / 2), boxMid: tb.left + tb.width / 2, align: getComputedStyle(text).textAlign };
    });
});

(async () => {
    const browser = await chromium.launch();

    console.log("\n1. Iconen in één kolom");
    for (const [label, opts] of [
        ["computer liggend A+", { w: 1440, h: 900 }],
        ["computer liggend A++", { w: 1440, h: 900, scale: 2 }],
        ["computer breed", { w: 1440, h: 900, config: { "theme.desktopLayout": "wide" } }],
        ["telefoon A", { w: 390, h: 844, mobile: true, scale: 0 }],
        ["telefoon A++", { w: 390, h: 844, mobile: true, scale: 2 }],
        ["kleine telefoon A+", { w: 320, h: 640, mobile: true, scale: 1 }],
    ]) {
        const base = opts.config ? STUDIO : PUBLIC;
        const { page, context } = await open(browser, base, opts);
        await page.click("#slot-more .more__head"); await page.waitForTimeout(900);
        if (!opts.mobile) { await page.mouse.move(5, 5); await page.waitForTimeout(1000); }   // de kaart kantelt niet meer mee
        const rows = await measure(page);
        const icos = rows.map((r) => r.ico), spread = Math.max(...icos) - Math.min(...icos);
        ok(rows.length >= 5 && spread <= 1, `${label}: ${rows.length} iconen precies onder elkaar (verschil ${spread.toFixed(1)} px)`, JSON.stringify(rows.map((r) => [r.name, Math.round(r.ico)])));
        const lead = rows.filter((r) => !/more__link/.test(r.kind || "")).slice(0, 3).map((r) => Math.round(r.icoL - r.rowL));
        if (opts.mobile) ok(lead.every((d) => d >= 11 && d <= 13), `${label}: de kolom staat helemaal links in de rij`, JSON.stringify(lead));
        else ok(lead.every((d) => d >= 46) && Math.max(...lead) - Math.min(...lead) <= 1, `${label}: de kolom is naar rechts geschoven, niet helemaal links (ronde 16)`, JSON.stringify(lead));
        if (opts.mobile) {
            const gaps = rows.map((r) => Math.round(r.textL - r.icoR));
            ok(rows.every((r) => r.align === "left") && gaps.every((g) => g >= 10 && g <= 14), `${label}: tekst direct na het icoon, links uitgelijnd`, JSON.stringify(gaps));
        } else {
            const off = rows.map((r) => Math.max(...r.lineMids.map((m) => Math.abs(m - r.boxMid))));
            ok(rows.every((r) => r.align === "center") && off.every((o) => o <= 1.5), `${label}: tekst in het midden van de rest van de rij`, JSON.stringify(off.map((o) => o.toFixed(1))));
        }
        const hours = await page.evaluate(() => getComputedStyle(document.querySelector(".hours__head")).textAlign);
        ok(hours === "center", `${label}: openingstijden blijven in het midden`);
        if (label === "telefoon A" || label === "computer liggend A+") await axeRun(page, label);
        if (label === "computer breed") await page.evaluate(() => localStorage.clear());
        await context.close();
    }

    console.log("\n2. QR-code in het deelvenster");
    for (const [label, opts] of [["telefoon", { w: 390, h: 844, mobile: true }], ["kleine telefoon", { w: 320, h: 640, mobile: true }], ["computer", { w: 1440, h: 900 }]]) {
        const { page, context } = await open(browser, PUBLIC, opts);
        await page.click(opts.mobile ? '#slot-foot [data-action="share"]' : '#slot-toolbar [data-action="share"]'); await page.waitForTimeout(900);
        for (const mode of ["link", "contact"]) {
            if (mode === "contact") { await page.click('[data-action="qr-mode"][data-mode="contact"]'); await page.waitForTimeout(700); }
            const r = await page.evaluate(() => {
                const qr = document.querySelector("#qr"), a = qr.getBoundingClientRect(), svg = qr.querySelector("svg").getBoundingClientRect();
                const next = [...qr.parentElement.children].slice([...qr.parentElement.children].indexOf(qr) + 1).find((n) => n.getClientRects().length);
                return { w: Math.round(a.width), h: Math.round(a.height), svgH: Math.round(svg.height), nextTop: Math.round(next.getBoundingClientRect().top), bottom: Math.round(a.bottom), vw: innerWidth, over: document.querySelector(".sheet__body").scrollWidth - document.querySelector(".sheet__body").clientWidth };
            });
            ok(r.w === r.h && r.svgH === r.h && r.nextTop >= r.bottom && r.w <= r.vw - 80 && r.over <= 0, `${label}, ${mode}: QR-vak vierkant (${r.w} px), de tekst eronder begint pas eronder`, JSON.stringify(r));
        }
        await context.close();
    }

    console.log("\n3. Schakelaars in de editor");
    const TABS = ["profile", "notice", "style", "contact", "hours", "links", "socials", "gallery", "business", "more"];
    for (const [w, scale] of [[1440, 0], [1333, 1], [1100, 2]]) {
        const { page, context } = await open(browser, STUDIO, { w, h: 880, scale, query: "?edit=true", wait: 1200 });
        let bad = 0; const where = [];
        for (const tab of TABS) {
            await page.click(`[data-tab="${tab}"]`); await page.waitForTimeout(420);
            const n = await page.evaluate(() => {
                const kids = [...document.querySelectorAll("#editor-body > *")].filter((k) => k.getClientRects().length);
                const bottom = (k) => { let max = k.getBoundingClientRect().bottom; k.querySelectorAll("*").forEach((x) => { if (x.getClientRects().length && getComputedStyle(x).position !== "absolute") max = Math.max(max, x.getBoundingClientRect().bottom); }); return max; };
                let b = 0;
                for (let i = 0; i < kids.length - 1; i++) if (bottom(kids[i]) > kids[i + 1].getBoundingClientRect().top + 1) b++;
                document.querySelectorAll("#editor-body .switch").forEach((s) => { const t = s.querySelector(".switch__text"); if (!t || !s.getClientRects().length) return; const r = s.getBoundingClientRect(), tr = t.getBoundingClientRect(); if (tr.top < r.top - 1 || tr.bottom > r.bottom + 1) b++; });
                return b;
            });
            if (n) where.push(`${tab}:${n}`);
            bad += n;
        }
        ok(bad === 0, `${w} px, ${["A", "A+", "A++"][scale]}: in geen enkel tabblad loopt tekst over elkaar`, where.join(" "));
        if (scale === 2) {
            await page.click('[data-tab="hours"]'); await page.waitForTimeout(400);
            const r = await page.evaluate(() => { const s = [...document.querySelectorAll("#editor-body .switch")].find((x) => /feestdagen/.test(x.textContent)); const hint = s.previousElementSibling.getBoundingClientRect(), a = s.getBoundingClientRect(), t = s.querySelector(".switch__text").getBoundingClientRect(); return { hintB: Math.round(hint.bottom), top: Math.round(a.top), textTop: Math.round(t.top), h: Math.round(a.height), th: Math.round(t.height) }; });
            ok(r.textTop >= r.hintB && r.h >= r.th, "‘Dicht op officiële feestdagen’: onder de uitleg erboven, de rij groeit mee", JSON.stringify(r));
            await axeRun(page, "editor, tijden", "#editor");
        }
        await context.close();
    }

    console.log(`\nfouten op de pagina: ${errors.length ? errors.join(" | ") : "geen"}`);
    ok(errors.length === 0, "geen fouten in de console");
    console.log(`\n${pass} geslaagd, ${fail} mislukt`);
    await browser.close();
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("CRASH", e); process.exit(2); });
