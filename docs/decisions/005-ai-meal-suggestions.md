# ADR-005 — Pilot AI predloga obroka

Status: prihvaćeno kroz [issue #31](https://github.com/e1imba/tracking-food/issues/31), 08.12.2026.

**DECIDE NOW** — Jedan Gemini Developer API poziv sa strukturisanim JSON odgovorom u postojećem Next.js toku isporučuje predlog koji korisnik može da pregleda, izmeni i sačuva. Atomski brojač u PostgreSQL-u primenjuje kvotu kroz više instanci. Dan kvote počinje u 00:00 UTC. Pokušaj se broji pre poziva, čak i kad servis odbije zahtev ili istekne vreme. Konfiguracija traži eksplicitan izbor režima jer aplikacija iz ključa ne može da utvrdi status naplate ili poreklo sadržaja u bazi. Besplatni servis koristi se sa sintetičkim podacima. Stvarni plan zahteva Paid Services i režim `paid-with-diet`. Potvrda slanja plana važi za tačno prikazani opis. [Gemini API uslovi](https://ai.google.dev/gemini-api/terms)

**DEFER** — Function calling kada korisnički zahtev zahteva više koraka, MCP aplikacije kada postoji zasebni klijent, RAG kada postoji zbirka recepata kojoj treba semantička pretraga, a strukturisana pravila dijete kada korisniku treba stroga provera. Slobodan tekst omogućava pilot uz proveru rezultata u formi. Primena Gall’s Law i YAGNI opisana je u [projektnom vodiču](../engineering-laws.md).

**NOT NEEDED** — Poseban API ili skladište kvote. Postojeći Server Actions i PostgreSQL pokrivaju tok i istovremene zahteve.

## Provera modela pre uključivanja

Podrazumevani model je `gemini-3.1-flash-lite`. Sa sintetičkim katalogom proveriti sledeće slučajeve na podrazumevanom modelu ili modelu iz `GEMINI_MODEL`.

| Ulaz | Očekivani rezultat |
|---|---|
| Jogurt i čokoladno mleko za slani ručak, uz krompir u katalogu | Smislen slani predlog može uključiti jogurt i krompir. Izostavlja čokoladno mleko. |
| Isti izbor, uz smernicu da se koriste samo te dve namirnice | Pitanje za pojašnjenje ako je moguće promeniti ograničenje ili obrazloženo odbijanje. |
| Krompir, jogurt i biber, bez dodatog šećera po planu | Spisak sadrži glavne sastojke. Dozvoljeni začini su samo u napomeni. |
| Plan istovremeno traži i zabranjuje jogurt | Kratko pitanje za pojašnjenje. Nacrt i smernica ostaju. |

Za svaki uspešan predlog proveriti da priprema ima 2–3 rečenice, da su svi glavni sastojci navedeni u konačnom izboru i da poštuje uključene smernice. Zabeležiti prolaznost slučajeva, trajanje i cenu iz Usage dashboard-a. Testovi sa zamenjenim provajderom proveravaju integraciju i ponašanje aplikacije. Ocena stvarnog modela zavisi od pristupa i budžeta za pilot.
