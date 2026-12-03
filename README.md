# Meme of the Week

Ein kleines, privates Meme-Format für 5–10 Leute. Drei Seiten, ein Nuxt-Server, eine SQLite-Datei. Oberfläche auf Deutsch mit Vuetify, ohne externe Datenbank oder Auth-Dienst.

## Starten

Voraussetzung: Node.js **22.22.3+** (oder **24.15.0+**, alternativ Node 26+) und **npm 11.21.3 oder neuer**. Die folgenden Befehle verwenden die geprüfte npm-Version ohne globale Installation.

```bash
cp .env.example .env
# In .env ADMIN_PASSWORD setzen: mindestens 12 Zeichen.
npx --yes --package npm@11.21.3 npm ci
npm run dev
```

Öffne http://localhost:3000. Der erste Start mit leerer Datenbank legt den Nutzer aus `ADMIN_USERNAME` mit `ADMIN_PASSWORD` an. Dieser erste Account hat alle drei Rollen. Im Kopfbereich unter **Nutzer** kannst du weitere Accounts anlegen, Rollen kombinieren und Passwörter zurücksetzen. Es gibt keine öffentliche Registrierung.

`ADMIN_PASSWORD` wird nur für die initiale Einrichtung verwendet; spätere Passwortänderungen erfolgen im Admin-Dialog. Es ist kein fest eingebautes Passwort vorhanden.

## Fehler bei der Installation mit npm 10

`Cannot read properties of null (reading 'edgesOut')` ist ein bekannter Fehler im npm-Abhängigkeitsresolver, der sich mit diesem Projekt unter npm 10 reproduzieren lässt ([npm/cli#9787](https://github.com/npm/cli/issues/9787)). Node 22 kann ab Version **22.22.3** weiterhin verwendet werden; ältere Node-22-Versionen erfüllen die Anforderungen der sicherheitsaktualisierten Nuxt-Version nicht. Die mitgelieferte npm-10-Version reicht für die Installation nicht aus.

Nach einem `git pull` im Projektordner:

```bash
npx --yes --package npm@11.21.3 npm ci
npm run build
npm start
```

Alternativ npm einmalig auf 11.21.3 aktualisieren (`npm install --global npm@11.21.3`) und anschließend `npm ci` verwenden. `npm ci` installiert die eingecheckte Lockdatei und ersetzt einen eventuell unvollständigen `node_modules`-Ordner. Die App-Daten in `.data` und die Konfiguration in `.env` bleiben erhalten. Docker und GitHub Actions verwenden ebenfalls npm 11.21.3 und `npm ci`.

## Die drei Seiten

- **Meme View + Rating** (`/`): aktuelle Contender, MOTW-/MOTM-Voting, eigene Stimmen, Ergebnisse und Voting-Archiv. Memeleads starten und beenden Votings über einen Dialog.
- **Contender Upload** (`/upload`): fertiges Meme hochladen oder ein Bild mit Text oben/unten versehen. Vorschau im Browser; Pflichtauswahl einer Sammelphase, ein Upload pro Nutzer und Phase. Wochenphasen und freie Sammlungen können parallel laufen. Nach Abschluss eines Wochenvotings beginnt automatisch die Sammlung für die Folgewoche.
- **Ranking** (`/ranking`): Mitglieder nach erhaltenen Votes, MOTW-Siegen oder MOTM-Siegen sortieren, plus Gewinner-Galerie.

Accounts, Memes und Bilder sind nur nach Anmeldung zugänglich. Ein öffentliches Quellcode-Repository macht die Inhalte der laufenden App nicht öffentlich.

## Rollen

| Rolle | Rechte |
| --- | --- |
| Admin | Accounts anlegen, Rollen zuweisen, Passwörter zurücksetzen |
| Memelead | Sammelphasen anlegen, freie Sammlungen schließen, Wochen-/Monats-/freie Votings eröffnen und endgültig beenden |
| Member | Ein Meme pro ausgewählter Sammelphase erstellen/hochladen und während offener Votings abstimmen |

Rollen sind unabhängig und kombinierbar. Ein Admin benötigt zusätzlich `member` zum Voten und `memelead` zum Verwalten der Votings. Änderungen gelten sofort für bestehende Sessions. Der letzte Admin kann seine Admin-Rolle nicht verlieren. Ein Passwort-Reset beendet alle Sessions dieses Accounts.

## Spielregeln

- Kalenderwoche: ISO-Woche, Montag bis Sonntag. Zeitzone standardmäßig **Europe/Berlin**, per `APP_TIMEZONE` konfigurierbar.
- MOTW: **eine Stimme pro Member und Voting** für ein Meme dieser Woche.
- MOTM: **bis zu drei Stimmen pro Member und Voting**, verteilt auf verschiedene Memes. Nur Gewinner abgeschlossener MOTW-Votings nehmen teil, einschließlich aller gemeinsamen Sieger bei Gleichstand. Der **Montag der Kalenderwoche** bestimmt den Zielmonat, unabhängig von Upload-Datum, Wochenende und Zeitpunkt der Auswertung. Beispiel: 30.11.–06.12.2026 zählt zum November. Weniger als drei Stimmen sind erlaubt.
- Während ein Voting offen ist, nimmt ein erneuter Klick die eigene Stimme zurück. Stimmen für eigene Memes sind in allen Voting-Arten gesperrt, auch über die API. Noch laufende Votings zählen beim Abschluss keine Eigenstimmen aus der bisherigen Regelung. Bereits abgeschlossene Ergebnisse bleiben unverändert.
- Mehrere Sammlungen und Votings dürfen gleichzeitig offen sein. Memeleads legen reguläre Wochenphasen oder freie Sammlungen mit eigenem Namen an. Pro Zielwoche gibt es eine reguläre Sammlung; freie Sammlungen haben keinen Kalenderzeitraum. Jede Phase bzw. jeder Monat wird höchstens einmal ausgewertet.
- In **Meme View** sind vergangene Wochen einschließlich ihrer Memes und Ergebnisse auswählbar. Die Monatsauswahl enthält auch vergangene Monate; noch nicht durchgeführte Monatsvotings können nachträglich eröffnet und bewertet werden, auch parallel zu einem anderen Monatsvoting. Ein abgeschlossenes Voting bleibt endgültig.
- **Freie Sammlungen** haben ein eigenes Voting mit einer Stimme pro Member und Phase. Ihre Memes, Stimmen und Siege gehen weder in das Ranking noch in die MOTM-Qualifikation ein. Freie Phasen können auch ohne Voting geschlossen werden.
- Beim Eröffnen wird die Kandidatenliste fixiert. Für eine bereits gestartete Woche werden keine weiteren Uploads angenommen. Ein Monatsvoting kann erst eröffnet werden, wenn alle Wochen mit vorhandenen Memes, deren Montag im Zielmonat liegt, ausgewertet sind. Nach dem Monatsstart sind neue Uploads und Wochenvotings für diese Wochen gesperrt. Deshalb Monatsvotings erst nach der Sammelphase eröffnen. Upload-Sperren richten sich ebenfalls nach dem Montag, nicht nach dem Upload-Monat.
- Nach Abschluss eines MOTW-Votings wird sofort für die folgende ISO-Woche gesammelt, auch wenn sie noch nicht begonnen hat. Das Wochenlimit gilt pro **Zielwoche**, sodass ein Mitglied nach seinem Beitrag für die abgeschlossene Runde direkt wieder für die nächste Runde einreichen darf. Bei längeren Pausen ist die aktuelle Kalenderwoche die früheste Sammelwoche. Ein Monatsvoting verschiebt die Sammelwoche nicht. Die Monatszuordnung folgt weiterhin dem Montag der Zielwoche.
- Bei **jedem Upload muss die Sammelphase explizit angegeben werden**; es gibt keine automatische Zuordnung nach Datum. Die automatische Wochenphase ist nur eine der auswählbaren Phasen. Ein Meme pro Member und Phase erlaubt gleichzeitig je einen Beitrag in mehreren Sammlungen.
- Uploads können nach der Einreichung nicht ersetzt werden. Die Wochenbegrenzung gilt auch dann, wenn noch kein Voting existiert.
- Einsender bleiben in der Sammelphase und im laufenden Voting anonym. Die API liefert die Zuordnung erst nach Auswertung der Sammlung; auch das Ranking zeigt bis dahin keine zugehörigen Namen oder Meme-Zähler. Freie Sammlungen ohne Voting bleiben anonym. Im MOTM-Voting werden Namen bis zum Monatsabschluss erneut ausgeblendet; bereits veröffentlichte MOTW-Ergebnisse bleiben historisch zugänglich.
- Ein Klick auf ein Meme öffnet eine große, per Escape oder Schließen-Button schließbare Ansicht. Das funktioniert in Meme View und in der Gewinner-Galerie.
- Voten ist ausschließlich während offener Votings möglich. Live-Zwischenergebnisse bleiben verborgen.
- Beim Beenden gewinnen alle Memes mit der höchsten positiven Stimmzahl. Gleichstand bedeutet gemeinsame Sieger. Ohne Stimmen wird kein Sieg vergeben. Das Beenden ist endgültig.
- Ranking: Ausschließlich reguläre Wochenmemes und die Summe erhaltener Stimmen aus **abgeschlossenen** Wochen- und Monatsvotings. Freie Memes zählen auch nicht zur Anzahl eingereichter Ranking-Memes. Siege werden beim Beenden gespeichert, nicht bei jedem Seitenaufruf neu vergeben. Gleiche Werte teilen sich den Rang.

## Betrieb

```bash
npm run audit
npm run typecheck
npm test
npm run build
npm start
```

`npm start` liest die lokale `.env`, falls vorhanden. Die App speichert Daten unter `DATA_DIR` (Standard `.data`): `memes.sqlite` und `uploads/`. Dieser Ordner gehört weder ins Repository noch in ein öffentliches Webverzeichnis. Für Backups die App kurz stoppen und den **gesamten Datenordner** kopieren. SQLite-WAL-Dateien gehören zu einer laufenden Datenbank.

Beim ersten Start nach dem Update auf Sammelphasen wird die bestehende Datenbank automatisch migriert. Zuvor erstellt SQLite eine konsistente Sicherung unter `DATA_DIR/before-collections-<Zeitstempel>.sqlite`. Konten, Bilder, IDs, bisherige Stimmen und Gewinner bleiben erhalten; vorhandene Memes werden ihrer ursprünglichen Wochenphase zugeordnet. Die Bilddateien bleiben unverändert im Upload-Ordner. Für eine Rückkehr zum alten Stand die App stoppen und die Sicherungsdatei zusammen mit dem bisherigen Programmstand verwenden; eine laufende SQLite-Datenbank nicht überschreiben.

Alternativ mit Docker:

```bash
cp .env.example .env
# ADMIN_PASSWORD setzen.
docker compose up --build -d
```

Der Container bindet standardmäßig nur `127.0.0.1:3000`. Für Zugriff durch das Team einen HTTPS-Reverse-Proxy davor setzen, Host-Header weiterreichen und `COOKIE_SECURE=true` in `.env` aktivieren. Am Proxy ein Request-Limit von **8 MB** einstellen. Persistenz liegt im benannten Volume `motw-data`. Ein einzelner Serverprozess reicht für die vorgesehene Nutzerzahl; kein Serverless- oder Mehrinstanz-Setup verwenden.

Bilder: PNG, JPEG oder WebP, maximal 6 MB; der Editor rendert vor dem Upload ein verkleinertes WebP. Browserseitig maximal 16 Megapixel, serverseitig Dateisignaturprüfung (bei PNG zusätzlich Dimensionsprüfung). Bilddateien werden nur hinter Anmeldung mit festem Raster-MIME-Typ und `nosniff` ausgeliefert. Kein SVG/HTML-Upload. Passwörter werden mit scrypt und individuellem Salt gespeichert. Sessions verwenden zufällige Tokens, deren Hashes in SQLite liegen, und HttpOnly-/SameSite-Cookies. Login-Versuche sind pro Account auf zehn pro 15 Minuten begrenzt. Alle schreibenden Browser-Anfragen benötigen einen passenden Origin-Header.

## Prüfungen

`npm test` führt isolierte Tests mit temporären Datenbanken aus: ISO-Jahreswechsel und Berliner Wochengrenzen, Wochenlimit, Kandidatenfixierung, eine/drei Stimmen, Rücknahme, Transaktions-Rollback, Gleichstände und Votings ohne Stimmen. Ein zusätzlicher API-Test durchläuft Login, Rollen, private Bilder, Upload, Voting, Ranking-Werte, Admin-Schutz und Logout über echte H3-HTTP-Handler ohne Netzwerk-Port.

GitHub Actions führt dieselben Tests sowie Typprüfung und Produktionsbuild aus. Die vollständige Abhängigkeitsauflösung liegt in `package-lock.json`; für Installationen `npm ci` mit npm 11.21.3 verwenden. Eine Browserprüfung benötigt eine Umgebung mit Portfreigabe.

## Sicherheitsupdates

Die Installation wird über die Lockdatei festgelegt. `npm run audit` prüft alle Pakete einschließlich Build- und Entwicklungsabhängigkeiten und schlägt ab der Einstufung `low` fehl. GitHub Actions führt diese Prüfung bei jedem Push und Pull Request aus.

Nuxt 4.7.1 und Vue 3.5.46 schließen die gemeldeten Framework-Lücken. Für zwei noch nicht aktualisierte Abhängigkeitsketten sind gezielte Overrides nötig:

- `@mapbox/node-pre-gyp → tar`: **8.0.2**, behobene Archivextraktion. Das Paket wird über Nuxt/Nitro zur Analyse nativer Abhängigkeiten eingebunden; die App selbst verwendet `node:sqlite` ohne natives npm-Addon.
- `readdir-glob → minimatch`: **11.0.10**, behobene Glob-Verarbeitung. Die Archivtests prüfen die Filterung über `archiver` und einen TAR-Roundtrip mit der tatsächlich vom übergeordneten Paket aufgelösten Version.

Die Overrides sollten entfallen, sobald die übergeordneten Pakete selbst passende Versionen verlangen. Primärquellen: [Nuxt 4.7.1](https://github.com/nuxt/nuxt/releases/tag/v4.7.1), [Vue-SSR-Advisory](https://github.com/advisories/GHSA-g2v6-rqmx-r4w6), [tar-Advisory](https://github.com/advisories/GHSA-7c32-79xj-j3jp), [minimatch-Advisory](https://github.com/advisories/GHSA-c859-jr93-m5j4).

Ein sauberer npm-Audit bedeutet keine bekannten Meldungen in der npm-Sicherheitsdatenbank zum Prüfzeitpunkt. Er ist keine Garantie gegen unbekannte Schwachstellen oder Sicherheitsprobleme außerhalb der Paketabhängigkeiten.

## Öffentliches GitHub-Repository anlegen

Wenn dieses Verzeichnis noch kein reguläres Git-Repository enthält:

```bash
git init -b main
git add .
git commit -m "Build Meme of the Week app"
gh repo create memeoftheweek --public --source=. --remote=origin --push
```

Die Entwicklungsumgebung kann `.git` schreibschützen. In diesem Fall liegt eine lokale Commit-Historie ersatzweise in `.repository`; sie ist über `git --git-dir=.repository --work-tree=. log` einsehbar. Das Veröffentlichungs-Skript `bash scripts/publish-github.sh` verwendet diese Historie, falls das reguläre `.git` noch leer ist, und benötigt Netzwerkzugriff sowie eine funktionierende GitHub-CLI-Anmeldung.

Technische Referenzen: [Nuxt 4](https://nuxt.com/docs/4.x/getting-started/installation), [Vuetify](https://vuetifyjs.com/en/getting-started/installation/), [Node SQLite](https://nodejs.org/api/sqlite.html).
