// Tests voor de uitklapbare "Handige links" en de popover bij "Bekijk de website".
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const T = path.join(__dirname, "..", "tools", "node_modules");
const AXE = fs.readFileSync(path.join(T, "axe-core", "axe.min.js"), "utf8");
const PUBLIC = "http://127.0.0.1:4174/vb/", STUDIO = "http://127.0.0.1:4173/vnul9/";
let pass = 0, fail = 0;
const ok = (c, label, extra = "") => { if (c) { pass++; console.log("  ✓", label); } else { fail++; console.log("  ✗", label, extra); } };
const errors = [];
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";

async function open(browser, base, opts = {}, query = "") {
    const context = await browser.newContext({ viewport: { width: opts.w || 390, height: opts.h || 844 }, isMobile: !!opts.mobile, hasTouch: !!opts.mobile, userAgent: opts.mobile ? IPHONE : undefined });
    await context.addInitScript(() => { try { localStorage.setItem("vcard:cookies", "test"); localStorage.setItem("vcard-pub:cookies", "test"); } catch {} });   // cookiemelding niet in de weg
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(base).origin });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await page.goto(base + query, { waitUntil: "networkidle" });
    await page.waitForSelector("#slot-identity h1");
    await page.waitForTimeout(1300);
    return { context, page };
}
const panelHeight = (page) => page.evaluate(() => document.querySelector(".more__panel").getBoundingClientRect().height);

(async () => {
    const browser = await chromium.launch();

    console.log("\n1. Publieke kaart: blok met gegevens weg, één uitklapknop");
    {
        const { page, context } = await open(browser, PUBLIC, { mobile: true });
        ok((await page.$("#slot-details")) === null && (await page.$$(".row__copy")).length === 0, "het blok telefoon/e-mail/website/adres is weg");
        ok((await page.textContent(".more__label")) === "Handige links" && (await page.textContent(".more__count")) === "2 websites", "knop “Handige links · 2 websites”");
        ok((await page.getAttribute(".more__head", "aria-expanded")) === "false" && (await panelHeight(page)) < 1, "standaard dichtgeklapt");
        ok(!(await page.isVisible(".more__link >> nth=0")), "websites zijn dan niet zichtbaar");
        await page.tap(".more__head"); await page.waitForTimeout(700);
        ok((await page.getAttribute(".more__head", "aria-expanded")) === "true" && (await panelHeight(page)) > 100, "tik klapt open");
        const links = await page.$$eval(".more__link", (els) => els.map((e) => [e.querySelector(".more__title").textContent, e.getAttribute("href"), e.target]));
        ok(JSON.stringify(links.map((l) => l[1])) === JSON.stringify(["https://wetransfer.com/", "https://www.canva.com/"]), "standaard twee websites: WeTransfer en Canva", JSON.stringify(links));
        ok(links.every((l) => l[2] === "_blank"), "openen in een nieuw tabblad");
        await page.tap(".more__head"); await page.waitForTimeout(700);
        ok((await panelHeight(page)) < 1, "nog een tik klapt weer dicht");
        // openingstijden en Handige links: er staat er hooguit één open
        await page.tap(".hours__head"); await page.waitForTimeout(600);
        await page.tap(".more__head"); await page.waitForTimeout(700);
        ok((await page.getAttribute(".hours__head", "aria-expanded")) === "false" && !(await page.evaluate(() => document.querySelector("#slot-hours").classList.contains("is-open"))) && (await page.getAttribute(".more__head", "aria-expanded")) === "true", "Handige links openen klapt de openingstijden dicht");
        await page.tap(".hours__head"); await page.waitForTimeout(700);
        ok((await page.getAttribute(".more__head", "aria-expanded")) === "false" && (await panelHeight(page)) < 1 && (await page.getAttribute(".hours__head", "aria-expanded")) === "true", "en andersom");
        await page.tap(".hours__head"); await page.waitForTimeout(600);

        console.log("\n2. Popover bij “Bekijk de website”");
        ok((await page.$("a.link >> text=Bekijk de website")) === null && (await page.$(".link--pop")) !== null, "website-knop opent eerst een popover");
        await page.tap(".link--pop"); await page.waitForTimeout(400);
        ok(await page.isVisible("#link-pop"), "popover verschijnt");
        ok((await page.getAttribute("#link-pop .qa-pop__go", "href")) === "https://www.funbedrukkingen.nl/", "Open website gaat naar funbedrukkingen.nl");
        ok((await page.textContent("#link-pop .qa-pop__value")) === "funbedrukkingen.nl", "adres staat erin");
        const pop = await page.locator("#link-pop").boundingBox(), btn = await page.locator(".link--pop").boundingBox();
        ok(pop.y > btn.y + btn.height && pop.y < btn.y + btn.height + 30, "popover staat direct onder de knop");
        await page.tap('#link-pop [data-action="copy"]'); await page.waitForTimeout(250);
        ok((await page.evaluate(() => navigator.clipboard.readText())) === "https://www.funbedrukkingen.nl/", "Kopieer zet de link op het klembord");
        await page.tap(".qa--call"); await page.waitForTimeout(350);
        ok((await page.isHidden("#link-pop")) && (await page.isVisible("#qa-pop")), "tik op Bellen sluit de website-popover en opent die van Bellen");
        await page.tap("#slot-identity h1"); await page.waitForTimeout(250);
        ok((await page.isHidden("#qa-pop")), "tik buiten sluit");
        await page.tap(".link--pop"); await page.waitForTimeout(300);
        await page.tap(".link--pop"); await page.waitForTimeout(300);
        ok(await page.isHidden("#link-pop"), "tweede tik op de website-knop sluit");
        await page.tap(".link >> text=Offerte aanvragen").catch(() => {});
        await context.close();
    }
    {
        const { page, context } = await open(browser, PUBLIC, { w: 1440, h: 900 });
        await page.hover(".link--pop"); await page.waitForTimeout(450);
        ok(await page.isVisible("#link-pop"), "desktop: hover opent de website-popover");
        await page.mouse.move(1350, 100, { steps: 6 }); await page.waitForTimeout(500);
        ok(await page.isHidden("#link-pop"), "desktop: muis weg sluit");
        await page.click(".more__head"); await page.waitForTimeout(600);
        await page.click(".link--pop"); await page.waitForTimeout(300);
        await page.addScriptTag({ content: AXE });
        const res = await page.evaluate(() => axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } }));
        ok(res.violations.length === 0, "axe: uitgeklapt en met website-popover open", res.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`).join("; "));
        await page.keyboard.press("Escape");
        ok((await page.evaluate(() => document.activeElement.classList.contains("link--pop"))), "Escape geeft de focus terug aan de website-knop");
        await context.close();
    }

    console.log("\n3. Bewerkversie: zelf invullen of leeg laten");
    {
        const { page, context } = await open(browser, STUDIO, { w: 1440, h: 900 }, "?edit=true");
        await page.evaluate(() => localStorage.clear());
        await page.click('[data-tab="links"]'); await page.waitForTimeout(400);
        ok((await page.$$('[data-list="moreLinks"] > .item')).length === 4, "editor toont de vier websites");
        await page.fill('[data-path="labels.moreLinks"]', "Tips van Peter");
        ok((await page.textContent(".more__label")) === "Tips van Peter", "titel van de knop live aanpasbaar");
        await page.click('[data-action="list-add"][data-list="moreLinks"]');
        await page.keyboard.type("Thuisbezorgd");
        await page.fill('[data-path="moreLinks.4.url"]', "thuisbezorgd.nl");
        await page.waitForTimeout(200);
        ok((await page.textContent(".more__count")) === "3 websites", "website toevoegen werkt live (2 actief + 1 nieuw)");
        const last = await page.$$eval(".more__link", (els) => { const e = els[els.length - 1]; return [e.querySelector(".more__title").textContent, e.getAttribute("href")]; });
        ok(last[0] === "Thuisbezorgd" && last[1] === "https://thuisbezorgd.nl/", "kaal domein krijgt https://", JSON.stringify(last));
        await page.click('[data-action="icon-pick"][data-list="moreLinks"][data-icon="coffee"]');
        ok((await page.$$eval(".more__link .more__ico path", (els) => els.length)) === 3, "icoon kiezen voor een website");
        // oogje: websites die klaarstaan aanzetten
        ok((await page.getAttribute('[data-action="item-active"][data-list="moreLinks"][data-index="2"]', "aria-pressed")) === "false", "Pantone staat klaar, maar niet op de kaart");
        await page.click('[data-action="item-active"][data-list="moreLinks"][data-index="2"]'); await page.waitForTimeout(200);
        ok((await page.textContent(".more__count")) === "4 websites" && (await page.getAttribute('[data-action="item-active"][data-list="moreLinks"][data-index="2"]', "aria-pressed")) === "true" && (await page.evaluate(() => document.activeElement.dataset.action)) === "item-active", "oogje zet hem op de kaart, focus blijft op het oogje");
        await page.click('[data-action="item-active"][data-list="moreLinks"][data-index="2"]'); await page.waitForTimeout(200);
        ok((await page.textContent(".more__count")) === "3 websites", "en weer uit");
        for (let i = 0; i < 5; i++) {
            const del = page.locator('[data-list="moreLinks"] [data-action="item-remove"]').first();
            if (await del.count()) await del.click();
            else {
                await page.click('[data-list="moreLinks"] > .item:first-child [data-action="item-toggle"]');
                await page.click('[data-list="moreLinks"] [data-action="item-remove"]');
            }
            await page.waitForTimeout(100);
        }
        ok((await page.isHidden("#slot-more")) && (await page.isVisible("text=Nog geen websites")), "alles leeg = de knop verdwijnt van de kaart");
        // popover-schakelaar bij een gewone link
        await page.click('[data-list="links"] > .item:nth-child(2) [data-action="item-toggle"]');
        await page.click('[data-path="links.1.popover"] + .switch__track');
        await page.waitForTimeout(200);
        ok((await page.$(".link--pop")) === null && (await page.$('a.link[href="https://www.funbedrukkingen.nl/"]')) !== null, "schakelaar uit = de website-knop opent direct");
        await page.click("#save-button"); await page.waitForTimeout(300);
        const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("vcard:profile:default")).config);
        ok(saved.moreLinks.length === 0 && saved.labels.moreLinks === "Tips van Peter" && saved.links[1].popover === false, "opslaan bewaart de lege lijst, de titel en de schakelaar");
        const [dl] = await Promise.all([page.waitForEvent("download"), page.click('#editor-foot [data-action="config-export"]')]);
        const exported = JSON.parse(fs.readFileSync(await dl.path(), "utf8"));
        ok(Array.isArray(exported.moreLinks) && "popover" in exported.links[0], "export bevat moreLinks en popover, klaar om in de publieke kaart te plakken");
        await page.evaluate(() => localStorage.clear());
        await context.close();
    }

    await browser.close();
    console.log(`\nResultaat: ${pass} geslaagd, ${fail} mislukt`);
    console.log(errors.length ? "Console-/scriptfouten:\n" + [...new Set(errors)].join("\n") : "Geen console- of scriptfouten");
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("CRASH", e); process.exit(2); });
