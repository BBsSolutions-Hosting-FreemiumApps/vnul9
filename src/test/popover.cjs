// Tests voor de gekleurde directe acties met popover en de social-knoppen in merkkleur.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const T = path.join(__dirname, "..", "tools", "node_modules");
const AXE = fs.readFileSync(path.join(T, "axe-core", "axe.min.js"), "utf8");
const BASE = process.env.BASE || "http://127.0.0.1:4174/vb/";
const origin = new URL(BASE).origin;
let pass = 0, fail = 0;
const ok = (c, label, extra = "") => { if (c) { pass++; console.log("  ✓", label); } else { fail++; console.log("  ✗", label, extra); } };
const errors = [];
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";

async function open(browser, opts = {}) {
    const context = await browser.newContext({ viewport: { width: opts.w || 390, height: opts.h || 844 }, isMobile: !!opts.mobile, hasTouch: !!opts.mobile, userAgent: opts.ua });
    await context.addInitScript(() => { try { localStorage.setItem("vcard:cookies", "test"); localStorage.setItem("vcard-pub:cookies", "test"); } catch {} });   // cookiemelding niet in de weg
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await page.goto(BASE, { waitUntil: "networkidle" });
    await page.waitForSelector("#slot-quick .qa");
    await page.waitForTimeout(1300);
    return { context, page };
}
const isOpen = (page) => page.evaluate(() => !document.querySelector("#qa-pop").hidden);

const pickTheme = async (page, mode, scope = "") => { await page.click(`${scope}[data-menu="theme"]:visible`); await page.waitForTimeout(350); await page.click(`${scope}[data-action="set-theme"][data-mode="${mode}"]:visible`); await page.waitForTimeout(900); };
(async () => {
    const browser = await chromium.launch();

    console.log("\n1. Telefoon: tikken");
    {
        const { page, context } = await open(browser, { mobile: true, ua: IPHONE });
        const colors = await page.$$eval(".qa", (els) => els.map((e) => [e.dataset.kind, getComputedStyle(e.querySelector(".qa__ico")).backgroundColor]));
        ok(JSON.stringify(colors) === JSON.stringify([["call", "rgb(37, 99, 235)"], ["whatsapp", "rgb(37, 211, 102)"], ["mail", "rgb(124, 58, 237)"], ["route", "rgb(225, 29, 72)"]]), "elke knop heeft zijn eigen kleur", JSON.stringify(colors));
        ok(!(await isOpen(page)), "popover is eerst dicht");
        await page.tap(".qa--call"); await page.waitForTimeout(350);
        ok(await isOpen(page), "tik op Bellen opent de popover");
        ok((await page.getAttribute(".qa--call", "aria-expanded")) === "true", "aria-expanded staat aan");
        ok((await page.getAttribute(".qa-pop__go", "href")) === "tel:+31685421725", "Bel nu belt het juiste nummer");
        ok((await page.textContent(".qa-pop__value")) === "+31 6 85 42 17 25", "nummer staat erin");
        await page.tap('.qa-pop [data-action="copy"]'); await page.waitForTimeout(250);
        ok((await page.evaluate(() => navigator.clipboard.readText())) === "+31 6 85 42 17 25", "Kopieer zet het nummer op het klembord");
        ok(await page.isVisible(".toast >> text=Telefoonnummer gekopieerd"), "melding na kopiëren");
        await page.tap(".qa--mail"); await page.waitForTimeout(350);
        ok((await page.getAttribute(".qa-pop__go", "href")) === "mailto:info@funbedrukkingen.nl" && (await page.getAttribute(".qa--call", "aria-expanded")) === "false", "tik op Mail wisselt naar e-mail");
        await page.tap('.qa-pop [data-action="copy"]'); await page.waitForTimeout(250);
        ok((await page.evaluate(() => navigator.clipboard.readText())) === "info@funbedrukkingen.nl", "e-mailadres kopiëren");
        await page.tap(".qa--route"); await page.waitForTimeout(350);
        const route = await page.$$eval(".qa-pop__actions a", (els) => els.map((e) => e.textContent.trim()));
        ok(route[0] === "Route via Apple Maps" && route[1] === "Google Maps", "iPhone: Apple Maps eerst, Google Maps ernaast", JSON.stringify(route));
        ok((await page.textContent(".qa-pop__value")).includes("Westzijdeweg 4a"), "adres klapt uit");
        await page.tap(".qa--route"); await page.waitForTimeout(300);
        ok(!(await isOpen(page)), "nog een tik op dezelfde knop sluit");
        await page.tap(".qa--whatsapp"); await page.waitForTimeout(300);
        ok((await page.textContent(".qa-pop__note")).includes("Hallo Peter"), "WhatsApp toont het klaargezette bericht");
        await page.tap("#slot-identity h1"); await page.waitForTimeout(250);
        ok(!(await isOpen(page)), "tik buiten de popover sluit");
        await page.tap(".qa--call"); await page.waitForTimeout(300);
        await page.tap(".qa-pop__close"); await page.waitForTimeout(250);
        ok(!(await isOpen(page)), "kruisje sluit");
        const box = await page.locator(".qa").first().boundingBox();
        ok(box.height >= 44 && box.width >= 44, `knoppen groot genoeg om te tikken (${Math.round(box.width)}×${Math.round(box.height)})`);
        await context.close();
    }
    {
        const { page, context } = await open(browser, { mobile: true, ua: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36" });
        await page.tap(".qa--route"); await page.waitForTimeout(300);
        const route = await page.$$eval(".qa-pop__actions a", (els) => els.map((e) => e.textContent.trim()));
        ok(route[0] === "Route via Google Maps", "Android: Google Maps eerst", JSON.stringify(route));
        await context.close();
    }

    console.log("\n2. Desktop: hover, klikken en toetsenbord");
    {
        const { page, context } = await open(browser, { w: 1440, h: 900 });
        await page.hover(".qa--call"); await page.waitForTimeout(400);
        ok(await isOpen(page), "hover opent de popover");
        const pop = await page.locator("#qa-pop").boundingBox();
        await page.mouse.move(pop.x + pop.width / 2, pop.y + 30, { steps: 8 }); await page.waitForTimeout(500);
        ok(await isOpen(page), "blijft open als de muis naar de popover gaat");
        await page.mouse.move(1350, 120, { steps: 6 }); await page.waitForTimeout(500);
        ok(!(await isOpen(page)), "sluit als de muis weggaat");
        await page.click(".qa--mail"); await page.mouse.move(1350, 120, { steps: 6 }); await page.waitForTimeout(500);
        ok(await isOpen(page), "klikken zet de popover vast");
        await page.keyboard.press("Escape"); await page.waitForTimeout(200);
        ok(!(await isOpen(page)) && (await page.evaluate(() => document.activeElement.dataset.kind)) === "mail", "Escape sluit en zet de focus terug");
        await page.focus(".qa--call"); await page.keyboard.press("Enter"); await page.waitForTimeout(300);
        ok(await isOpen(page) && (await page.evaluate(() => document.activeElement.classList.contains("qa-pop__go"))), "Enter opent en zet de focus op Bel nu");

        await page.addScriptTag({ content: AXE });
        const res = await page.evaluate(() => axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } }));
        ok(res.violations.length === 0, "axe met popover open", res.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`).join("; "));
        await page.keyboard.press("Escape");
        for (const k of ["whatsapp", "route"]) {
            await page.click(`.qa--${k}`); await page.waitForTimeout(300);
            const r = await page.evaluate(() => axe.run(document.querySelector("#qa-pop"), { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] } }));
            ok(r.violations.length === 0, `axe: popover ${k}`, r.violations.map((v) => v.id).join(", "));
        }
        await pickTheme(page, "light");
        await page.click(".qa--whatsapp"); await page.waitForTimeout(300);
        const r2 = await page.evaluate(() => axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } }));
        ok(r2.violations.length === 0, "axe licht thema met popover open", r2.violations.map((v) => v.id).join(", "));
        await context.close();
    }

    console.log("\n3. Social media");
    {
        const { page, context } = await open(browser, { mobile: true, ua: IPHONE });
        const s = await page.$$eval(".social", (els) => els.map((e) => { const cs = getComputedStyle(e); return { label: e.getAttribute("aria-label"), w: e.getBoundingClientRect().width, bg: cs.backgroundColor, img: cs.backgroundImage.slice(0, 15), color: cs.color }; }));
        const insta = s.find((x) => x.label === "Instagram"), fb = s.find((x) => x.label === "Facebook");
        ok(insta && insta.img.startsWith("radial-gradient"), "Instagram in zijn kleurverloop");
        ok(fb && fb.bg === "rgb(24, 119, 242)" && fb.color === "rgb(255, 255, 255)", "Facebook blauw met witte f", JSON.stringify(fb));
        const qa = await page.$$eval(".qa__ico", (els) => els.map((e) => e.getBoundingClientRect().width));
        ok(s.every((x) => x.w >= 60 && Math.abs(x.w - qa[0]) < 1.5) && qa.every((w) => Math.abs(w - qa[0]) < 1.5), `groot en even groot als de iconen van de contactknoppen: ${s.map((x) => Math.round(x.w)).join(", ")} / ${qa.map(Math.round).join(", ")} px (was 46)`);
        await context.close();
    }

    await browser.close();
    console.log(`\nResultaat: ${pass} geslaagd, ${fail} mislukt`);
    console.log(errors.length ? "Console-/scriptfouten:\n" + [...new Set(errors)].join("\n") : "Geen console- of scriptfouten");
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("CRASH", e); process.exit(2); });
