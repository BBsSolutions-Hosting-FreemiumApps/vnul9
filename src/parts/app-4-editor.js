/* ==========================================================================
   14. EDITOR — de klant past zijn kaart aan en ziet het resultaat meteen
   --------------------------------------------------------------------------
   Opent via ?edit=true of via het tandwiel op de kaart. Elk veld heeft een
   data-path (bijv. "profile.firstName"); bij typen wordt die plek in
   state.config bijgewerkt en de kaart opnieuw getekend. Opslaan, resetten,
   exporteren en importeren lopen via StorageAdapter.
   ========================================================================== */
const TABS = [
    { id: "profile", label: "Profiel", icon: "user", target: "#sec-hero" },
    { id: "notice", label: "Aankondiging", icon: "megaphone", target: "#slot-notice" },
    { id: "style", label: "Stijl", icon: "palette", target: "#sec-hero" },
    { id: "contact", label: "Contact", icon: "phone", target: "#slot-quick" },
    { id: "hours", label: "Tijden", icon: "clock", target: "#slot-hours" },
    { id: "links", label: "Links", icon: "link-simple", target: "#slot-links" },
    { id: "socials", label: "Socials", icon: "share-network", target: "#slot-socials" },
    { id: "gallery", label: "Werk", icon: "images", target: "#slot-gallery" },
    { id: "business", label: "Bedrijf", icon: "buildings", target: "#slot-business" },
    { id: "more", label: "Overig", icon: "sliders-horizontal", target: "#slot-cta" }
];
const SWATCHES = ["#FFC42E", "#FB923C", "#FF6B6B", "#F0409A", "#A78BFA", "#6366F1", "#38BDF8", "#2DD4BF", "#4ADE80", "#CBD5E1"];
const COMBOS = [
    ["Drukinkt", "#FFC42E", "#F0409A"],
    ["Oceaan", "#38BDF8", "#6366F1"],
    ["Bos", "#4ADE80", "#0D9488"],
    ["Avondrood", "#FB923C", "#E11D48"],
    ["Lavendel", "#A78BFA", "#EC4899"],
    ["Koraal", "#FF6B6B", "#FFB347"],
    ["Salie", "#98C0A8", "#88B0C0"],
    ["Grafiet", "#CBD5E1", "#64748B"]
];
const sameColor = (a, b) => Color.hex(Color.parse(a)) === Color.hex(Color.parse(b));
/* Waar een afbeelding in de config staat: profielfoto en omslag bij het profiel, de achtergrond bij het thema */
const imageNode = (target) => (target === "background" ? state.config.theme.background : state.config.profile[target]);
const imagePath = (target) => (target === "background" ? "theme.background" : `profile.${target}`);
const LOCAL_NOTE = "Opslaan bewaart de kaart alleen in deze browser. Exporteer de config om hem voor iedereen te publiceren.";
/* Wat de kaart met een aankondiging doet, in gewone woorden, met een kleur: live, plan, off of warn */
function noticeStatus(item, today) {
    if (item.active === false) return ["Verborgen met het oogje", "off"];
    if (!item.text.trim()) return ["Nog geen tekst", "off"];
    if (item.from && item.to && item.to < item.from) return ["De einddatum ligt vóór de begindatum", "warn"];
    if (item.to && item.to < today) return ["Afgelopen", "off"];
    if (item.from && item.from > today) return [`Gepland vanaf ${DateKey.label(item.from)}`, "plan"];
    const shown = currentNotice(state.config, today);
    if (shown && shown !== item) return ["Wacht: er staat al een andere op de kaart", "plan"];
    return [item.to ? `Nu op de kaart, t/m ${DateKey.label(item.to)}` : "Nu op de kaart", "live"];
}

/* Verkleint een gekozen afbeelding in de browser tot een compacte data-URL (geen server nodig). */
async function compressImage(file, { maxSize, maxBytes, keepAlpha }) {
    if (!/^image\//.test(file.type) && !/\.(png|jpe?g|webp|gif|svg|avif)$/i.test(file.name)) throw new Error("Kies een afbeelding: JPG, PNG, WebP of SVG.");
    if (file.size > 20 * 1024 * 1024) throw new Error("Deze afbeelding is groter dan 20 MB.");
    const url = URL.createObjectURL(file);
    try {
        const image = await loadImage(url).catch(() => { throw new Error("Deze browser kan dit bestandstype niet lezen. Gebruik JPG, PNG of WebP."); });
        const width = image.naturalWidth || maxSize, height = image.naturalHeight || maxSize;
        const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d");
        let size = maxSize, quality = .86, dataUrl = "", transparent = false;
        for (let attempt = 0; attempt < 7; attempt++) {
            const scale = Math.min(1, size / Math.max(width, height));
            canvas.width = Math.max(1, Math.round(width * scale));
            canvas.height = Math.max(1, Math.round(height * scale));
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
            if (attempt === 0 && keepAlpha) {
                const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
                for (let i = 3; i < pixels.length && !transparent; i += 28) transparent = pixels[i] < 250;
            }
            if (transparent) {
                dataUrl = canvas.toDataURL("image/webp", quality);
                if (!dataUrl.startsWith("data:image/webp")) dataUrl = canvas.toDataURL("image/png");   // browser zonder WebP-export
            } else {
                ctx.globalCompositeOperation = "destination-over";   // wit achter eventuele doorzichtige randen
                ctx.fillStyle = "#ffffff";
                ctx.fillRect(0, 0, canvas.width, canvas.height);
                ctx.globalCompositeOperation = "source-over";
                dataUrl = canvas.toDataURL("image/jpeg", quality);
            }
            if (dataUrl.length * .75 <= maxBytes) break;
            size = Math.round(size * .82);
            quality = Math.max(.6, quality - .06);
        }
        return { dataUrl, transparent };
    } finally {
        URL.revokeObjectURL(url);
    }
}

/* Bouwstenen voor formuliervelden */
const Field = {
    text(path, label, { type = "text", placeholder = "", hint = "", max = 300, mode = "", parse = "", validate = "" } = {}) {
        let value = getPath(state.config, path);
        if (parse === "list") value = value.join(", ");
        return `
            <label class="field">
                <span class="field__label">${label}</span>
                <input class="input" type="${type}" data-path="${path}" value="${esc(value)}" placeholder="${esc(placeholder)}" maxlength="${max}"${mode ? ` inputmode="${mode}"` : ""}${parse ? ` data-parse="${parse}"` : ""}${validate ? ` data-validate="${validate}"` : ""} autocomplete="off" spellcheck="false">
                ${hint ? `<span class="field__hint">${hint}</span>` : ""}
            </label>`;
    },
    area(path, label, { rows = 3, hint = "", max = 500, parse = "" } = {}) {
        let value = getPath(state.config, path);
        if (parse === "lines") value = value.join("\n");
        return `
            <label class="field">
                <span class="field__label">${label}</span>
                <textarea class="textarea" data-path="${path}" rows="${rows}" maxlength="${max}"${parse ? ` data-parse="${parse}"` : ""}>${esc(value)}</textarea>
                ${hint ? `<span class="field__hint">${hint}</span>` : ""}
            </label>`;
    },
    range(path, label, { min = 0, max = 100, step = 1, unit = "" } = {}) {
        const value = getPath(state.config, path);
        return `
            <label class="field">
                <span class="field__label">${label}: <output data-echo="${path}">${value}</output>${unit}</span>
                <input class="range" type="range" data-path="${path}" data-parse="number" min="${min}" max="${max}" step="${step}" value="${value}">
            </label>`;
    },
    toggle(path, label, hint = "") {
        return `
            <label class="switch">
                <input type="checkbox" role="switch" data-path="${path}"${getPath(state.config, path) ? " checked" : ""}>
                <span class="switch__track"></span>
                <span class="switch__text">${label}${hint ? `<small>${hint}</small>` : ""}</span>
            </label>`;
    },
    seg(path, label, options) {
        const current = getPath(state.config, path);
        return `
            <div class="field">
                <span class="field__label">${label}</span>
                <div class="seg" role="group" aria-label="${label}">
                    ${options.map(([value, text, name]) => `<button type="button" class="seg__btn" data-action="set" data-path="${path}" data-value="${value}" aria-pressed="${current === value}">${name ? icon(name) : ""}${text}</button>`).join("")}
                </div>
            </div>`;
    },
    color(path, label) {
        const current = Color.hex(Color.parse(getPath(state.config, path)));
        return `
            <div class="field" data-color="${path}">
                <span class="field__label">${label}</span>
                <div class="swatches">
                    ${SWATCHES.map((hex) => `<button type="button" class="swatch" style="--c:${hex}" data-action="set" data-path="${path}" data-value="${hex}" aria-pressed="${sameColor(hex, current)}" aria-label="Kleur ${hex}" title="${hex}"></button>`).join("")}
                    <label class="swatch swatch--custom" title="Eigen kleur"><input type="color" data-path="${path}" value="${current}" aria-label="${label}: eigen kleur kiezen"></label>
                    <input class="input swatch-hex" type="text" data-path="${path}" data-parse="hex" value="${current}" maxlength="7" aria-label="${label} als hex-code" autocomplete="off" spellcheck="false">
                </div>
            </div>`;
    },
    /* Oogje: staat het op de kaart of tijdelijk niet (de inhoud blijft bewaard) */
    eye(path, label) {
        const on = getPath(state.config, path) !== false;
        return `<button type="button" class="eye-chip" data-action="toggle-flag" data-path="${path}" aria-pressed="${on}" title="${on ? "Staat op de kaart; klik om te verbergen" : "Verborgen; klik om te tonen"}">${icon(on ? "eye" : "eye-slash")}<span>${label}</span></button>`;
    },
    /* Waar de knop onder een vergrote foto of omslag heen gaat */
    linkTarget(kind) {
        const node = state.config.profile[kind], what = kind === "cover" ? "omslag" : "foto";
        const keys = [...new Set([...state.config.socials.filter((item) => safeUrl(item.url)).map((item) => item.platform), ...(SOCIALS[node.link] ? [node.link] : [])])].filter((key) => key !== "website");
        const options = [["", "Geen knop"], ["website", "De website"], ...keys.map((key) => [key, SOCIALS[key].label]), ["custom", "Een eigen link"]];
        return `
            <label class="field">
                <span class="field__label">Knop onder de vergrote ${what}</span>
                <select class="select" data-path="profile.${kind}.link">${options.map(([value, text]) => `<option value="${value}"${value === node.link ? " selected" : ""}>${text}</option>`).join("")}</select>
                <span class="field__hint">Een klik op de ${what} zet hem groot in beeld, met deze knop eronder.</span>
            </label>
            ${node.link === "custom" ? Field.text(`profile.${kind}.linkUrl`, "Eigen link", { type: "url", max: 2000, placeholder: "https://…" }) : ""}`;
    },
    /* Omslag: klik op het belangrijkste deel van de foto; dat blijft op elk scherm in beeld */
    focusPick() {
        const cover = state.config.profile.cover, src = safeImg(cover.base64) || safeImg(cover.url);
        if (!src) return "";
        return `
            <div class="field">
                <span class="field__label" id="focuspick-label">Uitsnede</span>
                <button type="button" class="focuspick" data-action="cover-focus" aria-labelledby="focuspick-label" aria-describedby="focuspick-hint">
                    <img src="${esc(src)}" alt="">
                    <span class="focuspick__dot" style="left:${cover.focusX}%;top:${cover.focusY}%"></span>
                </button>
                <span class="field__hint" id="focuspick-hint">Klik op het belangrijkste deel van de foto: dat blijft op elk scherm in beeld. Of gebruik de schuifjes.</span>
            </div>
            <div class="grid2">
                ${Field.range("profile.cover.focusX", "Links – rechts", { unit: "%" })}
                ${Field.range("profile.cover.focusY", "Boven – onder", { unit: "%" })}
            </div>`;
    },
    image(target, label, shape) {
        const node = imageNode(target);
        const src = safeImg(node.base64) || safeImg(node.url);
        return `
            <div class="media">
                <div class="media__preview media__preview--${shape}">${src ? `<img src="${esc(src)}" alt="">` : icon("image")}</div>
                <div class="media__actions">
                    <label class="btn btn--soft btn--sm">${icon("upload-simple")}${label}<input type="file" accept="image/*" data-upload="${target}" hidden></label>
                    ${src ? `<button type="button" class="btn btn--ghost btn--sm" data-action="remove-image" data-target="${target}">${icon("trash")}Verwijder</button>` : ""}
                </div>
            </div>`;
    }
};

const Editor = {
    el: null,
    built: false,
    isOpen: false,
    tab: "profile",
    openItem: null,      // id van de uitgeklapte link
    confirming: null,    // vraag die in de voet van de editor openstaat

    get dirty() { return JSON.stringify(state.config) !== state.savedJson; },

    /* ---------- openen en sluiten ---------- */
    async open() {
        if (this.isOpen) return;
        if (!(await Auth.canEdit())) return;
        this.el = $("#editor");
        if (!this.built) this.build();
        this.isOpen = true;
        this.confirming = null;
        document.body.classList.add("is-editing");
        document.body.classList.remove("is-peek");
        Sheets.syncInert();
        this.renderTabs();
        this.renderPanel(true);
        this.renderFoot();
        setTimeout(() => $(".editor__title", this.el).focus({ preventScroll: true }), 80);
    },

    requestClose() {
        if (this.confirming) { this.confirming = null; this.renderFoot(); return; }
        if (!this.dirty) { this.close(); return; }
        this.confirm({
            text: "Je hebt wijzigingen die nog niet zijn opgeslagen.",
            yes: "Opslaan en sluiten",
            no: "Niet opslaan",
            cancel: "Verder bewerken",
            onYes: async () => { if (await this.save()) this.close(); },
            onNo: async () => { await this.discard(); this.close(); }
        });
    },

    close() {
        this.isOpen = false;
        this.confirming = null;
        document.body.classList.remove("is-editing", "is-peek");
        Sheets.syncInert();
        /* ?edit=true uit de adresbalk halen, zodat een gekopieerde link niet in de editor opent */
        const url = new URL(location.href);
        if (url.searchParams.has(APP.editParam)) {
            url.searchParams.delete(APP.editParam);
            try { history.replaceState(null, "", url); } catch (error) { /* bijv. file://: adresbalk blijft zoals hij was */ }
        }
        const focusGear = () => { const gear = visible('[data-action="open-editor"]'); if (gear) gear.focus({ preventScroll: true }); };
        focusGear();
        /* Op een smaller computerscherm wordt de kaart weer breed terwijl het paneel wegschuift.
           Het tandwiel verhuist dan naar de regel onder de kaart: de focus gaat mee. */
        setTimeout(() => {
            const active = document.activeElement;
            if (!this.isOpen && (!active || active === document.body || !active.getClientRects().length)) focusGear();
        }, 650);
    },

    build() {
        this.built = true;
        this.el.innerHTML = `
            <div class="editor__grab" aria-hidden="true"></div>
            <header class="editor__head">
                <h2 class="editor__title" tabindex="-1">Kaart bewerken</h2>
                <span class="editor__state" id="editor-state">Opgeslagen</span>
                <button type="button" class="icon-btn icon-btn--quiet editor__peek" data-action="editor-peek" aria-label="Kaart bekijken" aria-pressed="false">${icon("caret-down")}</button>
                <button type="button" class="icon-btn icon-btn--quiet" data-action="editor-close" aria-label="Editor sluiten">${icon("x")}</button>
            </header>
            <div class="tabs" id="editor-tabs" role="tablist" aria-label="Onderdelen van de kaart"></div>
            <div class="editor__body" id="editor-body" role="tabpanel" tabindex="-1"></div>
            <footer class="editor__foot" id="editor-foot"></footer>
            <div class="sr-only" id="editor-live" aria-live="polite"></div>
            <input type="file" id="import-file" accept="application/json,.json" hidden>`;
        this.el.addEventListener("input", (event) => this.onInput(event));
        this.el.addEventListener("change", (event) => this.onChange(event));
        this.el.addEventListener("keydown", (event) => this.onKey(event));
        this.el.addEventListener("pointerdown", (event) => this.onGrip(event));
    },

    /* ---------- tekenen ---------- */
    renderTabs() {
        const bar = $("#editor-tabs");
        if (!bar.children.length) {
            bar.innerHTML = TABS.map((tab) => `<button type="button" class="tab" role="tab" data-action="editor-tab" data-tab="${tab.id}">${icon(tab.icon)}${tab.label}</button>`).join("");
        }
        $$(".tab", bar).forEach((tab) => {
            const active = tab.dataset.tab === this.tab;
            tab.setAttribute("aria-selected", String(active));
            tab.tabIndex = active ? 0 : -1;
            if (active) bar.scrollLeft = tab.offsetLeft - (bar.clientWidth - tab.offsetWidth) / 2;   // actieve tab in beeld
        });
    },

    renderPanel(fresh = false) {
        const body = $("#editor-body");
        const scroll = fresh ? 0 : body.scrollTop;
        body.innerHTML = this.panels[this.tab].call(this);
        body.scrollTop = scroll;
        body.setAttribute("aria-label", TABS.find((tab) => tab.id === this.tab).label);
        if (fresh) {
            body.classList.add("is-fresh");
            setTimeout(() => body.classList.remove("is-fresh"), 450);
        }
        if (this.tab === "style") this.loadFontPreviews();
    },

    renderFoot() {
        const foot = $("#editor-foot");
        const ask = this.confirming;
        if (ask) {
            foot.innerHTML = `
                <div class="confirm" role="group" aria-label="Bevestigen">
                    <p class="confirm__text">${esc(ask.text)}</p>
                    <div class="confirm__row">
                        <button type="button" class="btn btn--soft" data-action="confirm-no">${esc(ask.no)}</button>
                        <button type="button" class="btn ${ask.danger ? "btn--soft btn--danger" : "btn--primary"}" data-action="confirm-yes">${esc(ask.yes)}</button>
                    </div>
                    ${ask.cancel ? `<button type="button" class="btn btn--ghost btn--sm" data-action="confirm-cancel">${esc(ask.cancel)}</button>` : ""}
                </div>`;
            $('[data-action="confirm-yes"]', foot).focus();
            return;
        }
        foot.innerHTML = `
            <div class="editor__actions">
                <button type="button" class="btn btn--primary" data-action="config-save" id="save-button"></button>
                <div class="editor__data" role="group" aria-label="Configuratie">
                    <button type="button" class="btn btn--ghost btn--sm" data-action="config-export" aria-label="Exporteer config (JSON)" title="Exporteer config (JSON)">${icon("download-simple")}<span>Exporteer</span></button>
                    <button type="button" class="btn btn--ghost btn--sm" data-action="config-import" aria-label="Importeer config (JSON)" title="Importeer config (JSON)">${icon("upload-simple")}<span>Importeer</span></button>
                    <button type="button" class="btn btn--ghost btn--sm" data-action="config-reset" aria-label="Reset naar standaard" title="Reset naar standaard">${icon("arrow-counter-clockwise")}<span>Reset</span></button>
                </div>
            </div>
            ${StorageAdapter.isLocal ? `<p class="editor__note">${icon("info")}<span>${LOCAL_NOTE}</span></p>` : ""}`;
        this.syncState();
    },

    /* Toont of er nog iets op te slaan valt: in het label rechtsboven en op de opslaan-knop zelf. */
    syncState() {
        const chip = $("#editor-state"), save = $("#save-button");
        if (!chip) return;
        const dirty = this.dirty;
        chip.textContent = dirty ? "Niet opgeslagen" : "Opgeslagen";
        chip.classList.toggle("is-dirty", dirty);
        if (save && save.dataset.dirty !== String(dirty)) {
            save.dataset.dirty = String(dirty);
            save.disabled = !dirty;
            save.innerHTML = dirty ? `${icon("floppy-disk")}Opslaan` : `${icon("check")}Opgeslagen`;
        }
    },

    /* Het lettertype-overzicht toont elke naam in zijn eigen letter; daarvoor volstaat een klein deel van elk font. */
    loadFontPreviews() {
        if ($("#font-previews")) return;
        const families = ["Bricolage+Grotesque", "Plus+Jakarta+Sans", "Sora", "Outfit", "Space+Grotesk", "Manrope", "Fraunces", "Playfair+Display"];
        const letters = Array.from(new Set(Object.values(FONTS).map((font) => font.label).join(""))).join("");
        const link = document.createElement("link");
        link.id = "font-previews";
        link.rel = "stylesheet";
        link.href = `https://fonts.googleapis.com/css2?${families.map((family) => `family=${family}:wght@700`).join("&")}&text=${encodeURIComponent(letters)}&display=swap`;
        document.head.insertBefore(link, $("#font-link"));   // vóór het hoofdlettertype, zodat dat voorrang houdt
    },

    /* Laat op de kaart zien waar de klant aan werkt. */
    reveal(selector) {
        let node = $(selector);
        if (!node || node.hidden) node = $("#sec-hero");
        node.scrollIntoView({ behavior: Platform.reducedMotion.matches ? "auto" : "smooth", block: "start" });
        node.classList.remove("is-spotlit");
        void node.offsetWidth;   // animatie opnieuw laten starten
        node.classList.add("is-spotlit");
        setTimeout(() => node.classList.remove("is-spotlit"), 1500);
    },

    /* ---------- panelen per tabblad ---------- */
    panels: {
        profile() {
            return `
                <div class="grid2">
                    ${Field.text("profile.firstName", "Voornaam", { max: 60 })}
                    ${Field.text("profile.lastName", "Achternaam", { max: 60 })}
                </div>
                ${Field.text("profile.company", "Bedrijfsnaam", { max: 80 })}
                ${Field.text("profile.jobTitle", "Functietitel", { max: 80 })}
                ${Field.area("profile.tagline", "Slogan", { rows: 1, max: 120, hint: "Enter = nieuwe regel op de kaart" })}
                <div class="eyes">${Field.eye("visible.tagline", "Slogan op de kaart")}</div>
                ${Field.area("profile.bio", "Korte bio", { rows: 3, max: 400, hint: "Optioneel. Komt onder de slogan te staan." })}
                <div class="eyes">${Field.eye("visible.bio", "Bio op de kaart")}</div>
                <fieldset class="fieldset">
                    <legend>Profielfoto of logo</legend>
                    ${Field.image("photo", "Kies afbeelding", "avatar")}
                    ${Field.text("profile.photo.url", "Of een afbeeldings-URL", { type: "url", placeholder: "https://…", max: 2000 })}
                    <div class="grid2">
                        ${Field.seg("profile.photo.shape", "Vorm", [["circle", "Rond"], ["rounded", "Afgerond"]])}
                        ${Field.seg("profile.photo.fit", "Uitsnede", [["cover", "Vullend"], ["contain", "Passend"]])}
                    </div>
                    ${state.config.profile.photo.fit === "contain" ? Field.color("profile.photo.background", "Kleur achter het logo") : ""}
                    ${Field.linkTarget("photo")}
                </fieldset>
                <fieldset class="fieldset">
                    <legend>Omslagafbeelding</legend>
                    ${Field.image("cover", "Kies omslag", "cover")}
                    ${Field.text("profile.cover.url", "Of een afbeeldings-URL", { type: "url", placeholder: "https://…", max: 2000, hint: "Op een computer loopt de omslag over de hele breedte; kies dus een brede foto. Geen omslag? Dan tekent de kaart inktvlakken in je merkkleuren." })}
                    ${Field.focusPick()}
                    <div class="eyes">${Field.eye("visible.cover", "Omslagfoto op de kaart")}</div>
                    ${Field.linkTarget("cover")}
                </fieldset>`;
        },

        notice() {
            const items = state.config.announcements, today = Hours.now(state.config.hours.timezone).date;
            return `
                <p class="panel__lead">Een opvallend label bovenaan je kaart, voor een actie, vakantie of nieuws. Met een begin- en einddatum verschijnt en verdwijnt het vanzelf. Staan er meer klaar, dan toont de kaart de eerste die geldt.</p>
                ${items.length ? `<ol class="list" data-list="announcements">${items.map((item, i) => this.noticeItem(item, i, today)).join("")}</ol>` : '<p class="empty">Nog geen aankondiging. Voeg er een toe, of plan er alvast een voor later.</p>'}
                <button type="button" class="btn btn--soft btn--block" data-action="list-add" data-list="announcements">${icon("plus")}Aankondiging toevoegen</button>
                <p class="field__hint">Tip: zet een vakantie ook bij <strong>Tijden</strong>. Dan staat de kaart die dagen vanzelf op gesloten.</p>`;
        },

        style() {
            const theme = state.config.theme, bg = theme.background;
            return `
                ${Field.seg("theme.mode", "Standaardweergave", [["dark", "Donker", "moon"], ["light", "Licht", "sun"], ["warm", "Warm", "sun-horizon"], ["auto", "Systeem", "circle-half"]])}
                <div class="field">
                    <span class="field__label">Kaartstijl</span>
                    <div class="options">
                        ${[["glass", "Glas"], ["bento", "Bento"], ["minimal", "Minimaal"]].map(([value, label]) => `
                            <button type="button" class="option" data-action="set" data-path="theme.cardStyle" data-value="${value}" aria-pressed="${theme.cardStyle === value}">
                                <span class="option__art option__art--${value}"><i></i><i></i><i></i></span>${label}
                            </button>`).join("")}
                    </div>
                </div>
                <div class="field">
                    <span class="field__label">Indeling op een groot scherm</span>
                    <div class="options options--2">
                        ${[["landscape", "Liggend", "Twee kolommen, omslag bovenaan"], ["wide", "Breed", "Alles onder elkaar"]].map(([value, label, note]) => `
                            <button type="button" class="option" data-action="set" data-path="theme.desktopLayout" data-value="${value}" aria-pressed="${theme.desktopLayout === value}">
                                <span class="option__art option__art--${value}"><i></i><i></i><i></i></span>${label}<small>${note}</small>
                            </button>`).join("")}
                    </div>
                    <span class="field__hint">De kaart is op een computer twee keer zo breed. Op een telefoon staat alles altijd onder elkaar.</span>
                </div>
                <div class="field">
                    <span class="field__label">Kleurcombinaties</span>
                    <div class="combos">
                        ${COMBOS.map(([name, a, b]) => `
                            <button type="button" class="combo" data-action="combo" data-a="${a}" data-b="${b}" aria-pressed="${sameColor(a, theme.primary) && sameColor(b, theme.secondary)}" style="--a:${a};--b:${b}">
                                <span class="combo__inks"><i></i><i></i></span>${name}
                            </button>`).join("")}
                    </div>
                </div>
                ${Field.color("theme.primary", "Primaire kleur")}
                ${Field.color("theme.secondary", "Secundaire kleur")}
                <div class="field">
                    <span class="field__label">Lettertype</span>
                    <div class="fonts">
                        ${Object.entries(FONTS).map(([key, font]) => `
                            <button type="button" class="font-option" data-action="set" data-path="theme.font" data-value="${key}" aria-pressed="${theme.font === key}">
                                <b style="font-family:${esc(font.display)}, ${esc(FONT_FALLBACK)}">${font.label}</b><span>${font.note}</span>
                            </button>`).join("")}
                    </div>
                </div>
                <fieldset class="fieldset">
                    <legend>Achtergrond</legend>
                    <p class="field__hint">Vooral zichtbaar op een computer. Op een telefoon zie je alleen de randen.</p>
                    ${Field.seg("theme.background.mode", "Soort achtergrond", [["ink", "Standaard"], ["color", "Kleur"], ["photo", "Foto"]])}
                    ${bg.mode === "color" ? Field.color("theme.background.color", "Achtergrondkleur") : ""}
                    ${bg.mode === "photo" ? `
                        ${Field.image("background", "Kies foto", "wide")}
                        ${Field.text("theme.background.url", "Of een afbeeldings-URL", { type: "url", placeholder: "https://… of achtergrond.jpg", max: 2000 })}
                        ${Field.range("theme.background.dim", "Foto dimmen", { min: 0, max: 80, unit: "%" })}
                        ${Field.range("theme.background.blur", "Foto vervagen", { min: 0, max: 24, unit: " px" })}
                        <p class="field__hint">Een rustige foto werkt het best. Door te dimmen blijft de kaart goed leesbaar.</p>` : ""}
                </fieldset>`;
        },

        contact() {
            return `
                <fieldset class="fieldset">
                    <legend>Knoppen op de kaart</legend>
                    <p class="field__hint">Sleep aan de greep (of gebruik de pijltjestoetsen) om de volgorde te wijzigen, net als bij de socials. Met het oogje zet je een knop tijdelijk uit; de gegevens blijven bewaard.</p>
                    <ol class="list" data-list="contact.order">${state.config.contact.order.map((key, i) => this.orderItem(key, i)).join("")}</ol>
                </fieldset>
                ${Field.text("contact.phone", "Telefoon", { type: "tel", placeholder: "+31612345678", max: 40, validate: "phone", hint: "Internationaal formaat: begin met + en de landcode." })}
                <fieldset class="fieldset">
                    <legend>WhatsApp</legend>
                    ${Field.text("contact.whatsapp.number", "Nummer", { type: "tel", placeholder: "+31612345678", max: 40, validate: "phone" })}
                    ${Field.area("contact.whatsapp.message", "Vooraf ingevuld bericht", { rows: 2, hint: "Staat klaar in WhatsApp; de bezoeker kan het nog aanpassen." })}
                </fieldset>
                ${Field.text("contact.email.address", "E-mailadres", { type: "email", placeholder: "naam@bedrijf.nl", max: 120 })}
                ${Field.text("contact.email.subject", "Onderwerp van de e-mail", { max: 150, placeholder: "Optioneel" })}
                ${Field.text("contact.website", "Website", { type: "url", placeholder: "https://…", max: 2000 })}
                <fieldset class="fieldset">
                    <legend>Adres</legend>
                    ${Field.text("contact.address.street", "Straat en huisnummer", { max: 120 })}
                    <div class="grid2">
                        ${Field.text("contact.address.postalCode", "Postcode", { max: 20 })}
                        ${Field.text("contact.address.city", "Plaats", { max: 80 })}
                    </div>
                    ${Field.text("contact.address.country", "Land", { max: 60 })}
                    ${Field.text("contact.address.googleMapsUrl", "Google Maps-link", { type: "url", placeholder: "Leeg = automatisch", max: 2000 })}
                    ${Field.text("contact.address.appleMapsUrl", "Apple Maps-link", { type: "url", placeholder: "Leeg = automatisch", max: 2000 })}
                </fieldset>`;
        },

        hours() {
            return `
                <div class="eyes">${Field.eye("hours.show", "Openingstijden op de kaart")}</div>
                <div class="stack">
                    ${state.config.hours.days.map((day, i) => `
                        <div class="dayrow${day.closed ? " is-closed" : ""}">
                            <span class="dayrow__day">${DAY_SHORT[i]}</span>
                            <input class="input" type="time" data-path="hours.days.${i}.open" value="${day.open}" aria-label="${DAY_LONG[i]}: open vanaf">
                            <span class="dayrow__dash" aria-hidden="true">–</span>
                            <input class="input" type="time" data-path="hours.days.${i}.close" value="${day.close}" aria-label="${DAY_LONG[i]}: open tot">
                            <label class="switch" title="Open op ${DAY_LONG[i]}">
                                <input type="checkbox" role="switch" data-path="hours.days.${i}.closed" data-invert="true"${day.closed ? "" : " checked"} aria-label="Open op ${DAY_LONG[i]}">
                                <span class="switch__track"></span>
                            </label>
                        </div>`).join("")}
                </div>
                <p class="field__hint">Schakelaar uit = die dag gesloten. Sluit je na middernacht, vul dan gewoon de sluitingstijd in.</p>
                ${Field.toggle("hours.holidays", "Dicht op officiële feestdagen", "Nieuwjaarsdag, Pasen, Koningsdag, Hemelvaart, Pinksteren en Kerst. Elk jaar vanzelf.")}
                <fieldset class="fieldset">
                    <legend>Vakantie en afwijkende dagen</legend>
                    <p class="field__hint">Bijvoorbeeld een vakantie of een dag met andere tijden. Dit gaat voor de feestdagen. Laat “tot en met” leeg voor één dag.</p>
                    ${state.config.hours.exceptions.map((item, i) => `
                        <div class="exrow${item.closed ? " is-closed" : ""}">
                            <div class="exrow__dates">
                                <label class="field"><span class="field__label">Van</span><input class="input" type="date" data-path="hours.exceptions.${i}.from" value="${esc(item.from)}"></label>
                                <label class="field"><span class="field__label">Tot en met</span><input class="input" type="date" data-path="hours.exceptions.${i}.to" value="${esc(item.to)}"></label>
                            </div>
                            ${Field.text(`hours.exceptions.${i}.note`, "Omschrijving", { max: 40, placeholder: "Bijv. Zomervakantie" })}
                            <div class="dayrow exrow__times">
                                <span class="dayrow__day">Open</span>
                                <input class="input" type="time" data-path="hours.exceptions.${i}.open" value="${item.open}" aria-label="Open vanaf">
                                <span class="dayrow__dash" aria-hidden="true">–</span>
                                <input class="input" type="time" data-path="hours.exceptions.${i}.close" value="${item.close}" aria-label="Open tot">
                                <label class="switch" title="Open op deze dag(en)">
                                    <input type="checkbox" role="switch" data-path="hours.exceptions.${i}.closed" data-invert="true"${item.closed ? "" : " checked"} aria-label="Open op deze dag(en)">
                                    <span class="switch__track"></span>
                                </label>
                            </div>
                            <button type="button" class="btn btn--soft btn--sm btn--danger" data-action="exception-remove" data-index="${i}">${icon("trash")}Verwijder</button>
                        </div>`).join("")}
                    <button type="button" class="btn btn--soft btn--block" data-action="exception-add">${icon("plus")}Periode toevoegen</button>
                </fieldset>`;
        },

        links() {
            const links = state.config.links, more = state.config.moreLinks;
            return `
                <p class="panel__lead">Knoppen op je kaart. Sleep aan de greep om de volgorde te wijzigen; de ster geeft een knop je accentkleur.</p>
                ${links.length ? `<ol class="list" data-list="links">${links.map((link, i) => this.linkItem(link, i, "links")).join("")}</ol>` : '<p class="empty">Nog geen links. Voeg je eerste knop toe.</p>'}
                <button type="button" class="btn btn--soft btn--block" data-action="list-add" data-list="links">${icon("plus")}Link toevoegen</button>
                <fieldset class="fieldset">
                    <legend>Offerteformulier</legend>
                    <p class="field__hint">Voor een link met de schakelaar <strong>Opent het offerteformulier</strong>.</p>
                    ${Field.area("quote.products", "Keuzes bij “Wat wil je laten maken?”", { rows: 7, max: 900, parse: "lines", hint: "Eén per regel. Leeg = bezoekers typen het zelf." })}
                </fieldset>
                <fieldset class="fieldset">
                    <legend>Uitklapbare links</legend>
                    <p class="field__hint">Eén knop die openklapt met extra websites, zoals tips of partners. Met het oogje kies je welke websites op de kaart staan; de rest staat klaar. Geen websites = de knop verdwijnt van de kaart.</p>
                    ${Field.text("labels.moreLinks", "Titel van de knop", { max: 40 })}
                    <div class="eyes">${Field.eye("visible.moreLinks", "Knop Handige links op de kaart")}</div>
                    ${more.length ? `<ol class="list" data-list="moreLinks">${more.map((link, i) => this.linkItem(link, i, "moreLinks")).join("")}</ol>` : '<p class="empty">Nog geen websites. De knop staat niet op de kaart.</p>'}
                    <button type="button" class="btn btn--soft btn--block" data-action="list-add" data-list="moreLinks">${icon("plus")}Website toevoegen</button>
                </fieldset>`;
        },

        socials() {
            const socials = state.config.socials;
            return `
                <p class="panel__lead">Iconen onderaan je kaart. Plak de volledige link naar je profiel.</p>
                ${socials.length ? `<ol class="list" data-list="socials">${socials.map((social, i) => `
                    <li class="item item--social${social.active === false ? " is-off" : ""}">
                        <div class="item__bar">
                            <button type="button" class="item__grip" data-grip aria-label="Verplaats ${esc(SOCIALS[social.platform].label)}: sleep of gebruik de pijltjestoetsen">${icon("dots-six-vertical")}</button>
                            <select class="select" data-path="socials.${i}.platform" aria-label="Platform">
                                ${Object.entries(SOCIALS).map(([key, meta]) => `<option value="${key}"${key === social.platform ? " selected" : ""}>${meta.label}</option>`).join("")}
                            </select>
                            <button type="button" class="item__star item__eye" data-action="item-active" data-list="socials" data-index="${i}" aria-pressed="${social.active !== false}" aria-label="${esc(SOCIALS[social.platform].label)} tonen op de kaart" title="${social.active !== false ? "Staat op de kaart" : "Staat niet op de kaart"}">${icon(social.active !== false ? "eye" : "eye-slash")}</button>
                            <button type="button" class="item__del" data-action="item-remove" data-list="socials" data-index="${i}" aria-label="Verwijder ${esc(SOCIALS[social.platform].label)}">${icon("trash")}</button>
                            <input class="input" type="url" data-path="socials.${i}.url" value="${esc(social.url)}" placeholder="https://…" maxlength="2000" aria-label="Link naar je profiel" autocomplete="off" spellcheck="false">
                        </div>
                    </li>`).join("")}</ol>` : '<p class="empty">Nog geen social media toegevoegd.</p>'}
                <button type="button" class="btn btn--soft btn--block" data-action="list-add" data-list="socials">${icon("plus")}Social toevoegen</button>
                <fieldset class="fieldset">
                    <legend>Reviews</legend>
                    <div class="eyes">${Field.eye("reviews.show", "Reviewknop op de kaart")}</div>
                    ${Field.text("reviews.label", "Tekst op de knop", { max: 60 })}
                    ${Field.text("reviews.url", "Link naar je reviews", { type: "url", max: 2000, placeholder: "Leeg = je bedrijf op Google Maps", hint: "Het beste: in Google Bedrijfsprofiel op <strong>Vraag om reviews</strong> tikken en die link hier plakken (bijv. https://g.page/r/…/review). Dan opent meteen het venster om een review te schrijven." })}
                </fieldset>`;
        },

        /* Ons werk: foto's uploaden of een adres invullen, bijschrift, volgorde */
        gallery() {
            const photos = state.config.gallery;
            return `
                <p class="panel__lead">Foto's van werk dat je hebt gemaakt. Ze staan als rij op je kaart; een tik zet ze groot in beeld. Maximaal 12, sleep aan de greep om de volgorde te wijzigen.</p>
                ${Field.text("labels.gallery", "Titel", { max: 40 })}
                <div class="eyes">${Field.eye("visible.gallery", "Ons werk op de kaart")}</div>
                ${photos.length ? `<ol class="list" data-list="gallery">${photos.map((item, i) => this.photoItem(item, i)).join("")}</ol>` : `<p class="empty">Nog geen foto's. Zolang de lijst leeg is, staat er niets op de kaart.</p>`}
                <label class="btn btn--primary btn--block">${icon("upload-simple")}Foto's uploaden<input type="file" accept="image/*" multiple data-upload="gallery" hidden></label>
                <button type="button" class="btn btn--soft btn--block" data-action="list-add" data-list="gallery">${icon("link-simple")}Foto via een adres</button>
                <p class="field__hint">Geüploade foto's worden verkleind en in je kaart bewaard. Veel foto's maken de kaart zwaarder: zet ze liever als bestand naast de kaart (bijvoorbeeld <code>werk-1.jpg</code>) en kies <strong>Foto via een adres</strong>.</p>`;
        },

        business() {
            return `
                <p class="panel__lead">Handig voor facturen en zakelijke klanten. Lege velden blijven weg van de kaart.</p>
                <div class="eyes">${Field.eye("business.show", "Bedrijfsgegevens op de kaart")}</div>
                ${Field.text("business.kvk", "KvK-nummer", { max: 40, mode: "numeric" })}
                ${Field.text("business.vat", "Btw-nummer", { max: 40, placeholder: "NL000000000B00" })}
                ${Field.text("business.iban", "IBAN", { max: 50, placeholder: "NL00 BANK 0000 0000 00" })}`;
        },

        more() {
            return `
                ${Field.text("labels.saveContact", "Tekst op de hoofdknop", { max: 40 })}
                ${Field.text("labels.saveHint", "Uitleg onder de hoofdknop", { max: 120 })}
                <div class="eyes">${Field.eye("visible.saveHint", "Uitleg op de kaart")}</div>
                ${Field.area("vcard.note", "Notitie in het contactbestand", { rows: 2, hint: "De openingstijden worden er automatisch achter gezet." })}
                ${Field.text("vcard.categories", "Categorieën in het contactbestand", { parse: "list", max: 300, hint: "Gescheiden door komma's." })}
                ${Field.text("options.shareUrl", "Adres om te delen", { type: "url", max: 2000, placeholder: "Leeg = het adres van deze pagina", hint: "Vul dit in als je kaart via een eigen domein bereikbaar is." })}
                ${Field.toggle("options.showTextSize", "Toon de lettergrootte-knoppen", "A, A+ en A++ onderaan de kaart.")}
                ${Field.toggle("options.showEditButton", "Toon het tandwiel op de kaart", "Uit? Dan open je de editor met ?edit=true achter het adres.")}
                ${Field.toggle("options.cookieNotice", "Toon de cookiemelding", "Na 14 seconden, één keer per bezoeker. De kaart plaatst geen tracking-cookies.")}
                <div class="eyes">${Field.eye("visible.handoff", "QR-code onder de kaart (computer)")}</div>
                <fieldset class="fieldset">
                    <legend>Statistiek (zonder cookies)</legend>
                    <p class="field__hint">Zie hoe vaak je kaart bekeken wordt en waarop mensen tikken: WhatsApp, bellen, offerte, social media. Anoniem en zonder cookies. Tijdens het bewerken, en bij bezoekers die ‘niet volgen’ aan hebben, telt hij niet. Werkt na opslaan en opnieuw laden.</p>
                    <label class="field">
                        <span class="field__label">Dienst</span>
                        <select class="select" data-path="stats.provider">${[["", "Uit"], ["goatcounter", "GoatCounter (gratis)"], ["umami", "Umami Cloud (gratis tot 100.000 per maand)"]].map(([value, text]) => `<option value="${value}"${state.config.stats.provider === value ? " selected" : ""}>${text}</option>`).join("")}</select>
                    </label>
                    ${state.config.stats.provider === "goatcounter" ? Field.text("stats.site", "Je GoatCounter-code", { max: 200, placeholder: "funbedrukkingen", hint: "Maak een gratis account op goatcounter.com. De code is het eerste deel van je adres: <strong>code</strong>.goatcounter.com." }) : ""}
                    ${state.config.stats.provider === "umami" ? Field.text("stats.site", "Website-ID", { max: 200, placeholder: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx", hint: "Maak een gratis account op umami.is, voeg je website toe en kopieer de website-ID." }) : ""}
                </fieldset>
                <fieldset class="fieldset">
                    <legend>Configuratie</legend>
                    <p class="field__hint">${StorageAdapter.isLocal ? LOCAL_NOTE : "Maak een reservekopie of zet deze kaart over naar een ander profiel."}</p>
                    <div class="stack">
                        <button type="button" class="btn btn--soft btn--block" data-action="config-export">${icon("download-simple")}Exporteer config (JSON)</button>
                        <button type="button" class="btn btn--soft btn--block" data-action="config-import">${icon("upload-simple")}Importeer config (JSON)</button>
                        <button type="button" class="btn btn--soft btn--block btn--danger" data-action="config-reset">${icon("arrow-counter-clockwise")}Reset naar standaard</button>
                    </div>
                </fieldset>`;
        }
    },

    noticeItem(item, i, today) {
        const [status, tone] = noticeStatus(item, today);
        const options = [["", "Niets (alleen tekst)"], ["quote", "Opent het offerteformulier"], ["website", "Naar de website"], ["custom", "Naar een eigen link"]];
        return `
            <li class="item item--notice${item.active === false ? " is-off" : ""}">
                <div class="item__bar">
                    <button type="button" class="item__grip" data-grip aria-label="Verplaats aankondiging ${i + 1}: sleep of gebruik de pijltjestoetsen">${icon("dots-six-vertical")}</button>
                    <input class="input" type="text" data-path="announcements.${i}.text" value="${esc(item.text)}" maxlength="120" placeholder="Bijv. Kerstactie: 10% op relatiegeschenken" aria-label="Tekst van aankondiging ${i + 1}" autocomplete="off">
                    <button type="button" class="item__star item__eye" data-action="item-active" data-list="announcements" data-index="${i}" aria-pressed="${item.active !== false}" aria-label="Aankondiging ${i + 1} tonen op de kaart" title="${item.active !== false ? "Staat aan" : "Staat uit"}">${icon(item.active !== false ? "eye" : "eye-slash")}</button>
                    <button type="button" class="item__del" data-action="item-remove" data-list="announcements" data-index="${i}" aria-label="Verwijder aankondiging ${i + 1}">${icon("trash")}</button>
                </div>
                <div class="notice-edit">
                    <div class="exrow__dates">
                        <label class="field"><span class="field__label">Vanaf</span><input class="input" type="date" data-path="announcements.${i}.from" value="${esc(item.from)}"></label>
                        <label class="field"><span class="field__label">Tot en met</span><input class="input" type="date" data-path="announcements.${i}.to" value="${esc(item.to)}"></label>
                    </div>
                    <label class="field"><span class="field__label">Bij een klik</span><select class="select" data-path="announcements.${i}.link">${options.map(([value, text]) => `<option value="${value}"${item.link === value ? " selected" : ""}>${text}</option>`).join("")}</select></label>
                    ${item.link === "custom" ? Field.text(`announcements.${i}.linkUrl`, "Link", { type: "url", max: 2000, placeholder: "https://…" }) : ""}
                    <span class="status-chip status-chip--${tone}" data-chip>${status}</span>
                </div>
            </li>`;
    },

    /* De statusregels bijwerken zonder het paneel te vervangen (de cursor blijft staan) */
    noticeChips() {
        const today = Hours.now(state.config.hours.timezone).date;
        $$('[data-list="announcements"] > .item', this.el).forEach((node, i) => {
            const item = state.config.announcements[i], chip = $("[data-chip]", node);
            if (!item || !chip) return;
            const [text, tone] = noticeStatus(item, today);
            chip.textContent = text;
            chip.className = `status-chip status-chip--${tone}`;
        });
    },

    /* Uitsnede van de omslag: klik op de foto zet het middelpunt */
    setFocus(button, event) {
        const image = $("img", button);
        if (!image || !event || event.detail === 0) return;   // toetsenbord: de schuifjes eronder
        const rect = image.getBoundingClientRect(), cover = state.config.profile.cover;
        cover.focusX = clamp(Math.round(((event.clientX - rect.left) / rect.width) * 100), 0, 100);
        cover.focusY = clamp(Math.round(((event.clientY - rect.top) / rect.height) * 100), 0, 100);
        this.syncFocus();
        this.changed("profile.cover.focusX");
    },
    syncFocus() {
        const cover = state.config.profile.cover, dot = $(".focuspick__dot", this.el);
        if (dot) { dot.style.left = `${cover.focusX}%`; dot.style.top = `${cover.focusY}%`; }
        ["focusX", "focusY"].forEach((key) => {
            const path = `profile.cover.${key}`;
            $$(`input[data-path="${path}"]`, this.el).forEach((input) => { if (Number(input.value) !== cover[key]) input.value = cover[key]; });
            $$(`[data-echo="${path}"]`, this.el).forEach((node) => { node.textContent = cover[key]; });
        });
    },

    /* Een contactknop in de lijst: greep, icoon in de eigen kleur, naam en oogje */
    orderItem(key) {
        const meta = QUICK[key], c = state.config.contact, on = c.buttons[key] !== false, path = `contact.buttons.${key}`;
        const has = { call: !!digits(c.phone), whatsapp: !!digits(c.whatsapp.number), mail: !!c.email.address.trim(), route: !!(c.address.street || c.address.city) }[key];
        return `
            <li class="item item--order${on ? "" : " is-off"}">
                <div class="item__bar">
                    <button type="button" class="item__grip" data-grip aria-label="Verplaats ${meta.label}: sleep of gebruik de pijltjestoetsen">${icon("dots-six-vertical")}</button>
                    <span class="order__ico" style="background:${meta.color}" aria-hidden="true">${icon(meta.icon)}</span>
                    <span class="order__text"><strong>${meta.label}</strong>${has ? "" : "<small>Nog niet ingevuld, dus niet op de kaart</small>"}</span>
                    <button type="button" class="item__star item__eye" data-action="toggle-flag" data-path="${path}" aria-pressed="${on}" aria-label="${meta.label} op de kaart" title="${on ? "Staat op de kaart; klik om te verbergen" : "Verborgen; klik om te tonen"}">${icon(on ? "eye" : "eye-slash")}</button>
                </div>
            </li>`;
    },

    photoItem(item, i) {
        const src = safeImg(item.base64) || safeImg(item.url);
        return `
            <li class="item item--photo${item.active === false ? " is-off" : ""}">
                <div class="item__bar">
                    <button type="button" class="item__grip" data-grip aria-label="Verplaats foto ${i + 1}: sleep of gebruik de pijltjestoetsen">${icon("dots-six-vertical")}</button>
                    <span class="photo-thumb">${src ? `<img src="${esc(src)}" alt="">` : icon("image")}</span>
                    <input class="input" type="text" data-path="gallery.${i}.caption" value="${esc(item.caption)}" placeholder="Bijschrift (optioneel)" maxlength="120" aria-label="Bijschrift bij foto ${i + 1}" autocomplete="off">
                    <button type="button" class="item__star item__eye" data-action="item-active" data-list="gallery" data-index="${i}" aria-pressed="${item.active !== false}" aria-label="Foto ${i + 1} tonen op de kaart" title="${item.active !== false ? "Staat op de kaart" : "Staat niet op de kaart"}">${icon(item.active !== false ? "eye" : "eye-slash")}</button>
                    <button type="button" class="item__del" data-action="item-remove" data-list="gallery" data-index="${i}" aria-label="Verwijder foto ${i + 1}">${icon("trash")}</button>
                    ${item.base64 ? "" : `<input class="input photo-url" type="url" data-path="gallery.${i}.url" value="${esc(item.url)}" placeholder="werk-1.jpg of https://…" maxlength="2000" aria-label="Adres van foto ${i + 1}" autocomplete="off" spellcheck="false">`}
                </div>
            </li>`;
    },

    linkItem(link, i, list) {
        const open = this.openItem === link.id;
        const name = link.title || "link";
        const main = list === "links";   // de gewone knoppen hebben ook uitlichten en een popover
        return `
            <li class="item${open ? " is-open" : ""}${link.active === false ? " is-off" : ""}">
                <div class="item__bar">
                    <button type="button" class="item__grip" data-grip aria-label="Verplaats ${esc(name)}: sleep of gebruik de pijltjestoetsen">${icon("dots-six-vertical")}</button>
                    <button type="button" class="item__main" data-action="item-toggle" data-id="${esc(link.id)}" aria-expanded="${open}">
                        <span class="item__ico">${icon(link.icon)}</span>
                        <span class="item__text">
                            <span class="item__title" data-echo="${list}.${i}.title" data-empty="Naamloze link">${esc(link.title) || "Naamloze link"}</span>
                            <span class="item__sub" data-echo="${list}.${i}.url" data-empty="Nog geen adres">${esc(link.url) || "Nog geen adres"}</span>
                        </span>
                        ${icon("caret-down", "item__caret")}
                    </button>
                    ${main ? `<button type="button" class="item__star" data-action="link-featured" data-index="${i}" aria-pressed="${link.featured}" aria-label="Uitlichten" title="Uitlichten">${icon(link.featured ? "star-fill" : "star")}</button>` : ""}
                    <button type="button" class="item__star item__eye" data-action="item-active" data-list="${list}" data-index="${i}" aria-pressed="${link.active !== false}" aria-label="Tonen op de kaart" title="${link.active !== false ? "Staat op de kaart" : "Staat niet op de kaart"}">${icon(link.active !== false ? "eye" : "eye-slash")}</button>
                </div>
                ${open ? `
                    <div class="item__body">
                        ${Field.area(`${list}.${i}.title`, "Titel", { rows: 1, max: 80, hint: "Enter = nieuwe regel op de kaart" })}
                        ${Field.area(`${list}.${i}.subtitle`, "Ondertitel", { rows: 1, max: 120 })}
                        ${Field.text(`${list}.${i}.url`, "Adres (URL)", { type: "url", max: 2000, placeholder: "https://…" })}
                        ${main ? Field.toggle(`links.${i}.popover`, "Eerst een venster met de link", "Met “Open website” en “Kopieer”, zoals bij e-mail.") : ""}
                        ${main ? Field.toggle(`links.${i}.quote`, "Opent het offerteformulier", "Een paar vragen in de kaart; de aanvraag gaat via WhatsApp of mail. Het adres hierboven blijft als uitwijk.") : ""}
                        <div class="field">
                            <span class="field__label">Icoon</span>
                            <div class="iconpick" role="group" aria-label="Icoon">
                                ${LINK_ICONS.map((key) => `<button type="button" class="iconpick__btn" data-action="icon-pick" data-list="${list}" data-index="${i}" data-icon="${key}" aria-pressed="${link.icon === key}" aria-label="${key}" title="${key}">${icon(key)}</button>`).join("")}
                            </div>
                        </div>
                        <div class="item__row">
                            <button type="button" class="btn btn--soft btn--sm" data-action="item-move" data-list="${list}" data-index="${i}" data-dir="-1"${i === 0 ? " disabled" : ""}>${icon("arrow-up")}Omhoog</button>
                            <button type="button" class="btn btn--soft btn--sm" data-action="item-move" data-list="${list}" data-index="${i}" data-dir="1"${i === state.config[list].length - 1 ? " disabled" : ""}>${icon("arrow-down")}Omlaag</button>
                            <button type="button" class="btn btn--soft btn--sm btn--danger" data-action="item-remove" data-list="${list}" data-index="${i}">${icon("trash")}Verwijder</button>
                        </div>
                    </div>` : ""}
            </li>`;
    },

    /* ---------- invoer verwerken ---------- */
    /* Na elke wijziging: thema en kaart bijwerken en de status "niet opgeslagen" tonen. */
    changed(path = "") {
        if (path.startsWith("theme.")) {
            if (path === "theme.mode") { state.ui.mode = null; Prefs.save(); }   // de nieuwe standaard moet meteen zichtbaar zijn
            Theme.apply();
        }
        Card.render();
        if (path.startsWith("profile.photo")) VCard.preparePhotoSoon();
        this.syncState();
    },

    onInput(event) {
        const input = event.target, path = input.dataset.path;
        if (!path) return;
        let value = input.value;
        if (input.type === "checkbox") value = input.dataset.invert ? !input.checked : input.checked;
        else if (input.type === "time" && !value) return;                       // leeggemaakt tijdveld: vorige tijd blijft staan
        else if (input.dataset.parse === "list") value = value.split(",").map((part) => part.trim()).filter(Boolean);
        else if (input.dataset.parse === "lines") value = value.split("\n").map((part) => part.trim()).filter(Boolean);
        else if (input.dataset.parse === "number") value = Number(value);
        else if (input.dataset.parse === "hex") {
            const valid = /^#[0-9a-f]{6}$/i.test(value.trim());
            input.classList.toggle("is-invalid", !valid);
            if (!valid) return;
            value = value.trim();
        }
        if (input.dataset.validate === "phone") input.classList.toggle("is-invalid", !!value.trim() && !/^\+\d[\d\s().-]{6,}$/.test(value.trim()));
        setPath(state.config, path, value);

        /* Kleine bijwerkingen in de editor zelf, zonder het hele paneel te vervangen (de cursor blijft staan) */
        $$(`[data-echo="${path}"]`, this.el).forEach((node) => { node.textContent = value === "" || value == null ? node.dataset.empty || "" : String(value); });
        const colorField = input.closest("[data-color]");
        if (colorField) {
            $$(".swatch[data-value]", colorField).forEach((swatch) => swatch.setAttribute("aria-pressed", String(sameColor(swatch.dataset.value, value))));
            $$("input", colorField).forEach((other) => { if (other !== input) { other.value = value.toLowerCase(); other.classList.remove("is-invalid"); } });
        }
        const dayRow = input.closest(".dayrow");
        if (dayRow && input.type === "checkbox") dayRow.classList.toggle("is-closed", value);
        const exRow = input.closest(".exrow");
        if (exRow && input.type === "checkbox") exRow.classList.toggle("is-closed", value);
        if (/^socials\.\d+\.platform$/.test(path)) this.renderPanel();   // labels van de knoppen in deze rij
        if (/^profile\.(photo|cover)\.link$/.test(path)) this.renderPanel();   // veld voor een eigen link erbij of weg
        if (/^announcements\.\d+\.link$/.test(path) || path === "stats.provider") this.renderPanel();   // velden erbij of weg
        else if (/^announcements\.\d+\./.test(path)) this.noticeChips();
        if (/^profile\.cover\.focus[XY]$/.test(path)) this.syncFocus();
        if (/^gallery\.\d+\.url$/.test(path)) {   // voorbeeldje bij een foto via een adres
            const thumb = $(".photo-thumb", input.closest(".item")), src = safeImg(value);
            if (thumb) thumb.innerHTML = src ? `<img src="${esc(src)}" alt="">` : icon("image");
        }
        this.changed(path);
    },

    onChange(event) {
        const input = event.target;
        if (input.id === "import-file") {
            const file = input.files && input.files[0];
            input.value = "";
            if (file) this.importConfig(file);
        } else if (input.dataset.upload) {
            this.upload(input);
        }
    },

    onKey(event) {
        const grip = event.target.closest("[data-grip]");
        if (grip && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
            event.preventDefault();
            const list = grip.closest("[data-list]"), items = $$(":scope > .item", list);
            this.move(list.dataset.list, items.indexOf(grip.closest(".item")), event.key === "ArrowUp" ? -1 : 1, true);
            return;
        }
        const tab = event.target.closest('[role="tab"]');
        if (tab && (event.key === "ArrowRight" || event.key === "ArrowLeft")) {
            event.preventDefault();
            const index = TABS.findIndex((item) => item.id === tab.dataset.tab);
            const next = TABS[(index + (event.key === "ArrowRight" ? 1 : -1) + TABS.length) % TABS.length];
            this.showTab(next.id);
            $(`[data-tab="${next.id}"]`, this.el).focus();
        }
    },

    /* Slepen aan de greep: de rij volgt de vinger, de buren schuiven op. */
    onGrip(event) {
        const grip = event.target.closest("[data-grip]");
        if (!grip || event.button > 0) return;
        const item = grip.closest(".item"), list = item.parentElement;
        const items = $$(":scope > .item", list), from = items.indexOf(item);
        const rects = items.map((node) => node.getBoundingClientRect());
        const span = rects[from].height + (items.length > 1 ? rects[1].top - rects[0].bottom : 8);
        const startY = event.clientY;
        let to = from, dragging = false;
        if (event.pointerType === "mouse") event.preventDefault();   // geen tekstselectie tijdens het slepen
        grip.setPointerCapture(event.pointerId);

        const move = (moveEvent) => {
            const distance = moveEvent.clientY - startY;
            if (!dragging && Math.abs(distance) < 5) return;
            if (!dragging) { dragging = true; item.classList.add("is-dragging"); haptic(8); }
            const offset = clamp(distance, rects[0].top - rects[from].top, rects[rects.length - 1].bottom - rects[from].bottom);
            const top = rects[from].top + offset, bottom = rects[from].bottom + offset;
            item.style.transform = `translateY(${offset}px) scale(1.02)`;
            to = from;
            items.forEach((node, i) => {
                if (i === from) return;
                const middle = rects[i].top + rects[i].height / 2;   // een buur schuift op zodra de rand van het gesleepte item zijn midden passeert
                let shift = 0;
                if (i > from && bottom >= middle) { shift = -span; to = Math.max(to, i); }
                if (i < from && top <= middle) { shift = span; to = Math.min(to, i); }
                node.style.transform = shift ? `translateY(${shift}px)` : "";
            });
        };
        const drop = () => {
            grip.removeEventListener("pointermove", move);
            grip.removeEventListener("pointerup", drop);
            grip.removeEventListener("pointercancel", drop);
            if (!dragging) return;
            if (to !== from) { this.move(list.dataset.list, from, to - from); return; }
            item.classList.remove("is-dragging");
            items.forEach((node) => { node.style.transform = ""; });
        };
        grip.addEventListener("pointermove", move);
        grip.addEventListener("pointerup", drop);
        grip.addEventListener("pointercancel", drop);
    },

    /* ---------- lijsten ---------- */
    move(listName, from, step, refocus = false) {
        const list = getPath(state.config, listName), to = from + step;
        if (from < 0 || to < 0 || to >= list.length) return;
        list.splice(to, 0, list.splice(from, 1)[0]);
        this.renderPanel();
        this.changed(listName);
        $("#editor-live").textContent = `Verplaatst naar positie ${to + 1} van ${list.length}.`;
        if (refocus) {
            const grips = $$(`[data-list="${listName}"] > .item [data-grip]`, this.el);
            if (grips[to]) grips[to].focus();
        }
    },

    add(listName) {
        if (listName === "announcements") {
            if (state.config.announcements.length >= 12) { toast("Er passen maximaal 12 aankondigingen in de lijst.", { tone: "error" }); return; }
            state.config.announcements.push({ id: uid(), text: "", from: Hours.now(state.config.hours.timezone).date, to: "", link: "", linkUrl: "", active: true });
        } else if (listName === "links") {
            const link = { id: uid(), title: "Nieuwe link", subtitle: "", icon: "link", url: "", featured: false, popover: false, quote: false };
            state.config.links.push(link);
            this.openItem = link.id;
        } else if (listName === "gallery") {
            if (state.config.gallery.length >= 12) { toast("Er passen maximaal 12 foto's in de rij.", { tone: "error" }); return; }
            state.config.gallery.push({ id: uid(), url: "", base64: "", caption: "" });
        } else if (listName === "moreLinks") {
            const link = { id: uid(), title: "Nieuwe website", subtitle: "", icon: "globe", url: "", active: true };
            state.config.moreLinks.push(link);
            this.openItem = link.id;
        } else {
            const used = state.config.socials.map((social) => social.platform);
            state.config.socials.push({ platform: Object.keys(SOCIALS).find((key) => !used.includes(key)) || "website", url: "" });
        }
        this.renderPanel();
        this.changed(listName);
        const index = state.config[listName].length - 1;
        const key = listName === "socials" || listName === "gallery" ? "url" : listName === "announcements" ? "text" : "title";
        const field = $(`[data-path="${listName}.${index}.${key}"]`, this.el);
        if (field) { field.focus(); field.select(); }
    },

    remove(listName, index) {
        const [removed] = state.config[listName].splice(index, 1);
        if (removed && removed.id === this.openItem) this.openItem = null;
        this.renderPanel();
        this.changed(listName);
    },

    /* ---------- afbeeldingen ---------- */
    /* Meerdere foto's tegelijk voor Ons werk; elk wordt verkleind */
    async uploadGallery(input) {
        const files = Array.from(input.files || []);
        input.value = "";
        if (!files.length) return;
        const room = 12 - state.config.gallery.length;
        if (room <= 0) { toast("Er passen maximaal 12 foto's in de rij.", { tone: "error" }); return; }
        let added = 0;
        for (const file of files.slice(0, room)) {
            try {
                const result = await compressImage(file, { maxSize: 1400, maxBytes: 230000, keepAlpha: false });
                state.config.gallery.push({ id: uid(), url: "", base64: result.dataUrl, caption: "" });
                added++;
            } catch (error) {
                toast(`${file.name}: ${error.message || "kon niet worden gelezen."}`, { tone: "error", duration: 4200 });
            }
        }
        this.renderPanel();
        this.changed("gallery");
        if (added) toast(added === 1 ? "Foto toegevoegd" : `${added} foto's toegevoegd`);
        if (files.length > room) toast(`Maximaal 12 foto's: ${files.length - room} niet toegevoegd.`, { tone: "error", duration: 4200 });
    },

    async upload(input) {
        if (input.dataset.upload === "gallery") return this.uploadGallery(input);
        const file = input.files && input.files[0], target = input.dataset.upload;
        input.value = "";
        if (!file) return;
        try {
            const photo = target === "photo", backdrop = target === "background";
            const result = await compressImage(file, photo
                ? { maxSize: 512, maxBytes: 140000, keepAlpha: true }
                : backdrop ? { maxSize: 1920, maxBytes: 380000, keepAlpha: false } : { maxSize: 1760, maxBytes: 320000, keepAlpha: false });
            const node = imageNode(target);
            node.base64 = result.dataUrl;
            node.url = "";
            if (target === "cover") { node.focusX = 50; node.focusY = 50; }
            if (photo) node.fit = result.transparent ? "contain" : "cover";   // logo met doorzichtige rand past, een foto vult
            if (backdrop) node.mode = "photo";
            this.renderPanel();
            this.changed(imagePath(target));
            toast(photo ? "Afbeelding toegevoegd" : backdrop ? "Achtergrond toegevoegd" : "Omslag toegevoegd");
        } catch (error) {
            toast(error.message || "Deze afbeelding kon niet worden gelezen.", { tone: "error", duration: 4200 });
        }
    },

    /* ---------- opslaan, exporteren, importeren, reset ---------- */
    confirm(question) {
        this.confirming = question;
        document.body.classList.remove("is-peek");
        this.renderFoot();
    },

    refresh() {
        Theme.apply();
        Card.cache = {};
        Card.render();
        VCard.preparePhoto();
        if (this.isOpen) { this.renderPanel(); this.syncState(); }
    },

    async save() {
        try {
            const record = await StorageAdapter.saveProfile(state.config);
            state.config = clone(record.config);
            state.savedJson = JSON.stringify(state.config);
            Card.render();
            this.syncState();
            toast(`Opgeslagen in ${StorageAdapter.label}`);
            return true;
        } catch (error) {
            const full = error && (error.name === "QuotaExceededError" || /quota/i.test(String(error.message)));
            toast(full ? "Opslaan mislukt: de afbeeldingen zijn te groot voor de opslag van deze browser." : `Opslaan mislukt. ${(error && error.message) || ""}`.trim(), { tone: "error", duration: 5200 });
            return false;
        }
    },

    async discard() {
        const loaded = await StorageAdapter.loadProfile();
        state.config = loaded.config;
        state.savedJson = JSON.stringify(state.config);
        this.openItem = null;
        this.refresh();
    },

    exportConfig() {
        const name = `vcard-${slug(displayName(state.config)).toLowerCase()}-${new Date().toISOString().slice(0, 10)}.json`;
        downloadBlob(name, new Blob([StorageAdapter.exportJSON(state.config)], { type: "application/json" }));
        toast("Config geëxporteerd");
    },

    async importConfig(file) {
        try {
            if (file.size > 6 * 1024 * 1024) throw new Error("Dit bestand is te groot voor een kaartconfiguratie.");
            state.config = StorageAdapter.importJSON(await file.text());
            state.ui.mode = null;
            Prefs.save();
            this.openItem = null;
            this.refresh();
            toast("Config geïmporteerd. Controleer de kaart en klik op Opslaan.", { duration: 4600 });
        } catch (error) {
            toast(error.message || "Importeren is mislukt.", { tone: "error", duration: 4600 });
        }
    },

    async reset() {
        try {
            state.config = await StorageAdapter.resetProfile();
        } catch (error) {
            toast("Resetten is mislukt.", { tone: "error" });
            return;
        }
        state.savedJson = JSON.stringify(state.config);
        state.ui.mode = null;
        Prefs.save();
        this.openItem = null;
        this.refresh();
        toast("Teruggezet naar standaard");
    },

    showTab(id) {
        this.tab = id;
        this.renderTabs();
        this.renderPanel(true);
        this.reveal(TABS.find((tab) => tab.id === id).target);
    }
};

/* ==========================================================================
   15. ACTIES — elke knop met data-action komt hier uit
   ========================================================================== */
const actions = {
    /* kaart */
    "save-contact": (el) => SaveFlow.start(el),
    "share": () => ShareSheet.open(),
    "set-theme": (el) => { Menu.close(); Theme.set(el.dataset.mode, el); },
    "text-scale": (el) => Theme.setTextScale(Number(el.dataset.level)),
    "open-editor": () => Editor.open(),
    "toggle-more": () => Fold.toggle("more"),
    "link-pop": (el, event) => {
        if (QuickPop.isOpen && QuickPop.kind === `link:${el.dataset.id}` && QuickPop.pinned) { QuickPop.close(); return; }
        QuickPop.open(el, { pinned: true, focus: event.detail === 0 });
    },
    "toggle-hours": () => Fold.toggle("hours"),
    "menu": (el, event) => Menu.toggle(el, event),
    "handoff": () => Handoff.click(),
    "zoom-avatar": () => Zoom.open("avatar"),
    "zoom-cover": () => Zoom.open("cover"),
    "gallery": (el) => Gallery.open(Number(el.dataset.index) || 0),
    "quote": (el) => QuoteForm.open(el.dataset.id),
    "install": () => Install.run(),
    "cookies-ok": () => Cookies.accept(),
    "qr-logo": (el) => { ShareSheet.logo = el.checked; ShareSheet.renderQr(); },
    "quote-file-clear": () => QuoteForm.clearFile(),
    "quote-share-file": () => QuoteForm.shareFile(),
    "quote-back": () => QuoteForm.back(),
    "copy": async (el) => {
        if (!(await copyText(el.dataset.copy))) { toast("Kopiëren lukt niet in deze browser.", { tone: "error" }); return; }
        toast(`${el.dataset.label} gekopieerd`);
        if (el.classList.contains("is-copied")) return;
        const original = el.innerHTML;
        el.classList.add("is-copied");
        el.innerHTML = el.classList.contains("row__copy") ? icon("check") : `${icon("check")}<span>Gekopieerd</span>`;
        setTimeout(() => { if (el.isConnected) { el.classList.remove("is-copied"); el.innerHTML = original; } }, 1600);
    },
    "quick": (el, event) => {
        if (QuickPop.isOpen && QuickPop.kind === el.dataset.kind && QuickPop.pinned) { QuickPop.close(); return; }
        QuickPop.open(el, { pinned: true, focus: event.detail === 0 });   // detail 0 = met het toetsenbord
    },
    "quick-close": () => QuickPop.close({ restoreFocus: true }),

    /* sheets */
    "close-sheet": () => Sheets.close(),
    "qr-mode": (el) => { ShareSheet.mode = el.dataset.mode; ShareSheet.renderQr(); },
    "copy-link": async () => {
        const ok = await copyText(shareUrl());
        toast(ok ? "Link gekopieerd" : "Kopiëren lukt niet in deze browser.", { tone: ok ? "ok" : "error" });
    },
    "native-share": () => ShareSheet.native(),
    "download-qr": (el) => ShareSheet.downloadQr(el.dataset.format || "png"),
    "vcf-again": () => { VCard.download(state.config); toast("Contactbestand gedownload"); },
    "vcf-share": () => SaveFlow.shareFile(),
    "copy-details": async () => {
        const ok = await copyText(SaveFlow.detailsText());
        toast(ok ? "Gegevens gekopieerd" : "Kopiëren lukt niet in deze browser.", { tone: ok ? "ok" : "error" });
    },
    "contact-qr": () => ShareSheet.open("contact"),

    /* editor */
    "cover-focus": (el, event) => Editor.setFocus(el, event),
    "editor-close": () => Editor.requestClose(),
    "editor-peek": (el) => {
        const peek = document.body.classList.toggle("is-peek");
        el.setAttribute("aria-pressed", String(peek));
        el.setAttribute("aria-label", peek ? "Editor tonen" : "Kaart bekijken");
    },
    "editor-tab": (el) => Editor.showTab(el.dataset.tab),
    "set": (el) => {
        const { path, value } = el.dataset;
        setPath(state.config, path, value);
        Editor.renderPanel();
        Editor.changed(path);
        const again = $$(`[data-action="set"][data-path="${path}"]`, Editor.el).find((node) => node.dataset.value === value);
        if (again) again.focus({ preventScroll: true });
    },
    "combo": (el) => {
        state.config.theme.primary = el.dataset.a;
        state.config.theme.secondary = el.dataset.b;
        Editor.renderPanel();
        Editor.changed("theme.primary");
    },
    "list-add": (el) => Editor.add(el.dataset.list),
    "item-remove": (el) => Editor.remove(el.dataset.list, Number(el.dataset.index)),
    "item-move": (el) => Editor.move(el.dataset.list, Number(el.dataset.index), Number(el.dataset.dir)),
    "item-toggle": (el) => { Editor.openItem = Editor.openItem === el.dataset.id ? null : el.dataset.id; Editor.renderPanel(); },
    "exception-add": () => {
        const today = Hours.now(state.config.hours.timezone).date;
        state.config.hours.exceptions.push({ from: today, to: "", closed: true, open: "09:00", close: "17:00", note: "" });
        Editor.renderPanel();
        Editor.changed("hours.exceptions");
        const fields = $$('[data-path$=".note"]', Editor.el);
        if (fields.length) fields[fields.length - 1].focus();
    },
    "exception-remove": (el) => {
        state.config.hours.exceptions.splice(Number(el.dataset.index), 1);
        Editor.renderPanel();
        Editor.changed("hours.exceptions");
    },
    "link-featured": (el) => {
        const link = state.config.links[Number(el.dataset.index)];
        link.featured = !link.featured;
        Editor.renderPanel();
        Editor.changed("links");
    },
    /* Oogje bij een link, social of foto: tijdelijk wel of niet op de kaart */
    "item-active": (el) => {
        const list = el.dataset.list || "moreLinks", index = el.dataset.index, item = state.config[list][Number(index)];
        item.active = item.active === false;
        Editor.renderPanel();
        Editor.changed(list);
        const again = $(`[data-action="item-active"][data-list="${list}"][data-index="${index}"]`, Editor.el);
        if (again) again.focus({ preventScroll: true });
    },
    /* Oogje bij een onderdeel (slogan, omslag, contactknop, …) */
    "toggle-flag": (el) => {
        const path = el.dataset.path;
        setPath(state.config, path, getPath(state.config, path) === false);
        Editor.renderPanel();
        Editor.changed(path);
        const again = $(`[data-action="toggle-flag"][data-path="${path}"]`, Editor.el);
        if (again) again.focus({ preventScroll: true });
    },
    "icon-pick": (el) => {
        state.config[el.dataset.list][Number(el.dataset.index)].icon = el.dataset.icon;
        Editor.renderPanel();
        Editor.changed(el.dataset.list);
    },
    "remove-image": (el) => {
        const node = imageNode(el.dataset.target);
        node.base64 = "";
        node.url = "";
        Editor.renderPanel();
        Editor.changed(imagePath(el.dataset.target));
    },
    "config-save": () => Editor.save(),
    "config-export": () => Editor.exportConfig(),
    "config-import": () => $("#import-file").click(),
    "config-reset": () => Editor.confirm({
        text: "Alle wijzigingen wissen en terug naar de standaardkaart?",
        yes: "Reset naar standaard",
        no: "Annuleren",
        danger: true,
        onYes: () => Editor.reset()
    }),
    "confirm-yes": async () => { const ask = Editor.confirming; Editor.confirming = null; Editor.renderFoot(); if (ask && ask.onYes) await ask.onYes(); },
    "confirm-no": async () => { const ask = Editor.confirming; Editor.confirming = null; Editor.renderFoot(); if (ask && ask.onNo) await ask.onNo(); },
    "confirm-cancel": () => { Editor.confirming = null; Editor.renderFoot(); }
};

document.addEventListener("click", (event) => {
    if (Menu.isOpen && !event.target.closest(".menu")) Menu.close();
    if (Handoff.isOpen && !event.target.closest(".handoff")) Handoff.set(false);
    const target = event.target.closest("[data-action]");
    if (target && !target.disabled) {
        const run = actions[target.dataset.action];
        if (run) { haptic(); run(target, event); }
        return;
    }
    if (event.target.closest(".qa-pop__go")) setTimeout(() => QuickPop.close(), 400);
    if (event.target.closest(".link[href], .social, .more__link, .qa-pop a")) haptic();
});

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
        if ($("dialog[open]")) return;   // de vergrote foto (een <dialog>) sluit zichzelf
        if (Sheets.isOpen) Sheets.close();
        else if (QuickPop.isOpen) QuickPop.close({ restoreFocus: true });
        else if (Menu.isOpen) Menu.close({ restoreFocus: true });
        else if (Handoff.isOpen) Handoff.set(false);
        else if (Editor.isOpen) Editor.requestClose();
    } else if (event.key === "Tab" && Sheets.isOpen) {
        Sheets.trap(event);
    }
});

/* ==========================================================================
   16. START
   ========================================================================== */
async function init() {
    Install.init();
    Prefs.load();
    const loaded = await StorageAdapter.loadProfile();
    state.config = loaded.config;
    state.savedJson = JSON.stringify(state.config);
    Theme.apply();
    Card.mount();
    Card.bindTilt();
    QuickPop.bind();
    ShareHover.bind();
    Handoff.start();
    Stats.start();
    Cookies.start();
    VCard.preparePhoto();
    if (loaded.error) toast("De opgeslagen versie kon niet worden geladen. Je ziet de standaardkaart.", { tone: "error", duration: 5200 });

    setInterval(() => Card.render(), 30000);   // houdt "Nu open / Nu gesloten" actueel
    Theme.lightQuery.addEventListener("change", () => {
        if (!state.ui.mode && state.config.theme.mode === "auto") { Theme.apply(); Card.render(); }
    });
    window.addEventListener("beforeunload", (event) => {
        if (Editor.isOpen && Editor.dirty) { event.preventDefault(); event.returnValue = ""; }
    });
    if (/^(1|true|ja|yes)$/i.test(params.get(APP.editParam) || "")) Editor.open();
}

/* Voor koppelingen en eigen scripts: window.VCardApp.StorageAdapter.use(driver) en daarna reload(). */
window.VCardApp = {
    StorageAdapter,
    Auth,
    getConfig: () => clone(state.config),
    async reload() {
        const loaded = await StorageAdapter.loadProfile();
        state.config = loaded.config;
        state.savedJson = JSON.stringify(state.config);
        Editor.refresh();
        return loaded;
    }
};

init();

})();
