# uptime

Bereikbaarheidscheck voor de sites van studio zazeno en teunsomers.com, de Supabase-databases (curatiekern en Meetlat) en de DNS van de maildomeinen (SPF, DKIM en DMARC van `mail.zazeno.com`, `mail.skillhub.pm` en `mail.zaffo.app`). De Meetlat-check houdt die database ook wakker: het gratis plan pauzeert een project na 7 dagen zonder verkeer.

- **Wat:** elke 4 uur vraagt `check.mjs` elke regel uit `sites.json` op. Goed = status 200 op hetzelfde domein binnen 20 seconden.
- **Geen vals alarm:** faalt een check, dan kijkt hij 90 seconden later opnieuw. Pas twee keer fout op rij telt als storing.
- **Melding:** per storing één issue met label `storing`, met een @-vermelding van `easyteun`, dus mail en push van GitHub. Zodra de site weer antwoordt, komt er een reactie en sluit het issue. Zolang het issue open is, komt er geen nieuwe melding.
- **Ritme:** GitHub slaat geplande runs in drukke uren vaak over (begin december 2026 draaide de cron maar 2 tot 3 keer per dag). Daarom start elke run zelf de volgende: de job `volgende` wacht in de omgeving `wachten` (wachttijd 235 minuten, Settings → Environments; wachten kost geen runner) en vult aan tot 4 uur na de vorige check. Loopt er al een andere run, dan start hij niets, zodat er altijd één ketting is. De cron blijft als vangnet die de ketting opnieuw start.
- **Waarom deze opzet:** geen account en geen geheim nodig, en de repo is openbaar, dus Actions-minuten zijn gratis en tellen niet mee in het tegoed van `easyteun`. Let op: GitHub zet de cron in een openbare repo uit na 60 dagen zonder commits; de ketting loopt dan door, maar het vangnet niet (opnieuw aanzetten onder Actions).
- **Maildomeinen:** een regel met `dns` kijkt of een TXT-record de verwachte tekst heeft. Zonder SPF, DKIM of DMARC belandt mail in spam of wordt hij geweigerd. Een subdomein zonder eigen DMARC erft die van het hoofddomein. De cloudsessies van Claude kunnen geen DNS opvragen, GitHub wel; daarom staat dit hier.
- **Onderhoud:** een site erbij of eraf = `sites.json` aanpassen.
- **Zelf draaien:** `node check.mjs --droog` (Node 22+, geen dependencies).

Stand en achtergrond: `platform-instructies` in het project Tech Platform.
