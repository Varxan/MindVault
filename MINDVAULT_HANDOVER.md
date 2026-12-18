# MindVault — Projekt-Handover
> Erstellt am 19.11.2026 für das Claude-Projekt "MindVault".
> Dieses Dokument als Projekt-Wissen hinterlegen. Es ersetzt das veraltete HANDOVER.md.
> Die lebendige Wahrheit liegt im Repo: `MINDVAULT_BRAIN.md` (unten in Vollversion angehängt,
> Stand 19.11.2026) — bei Abweichungen gilt die Repo-Version.

---

## Projekt-Steckbrief

MindVault ist ein visuelles Referenz-Tool für Filmemacher/DoPs (Marco Frei): Links, Videos
und Bilder aus dem Web sammeln (Chrome-Extension, PWA, iOS-Kurzbefehl), lokal herunterladen,
per CLIP/Whisper analysieren, in Collections kuratieren — und seit November 2026 komplett
per Claude-Chat steuerbar (eigener MCP-Server). Electron-App (macOS, arm64), Node/Express-
Backend auf Port 3001, SQLite, Next.js-Frontend; Website/PWA auf mindvault.ch (Cloudflare
Pages, Deploy via git push). Repo: github.com/Varxan/MindVault (main).

## Aktueller Stand (19.11.2026)

- **Veröffentlicht:** v0.9.3 (05.08.2026). **v0.9.4 ist gebaut + notarisiert, aber bewusst
  NICHT released** (Marco testet weiter) — und inzwischen überholt: Seit dem Notarisieren kamen
  MCP-Endpoints, Phase 2, Collections-Fixes dazu → vor Release neu bauen oder direkt 0.9.5.
- **Marco lokal:** installierte App aus `dist:test`-Builds, enthält alles bis inkl. 12.11.
- **MCP-Server** (`mcp-server/`): 14 Tools — Suche (FTS5, ganze Wörter), Links, Collections
  (create/rename/remove/delete mit confirm), update_tags (76er-Vokabular, DE/EN-Synonyme),
  get_frames + save_scene_analysis für Deep-Analysis durch Claude selbst (Max-Plan statt API).
- **Scene-Analysen:** 35 von 132 lokalen Videos analysiert (Format KURZ/SZENEN/LOOK/INHALT/
  STIMMUNG/TAGS). Rest via `list_links_needing_analysis`.
- **Großes nächstes Projekt:** Semantische + visuelle Suche (Plan steht komplett, Phasen 3–5
  offen — siehe Brain, Nächste Schritte Punkt 7).
- **Kleine offene Enden:** iCloud-Link des iOS-Kurzbefehls in `pair/page.js` eintragen;
  Collection "surf" anlegen (Links 1028, 884, 89, 863, 1058, 546, 914, 805); 0.9.2-User
  manuell über Updates informieren; 841-MB-Testvideo im Repo-Root löschen (Marcos Entscheidung).

## Arbeitsweise mit Marco (wichtig!)

1. **Marco nutzt IMMER die installierte App, nie Dev-Modus.** Jede Backend-/Frontend-Änderung
   braucht im Terminal-Block: `npm run dist:test` → App ersetzen → neu starten. Nur
   `mcp-server/`-Änderungen brauchen stattdessen bloß einen Claude-Desktop-Neustart.
2. **Marco führt Terminal-Befehle selbst aus** und pastet die Ausgabe zurück. Befehle als
   fertige Copy-Paste-Blöcke liefern, ohne Inline-Kommentare mit `#` hinter Befehlen auf
   derselben Zeile mischen (zsh-Paste-Fallen vermeiden).
3. **MINDVAULT_BRAIN.md nach jeder Session aktualisieren** (Update-Protokoll + TODOs) und
   Commits/Pushes proaktiv vorschlagen — Marco committet nicht von selbst.
4. **Vor Release-Builds fragen, ob Version gebumpt wird** (+0.0.1). Nie automatisch.
5. **CI-Regel: keine Emojis/Icons in der App-UI** — nur typografische Zeichen (— · + ✓ ✕).
6. **Deutsch** als Arbeitssprache (Marco schreibt schweizerdeutsch gefärbt, Tippfehler normal
   — gemeint ist meist das Naheliegende). Texte für Tester auf Englisch.
7. Credits-Budget beachten: große Bauvorhaben ankündigen, Marco entscheidet über Timing.

## Stolperfallen (gesammelt aus 8 Monaten)

- **Git-Locks durch Cowork-Mount:** Claude-Commits über den gemounteten Ordner hinterlassen
  oft `.git/index.lock`/`HEAD.lock`, die Claude nicht löschen darf → jeder Terminal-Block
  beginnt mit `rm -f .git/index.lock .git/HEAD.lock`.
- **Notarisierung:** Zwei-Schritt-Flow `dist:resign` → `dist:notarize` (Credentials im
  Schlüsselbund-Profil `mindvault-notary`, nie im Repo). Fehler 403 "agreement expired" = neues Apple-Agreement auf
  developer.apple.com bestätigen + 15–30 Min warten. Fehler 401 = App-spezifisches Passwort
  erneuern. NIEMALS `gh release create` ohne vorheriges "✅ Done!" der Notarisierung.
- **DMG liegt in `dist/mac-arm64/`**, nicht `dist/`.
- **yt-dlp:** immer Nightly-Builds (Extractor-Fixes brauchen Monate bis Stable); Self-Updater
  läuft mit `--update-to nightly`. Vimeo braucht seit 07/2026 Browser-Login (Cookies).
- **Jeder neue Backend-Pfad:** `process.env.DATA_PATH` mit Fallback
  `~/Library/Application Support/mindvault/data` (lowercase `mindvault`!). Nie `__dirname/../data`.
- **Auto-Updater** nimmt das NEUESTE GitHub-Release inkl. Prereleases (`/releases?per_page=1`)
  — keine Test-Releases im Repo liegen lassen.

---
---

# ANHANG: MINDVAULT_BRAIN.md (Vollversion, Stand 19.11.2026)

# MindVault — Brain Document
> Dieses Dokument am Anfang jeder Claude-Session mitgeben. Laufend aktualisieren.
> Letzte Aktualisierung: 12. November 2026 (abends)

---

## 🎯 Was ist MindVault?

**Vision:** Ein visuelles Referenz-Tool für Filmemacher, DoPs (Directors of Photography) und Treatment Designer. Eine Art "kreativer Tresor" für visuelle Inspiration und Referenzen.

**Kernkonzept — Eye vs. Mind:**
MindVault unterscheidet zwischen zwei Räumen:
- **EYE** = Rein visuelle Referenzen (Bilder, Stills, Cinematography-Referenzen)
- **MIND** = Konzeptuelle Referenzen (Videos, Artikel, Ideen, Wissen hinter dem Handwerk)

*Offene Frage: Ob diese Unterscheidung für andere Nutzer intuitiv ist, soll in der Beta getestet werden.*

**Zielgruppe:** Filmemacher, Regisseure, DoPs, Treatment Designer

**App-Name:** MindVault — ob dieser Name gut passt, wird in der Beta zur Diskussion gestellt.
Alternative Namen (intern, nicht für Tester): FrameVault, Vault, Stills, RefVault, VaultApp, Moodframe

---

## 🏗️ Tech Stack

### Electron App (Desktop, macOS)
- **Electron** + **Next.js** (App Router) als Frontend
- **SQLite** für lokale Datenspeicherung
- **Node.js Backend** (port 3001) läuft als lokaler Server im Electron-Prozess
- Build: `electron-builder`, signiert mit Apple Developer Certificate
- `npm run dist` = signierter Build (für User/Release)
- `npm run dist:test` = unsignierter Build (`CSC_IDENTITY_AUTO_DISCOVERY=false`) → für interne Tests, viel schneller

#### ⚠️ Build-Zeiten & Signing — wichtiger Kontext
- **Erster `npm run dist`** dauerte ~9.5 Stunden — weil Python-Testfiles mitgepackt wurden (~33'700 Dateien zu signieren)
- **Fix bereits implementiert** in `package.json`: Exclusions für `clip-env` (`__pycache__`, `tests`, `*.pyc` etc.) → reduziert von ~33'700 auf ~20'000 Dateien (~40% weniger)
- **Faustregel:** `npm run dist:test` für alle internen Test-Builds. `npm run dist` nur wenn ein echtes Release-DMG für User gebaut wird.
- **Mac-Sleep während Build verhindern:** `sudo pmset -a disablesleep 1` — danach wieder `sudo pmset -a disablesleep 0`

### Backend (`/backend/src/`)
- `index.js` — Entry Point
- `routes.js` — Alle API Endpoints
- `database.js` — SQLite Schema & Queries
- `ai.js` — Claude Vision API (Anthropic) für Auto-Tagging
- `thumbnails.js` — Lokales Thumbnail-Caching
- `downloader.js` — yt-dlp Integration (YouTube, Vimeo, Instagram)
- `embeddings.js` + `embedder.py` — CLIP Embeddings für semantische Suche
- `whisper.js` + `whisper_transcriber.py` — Whisper für Video-Transkription (lokal, offline)
- `gif-creator.js` — GIF-Erstellung aus Videos
- `tag-catalog.js` — Tag-Verwaltung
- `bot.js` — Telegram Bot Integration
- `supabase-poller.js` — Polling für Mobile-zu-Desktop Link-Sharing
- `library-sync.js` — Bibliotheks-Synchronisation
- `metadata.js` — Metadaten-Extraktion

### Frontend (`/frontend/`)
- **Next.js App Router** (Edge Runtime wo möglich)
- Wichtige Components:
  - `LinkGrid.js` — Haupt-UI, Card-Grid mit Suche/Filter
  - `LinkCard.js` — Einzelne Karte
  - `AddLink.js` — Link hinzufügen (Drag & Drop + URL + File Upload)
  - `GifCreatorModal.js` — GIF aus Video erstellen
  - `VideoPlayerModal.js` — Video-Player
  - `OnboardingModal.js` — Onboarding-Flow
  - `SettingsPanel.js` — Einstellungen (API Keys, etc.)
  - `MobileQRSection.js` — QR Code für Mobile Pairing
  - `CollectionsGrid.js` / `CollectionCard.js` — Collections

### Website / Landing Page (`/frontend/app/page.js`)
- Deployed auf **Cloudflare Pages** → **mindvault.ch** (via `git push`, automatisches Deploy)
- `page.js` = Hauptseite mit vollständigem SEO (OG, Twitter Cards, JSON-LD)
- `LandingBetaContent.js` = Client Component (React-Version der Landing Page)
- Inter Font: self-hosted via `next/font/google` (GDPR-konform, kein Cookie-Banner nötig)
- Eigene Fonts: `Harmony.otf`, `Humane-Medium.ttf` in `/public/fonts/`
- OG Image: `/public/og-image.png` (1200×630px)
- Sitemap: `/app/sitemap.js` → mindvault.ch/sitemap.xml
- Robots: `/app/robots.js`
- **WICHTIG URL-Routing:** Statische HTMLs in `public/` landen unter `/dateiname.html`, NIE an der Root `/`. Um die Root zu ändern muss `app/page.js` / `LandingBetaContent.js` ersetzt werden.

### Video Proposal Landing Page (13.03.2026)
- Datei: `/frontend/public/landing.html` + `/frontend/public/MV1.mp4`
- Erreichbar unter: **mindvault.ch/landing.html** (temporär für Review)
- Video: `MV1.mp4` — web-optimiert aus `MV1.mov` (32MB → 2.4MB, H.264 CRF26, 1920×1080, kein Audio, faststart)
- Font-System: **Humane** (Headlines/Display) + **Inter** (alle UI-Elemente + Inter 300 für Fließtext/Body) + kein Drittfont nötig
- Fonts in HTML als Base64 eingebettet (Humane), Google Fonts für Inter + Cormorant (Cormorant wurde wieder verworfen → Inter 300 gewählt)
- MindVault App-Icon (orange Flare) als Base64 in Nav eingebettet → lädt immer, unabhängig von Dateipfaden
- **Nächster Schritt:** `LandingBetaContent.js` durch das neue Design ersetzen → wird dann echte Homepage

### PWA / Mobile Pairing — Klarstellung
- PWA läuft auf **gleicher Domain** (`mindvault.ch`) aber eigener Route (z.B. `/pair`, `/app`)
- **Komplett getrennt** von der Landing Page / Marketing-Website
- QR-Code erzeugt einen **einmaligen Session-Token** → verbindet genau dieses Handy mit genau dieser Mac-Instanz
- Kein anderes Gerät kann dieselbe Session nutzen → unique 1:1 Verbindung

### Payments
- **LemonSqueezy** (nicht Stripe)
- Link zum Testen: Im LemonSqueezy Dashboard unter app.lemonsqueezy.com

### Waitlist / Datenbank
- **Supabase** — für Waitlist-Emails (`/api/waitlist`) und Mobile Share Queue
- Share Queue: Mobile → Supabase → Desktop App (temporärer Cloud-Speicher)

---

## 🔑 Wichtige Links & Accounts

| Service | URL / Info |
|---------|-----------|
| Website | https://mindvault.ch |
| Cloudflare Pages | Deployment via git push |
| LemonSqueezy | app.lemonsqueezy.com |
| Supabase | Waitlist + Share Queue |
| Google Search Console | Sitemap registrieren: mindvault.ch/sitemap.xml |
| Sentry | Error Tracking (sentry.client.config.js vorhanden) |

---

## ✅ Was funktioniert (fertig)

- Link Management (Add, Delete, Search, Filter)
- Collections System
- Video/Image Media Processing (ffmpeg)
- Dark/Light Mode
- Grid/List/Large View
- Telegram Bot Integration
- AI Auto-Tagging (Claude Vision + OpenAI GPT-4)
- SQLite lokale Datenbank
- Backup & Export / Import
- Mobile Pairing via QR Code + Share Queue (Supabase)
- GIF Creator aus Videos
- Landing Page auf mindvault.ch (SEO-optimiert, cookie-frei)
- Waitlist System (Supabase)
- Electron Build mit codesign
- `dist:test` Script (ohne Signing, für interne Tests)
- Beta-Feedback Dokument (`MindVault-Beta-Guide.docx`)

---

## 🚧 Offen / Unfertig / Loose Ends

### KRITISCH (blockiert User-Experience)
1. ~~**python-standalone — Test noch ausstehend**~~ ✅ ROOT CAUSE GEFUNDEN + GEFIXT 26.10.2026 — Erster Test auf fremdem Mac (Freund): CLIP-Analyse lief NICHT, nur Fallback-Tags aus Metadaten ("faule Tags" aus Vimeo-Titel). Ursache: `package.json` extraResources-Filter enthielt `"!clip-models/**"` → die Modell-Dateien (ViT-B-32.pt + MiniLM, 425 MB) wurden aus dem Build AUSGESCHLOSSEN. Auf Marcos Mac lief es nur, weil die Dev-Modelle lokal liegen; auf fremden Macs versucht Python einen 340-MB-Download → Timeout → stiller Fallback. Fix: Exclusion entfernt, Modelle werden ab 0.9.4 gebündelt. **DMG wächst dadurch von ~380 MB auf ~800 MB** (bewusster Trade-off: offline-first, keine Downloads beim User). Spätere Optimierung möglich: First-Run-Downloader mit Progress-UI statt Bundling.
   - Problem war: clip-env mit Homebrew Python → nicht portabel auf anderen Macs
   - Fix implementiert 12.03.2026:
     - `build-clip-bundle.sh` installiert Packages direkt in `python-standalone` (kein venv)
     - `ai.js`, `embeddings.js`, `whisper.js` suchen jetzt zuerst `python-standalone/bin/python3`
     - `package.json` bündelt `python-standalone` statt `clip-env`
   - Script erfolgreich gelaufen: CLIP ✅, sentence-transformers ✅, MPS ✅
   - **Nächster Schritt:** `npm run dist:test` → auf zweitem Mac-Account testen ob AI-Tags funktionieren

2. ~~**Datenbank-Verwechslung Dev vs. DMG**~~ ✅ BEHOBEN 12.03.2026
   - Fix: `database.js`, `library-sync.js`, `thumbnails.js` zeigen im Dev-Modus jetzt auch auf `~/Library/Application Support/MindVault/data/`
   - Dev und Production nutzen dieselbe DB pro User → keine Verwechslung mehr möglich

3. **Landing Page Panel 2 — Video fehlt**
   - Derzeit kein echtes App-Video eingebettet
   - Warten auf Screen Recording vom App
   - `LandingBetaContent.js` zeigt noch Placeholder-Bereich

2. **OG Image** — aktuelles ist generiert, aber ohne echten App-Screenshot
   - `/frontend/public/og-image.png` sollte mit echtem Screenshot aktualisiert werden

### MITTEL (sollte vor Launch bereinigt werden)
3b. **DMG fehlt professionelles Drag-&-Drop Layout** (nächster Build)
   - Aktuell: `hdiutil create -srcfolder` → einfaches Finder-Fenster, unschön
   - Gewünschter Zustand: App-Icon links, Applications-Pfeil rechts, schöner Hintergrund
   - Fix: `create-dmg` npm-Package einsetzen (https://github.com/sindresorhus/create-dmg) oder `node-appdmg`
   - In `notarize-only.js` Step 1 austauschen gegen `create-dmg` Call
   - Besprochen 13.03.2026


3. ~~**`routes.js.tmp`**~~ ✅ gelöscht 12.11.2026
4. ~~**`tag-catalog.backup.js`**~~ ✅ gelöscht 12.11.2026
5. **12+ alte Landing Page HTML-Dateien** im Root-Ordner
   - `landing-option-A.html`, `landing-option-B.html`, `landing-C-v2.html` etc.
   - Alle können gelöscht oder in `/archive/` verschoben werden
6. **`HANDOVER.md`** — verweist auf alten Vercel-Link `mind-vault-chi.vercel.app`
   - `MobileQRSection.js` hat hardcoded `mind-vault-chi.vercel.app` → prüfen ob noch aktuell

### NIEDRIG (nice to have)
7. **`test-*.js`** Dateien im Backend-Root** (`test-image-post.js`, `test-carousel.js` etc.) — Test-Dateien aufräumen
8. **`landing-beta.html`** in `/frontend/public/` — verwendet noch Google Fonts (`@import`) → sollte auf self-hosted Inter umgestellt werden (Next.js-Version ist bereits GDPR-konform)
9. ~~**Whisper Integration**~~ ✅ VOLLSTÄNDIG GEFIXT 03.04.2026 — yt-dlp Pfad, Cookies, JSON-Parse, Sequential Queue
10. **CLIP Embeddings / semantische Suche** — ob vollständig integriert, unklar
11. **Activation System** (`electron/activation.html` + `preload-activation.js`) — ob fertig und aktiv, unklar
12. **`startup-analyzer.js`** — unklarer Status, was analysiert wird

---

## 📅 Nächste Schritte (Priorität)

1. ~~**0.9.3 Release**~~ ✅ ERLEDIGT 05.08.2026 — DMG notarisiert + veröffentlicht: https://github.com/Varxan/MindVault/releases/tag/v0.9.3
2. [ ] **0.9.2-User manuell benachrichtigen** über 0.9.3 (deren Auto-Updater zeigt aufs falsche Repo — erst ab 0.9.3→0.9.4 automatisch)
3. [ ] **0.9.4: notarisiert, aber BEWUSST NICHT veröffentlicht** (Stand 12.11.2026) — DMG vom 26.10. liegt fertig in `dist/mac-arm64/` (notarisiert + gestapelt, "Accepted"). Marco will erst weiterbauen/testen. ACHTUNG: Das DMG ist von Commit `c386af1` — die MCP-/Scene-Analysis-Endpoints (Commit `0c7f480`) fehlen darin → vor Release neu bauen (dist → resign → notarize) ODER als 0.9.5 releasen. Tester sind bis dahin auf 0.9.3 mit bekannten Bugs. Alte Notiz: **0.9.4 Release bauen + veröffentlichen** (ersetzt den geplanten 0.9.3-Ersatz): Enthält Cookie-Fix `ef59ba8`, Karussell-Fix `df28048`, Share-Queue-Isolation `cc59685`, Upload-Limit-Fix `b553157`, GIF+MP4-Kombiexport, persistente In/Out-Points. Sequenz: dist → resign → notarize → `gh release create v0.9.4 dist/mac-arm64/MindVault-0.9.4-arm64.dmg`. Erster Praxistest des Auto-Updaters: 0.9.3-User sollten das Update-Popup bekommen. Danach testen: Video-Karussell-Download, GIF+MP4-Tab, Film-Upload >50MB.
4. ~~**GIF-Creator: Kombinierter GIF+MP4-Export ("GIF/MP4"-Tab)** — Marco braucht oft beide Formate derselben Stelle (GIF für Regie/Kommunikation, MP4 für Schnitt). Gewünscht: Ein eigener "GIF/MP4"-Tab, bei dem EIN In/Out-Bereich gesetzt wird und beim Export BEIDE Dateien gleichzeitig erzeugt werden (ein ffmpeg-Durchlauf pro Format, gleiche Timestamps). Minimallösung als Zwischenschritt: In/Out-Points beim Moduswechsel Trim↔GIF nicht mehr zurücksetzen. (Betrifft `GifCreatorModal.js` + `gif-creator.js` Backend — `createGif` und `createClip` teilen sich bereits die Zeitparameter. Gewünscht 05.08. + erweitert 26.08.2026.)~~ ✅ GEBAUT 26.10.2026 — neuer "GIF+MP4"-Tab in `VideoPlayerModal.js`: ein IN/OUT-Bereich, beide Exports parallel (gleiche Timestamps), In/Out-Points bleiben jetzt bei JEDEM Moduswechsel erhalten. Kommt mit 0.9.4.
5. [ ] **In-App-Login für Vimeo + Instagram ("Connected Accounts")** — Downloads nicht mehr von Chrome/Firefox-Cookies abhängig. Konzept: Electron-Fenster öffnet die ECHTE Login-Seite der Plattform, User loggt sich ein, MindVault exportiert Session-Cookies aus der eigenen Electron-Session (Netscape-Format) → yt-dlp via `--cookies`. Settings-UI "Connected Accounts". **Vimeo zuerst** (Login-Pflicht seit Juli 2026, risikoarm). **Instagram optional** mit Hinweis auf Zweit-Account (Bot-Erkennung kann Sessions flaggen; Cookie-Quelle Chrome vs. In-App macht fürs Risiko keinen Unterschied). **KEIN YouTube-Login** (läuft anonym; Google blockt eingebettete Logins). Aufwand 1–2 Sessions. Besprochen 26.08.2026, Umsetzung wenn Credits-Budget wieder da.
6. [ ] **iOS Share-Sheet via Apple-Kurzbefehl** — iOS/Safari unterstützt Web Share Target NICHT (Android schon → `share_target` in manifest.json). iPhone-PWA-User können daher nicht direkt aus dem Share-Sheet teilen. Lösung: Apple-Kurzbefehl "Zu MindVault" (nimmt URL aus Share-Sheet, POSTet an `https://mindvault.ch/api/share-queue` mit `{url, device_id}`). TODO: (a) Anleitung für Tester schreiben, (b) längerfristig in Onboarding/Pair-Seite integrieren — idealerweise vorgefertigter Kurzbefehl via iCloud-Link, in den der User nur seine device_id einträgt (oder Kurzbefehl-Link direkt mit device_id generieren auf der /pair-Seite). Aufgefallen 26.08.2026 bei erster iPhone-Installation (Freund von Marco). **(a) ✅ erledigt 26.08. (Anleitung + signierter Kurzbefehl `zu-mindvault.shortcut` im Repo-Root), (b) ✅ GEBAUT 26.10.2026** — Pair-Seite zeigt iOS-Usern jetzt eine "Share from any app"-Sektion mit Copy-ID-Button + "Get Share Shortcut"-Link. **NOCH OFFEN: iCloud-Link des publizierten Kurzbefehls in `frontend/app/pair/page.js` eintragen** (Konstante `IOS_SHORTCUT_URL`, Sektion bleibt versteckt bis Platzhalter ersetzt). Kurzbefehl teilen: Kurzbefehle-App → Rechtsklick → Teilen → iCloud-Link kopieren.
7. [ ] **Semantische Suche + Voll-Analyse-Pipeline (großes Projekt, Plan steht)** — Basis: Bauplan "Semantische Suche und Tags" (12.11.2026, aus separatem Chat) mit Claudes Korrekturen:<br>   • **Storage:** sqlite-vec in bestehender SQLite (better-sqlite3 ✓ kompatibel), Frames als JPGs in `data/frames/<link_id>/` (persistent, NICHT in DB, vom Auto-Backup ausschließen — regenerierbar). Bestehende `embedding`-BLOB-Spalte ersetzen, nicht duplizieren.<br>   • **Kein Ollama/transformers.js:** vorhandenen python-standalone-Stack nutzen (CLIP + sentence-transformers auf MPS). Text-Modell: multilingual-e5-base (~1,1 GB, Dim 768) oder -small (~470 MB, Dim 384) statt bge-m3 (zu groß fürs DMG).<br>   • **Voll-Analyse pro Video (lokal, gratis):** ffmpeg-Szenenwechsel-Erkennung → 1 Keyframe pro Shot + Raster alle 2–3s (max ~40 für Claude, dicht für CLIP); Schnittrhythmus (Cuts, Ø Shotlänge) als Metadaten; dominante Farbpalette pro Shot; Whisper-Transkript (existiert). `get_frames` bekommt Modus "ein Keyframe pro Shot" + optional 2–3 Folgeframes pro Schnitt (Claude liest daraus Kamerabewegung).<br>   • **Neue MCP-Tools:** semantic_search (text/visual/hybrid, visual-Queries englisch), find_similar, search_by_image, get_frame_at, update_tags (gegen tag_vocab validiert), index_status.<br>   • **Tags:** tag_vocab (DE-Haupttag + EN-Synonym, Kategorien Licht/Farbe/Kamera/Format/Ort/Gattung/Inhalt/Stimmung), Spalte `source` (auto/analyse/manuell, Gewichtung manuell>analyse>auto). Bekannte Auto-Tag-Fehler: "Studio / Stage" + "Chaotic" fast überall, Bsp. Link 1035 fälschlich "Teal & Orange"+"Night".<br>   • **Pipeline:** Job-Tabelle + Worker (läuft nur bei offener App), `npm run reindex` (--frames/--text/--all/--since), content_hash + embedding_meta für inkrementelles Neuberechnen, save_scene_analysis triggert Embedding-Update.<br>   • **Analyse-Format** (bereits etabliert, 35/132 Videos): Blöcke KURZ/SZENEN/LOOK/INHALT/STIMMUNG/TAGS, SZENEN-Zeilen "0:00–0:08 – …" → Tabelle scenes mit Timestamps.<br>   • **Phasen:** 2) update_tags+tag_vocab+FTS5 → 3) Text-Embeddings+semantic_search → 4) Frames+CLIP+visuelle Suche → 5) Worker+Frontend (Suchumschalter Stichwort/Bedeutung/Look, "Ähnliche Clips", Sprung zum Timestamp). Tests mit echten Links im Bauplan definiert (1005 Turnhalle, 968 Restaurantküche, 990 Porzellan, 1001 Weizenfeld, 1000 Jacot).
8. [ ] Screen Recording der App machen → Panel 2 Video einbauen
9. [ ] OG Image mit echtem App-Screenshot aktualisieren
10. [ ] Google Search Console: Site verifizieren + Sitemap einreichen
11. [ ] Beta-Tester rekrutieren (MindVault-Beta-Guide.docx ist bereit)
12. [ ] Loose-End-Cleanup (alte Landing HTMLs, temp files)
13. [ ] Activation/Licensing System Status prüfen
14. [ ] MobileQRSection URL prüfen (`mind-vault-chi.vercel.app` → mindvault.ch?)
15. [ ] **Playwright E2E-Tests** einrichten — automatisiertes Testen aller Kernfunktionen nach jedem Build (statt manuell). Electron-Support vorhanden. Einmalig ~2-3h Aufwand, danach läuft alles in ~3 Min. automatisch. Besprochen am 11.03.2026.

---

## 💡 Wichtige Designentscheidungen & Kontext

- **Kein Cookie-Banner nötig** — weil: self-hosted Fonts, kein Google Analytics, kein Tracking
- **Cookie-freie Strategie beibehalten** — wenn Shop/Video später kommt: self-hosted oder privacy-friendly Lösungen wählen
- **SEO**: JSON-LD (SoftwareApplication), OG Tags, sitemap.xml, robots.txt — alles vorhanden
- **Kein Vercel** für die Hauptsite — deployed auf Cloudflare Pages via git push
- **Mind-Suche = Fuse.js** (clientseitige Fuzzy-Suche über Titel, Beschreibung, Transkript, Tags). Die frühere CLIP-Embedding-Suche wurde entfernt weil sie bei jedem Tastendruck die Reihenfolge neu sortierte → unruhiges Springen der Links. Fuse.js ist stabil und schnell. Whisper-Transkript ist als `transcript`-Key in Fuse integriert → durchsuchbarer Gesprächsinhalt von Videos.
- **Marco nutzt IMMER die installierte App, nie den Dev-Modus.** Konsequenz für Claude: Bei jeder Backend-/Frontend-Änderung gehört der Build+Install-Schritt in die Terminal-Anleitung (dist:test für interne Iteration, dist für Release-Kandidaten; danach App ersetzen + neu starten). Nur mcp-server/-Änderungen brauchen keinen App-Build — dort reicht Claude-Desktop-Neustart. Festgehalten 12.11.2026.
- **Marco's Tendenz**: Von Idee zu Idee springen → Loose Ends entstehen. Dieses Dokument helfen gegenzusteuern.
- **Der Code ist nicht das Problem — der Input ist es.** (Claude, vor ~3 Wochen)
- **CI-REGEL: KEINE EMOJIS/ICONS** — MindVault CI ist minimalistisch und elegant. Keine Emoji-Icons in der UI verwenden. Wenn überhaupt Icons, dann dezent und typografisch (z.B. `—`, `·`, `+`, `✓`, `✕`, Buchstaben). Gilt für alle Komponenten: Onboarding, Settings, LinkGrid, CollectionsGrid, etc. Bereinigt am 12.03.2026 abends.

---

## 🔄 Update-Protokoll

| Datum | Was wurde geändert |
|-------|-------------------|
| 11.03.2026 | Dokument erstellt, Codebase-Scan, Loose Ends dokumentiert, Build-Zeiten-Problem dokumentiert, Google Drive Sync eingerichtet, Playwright als Test-Option besprochen |
| 12.03.2026 | Bugs entdeckt & fixes implementiert: python-standalone für portable AI, DB-Pfad fix, Keychain signing, Google Drive Sync, dist:test getestet. Pending: python-standalone auf zweitem Account testen → npm run dist:test |
| 12.03.2026 (abend) | Signing-Fix für `npm run dist` / `dist:test` implementiert:<br>• `afterPack.js`: Strip adhoc sigs NUR wenn `CSC_IDENTITY_AUTO_DISCOVERY !== 'false'` (echte Builds). Test-Builds überspringen das Stripping.<br>• `package.json dist:test`: `--config.mac.hardenedRuntime=false` hinzugefügt (hardenedRuntime + adhoc signing = Fehler "code has no resources")<br>• Root cause: codesign --remove-signature + hardenedRuntime + adhoc = inkompatibel. Getrenntes Verhalten je nach Build-Typ löst das. |
| 12.03.2026 (session 2) | **3 kritische Bugs gefixt:**<br>1. **CLIP CRASH im DMG**: `package.json` Filter `!python-standalone/**/test_*.py` entfernte `torch/_inductor/test_operators.py` — ist KEIN Testfile sondern echtes Modul. Fix: `test_*.py` und `*_test.py` Exclusions entfernt. Nur noch `tests/` Ordner werden excludiert.<br>2. **Backup/Import verlor Eye/Mind Space**: `INSERT OR IGNORE` im Import enthielt `space` Spalte nicht → alle Links landeten in Eye (DEFAULT). Fix: `space`, `media_path`, `media_type`, `media_saved`, `file_path` zum Import hinzugefügt.<br>3. **Instagram Thumbnail Repair**: Expired CDN URLs konnten nicht re-downloaded werden. Fix: Repair nutzt jetzt 3 Fallback-Stufen: (a) Original-URL, (b) lokale Media-Datei → ffmpeg Thumbnail, (c) yt-dlp frische URL.<br>Ausserdem: Whisper-Debug Endpoint (`/api/whisper-debug`) eingebaut. |
| 12.03.2026 (nachmittag) | **Emoji/Icon Cleanup** — Alle Emoji-Icons aus UI-Komponenten entfernt: OnboardingModal (👁️🧠⭐🔒☁️⚠️🖥️🌐 → typografische Alternativen), VideoPlayerModal (📁→↗), CollectionsGrid (⚡📁→—), CollectionFilter (📁→Text), LinkGrid (🔑💳📡⚠️→·, ☁️ entfernt), PWAInstallButton (📥 entfernt). CI-Regel in Brain dokumentiert: MindVault = minimalistisch, elegant, keine Emojis. |
| 12.03.2026 (session 3) | **Whisper fehlte in python-standalone**: `build-clip-bundle.sh` installierte nur torch+CLIP+sentence-transformers, aber NICHT openai-whisper. Fix: `pip install openai-whisper` zum Build-Script hinzugefügt. Whisper manuell in bestehende python-standalone nachinstalliert. YouTube-Titel-Bug (iOS Share Text überschreibt echten Titel) war bereits in Session 2 gefixt. |
| 13.03.2026 (nachmittag) | **Video Landing Page Proposal:** `landing.html` + `MV1.mp4` nach `frontend/public/` deployed. Video web-optimiert (32MB→2.4MB). Font-System: Humane + Inter 300. App-Icon base64 eingebettet. Erreichbar unter mindvault.ch/landing.html. Nächster Schritt: LandingBetaContent.js ersetzen für echte Homepage. |
| 13.03.2026 | **Release-Pipeline vollständig gefixt:** entitlements + disable-library-validation (Team ID crash), torch/testing Exclusion entfernt (CLIP fix), notarize-only.js ZIP-Bug + stderr fix + create-dmg (Homebrew) für schönes DMG-Layout, re-sign.js --force Flag-Parsing fix. Version 0.9.0-beta.1 notarisiert + an Tester gegeben. |
| 03.04.2026 | **Whisper vollständig gefixt + neue Features + 0.9.2 Distribution-Build vorbereitet:**<br><br>**Whisper-Fixes (`backend/src/whisper.js`):**<br>• `YTDLP` + `getCookieArgs` aus `downloader.js` importiert → yt-dlp wurde vorher als String `'yt-dlp'` aufgerufen, nicht als bundled Binary → crashed in .app<br>• Sequential Queue implementiert (`_runExclusive`, `_drainWhisperQueue`) → max. 1 Whisper-Job gleichzeitig, RAM-Kontrolle<br>• JSON-Parse-Fix: Whisper gibt `Detected language: X` vor dem JSON aus → stdout polluted. Fix: letzte Zeile die mit `{` beginnt nehmen statt alles parsen.<br>• `err.stderr` im catch-Block geloggt für besseres Debugging<br><br>**VideoPlayerModal — Set Thumbnail via Rechtsklick:**<br>• `POST /links/:id/set-thumbnail` Endpoint in `routes.js` → ffmpeg extrahiert Frame bei `time`-Sekunde → speichert als `local_thumbnail`<br>• Rechtsklick-Kontextmenu auf Video mit "Set as thumbnail" (kein Emoji — CI-Regel)<br>• **Kritischer Fix:** `e.stopPropagation()` auf `onContextMenu` des Video-Elements → React Portal Bubbling verursachte 2 Kontextmenus gleichzeitig<br>• Success-Toast im Video-Container<br><br>**Re-Analyse Progress-Indikator (`LinkGrid.js`, `LinkCard.js`, `globals.css`):**<br>• `analyzingIds` State (Set) in LinkGrid → ID wird beim Start des Re-Analyse hinzugefügt, bei SSE `link-updated` entfernt<br>• `isAnalyzing` Prop an LinkCard → pulsierende blaue Border-Animation (`card-analyzing` CSS class)<br>• Kontextmenu zeigt "⟳ Analysing…" (disabled) während Analyse läuft<br>• Transcript Modal zeigt Spinner während Analyse<br><br>**Media Cache Path Setting:**<br>• `getMediaCacheDir()` in `downloader.js` → prüft `media_cache_path` Setting zur Laufzeit, Fallback auf `MEDIA_DIR`<br>• `FFMPEG` aus `thumbnails.js` exportiert für `routes.js`<br>• `/files/media` → dynamischer Endpoint statt statischer Route (prüft media_cache_path)<br>• `resolveVideoPath` prüft auch media_cache_path für `media_path` Dateien<br>• `POST /pick-folder/media-cache`, `GET /media-cache-stats`, `POST /move-media-cache` Endpoints<br>• Settings-UI: "Media cache folder" Sektion in Import/Export Tab<br><br>**Test-DMG Script Fixes (`scripts/create-test-dmg.js`):**<br>• Stale `/Volumes/MindVault` Volume wird vor neuem Mount unmounted<br>• `-fs APFS` → `-fs HFS+` (APFS TCC Permission-Issues auf neueren macOS)<br><br>**0.9.2 Distribution-Build Status:**<br>• Frontend ✅, native rebuild ✅, packaging ✅, 282 Binaries signiert ✅<br>• Notarisierung ❌ — Apple lehnt ab: "The signature of the binary is invalid" für `MindVault` + `Electron Framework`<br>• Root Cause: Electron überschreibt seine eigenen Signaturen beim Packaging → muss danach komplett re-signiert werden<br>• **Lösung:** Zwei-Schritt-Flow: `npm run dist:resign` (MacOS Keychain nötig!) → dann `npm run dist:notarize`<br>• Diese zwei Befehle müssen direkt auf dem Mac ausgeführt werden (nicht in der Linux-VM)<br><br>**Apple Credentials (für Notarisierung):** Liegen im macOS-Schlüsselbund als notarytool-Profil `mindvault-notary` (einmalig: `xcrun notarytool store-credentials mindvault-notary`, Apple-ID marco.pro.frei@gmail.com, Team-ID QKY47Z9SPY, App-spezifisches Passwort). Passwörter NIE in dieses Dokument oder ins Repo schreiben. Das frühere Passwort lag hier öffentlich auf GitHub und wurde am 23.11.2026 als kompromittiert eingestuft.<br>• Befehl: `cd ~/Documents/MindVault && npm run dist:resign && npm run dist:notarize` |
| 19.04.2026 | **0.9.3 Bug-Fixes + YouTube-Titel-Fix:**<br><br>**Bug 1 — Links erschienen erst nach Neustart (SSE Live-Update kaputt):**<br>• Root Cause: SSE-Verbindung kann im Electron-Renderer silently droppen; kein "catch-up" beim Reconnect<br>• Fix in `frontend/components/LinkGrid.js`: `es.onopen` Handler hinzugefügt → bei jeder (Re-)Verbindung wird Cache geleert + frischer Fetch gemacht<br>• Fallback-Interval: `120s → 30s`, triggert jetzt auch bei `readyState !== OPEN` (nicht nur CLOSED)<br>• SSE Heartbeat in `backend/src/routes.js`: `30s → 15s` um stille TCP-Drops zu verhindern<br><br>**Bug 2 — PWA zeigte nie neue Links:**<br>• Root Cause: PWA pollte alle 30s, `updated_at`-Vergleich verhinderte Update wenn Supabase-Sync fehlschlug<br>• Fix in `frontend/app/library/page.js`: Supabase Realtime-Subscription auf `library_cache` Tabelle → PWA reagiert in <1s wenn Desktop-Backend schreibt<br>• 30s-Polling bleibt als Fallback bestehen<br><br>**YouTube-Titel-Bug:**<br>• Root Cause: iOS-Share-Sheet / Telegram schicken "Marco Frei hat ein Video gesendet…" als Titel mit<br>• Fix in `backend/src/routes.js`: Für Video-Platforms (YouTube, Vimeo, TikTok, Instagram) wird der initial übergebene Titel beim Insert auf `null` gesetzt → Background-Fetch via oEmbed/yt-dlp setzt immer den echten Titel<br><br>**Browser Extension URL gefixt** (`frontend/app/extension/page.js`):<br>• `EXTENSION_ID_PLACEHOLDER` → `nbpidmgodflgpbjjfkahailfaaogfoln` (echte Chrome Web Store ID)<br>• Extension Status: "Veröffentlicht - Nicht gelistet" (via Direct Link erreichbar)<br><br>**GitHub Auto-Updater Fix** (`electron/main.js`):<br>• `GITHUB_REPO = 'MindVault-releases'` → `'MindVault'` (falscher Repo-Name, 0.9.1-User erhielten keine Update-Benachrichtigung)<br>• 0.9.2-User erhalten ebenfalls keine Auto-Benachrichtigung (Binary bereits gebaut) → manuell informieren<br><br>**Commit:** `64b14d3` — Push von Mac-Terminal nötig (`git push origin main`) | 19.04.2026 |
| 19.04.2026 (2) | **yt-dlp Auto-Updater — Vimeo 401 / Instagram Download-Fail:**<br>• Root Cause: Vimeo hat am 20.07.2026 die anonyme OAuth-Auth für yt-dlp gekappt (yt-dlp Issue #17271) → "HTTP Error 401" beim Download. Upstream-Fix im yt-dlp Release vom 04.08.2026. Gebündeltes yt-dlp in der App war vom März 2026 → Vimeo 401, Instagram silent fail, YouTube lief noch.<br>• Fix `downloader.js`: User-schreibbare yt-dlp-Kopie in `~/Library/Application Support/mindvault/data/bin/yt-dlp` (wird beim ersten Start aus dem Bundle kopiert). `findYtdlp()` bevorzugt diese Kopie. `startYtdlpAutoUpdate()`: `yt-dlp -U` 30s nach Start + alle 24h → Extractor-Breakages fixen sich selbst ohne App-Release.<br>• Bonus-Fix `metadata.js`: rief bare `'yt-dlp'` auf (nicht im PATH der packaged .app → schlug immer still fehl) + hardcoded `--cookies-from-browser firefox` (crash ohne Firefox). Jetzt: `YTDLP` + `getCookieArgs()` aus downloader.<br>• **WICHTIG:** Fix wirkt erst ab 0.9.3-Build. 0.9.2-User haben weiterhin das alte Binary. Commit `ddb7e54`. |
| 05.08.2026 | **0.9.3 Release veröffentlicht:** https://github.com/Varxan/MindVault/releases/tag/v0.9.3<br>• Gebündeltes yt-dlp auf **Nightly 2026.08.04.234419** aktualisiert (enthält Vimeo `macos_basic` Fix #17292 + Instagram Fix #17278 — beide NICHT im Stable 2026.07.04!). Self-Updater nutzt jetzt `--update-to nightly` (Commit `e686b9d`).<br>• **Lesson: yt-dlp immer von yt-dlp-nightly-builds laden**, nicht vom Stable-Release — Extractor-Fixes brauchen Monate bis Stable.<br>• Frisch heruntergeladenes yt-dlp-Binary wird von macOS gekillt (`zsh: killed`) → Fix: `xattr -cr` + `codesign --force --sign -`. Beim App-Build wird es eh mit Developer-ID neu signiert.<br>• Notarisierung schlug erst mit **403 "required agreement missing/expired"** fehl → Apple Developer Agreement auf developer.apple.com neu akzeptieren, ~15-30 Min. Propagierung abwarten, dann klappt's.<br>• Alte Altlast entfernt: `v1.0.1` Test-Release + Tag von GitHub gelöscht (hätte sonst irgendwann den Auto-Updater verwirrt — der nimmt `/releases?per_page=1`, das NEUESTE Release inkl. Prereleases).<br>• DMG liegt in `dist/mac-arm64/`, nicht `dist/` (für gh release create). |
| 12.11.2026 (5) | **Collections-Lösch-Bug ENDGÜLTIG gefunden (CSS, nicht Drag):** `.card-actions` startet mit `pointer-events:none`; `.collection-card:hover .card-actions` setzte nur `opacity:1`, vergaß aber `pointer-events:auto` (die `.card:hover`-Regel der Link-Karten hatte es). X/Stift waren sichtbar, aber klick-transparent → Klick fiel auf die Karte durch und ÖFFNETE die Collection. Einzeiler-Fix in `globals.css`. Diagnose-Schlüssel war Marcos Beobachtung "Klick auf X öffnet die Collection". Backend-Löschpfad per MCP-Livetest verifiziert (Collection 37 angelegt+gelöscht). Die Drag-Guard-/res.ok-Fixes von vorher bleiben als sinnvolle Härtung. |
| 12.11.2026 (4) | **Code-Audit + Cleanup:** 15 Landing-HTMLs → `archive/` verschoben. Zum Löschen vorbereitet (in Marcos Bash): routes.js.tmp, tag-catalog.backup.js, 4× backend/test-*.js, PWAInstallButton.js (nirgends importiert), MINDVAULT_FEATURES_STATUS.js, test-html-export.html, test-write.txt. **Bug gefixt: Pairing-QR-Fallback zeigte auf tote Vercel-Domain** (`MobileQRSection.js` → mindvault.ch; Brain-TODO MobileQRSection damit erledigt). **Optimierung:** `getAllLinksForSync` ohne embedding-BLOB für library-sync (lief bei jedem Sync mit MB an Binärdaten). **Befund, bewusst belassen:** `/search/semantic`-Endpoint ist write-only (Frontend nutzt ihn seit Fuse-Umbau nicht mehr) — bleibt als Fundament für Phase 3. **Marcos Entscheidung offen:** 841-MB-Testvideo (Audemars) im Repo-Root löschen, MV1.mov (32 MB Rohmaterial) woanders sichern. |
| 12.11.2026 (3) | **Handover aus Analyse-Chat abgearbeitet:** create_collection, rename_collection, remove_from_collection, delete_collection (nur mit confirm=true nach User-Rückfrage) als MCP-Tools ergänzt → **14 Tools total**. Suche auf GANZE Wörter umgestellt ("rain" findet nicht mehr "training"), Präfix-Matching nur noch als Fallback bei null Treffern. update_tags + FTS5 waren bereits aus Phase 2 vorhanden (Handover-Punkte 4+5 damit erledigt). **Vorgemerkt: Collection "surf"** (abstraktes Wasser) mit Links 1028, 884, 89, 863, 1058, 546, 914, 805 — anlegen sobald neuer Build installiert + Claude Desktop neu gestartet. Analyse-Stand: 35/132 Videos. |
| 12.11.2026 (2) | **Phase 2 der semantischen Suche GEBAUT + Collections-Bugs gefixt:**<br>• **tag_vocab**: Tabelle mit 76 kuratierten Tags (DE-Haupttag + EN-Synonyme, 8 Kategorien), Seed in `database.js`.<br>• **update_tags** (MCP-Tool + PATCH `/links/:id/tags`): add/remove mit Vokabular-Validierung, Synonyme lösen zum Haupttag auf ("backlight"→"Gegenlicht"), unbekannte Tags werden gemeldet statt angelegt (`allow_unknown` zum Erzwingen). Plus **list_tag_vocab** Tool. MCP-Server jetzt 10 Tools.<br>• **FTS5-Suche**: `links_fts` Virtual Table über Titel/Beschreibung/Tags/Notiz/Transkript/Scene-Analyse, Trigger halten sie synchron, Auto-Rebuild beim Start bei Desync, bm25-Ranking + Präfix-Matching in GET /links (LIKE bleibt Fallback). 8/8 SQL-Tests bestanden (in-memory).<br>• **Collections-Bugfixes:** (1) draggable-Wrapper fraß Klicks auf X-Button + Rename-Feld → handleDragStart bricht Drag auf interaktiven Elementen ab; (2) Rename zeigte Server-Fehler nicht (optimistisches UI revertierte nach 10s-Poll) → res.ok-Check + alert; (3) Routen-Konflikt: PATCH /collections/reorder wurde von /collections/:id abgefangen (id="reorder" → 404, Drag-Sortierung speicherte NIE) → Digit-Guard mit next().<br>• NOCH OFFEN aus Phase 2: Tag-`source`-Ebene (auto/analyse/manuell) — braucht Schema-Refactor, auf Phase 3 verschoben. |
| 12.11.2026 | **MCP-Server + Deep Scene Analysis gebaut:**<br>• **Neuer Ordner `mcp-server/`** — Node-MCP-Server (stdio, @modelcontextprotocol/sdk), wrappt die lokale Backend-API. 8 Tools: search_links, get_link, add_link, list_links_needing_analysis, get_frames, save_scene_analysis, list_collections, add_to_collection. Setup siehe `mcp-server/README.md` (claude mcp add bzw. Desktop-Config).<br>• **Konzept Deep Analysis:** Claude zieht via `get_frames` Stills (1–30, gleichmäßig verteilt, mit Timestamps) aus lokal heruntergeladenen Videos, schaut sie SELBST an und schreibt Szenen-Beschreibungen via `save_scene_analysis` zurück. Kein API-Key in der App — läuft über Marcos Max-Plan-Session (bewusste Entscheidung gegen API-Variante).<br>• **Backend neu:** DB-Spalte `scene_analysis`, Endpoints POST `/links/:id/extract-frames` (ffmpeg, 768px JPGs in `data/frames/`), PATCH `/links/:id/scene-analysis`, GET `/links-needing-analysis`, GET `/files/frames/:name`. Suche (GET /links + searchLinks) durchsucht jetzt auch `transcript` + `scene_analysis`.<br>• Protokoll-Test bestanden (initialize + tools/list → 8 Tools).<br>• **Wiederkehrender Agent möglich:** Claude Scheduled Task alle 2 Tage (Prompt im README). Bedingung: Mac wach + MindVault läuft.<br>• Scene-Analysen sind damit in App-Suche UND Claude-Suche auffindbar ("such das Video mit dem Kickflip" → Treffer auf Szenen-Ebene). |
| 05.08.2026 (2) | **Download-Bug final gelöst — Root Cause: falsche Browser-Cookies:**<br>• Symptom: Vimeo "only works when logged-in" + Instagram silent fail IN DER APP, obwohl identischer yt-dlp-Befehl im Terminal funktionierte.<br>• Root Cause: `getCookieArgs()` prüfte Firefox VOR Chrome. Auf Marcos Mac lagen zwei uralte Firefox-Profile → App schickte leere Firefox-Cookies statt der eingeloggten Chrome-Session.<br>• Sofort-Fix bei Marco: `~/Library/Application Support/Firefox` → `Firefox_disabled` umbenannt.<br>• Code-Fix (Commit `ef59ba8`): Cookie-Browser wird jetzt nach **jüngster Cookie-DB-mtime** gewählt (= tatsächlich benutzter Browser), nicht nach fixer Reihenfolge.<br>• **Wichtig fürs Verständnis:** Vimeo-Downloads brauchen seit Juli 2026 zwingend einen Vimeo-Login im Browser (Vimeo hat anonyme Extraktion gekappt). Beim ersten Download fragt macOS nach Schlüsselbund-Zugriff für Chrome-Cookies → **"Immer erlauben"** klicken (bei nur "Erlauben" fragt jeder yt-dlp-Aufruf neu → Timeouts).<br>• Teststand: Vimeo ✅, Instagram Reels/Videos ✅, Foto-Posts ✅ (Bild-Fallback), **Video-Karusselle ❌** (yt-dlp-Upstream-Problem, Auto-Updater bringt Fix automatisch).<br>• **TODO:** 0.9.3-DMG auf GitHub enthält noch den Firefox-first-Bug — bei Gelegenheit Asset ersetzen oder in 0.9.4 ausliefern. |
| 12.03.2026 (spät) | **GROSSER PATH-AUDIT + FIX** — alle Backend-Dateien zeigten im Dev-Modus auf `backend/data/` statt auf `~/Library/Application Support/mindvault/data/`.<br>**Root Cause:** Electron's `app.getPath('userData')` nutzt `mindvault` (lowercase aus package.json `name`), nicht `MindVault` (Grossschreibung). Unser Fix hatte versehentlich `MindVault` (gross) verwendet → falsche Ordner → Links weg.<br>**Gefixt:** 11 Dateien korrigiert auf `mindvault` (lowercase): database.js, backup.js, downloader.js, gif-creator.js, routes.js, startup-analyzer.js, supabase-poller.js, embeddings.js, ai.js, library-sync.js, thumbnails.js, bot.js<br>**Backup-System verbessert:** Jetzt alle 2h statt 1x/Tag, 14 statt 7 Backups, Timestamp statt Datum im Dateinamen<br>**Weitere Fixes:** yt-dlp Firefox-Cookie Bug (crashed wenn Firefox nicht installiert), bot.js Thumbnail-Pfad, routes.js Python-Pfad, downloader.js HOME-Variable<br>**WICHTIG für Zukunft:** Electron userData = `mindvault` (lowercase). JEDER neue Backend-Pfad muss `process.env.DATA_PATH` mit `~/Library/Application Support/mindvault/data` als Fallback nutzen. NIE `__dirname/../data`! |

---

> **Für Claude:** Dieses Dokument bitte nach jeder Session mit wichtigen Änderungen, neuen Entscheidungen oder neuen Loose Ends aktualisieren. Auch wenn der Kontext voll wird — vorher dieses Dokument updaten.
>
> **Git-Commits vorschlagen:** Wenn in einer Session wichtige oder gute Änderungen gemacht wurden (Bugfixes, neue Features, Script-Verbesserungen etc.), am Ende der Session proaktiv einen `git add` + `git commit` + `git push` vorschlagen. Marco committed nicht immer selbst — ein kurzer Hinweis hilft, damit keine Arbeit verloren geht.
>
> **Versionierung:** Vor jedem `npm run dist:notarize` (Release-Build) proaktiv fragen ob die Version gebumpt werden soll. Schema: `+0.0.1` pro Release (0.9.0 → 0.9.1 → 0.9.2 …). Nicht automatisch bumpen — immer fragen. Aktuelle Version: `0.9.4` (gebaut + notarisiert, bewusst unveröffentlicht — letztes öffentliches Release: 0.9.3 vom 05.08.2026).
