# MindVault – Anweisungen für Claude Code

MindVault ist Marcos visuelles Referenz-Tool (DoP, Zürich/Amsterdam): Links, Videos und Bilder sammeln, lokal herunterladen, mit CLIP/Whisper analysieren, in Collections kuratieren, an Lighttable schicken, per MCP aus Claude steuern. Marco ist kein Entwickler: erkläre kurz und konkret, auf Deutsch (Hochdeutsch, kein ß), ohne Fachjargon-Wände.

Ausführliche Geschichte und Entscheidungen: `MINDVAULT_BRAIN.md` (Update-Protokoll oben, nach jeder Session nachführen).

## Arbeitsweise mit Marco

- Du führst Terminal-Befehle selbst aus (Build, Git, Tests). Marco macht nur: Passwörter eingeben, die App in /Applications ersetzen, in der App testen.
- Stellt Marco eine Frage, zuerst antworten, erst nach seinem Go bauen.
- Vernünftige Annahmen treffen statt viele Rückfragen. Grosse Umbauten vorher kurz ankündigen.
- Version nie selbst erhöhen: vor jedem Release-Build fragen (Schema +0.0.1, in `package.json` und `package-lock.json`).
- Nach jeder Session mit relevanten Änderungen: `MINDVAULT_BRAIN.md` nachführen und Commit + Push vorschlagen. Marco committet nicht von selbst.
- Nie ein Release erstellen, bevor die Notarisierung „✅ Done!“ gemeldet hat.

## Aufbau

- `electron/` – Electron-Hülle (main.js startet Backend und Next-Standalone per fork). Electron 45, braucht macOS 12+.
- `backend/` – Node/Express auf `127.0.0.1:3001`, SQLite (better-sqlite3). Wichtigste Dateien: `src/routes.js` (gross, 70 Endpunkte), `src/index.js` (Server, CORS, Origin-/Host-Checks), `src/database.js`, `src/downloader.js` (yt-dlp), `src/gif-creator.js`, `src/thumbnails.js`, `src/lighttable.js` (Send to Lighttable), `src/ai.js` (CLIP/Anthropic/OpenAI-Tagging), `src/whisper.js`.
- `backend/python-standalone/` – gebündeltes Python mit Torch/CLIP/Whisper. NICHT in Git (zu gross), wird lokal gebaut (`npm run clip:bundle`).
- `frontend/` – Next.js 15 (App Router). Läuft in Electron unter `/app` UND wird als Website mindvault.ch über Cloudflare Pages deployt (git push). Landing-, Privacy-, Terms-Seiten gehören zur Website, nicht löschen.
  - `components/LinkGrid.js` (Hauptansicht, gross), `LinkCard.js`, `VideoPlayerModal.js`, `SettingsPanel.js`, `LighttableSendModal.js`, `Toaster.js`
  - `app/globals.css` – zentrales Stylesheet mit Variablen (`--fs-*`, `--radius-*`, `--z-*`, Farben, Light-Theme unter `[data-theme="light"]`)
- `mcp-server/` – MCP-Server für Claude Desktop (spricht mit `http://127.0.0.1:3001/api`). Änderungen hier brauchen nur einen Neustart von Claude Desktop, keinen App-Build.
- `browser-extension/` – Chrome-Erweiterung (localhost:3001).
- `worker/` – Cloudflare Worker.
- Daten der installierten App: `~/Library/Application Support/mindvault/data` (kleines `mindvault`!), Datenbank `mindvault.db`.

## Regeln im Code

- **Nie Befehls-Strings mit Nutzerdaten.** Immer `execFile`/`execFileSync` mit Argument-Liste, nie `exec`/`execSync` mit `${…}` (war die Sicherheitslücke bis 0.9.5). Zahlen aus Requests vorher in Zahlen umwandeln und begrenzen.
- Backend lauscht nur auf `127.0.0.1`. Keine LAN-Freigabe ohne Authentifizierung. Ändernde Requests nur von erlaubten Origins (siehe `index.js`).
- Jeder neue Backend-Pfad: `process.env.DATA_PATH` mit Fallback `~/Library/Application Support/mindvault/data`. Nie `__dirname/../data`.
- Keine Emojis oder Icons in der App-Oberfläche, nur typografische Zeichen (— · + ✓ ✕).
- Keine erklärenden Hinweistexte in der UI, Oberfläche auf Englisch.
- Meldungen mit `toast()` aus `frontend/lib/toast.js`, nie `alert()`.
- Farben, Schriftgrössen, Radien und Ebenen über CSS-Variablen, keine neuen Hex-Werte im JS. Mindestschrift 11 px.
- An Lighttable geht nur Datei bzw. Link plus Original-Link als `source`, kein Titel, keine Tags, keine Notiz.
- yt-dlp immer Nightly (Self-Updater läuft mit `--update-to nightly`).

## Build und Test

```
npm install && (cd backend && npm install)   # nach Änderungen an package.json
npm run dist:test                             # unsignierter Test-Build → dist/mac-arm64/MindVault.app
```

Marco ersetzt danach die App in /Applications (Cmd+Q, App rüberziehen, „Ersetzen“; Dock-Symbol mit Fragezeichen entfernen und neu anheften). Er nutzt immer die installierte App, nie den Dev-Modus.

Vor dem Build lohnt sich: `node --check` für geänderte Backend-Dateien und `cd frontend && npx eslint app components lib` (0 Errors nötig, sonst bricht `next build` ab).

## Release

1. Version mit Marco klären, `MINDVAULT_BRAIN.md` nachführen, committen, pushen.
2. `npm run dist` – endet bekannt mit „APPLE_ID env var needs to be set“ von electron-builder; das ist an dieser Stelle egal, solange die App gepackt wurde. Rote „FAILED“-Signaturmeldungen davor sind ebenfalls normal.
3. `npm run dist:resign` – muss mit „codesign --verify --strict --deep: VALID“ enden.
4. `npm run dist:notarize` – nutzt das Schlüsselbund-Profil `mindvault-notary`. Fehler 401: App-spezifisches Passwort abgelaufen, Marco erstellt ein neues auf account.apple.com und führt aus: `xcrun notarytool store-credentials mindvault-notary --apple-id marco.pro.frei@gmail.com --team-id QKY47Z9SPY`. Fehler 403: neues Apple-Agreement auf developer.apple.com bestätigen, 15–30 Min warten.
5. Erst nach „✅ Done!“: `gh release create vX.Y.Z dist/mac-arm64/MindVault-X.Y.Z-arm64.dmg --title "MindVault X.Y.Z" --notes "…"` (Notes auf Englisch, ohne Gedankenstriche).
6. Der Auto-Updater nimmt das neueste GitHub-Release inkl. Prereleases: keine Test-Releases liegen lassen.

DMG liegt in `dist/mac-arm64/`, nicht in `dist/`. `scripts/patch-builder.js` patcht electron-builder-Interna; bei einem electron-builder-Update prüfen, ob die Patches noch greifen.

## Git-Fallen

- Grosse Dateien nie committen (GitHub-Limit 100 MB): `backend/python-standalone/`, Videos im Wurzelordner, `dist/`. Stehen in `.gitignore`; vor `git add -A` kurz `git status` prüfen.
- Credentials nur in `backend/.env` (nicht in Git) bzw. im Schlüsselbund.

## Stand (18.12.2026)

- Öffentlich: v0.9.5 (06.12.2026) – Achtung: dieses DMG ist NICHT notarisiert (401 bei der Notarisierung) und enthält noch die Sicherheitslücke.
- 18.12.: **0.9.6** gebaut, getestet, committet; Release-Build läuft. Enthält Sicherheits-Fixes (127.0.0.1, Origin-/Host-Checks, execFile überall), Aufräumen (Telegram-Bot, alte Embedding-Suche entfernt, Notizen nach `archive/notes`), Electron 45, multer 2, better-sqlite3 12.11, neues Einstellungsfenster mit aufklappbaren Gruppen, Toasts, Fokus-Rahmen, reduzierte Bewegung, Design-Variablen, Mindestschrift 11 px, better-sqlite3 13 (Node-API), Einstellungsfenster als Portal. ESLint-Regeln für die Website-Seiten gelockert, damit `next build` durchläuft.
- Offen danach: `routes.js` und `LinkGrid.js` aufteilen; Eingabefeld statt Plus-Knopf; Metadaten der Karten beim Hover; schwarze Balken in Vorschaubildern erkennen (nur Balken entfernen, nie Bildinhalt beschneiden); Build ohne `dist:resign`-Umweg; semantische Suche (Plan im Brain-Dokument, Phasen 3–5).
- Review-Report: Claude Doc „MindVault Review: Code und Design“.
