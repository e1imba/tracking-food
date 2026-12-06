# ADR-004 — Jedan tekstualni plan ishrane po nalogu

Status: prihvaćeno kroz [issue #28](https://github.com/e1imba/tracking-food/issues/28), 06.12.2026.

**DECIDE NOW:** `diet_plans` čuva opcioni opis odvojeno od dnevnika. Jedinstveni strani ključ prema vlasniku garantuje jednu verziju čak i pri konkurentnom čuvanju. Atomski upsert menja samo različit opis, a brisanje reda predstavlja prazan plan. Odvojen entitet dopušta da unosi i pravila ocenjivanja imaju sopstveni životni ciklus.

**DEFER:** više planova i izbor aktivnog plana dok korisnicima ne zatreba prebacivanje između planova. AI predlozi obroka čekaju zaseban tiket.

Primena KISS i YAGNI iz [projektnog vodiča](../engineering-laws.md) koristi postojeći tok sesije, Server Action i PostgreSQL bez posebnog API-ja.
