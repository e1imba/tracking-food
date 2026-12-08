# Vizuelna provera za #33

Playwright i Chromium prikazuju sintetički dnevnik u zoni Europe/Belgrade. Dva
obroka u 02:30 predstavljaju različite trenutke tokom povratka sa letnjeg računanja.

| Prikaz | Svetla | Tamna |
|---|---|---|
| Obroci, telefon 390 px | [Pregled](mobile-meals-light.png) | [Pregled](mobile-meals-dark.png) |
| Forma, telefon 390 px | [Forma](mobile-form-light.png) | [Forma](mobile-form-dark.png) |
| Obroci, desktop 1440 px | [Pregled](desktop-meals-light.png) | [Pregled](desktop-meals-dark.png) |
| Forma, desktop 1440 px | [Forma](desktop-form-light.png) | [Forma](desktop-form-dark.png) |

[Simptomi](mobile-symptoms.png) · [Namirnice](mobile-foods.png) · [Dijeta](mobile-diet.png) ·
[Prijava](mobile-login.png) · [Sadržaj iza plutajuće navigacije](mobile-glass-scroll.png)

Snimci se ponavljaju komandom `CAPTURE_UI_ISSUE33=1 npm run test:e2e -- mobile-journal.spec.ts --project=desktop-chromium -g captures`
na lokalnom produkcijskom buildu sa sintetičkom testnom bazom.

## Kontrast i uređaji

Svetla granica kontrole koristi `#6F7F98` radi kontrasta preko stakla. Tint je
88% u svetloj i 90% u tamnoj temi, uz blur od 18 px i saturaciju od 115%.
Proračun koristi i najnepovoljniju crnu/belu pozadinu za tint. Najniži izmereni
odnosi za te kombinacije su 4,86:1 za običan tekst, 5,20:1 za tekst odabrane
navigacije, 6,09:1 za tekst na primarnoj akciji i 3,04:1 za granicu kontrole.
Playwright proverava i prelaz na solidnu površinu uz povećani kontrast.

Chromium emulira širine 360, 390, 768 i 1440 px, horizontalni raspored, smanjen
vidljivi prostor zbog tastature i safe-area insets. Safari i fizički uređaji
ostaju za proveru vlasnika. Cloud mreža je odbila WebKit preuzimanje sa Playwright
CDN-a.

## Poređenje sa main

Produkcijski buildovi baznog commita `a210cdd` i #33 pokrenuti su lokalno nad
istom bazom sa 160 sintetičkih obroka na posmatrani dan. Chromium 156, 390 × 844 px,
bez ograničenja mreže i CPU-a. Dvanaest pokušaja po buildu u naizmeničnom
redosledu, svaki u novom kontekstu. Veličina je zbir gzip veličina jedinstvenih
JS/CSS resursa učitanih na `/meals` pre prve interakcije.

| Mera | Bazno | #33 |
|---|---:|---:|
| JS, bajtovi | 208 005 | 208 668 |
| CSS, bajtovi | 5 950 | 6 505 |
| Otvaranje forme, medijana (raspon) | 57 ms (42–83) | 49,5 ms (42–59) |
| Autocomplete naziva, medijana (raspon) | 27,5 ms (24–33) | 26 ms (21–30) |

Vreme se meri od događaja do pojave sadržaja i dva animaciona frejma. Ovo meri
lokalnu interakciju i resurse stranice, bez mrežnog kašnjenja fizičkog uređaja.
Zbir JS i CSS porastao je za 1 218 bajtova (0,57%). Provere datuma i filtera
potvrđuju da promena izbora ne šalje novi zahtev za istoriju.
