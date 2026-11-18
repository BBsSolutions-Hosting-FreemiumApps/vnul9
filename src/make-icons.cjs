// App-iconen voor "Zet op beginscherm": het logo op de achtergrondkleur van de avatar.
// node make-icons.cjs <repo-met-logo.png> <doelmap> [<doelmap> ...]
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const [repo, ...targets] = process.argv.slice(2);
const logo = "data:image/png;base64," + fs.readFileSync(path.join(repo, "logo.png")).toString("base64");
const BG = "#1e293b";
// [bestand, maat, logo als deel van de maat]. Maskable: het logo blijft binnen de veilige cirkel van 80 %.
const ICONS = [["icon-192.png", 192, .68], ["icon-512.png", 512, .68], ["icon-maskable-512.png", 512, .56], ["apple-touch-icon.png", 180, .66]];
(async () => {
    const browser = await chromium.launch();
    const page = await browser.newPage({ deviceScaleFactor: 1 });
    for (const [file, size, part] of ICONS) {
        await page.setViewportSize({ width: size, height: size });
        await page.setContent(`<html><body style="margin:0"><div id="i" style="width:${size}px;height:${size}px;background:${BG};display:grid;place-items:center">
            <img src="${logo}" style="width:${Math.round(size * part)}px;height:${Math.round(size * part)}px;object-fit:contain"></div></body></html>`);
        await page.waitForTimeout(100);
        const png = await page.locator("#i").screenshot({ type: "png" });
        for (const dir of targets) fs.writeFileSync(path.join(dir, file), png);
        console.log(file, size, png.length, "bytes");
    }
    await browser.close();
})();
