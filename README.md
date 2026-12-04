# uptime

Bereikbaarheidscheck voor de sites van studio zazeno en teunsomers.com, de Supabase-databases (curatiekern en Meetlat) en de DNS van de maildomeinen (SPF, DKIM en DMARC van `mail.zazeno.com` en `mail.skillhub.pm`). De Meetlat-check houdt die database ook wakker: het gratis plan pauzeert een project na 7 dagen zonder verkeer.

- **Wat:** elk uur vraagt `check.mjs` elke regel uit `sites.json` op. Goed = status 200 op hetzelfde domein binnen 20 seconden.
- **Geen vals alarm:** faalt een check, dan kijkt hij 90 seconden later opnieuw. Pas twee keer fout op rij telt als storing.
- **Melding:** per storing één issue met label `storing`, met een @-vermelding van `easyteun`, dus mail en push van GitHub. Zodra de site weer antwoordt, komt er een reactie en sluit het issue. Zolang het issue open is, komt er geen nieuwe melding.
- **Waarom deze opzet:** geen account en geen geheim nodig. Privé (keuze Teun, 3 december 2026), daarom elk uur: een run kost 1 minuut, samen ongeveer 750 van de 2.000 gratis Actions-minuten per maand van `easyteun`. Vaker checken = openbaar maken (dan gratis) of minder andere CI.
- **Maildomeinen:** een regel met `dns` kijkt of een TXT-record de verwachte tekst heeft. Zonder SPF, DKIM of DMARC belandt mail in spam of wordt hij geweigerd. Een subdomein zonder eigen DMARC erft die van het hoofddomein. De cloudsessies van Claude kunnen geen DNS opvragen, GitHub wel; daarom staat dit hier.
- **Onderhoud:** een site erbij of eraf = `sites.json` aanpassen.
- **Zelf draaien:** `node check.mjs --droog` (Node 22+, geen dependencies).

Stand en achtergrond: `platform-instructies` in het project Tech Platform.
