const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://127.0.0.1:4173/vnul9/";
(async () => {
    const browser = await chromium.launch();
    const check = async (label, setup, verify) => {
        const context = await browser.newContext(setup.context || {});
        await context.addInitScript(() => { try { localStorage.setItem("vcard:cookies", "test"); localStorage.setItem("vcard-pub:cookies", "test"); } catch {} });   // cookiemelding niet in de weg
        const page = await context.newPage();
        const errs = [];
        page.on("pageerror", (e) => errs.push(e.message));
        if (setup.page) await setup.page(page);
        await page.goto(BASE + (setup.query || ""), { waitUntil: "load" });
        await page.waitForTimeout(1800);
        const result = await verify(page);
        console.log(result.ok && !errs.length ? "  ✓" : "  ✗", label, result.info || "", errs.join(" | "));
        await context.close();
    };
    await check("Google Fonts geblokkeerd: kaart werkt met systeemletter", { page: (p) => p.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort()) },
        async (p) => ({ ok: (await p.textContent("#slot-identity h1")) === "Peter Vondeling" && (await p.$$eval(".qa", (e) => e.length)) === 4 }));
    await check("opslag geblokkeerd (privémodus): standaardkaart, geen crash", { page: (p) => p.addInitScript(() => { Object.defineProperty(window, "localStorage", { get() { throw new DOMException("blocked", "SecurityError"); } }); }) },
        async (p) => ({ ok: (await p.textContent("#slot-identity h1")) === "Peter Vondeling" }));
    await check("minder beweging: kaart direct volledig zichtbaar, geen kanteling", { context: { reducedMotion: "reduce", viewport: { width: 1280, height: 800 } } },
        async (p) => { await p.mouse.move(500, 300); await p.mouse.move(600, 350, { steps: 4 }); await p.waitForTimeout(200);
            const v = await p.evaluate(() => ({ o: getComputedStyle(document.querySelector("#card")).opacity, t: getComputedStyle(document.querySelector("#tilt")).transform }));
            return { ok: v.o === "1" && (v.t === "none" || v.t === "matrix(1, 0, 0, 1, 0, 0)"), info: JSON.stringify(v) }; });
    await check("Android: route via Google Maps, stappen voor Android", { context: { userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36", viewport: { width: 412, height: 900 }, isMobile: true, hasTouch: true, acceptDownloads: true } },
        async (p) => { await p.tap(".qa--route"); await p.waitForTimeout(300); const href = await p.getAttribute(".qa-pop__go", "href"); await p.tap("#slot-identity h1"); await p.tap('[data-action="save-contact"]'); await p.waitForTimeout(900);
            const steps = await p.textContent(".steps"); return { ok: href.startsWith("https://www.google.com/maps/dir/") && steps.includes("Openen"), info: href.slice(0, 45) }; });
    await check("iPhone: route via Apple Maps", { context: { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
        async (p) => { await p.tap(".qa--route"); await p.waitForTimeout(300); const href = await p.getAttribute(".qa-pop__go", "href"); return { ok: href.startsWith("https://maps.apple.com/?daddr="), info: href.slice(0, 40) }; });
    await check("Instagram-browser: tip om in Safari te openen", { context: { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 312.0", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, acceptDownloads: true } },
        async (p) => { await p.tap('[data-action="save-contact"]'); await p.waitForTimeout(900); const t = await p.textContent(".notice"); return { ok: t.includes("Instagram") && t.includes("Safari"), info: t.slice(0, 60) }; });
    await check("WhatsApp-link met vooraf ingevuld bericht", {}, async (p) => { await p.click(".qa--whatsapp"); await p.waitForTimeout(300); const h = await p.getAttribute(".qa-pop__go", "href"); return { ok: h === "https://wa.me/31685421725?text=" + encodeURIComponent("Hallo Peter, ik kom via je digitale visitekaartje en heb een vraag."), info: h.slice(0, 40) }; });
    await browser.close();
})();
