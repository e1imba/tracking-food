# Tracking Food — Tehnička dokumentacija

**Verzija 0.16 · 08.12.2026. (Europe/Belgrade)**

Predlog arhitekture i plan razvoja za MVP. Funkcionalni zahtevi su u dokumentu „Funkcionalna dokumentacija“ (u repozitorijumu `docs/functional-spec.md`).

## 1. Cilj i granice
Mobile-first responzivna web aplikacija za evidenciju obroka, namirnica i simptoma. Svaki Google nalog može da pristupi svom privatnom dnevniku. Brz unos, pregled i retroaktivne izmene su prioritet. AI u MVP-u služi za pilot predloga obroka (#31). Mikroservisi, poseban REST API, kalorije i nativna mobilna aplikacija su van obima.

## 2. Tehnološke odluke
| Sloj | Tehnologija | Odluka |
|---|---|---|
| Web/full-stack | Next.js App Router, React, TypeScript (strict) | Jedna aplikacija |
| UI | Tailwind CSS, shadcn/ui | Responzivan mobile-first |
| Forms | React Hook Form + Zod | Validacija na klijentu i serveru |
| Backend | Next.js Server Actions + servisni sloj | Bez zasebnog API servera |
| Baza | PostgreSQL | Relacioni model |
| ORM | Drizzle ORM + migracije | Tipizirani upiti |
| Testovi | Vitest + Playwright | Unit/integration i E2E |
| Autentifikacija | Auth.js v5 (`next-auth`), Google OIDC | Šifrovana JWT sesija u HttpOnly kolačiću, 7 dana; [ADR-001](decisions/001-google-auth.md) |
| Deployment | Naknadna odluka | Ne vezivati arhitekturu za provajdera |

Verzije paketa su zaključane u `package.json` i `package-lock.json`. PostgreSQL/Drizzle i trajni korisnici uvedeni su u issue #11; autentifikacija i dalje koristi JWT bez DB adaptera. Model i transakcije opisuje [ADR-002](decisions/002-meal-persistence.md).

## 3. Arhitektura i odgovornosti
- **Server Components**: stranice, čitanje podataka, inicijalno renderovanje i prikaz istorije.
- **Client Components**: formulari, autocomplete, date/time picker, dijalozi i interakcije.
- **Server Actions**: tanki transportni sloj za mutacije; obavezna provera sesije, validacija ulaza, poziv servisa, revalidacija relevantnih prikaza.
- **Services**: pravila unosa, izmene i završavanja simptoma, očuvanje istorije obroka, kontrola vlasništva.
- **Repositories/DB**: Drizzle upiti, transakcije i mapiranje modela.
- **Server-only moduli**: DB pristup, autentifikacija i privatni podaci nikada se ne uvoze u client bundle.

Primer strukture:
```text
src/
  app/(protected)/dashboard/page.tsx
  app/(protected)/meals/page.tsx
  app/(protected)/symptoms/page.tsx
  app/(protected)/foods/page.tsx
  app/(protected)/diet/page.tsx
  app/actions/{meals,symptoms,foods,diet}.ts
  features/meals/{components,schemas,services,repositories}/
  features/symptoms/{components,schemas,services,repositories}/
  features/foods/{components,schemas,services,repositories}/
  lib/{auth,db}/
drizzle/
tests/
```
Struktura je orijentaciona; izbegavati generičke apstrakcije bez potrebe.

## 4. Predlog modela podataka
Glavni entiteti koriste UUID identifikatore. Vremenska polja su navedena po tabelama.

**users**: UUID `id`, jedinstveni `google_sub`, opcioni `email`, `created_at`. Serverski verifikovani Google `sub` određuje trajnog vlasnika putem konkurentno bezbednog upsert-a; email nije autorizacioni ključ.

**foods**: `id`, `user_id` (FK), `name`, `normalized_name`, opcioni `group_id` i `base_score`, `time_ranges` (JSONB niz, podrazumevano `[]`), `created_at`, `updated_at`. Unikatnost po korisniku i normalizovanom nazivu čuva jedan prikazni naziv. FK (`group_id`, `user_id`) ograničava grupu na istog vlasnika, a jedna kolona garantuje najviše jednu grupu. CHECK ograničava osnovnu ocenu na 1–5 i zahteva prazna samostalna pravila za grupisane namirnice.

**food_groups**: `id`, `user_id` (FK), `name`, opcioni `description` do 200 znakova, obavezni `base_score` 1–5, `time_ranges` (JSONB niz, podrazumevano `[]`), `created_at`, `updated_at`. Jedinstveni par (`id`, `user_id`) je cilj kompozitnog FK-a. Baza proverava da su vremenska pravila nizovi. Zod proverava svaki objekat sa `startHour`, `endHour` (0–23) i `score` (1–5), različite granice i odsustvo preklapanja. Intervali su deo jednog skupa pravila koji se čuva zajedno, uz vlasništvo i članstvo u relacionim kolonama.

Migracija `0003_food_catalog.sql` aditivno uvodi grupu, nullable kolone, podrazumevani prazan niz i indeks `foods(user_id, group_id)`. Postojeće namirnice ostaju negrupisane i neocenjene. Trenutak, naziv, istorijski sastojci i veze obroka ostaju sačuvani.

**meals**: `id`, `user_id` (FK), `name`, `meal_type` (nullable text, CHECK: breakfast/lunch/dinner/snack/other), `note` (nullable text), `occurred_at` (timestamptz), `created_at`, `updated_at`.

**meal_foods**: `meal_id`, `food_id`, `user_id`, `food_name_snapshot`; kompozitni FK (`meal_id`, `user_id`) i (`food_id`, `user_id`) ograničavaju veze na istog vlasnika; kompozitni PK (`meal_id`, `food_id`). Snapshot štiti istorijski naziv od kasnijih promena kataloga; izmena jednog obroka ne menja druge.

**symptoms** (implementirano u #18): `id`, `user_id` (FK), `name`, `started_at` (timestamptz), `ended_at` (nullable timestamptz), `severity` (nullable integer 1–10), `note` (nullable text), `created_at`, `updated_at`. CHECK `severity BETWEEN 1 AND 10` i `ended_at IS NULL OR ended_at >= started_at`. Aditivna migracija `0002_tidy_lester.sql` dodaje tabelu i indeks bez menjanja postojećih obroka.

**diet_plans** (#28) ima UUID `id` sa podrazumevanom vrednošću, obavezan i jedinstven `user_id` (FK na `users.id`), obavezan `description` (`text`) i `created_at` i `updated_at` (`timestamptz`, podrazumevano `now()`). Migracija `0004_diet_plans.sql` dodaje samo novu tabelu i njena ograničenja. [ADR-004](decisions/004-diet-plan.md)

**meal_suggestion_usage** (#31) ima jedan red po vlasniku (`user_id`, PK i FK na `users.id`), UTC dan kvote (`usage_day`, `date`) i pozitivan `request_count`. Aditivna migracija `0005_meal_suggestion_usage.sql` dodaje ovu tabelu. Atomski upsert rezerviše zahtev i primenjuje dnevni limit kroz sve instance. Sledećeg UTC dana upsert upisuje novi dan i počinje od 1.

Indeksi: `meals(user_id, occurred_at DESC)`, `symptoms(user_id, started_at DESC)`, `foods(user_id, normalized_name)`. Vlasništvo se proverava i za povezane namirnice. Brisanje obroka briše samo njegove veze, ne katalog namirnica. Brisanje namirnica iz kataloga mora čuvati integritet istorije; za MVP ne nuditi globalno brisanje korišćene namirnice.

## 5. Funkcionalni tokovi
**Dodaj obrok (issues #11, #16)**: naziv i jedan validan tip su obavezni za novi unos, namirnice su opcione. `MEAL_TYPES` daje stabilne vrednosti i srpske labele. Zod odbija NULL/nedostajući/nevažeći tip pre transakcije. Migracija dodaje nullable kolonu sa CHECK bez backfill-a: stari zapisi ostaju NULL i prikazuju „—“. Napomena do 5000 znakova je opcioni običan tekst, trim i prazno/beline → NULL. Nazivi do 200 znakova, najviše 100 izabranih i novih namirnica ukupno. Normalizacija namirnica: Unicode NFKC, trim, sažimanje belina i lowercase, uz očuvanje akcenata i postojećeg prikaznog naziva pri koliziji. Serverska Zod validacija prethodi transakciji; vlasnik se uzima iz `requireUser()`. Istorija i katalog se serverski ograničavaju na vlasnika.

Tok: validacija naziva/vremena i liste namirnica → identifikacija ili kreiranje namirnica → kreiranje obroka i veza u jednoj transakciji → osvežavanje istorije. Autocomplete naziva koristi NFKC + trim + sažimanje belina + lowercase, čuva dijakritiku i prikazni naziv. Prefiks od prvog nepraznog znaka, bez fuzzy pretrage i bez automatskog izbora. Server čita samo vlasnikovu istoriju sa ID-jevima namirnica; deduplikacija punog naziva bira prvi zapis po occurred_at DESC, created_at DESC, id DESC. Klijent dobija samo deduplikovane predloge, bez javnog/shared cache-a. Eksplicitni izbor sinhrono zamenjuje sve izabrane/nove namirnice (i praznim skupom), bez kopiranja tipa/vremena/napomene. Dalje kucanje ne menja namirnice. Upis ponovo proverava vlasništvo svakog ID-ja. [ADR-003](decisions/003-meal-autocomplete.md).

**Namirnice i obračun obroka (#23)**: `/foods` poziva `requireUser()` i učitava katalog i grupe jednog vlasnika iz istog DB snapshot-a. Svaki Server Action proverava sesiju, a servis određuje vlasnika preko `requireOwner()` i validira Zod ulaz. Korisnikov ID nikad ne dolazi iz forme. Isti normalizovani upsert služi katalogu, grupama i unosu obroka. Transakcija grupe proverava sve poslate ID-jeve namirnica i grupe, menja pravila i primenjuje dodavanje/uklanjanje članova. Uklanjanje važi samo za trenutno članstvo u toj grupi. Dodela grupi čisti samostalna pravila. Transakcije za čuvanje grupe i obroka sa namirnicama zaključavaju red vlasnika pre zaključavanja redova namirnica. To uključuje obroke koji samo povezuju postojeće namirnice, jer provera stranog ključa u `meal_foods` uzima zaključavanje nad tim redovima. Uspešne akcije osvežavaju `/foods` i `/meals`.

Istorija obroka čita `meal_foods.food_id` i `meals.occurred_at` vlasnika i učitava efektivna pravila iz njegovog kataloga. Grupna pravila imaju prioritet nad samostalnim. Klijent koristi trenutnu zonu uređaja, kao i prikaz vremena obroka. Lokalni sat iz UTC trenutka uzima u obzir istorijski pomeraj zone i DST. Oba ponovljena sata pri povratku na zimsko računanje imaju ista pravila, a preskočeni lokalni sat nema odgovarajući trenutak. Interval je poluotvoren `[start, end)`, uz prelaz preko ponoći. Podudaranje koristi vremensku ocenu, inače osnovnu ako postoji. Aritmetički prosek deli zbir samo brojem ocenjenih namirnica. Prikaz daje pokrivenost prema svim vezanim namirnicama, a prosek zaokružuje na najviše jednu decimalu. Obračun se ponavlja iz aktuelnih pravila pri učitavanju, bez kolone za ocenu ili istorijske verzije pravila.

**Izmeni obrok i simptom (#25)**. Responzivni dijalog se otvara iz privatne istorije sa već učitanim podacima izabranog zapisa. Server Action proverava sesiju, a servis validira ID i izmenjena polja postojećim Zod pravilima i ograničava upis na ID zapisa i verifikovanog vlasnika. Izostavljeno polje ostaje sačuvano. Naročito, neizmenjeno lokalno vreme izostavlja se iz zahteva da bi baza zadržala originalni UTC trenutak sa punom preciznošću, uključujući drugi trenutak ponovljenog sata. Promenjeno vreme prolazi ista lokalna i DST pravila kao novi unos. Dijalog preuzima sačuvani tip obroka i isključuje automatski predlog. Izostavljeni tip čuva i istorijski `NULL`, dok novi obrok i dalje zahteva tip. Izmena simptoma čuva `ended_at` i postojeći DB uslov da završetak ne prethodi početku.

Izmenjena polja upisuju se direktno po ID-ju i vlasniku. Ako se menjaju namirnice, transakcija zaključava red vlasnika pa red izabranog obroka, čita samo njegove veze i upisuje razliku. Zadržane veze čuvaju istorijska imena. Upis proverava vlasništvo novih ID-jeva i dodaje nove nazive u isti katalog bez prepisivanja postojećih namirnica. Greška poništava izmene obroka, veza i novih naziva. Promene staju u postojeću šemu i koriste primarne ključeve i postojeće indekse. Akcija osvežava istoriju i izvedenu ocenu kroz `revalidatePath` u odgovoru na čuvanje. Dodatni indeksi i optimizacije čekaju merenje ili uočeno usporenje.

**Simptomi (#18)**. `/symptoms` poziva `requireUser()` i učitava privatnu istoriju preko servisa. Server Action proverava sesiju, a servis uzima trajnog vlasnika preko `requireOwner()` i validira Zod ulaz pre upisa. Naziv ima 1–200 znakova posle trim-a. ISO početak sa zonom je obavezan, a celobrojna jačina 1–10 i napomena do 5000 znakova su opcione. Napomena se trimuje, a prazan tekst postaje `NULL`. Klijent pretvara lokalno vreme postojećim DST-proverenim helperom. Svaki novi unos ima `ended_at = NULL`, a više aktivnih je dozvoljeno. Čitanje je ograničeno na vlasnika i sortira po `started_at DESC, created_at DESC, id DESC`. Klijent dobija potrebna polja. Završavanje, brisanje, trajanje i posebna lista završenih čekaju tiket životnog ciklusa. Predlozi naziva čekaju zahtev za ubrzanje unosa.

**Dashboard**: agregirana hronološka lista obroka i početaka/završetaka simptoma za izabrani period; bez zaključivanja da je obrok izazvao simptom.

**Dijeta (#28)**. Stranica `/diet` i Server Action proveravaju sesiju preko `requireUser()`. Server-only servis dobija vlasnika iz `requireOwner()` i čita samo opis po jedinstvenom `user_id`, bez upita za katalog ili istoriju i bez deljenog keša. Zod ograničava tekst na 5000 znakova pre uklanjanja spoljašnjih belina. Unutrašnji prelomi se čuvaju kao LF. Neprazan opis se čuva atomskim upsertom po vlasniku. Pri izmeni se čuvaju ID i `created_at`, a `updated_at` se menja samo ako se opis razlikuje. Prazan opis briše red vlasnika ako postoji. Posle promene akcija poziva `revalidatePath("/diet")`. Greška ostavlja nacrt u formi i ne izlaže sadržaj ili podatke o bazi. Plan je odvojen od podataka dnevnika i obračuna ocene.

**AI predlog obroka (#31)**. `/meals` prikazuje AI dugme verifikovanom Google subject-u iz `AI_MEALS_PILOT_GOOGLE_SUB` kada su podešeni `GEMINI_API_KEY` i `AI_MEALS_GEMINI_MODE`. Akcije nezavisno proveravaju sesiju i pilot. Servis koristi `requireOwner()` i čita samo vlasnikove ID-jeve i nazive namirnica. Režim `synthetic` služi za izolovano okruženje sa sintetičkim podacima. Režimi `paid` i `paid-with-diet` zahtevaju ključ projekta sa aktivnim Cloud Billing-om. Samo `synthetic` i `paid-with-diet` dopuštaju čitanje plana za pregled i slanje. Pri generisanju servis dodatno proverava da je korisnik uključio plan i poredi SHA-256 otisak opisa sa prikazanom verzijom. Zatim rezerviše jedan od 10 zahteva po UTC danu.

Zvanični `@google/genai` šalje jedan `models.generateContent` zahtev Gemini Developer API-ju sa JSON šemom, bez retry-a, do 600 izlaznih tokena i sa rokom od 10 s. Podrazumevani model je `gemini-3.1-flash-lite`, uz opcioni `GEMINI_MODEL`. Kontekst čine katalog, izbor, tip, lokalno vreme, opciona smernica i odobreni plan. Model može vratiti predlog, pitanje ili odbijanje. Servis obrađuje blokadu, nepotpun odgovor i Gemini `429`, a Zod i servis proveravaju oblik, dužinu, broj rečenica i svaki vraćeni ID. Sadržaj pripreme ostaje slobodan tekst za korisnički pregled. Aplikacija izbegava logovanje sadržaja zahteva i odgovora. Jedini upis pri generisanju je brojač kvote. Klijent odbacuje odgovor ako se nacrt izmenio, a potvrđen obrok upisuje postojeći `createMeal`. [ADR-005](decisions/005-ai-meal-suggestions.md)

## 6. Autentifikacija, privatnost i bezbednost
- Google OIDC preko Auth.js v5 (`next-auth@5.0.0-beta.32`), kompatibilan sa Next.js 16 i React 19, uz asinhrone `headers()`/`cookies()` API-je. Svaki uspešno autentifikovan Google nalog je prihvaćen; prvi i ponovljeni pristup koriste isti tok bez registracionog formulara ili lozinke. Google traži samo `openid email profile`, uz `prompt=select_account`.
- Šifrovana JWT sesija u HttpOnly, SameSite=Lax kolačiću (Secure na HTTPS). Podrazumevano trajanje određuje jedino `SESSION_MAX_AGE_SECONDS` u `src/lib/auth/config.ts` (7 dana); Auth.js primenjuje istu vrednost na JWT i kolačić. Auth.js session endpoint obnavlja rok važeće sesije. Nevažeći ili istekao token se odbija. Odjava briše sesiju iz tog pregledača, bez odjave Google naloga. Nema auth DB adaptera; trajni korisnici dnevnika uvedeni su zasebno kroz issue #11.
- `/`, `/meals`, `/symptoms`, `/foods` i `/diet` pozivaju serverski `requireUser()` i bez verifikovanog identiteta preusmeravaju na `/login`. Auth.js GET/POST handler je na `/api/auth/[...nextauth]`; prijava i odjava koriste Server Actions. `/login` i `/api/health` su javni. Provera u layout-u ili prisustvo kolačića nisu dovoljni za zaštitu.
- Lokalni OAuth callback: `http://localhost:3000/api/auth/callback/google`. `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` i `AUTH_URL` idu u `.env.local`; samo placeholderi u `.env.example`. Google tokeni se ne izlažu u sesiji klijenta. JWT callback čuva verifikovani Google `providerAccountId` (`sub`) kao stabilan identitet; Auth.js generisani korisnički UUID bez adaptera nije stabilan između prijava. Auth logger beleži samo kategoriju greške, bez uzroka, tokena ili profila. Lokalno podešavanje i ručna provera su u [README](../README.md#google-oauth-on-localhost). Apple i hosting su van issue #7.
- Autorizacija na svakoj serverskoj operaciji, uključujući čitanje; nikad ne verovati `user_id` sa klijenta. Unose dnevnika, povezane namirnice i buduće izveštaje ograničiti na vlasnika na serveru, prema verifikovanom identitetu sesije.
- Validacija svih Server Actions ulaza preko Zod; zaštita od prevelikih payload-a i ograničavanje zahteva prema potrebi.
- TLS, tajne isključivo u server environment varijablama, minimalne DB privilegije.
- Bez zdravstvenih podataka u analitičkim događajima, URL parametrima i aplikacionim logovima.
- Backup i provera vraćanja podataka pre stvarne upotrebe; definisati retenciju i izvozni format. Izvoz i brisanje sopstvenih podataka planirati kao osnovne kontrole privatnosti.
- Pre hostinga i čuvanja stvarnih podataka proceniti obaveze privatnosti i regulatorni okvir; izolacija podataka po korisniku je obavezna od prvog trajnog unosa i testira se između dva naloga.

## 7. Datum, vreme i korisnički interfejs
Trenutke čuvati kao `timestamptz`. Na unosu browser pretvara lokalno vreme uređaja u UTC ISO trenutak, a prikaz koristi trenutnu zonu uređaja. Nepostojeća vremena tokom DST prelaza se odbijaju; ponovljeni sat koristi prvi trenutak. Istorija je silazna po `occurred_at`, zatim `created_at` i ID-ju za stabilan redosled. Issue #13: `/` proverava sesiju i preusmerava na `/meals`. Zajednički `(protected)` layout sadrži okvir; stranice i operacije i dalje zasebno proveravaju identitet. Server čita istoriju i katalog postojećim servisom; klijent formatira/grupiše po lokalnom datumu. Desktop >=1024 px koristi sidebar od 240 px i tabelu; manji ekrani header i levi drawer. Telefon ima centrirani island sa jednom akcijom za obrok (plus i fork/knife SVG), desktop floating dugme dole desno. Meni sadrži Obroke, Simptome, Namirnice i Dijetu i označava aktivnu rutu u sidebar-u i drawer-u. Obroci i simptomi koriste isti responzivni dijalog, stanje greške, potvrdu odbacivanja i lokalni prikaz vremena; plutajuća kontrola za simptome ima plus, puls i pristupačan naziv „Dodaj simptom“. Unutar Namirnica postoje tabovi „Sve namirnice“ i „Grupe“. Pretraga i filter kataloga rade nad vlasnikovim podacima, a editori koriste zajednički responzivni dijalog i mobilno zaglavlje za čuvanje.

Unos koristi minimalni shadcn-style Dialog zasnovan na Radix UI (`@radix-ui/react-dialog`) za focus trap/restore, Escape i modalnu izolaciju. Unos obroka i simptoma na telefonu popunjava vidljivi ekran, sa zatvaranjem i čuvanjem u zaglavlju i početnim fokusom na naslovu. Kompaktni raspored važi ispod 640 px širine i na uređajima sa dodirnim primarnim pokazivačem kada je visina prozora do 500 px, što pokriva telefone u horizontalnom položaju. U ostalim slučajevima se koristi modal do 560 px, sa čuvanjem u podnožju i početnim fokusom na polju za naziv. Skroluje se telo formulara. `interactive-widget=resizes-content`, visualViewport resize/scroll i safe-area insets prilagođavaju panel tastaturi. Zajednički dijalog pri fokusiranju i promeni vidljivog ekrana po potrebi skroluje fokusirano polje u vidljivi deo forme. Oba autocomplete-a imaju combobox/listbox semantiku unutar focus trap-a, strelice/Enter/Escape i ograničen skrolujući dropdown. Enter ne šalje formu, Escape prvo zatvara otvoreni dropdown. Namirnice koriste normalizovanu contains pretragu. Na telefonu predlozi zauzimaju prostor ispod polja u formi. Dugme + je van liste predloga i dostupno za novi naziv čak i kad postoje slični rezultati. Tačna podudaranja se biraju iz liste, a već izabrane opcije se uklanjaju iz rezultata i prikazuju kao uklonjive oznake bez duplikata. Uspeh zatvara panel uz refresh i status, greška čuva unos. Tip se predlaže iz lokalnog datetime-local polja, bez UTC/server sata: [04:00,12:00) breakfast, [12:00,17:00) lunch, [17:00,24:00) dinner, [00:00,04:00) other. snack je ručni izbor. Promena vremena ažurira predlog samo do prvog ručnog izbora tipa; nova forma resetuje režim. Server validira poslatu vrednost i ne izvodi novi tip iz trenutka. Dirty stanje uključuje polja, ručni izbor tipa (i iste vrednosti), tagove i tekst pretrage; inicijalno vreme i automatski tip nisu izmena. Zatvaranje traži potvrdu za izmenjen unos, a tokom čuvanja je blokirano. Pregled rezerviše prostor za floating kontrolu. Stil i kontrolna lista: `.agents/skills/styling/SKILL.md`.

**DECIDE NOW:** postojeći Server Actions, RHF/Zod i Radix-backed UI primitive ispunjavaju dogovoreni tok bez novog servisa. **DEFER:** paginacija do zahteva ili merljivog problema sa obimom. **NOT NEEDED:** generički design-system projekat (KISS/YAGNI, repozitorijumski engineering guide).

## 8. Testiranje i kvalitet
- Unit: validacija, normalizacija naziva, završetak simptoma, vremenske granice.
- Integration (test DB): transakcije, FK, izolacija po korisniku, očuvanje istorije, retroaktivne izmene.
- Trenutni testovi za #18: Zod/action, aditivna migracija, dva sintetička vlasnika, više aktivnih unosa, retroaktivno vreme, desktop/mobile unos i refresh, navigacija, greška i potvrda odbacivanja. Završavanje, izmene/brisanje i hronologija testiraju se kada budu implementirani.
- Za #23 unit testovi pokrivaju granice, prelaz preko ponoći, DST, neocenjene namirnice i preklapanje intervala. Integracioni testovi pokrivaju migraciju postojećih podataka, jedinstveni katalog, retroaktivni obračun i izolaciju dva naloga. Playwright proverava mobilni i desktop unos, uređivanje pravila i ocenu u istoj istoriji.
- Za #28 unit testovi pokrivaju validaciju teksta i Server Action. PostgreSQL testovi pokrivaju aditivnu migraciju, konkurentno čuvanje, izolaciju, brisanje, izmenu i ponovljeni upis istog opisa. Playwright pokriva navigaciju, zaštitu rute, čuvanje, osvežavanje, ponovnu sintetičku prijavu i oporavak nakon neuspelog zahteva na desktopu i telefonu.
- Za issue #7 CI koristi sintetičke Auth.js JWT sesije i proverava zaštitu rute, dva nezavisna identiteta, osvežavanje, istek, neispravan token i odjavu, bez pravih Google kredencijala. Stvarni izbor naloga, prvi i ponovljeni Google pristup proveravaju se ručno na localhost-u.
- CI: lint, typecheck, test, build; migracije se primenjuju kontrolisano i odvojeno od build-a.

## 9. Deploy i operativnost
Hosting je zamenljiv (Vercel ili drugi Next.js kompatibilan hosting). PostgreSQL može biti managed servis. Konfigurisati odvojena dev i production okruženja, konekcioni pooling ako hosting koristi serverless runtime, kontrolisane migracije, nadzor grešaka bez osetljivih payload-a i budžetska upozorenja. Besplatan hosting nije arhitektonski zahtev.

## 10. Van obima i moguća evolucija
- PDF izveštaji, analitika, ponderisanje količinama i istorijske verzije pravila ishrane su kasnije faze.
- Mobilna aplikacija (React Native/Expo) **nije planirana za MVP** i možda nikada neće biti napravljena. Ne uvoditi REST API samo zbog hipotetičkog mobilnog klijenta. Ako se pojavi potreba, postojeće servise izložiti kroz API ili preispitati arhitekturu; prepisivanje je prihvatljivo.
- Bez CQRS, event bus-a, mikroservisa i zasebnog NestJS/.NET backend-a u prvoj verziji.

### 10.1 AI predlozi obroka — planirana integracija

- **DECIDE NOW (granice):** lični `diet_plans.description` i izabrane namirnice vlasnika su ulaz; opciono tip i vreme obroka. Tekstualni plan ostaje nezavisan od pravila ocenjivanja namirnica i obroka. AI predlozi su zaseban tiket nakon #28.
- **Predložena arhitektura za refinement:** postojeći Next.js server-only servis učitava minimalni kontekst iz PostgreSQL-a prema verifikovanoj sesiji i poziva eksterni LLM API (OpenAI API je kandidat). Nije potreban sopstveni deploy modela, poseban backend, RAG, vektorska baza ili MCP za ovaj jednostavni kontekst. Model, SDK, izlazna šema, budžet, timeout i ograničenja poziva biraju se u AI tiketu na osnovu konkretnih potreba.
- Strukturisani odgovor (naziv, namirnice, količine i priprema) validirati na serveru, uključujući proverljive korisničke zahteve poput dozvoljenih izabranih namirnica. Slobodan tekst tretirati kao podatke, ne privilegovane instrukcije; ne tvrditi da tehnička validacija dokazuje medicinsku bezbednost. Kod nejasnih/konfliktnih pravila vratiti upozorenje ili tražiti pojašnjenje. Bez automatskih DB mutacija iz AI odgovora; eventualno evidentiranje obroka ide kroz postojeći tok uz potvrdu korisnika.
- **Privatnost i operativnost pre AI implementacije:** proveriti uslove obrade i retencije kod AI provajdera, informisati korisnika pre slanja smernica, slati samo potreban kontekst bez identifikatora, dijagnoza i istorije kada nisu potrebni. API ključ ostaje na serveru; bez osetljivih promptova i odgovora u logovima. Predvideti kontrolu troška i greške provajdera, testove sa sintetičkim podacima i provere izolacije vlasnika. Nijedna AI integracija se ovim dokumentom ne implementira.

### 10.2 Odložena evolucija modela ishrane

- **DEFER — više ličnih dijeta:** kada korisnik stvarno treba izbor planova, proširiti `diet_plans` nazivom, ukloniti jedinstvenost `user_id` i uvesti eksplicitni izbor aktivnog plana sa DB ograničenjem najviše jednog aktivnog plana po korisniku; migracijom očuvati postojeći opis kao podrazumevani plan. Ne uvoditi sada ni dodatna polja ni migraciju. Istorijsko verzionisanje tek kada je potrebno radi izveštaja.
- **DEFER — katalog komercijalnih šablona i recepata:** odvojiti javne/stručno održavane šablone od privatnih planova; model odnosa šablona i recepata, lokalne prilagodbe, verzije i pravila objavljivanja odlučiti tek uz potvrđenu komercijalnu potrebu. Ne vezivati evidentirane obroke za šablone preventivno.
- **DEFER — zdravstveni profil i poreklo smernica:** posebni opcioni medicinski podaci, kontrola pristupa, minimalizacija, retencija, pravni i stručni pregled pre komercijalne upotrebe. Dijagnoza nije ključ za automatski izbor univerzalne dijete.
- **NOT NEEDED sada:** nove tabele za dijagnoze, šablone ili recepte, promena ocenjivanja, AI agenti/MCP ili dodatna infrastruktura bez dokazane potrebe. KISS/YAGNI i Gall’s Law; korisničke potrebe i bezbednost imaju prednost.

## 11. Otvorene odluke pre implementacije
1. Trajni korisnici i vlasništvo rešeni su u [ADR-002](decisions/002-meal-persistence.md); Google autentifikacija i sesija u [ADR-001](decisions/001-google-auth.md).
2. Autocomplete razrešen u #16 i ADR-003: poslednji pojeden obrok istog normalizovanog punog naziva; podesivi tipovi samo uz budući eksplicitni zahtev.
3. Potvrda brisanja ili undo; politika brisanja korišćenih namirnica.
4. Backup interval, retencija, restore procedura i izvoz podataka.
5. Izbor hostinga, deployment pipeline i konkretne verzije paketa.
6. Članstvo i vremenske ocene razrešeni su u #23. Čuvaju se aktuelna pravila po vlasniku, a ponderisanje ili istorijske verzije razmatraju se ako ih kasniji izveštaj zahteva.

## 12. Razvoj uz Codex i GitHub

### 12.1 Cilj i granice
Codex je glavni razvojni agent, a GitHub izvor istine za kod, zadatke, dokumentaciju i pull requestove. Korisnik može da zadaje zadatke kroz Codex Cloud sa telefona ili da radi lokalno kroz VS Code/Codex. Cloud zadaci rade u izdvojenom okruženju; promene se pregledaju kroz PR. **Nema automatskog merge-a, produkcionog deploy-a ili pristupa produkcionoj bazi.** Ova automatizacija je planirani workflow, ne tvrdnja da je već konfigurisana.

### 12.2 Šta rade MD fajlovi iz starter kita
| Putanja | Svrha |
|---|---|
| `AGENTS.md` | Stalna projektna pravila: izvori zahteva, arhitektura, bezbednost, kvalitet i granice autonomije |
| `.agents/skills/refine-ticket/SKILL.md` | Razrada ideje u kratak dogovoren tiket |
| `.agents/skills/implement-feature/SKILL.md` | Postupak za razvoj jedne funkcionalnosti od zahteva do testova |
| `.agents/skills/database-change/SKILL.md` | Postupak za promene Drizzle šeme i bezbedne migracije |
| `.agents/skills/write-tests/SKILL.md` | Unit, integracioni i Playwright E2E scenariji |
| `.agents/skills/review-code/SKILL.md` | Provera ispravnosti, autorizacije, privatnosti i održavanja |
| `.github/pull_request_template.md` | Kontrolna lista za pregled izmena |
| `docs/decisions/000-template.md` | Šablon za arhitektonske odluke (ADR) |
| `mcp/README.md` | Kandidati za MCP integracije i bezbednosna ograničenja |

`SKILL.md` su instrukcije za agenta, ne samostalni procesi ili nezavisni AI agenti. `.github/workflows/ci.yml` je GitHub Actions konfiguracija, ne Markdown dokument.

### 12.3 Dogovoreni tok sa odvojenim sesijama

Detaljan postupak i poruke za kopiranje su u [docs/workflow.md](workflow.md).
Razrada ide kroz chat i `refine-ticket` skill; agent priprema i dopunjava GitHub
Issue prema obe specifikacije i Laws heuristikama iz AGENTS.md. Tiket ima 3–5
kratkih, proverljivih acceptance criteria i potvrdu vlasnika pre implementacije.

Vlasnik ručno otvara zaseban Codex zadatak za implementaciju tiketa i zatim
zaseban zadatak za nezavisan review PR-a. Ispravke zadaje prvobitnoj coding sesiji.
Review objavljuje nalaze prema aktuelnom `review-code` skill-u; promene očekivanja
beleže se u projektnim fajlovima. GitHub čuva kontekst između sesija.

Potvrda tiketa ne pokreće novu sesiju automatski. GitHub Projects ostaje opciona
tabla, a automatizacija se odlaže do provere jednog celog toka. Vlasnik na kraju
ručno pregleda i spaja PR; agenti ne merge-uju niti deploy-uju.

Cloud i lokalni rad koriste isti GitHub repozitorijum; sinhronizovati grane pre
nastavka rada. Ne pokretati dva agenta nad istom granom bez koordinacije.

### 12.4 MCP integracije

**GitHub MCP / GitHub integracija — prioritet 1.** Pristup issues, PR-ovima i kodu. Koristiti najmanji potreban skup dozvola i ograničiti pristup na Tracking Food repozitorijum. GitHub Actions ostaje nezavisan izvor CI rezultata.

**Context7 — opcioni prioritet 2.** Dohvatanje aktuelne dokumentacije za Next.js, Drizzle i ostale biblioteke. Koristiti kao referencu, ne kao izvor projektnih zahteva. Proveriti provajdera, tačnost dokumentacije i ograničenja pre povezivanja.

**Playwright / browser MCP — prioritet 2 kada UI postoji.** Agent može da otvori lokalnu aplikaciju, proveri korisničke tokove i prikupi snimke ekrana. Automatizovani Playwright testovi u repozitorijumu ostaju primarni ponovljivi testovi. Koristiti isključivo sintetičke podatke.

**Figma MCP — kasnije.** Potreban tek kada postoje konkretni Figma dizajni; omogućava čitanje dizajna i precizniju implementaciju komponenti. Ne uvoditi ga pre potrebe.

**Neon MCP — opciona provera baze, samo za čitanje.** Pri razradi tiketa proveriti relevantnu šemu i, ako odluka zavisi od postojećih podataka, koristiti usko ograničen upit uz prednost agregata. Pri implementaciji proveravati samo metapodatke šeme i koristiti sintetičke podatke za testove. Razvojna baza je podrazumevana. Za produkcionu proveru vlasnik izričito odobrava ciljnu bazu i obim za konkretan zadatak. Primeni [pravila pristupa](../mcp/README.md). Migracije izvoditi kroz Drizzle i postojeći postupak deploy-a.

Dostupnost MCP alata i dozvola proveriti u aktivnoj sesiji. Ako Neon MCP nije dostupan, koristiti šemu i migracije iz repozitorijuma i navesti koje pretpostavke o bazi nisu proverene.

### 12.5 Autonomija i odobravanja
**Bez dodatnog odobrenja u okviru poverenog zadatka:** čitanje specifikacija, planiranje, pisanje koda, lokalni testovi, izmena razvojne grane i priprema PR-a (ako su alati povezani i zadatak to dozvoljava).

**Uz eksplicitno odobrenje:** spajanje PR-a, produkcioni deploy, destruktivne migracije, promene pristupa i tajni, troškovno značajne akcije i izmene produkcionih podataka.

### 12.6 Redosled uvođenja
1. Dogovoriti naziv repozitorijuma (predlog `tracking-food`) i napraviti privatan GitHub repo. Pregledati obe specifikacije i dodati ih kao `docs/functional-spec.md` (sadržaj Word dokumenta u Markdown-u) i `docs/technical-spec.md`.
2. Raspakovati sadržaj starter kita u koren repozitorijuma. Dodati `AGENTS.md`, četiri skilla, issue/PR šablone i prateće konfiguracije.
3. Povezati Codex Cloud sa konkretnim repozitorijumom i proveriti pristup kodu. Na računaru instalirati i prijaviti Codex u VS Code-u, pa klonirati isti repo i proveriti lokalni rad.
4. Dogovoriti granice odobravanja iz odeljka 12.5. Za probu otvoriti mali GitHub Issue, npr. inicijalizacija Next.js projekta i healthcheck. Proveriti da Codex Cloud može da izvrši testove i otvori PR, da GitHub Actions prolazi i da korisnik može da pregleda i spoji PR. CI iz starter kita je početni šablon.
5. Povezivanje GitHub-a sa ChatGPT-om je opciono za pripremu i razradu issues, pregled koda, PR-ova i CI rezultata i pomoć pri prvom cloud zadatku. Mogućnost direktnog pokretanja Codex Cloud zadataka iz razgovora proverava se zasebno. Codex interfejs je dostupan kao planirani put za zadavanje cloud poslova.
6. Uvoditi GitHub, Context7 i Playwright MCP pojedinačno, nakon provere dozvola. Figma MCP dodati po potrebi. Neon MCP koristiti prema pravilima iz odeljka 12.4.

Početna faza je završena kada privatan repo ima obe specifikacije i starter kit, Codex radi lokalno i u cloud okruženju, a korisnik pregleda prvi PR sa uspešnim CI proverama. Tajne i tokene čuvati u odgovarajućim podešavanjima okruženja.

**Otvoreno za tvoju reviziju:** izbor MCP provajdera, konkretne dozvole, izbor hostinga za cloud razvoj, granica samostalnosti agenta i da li je potrebno više skillova.

## 13. Inženjerski principi i pravila odlučivanja

**Referenca:** [Vodič za inženjerske odluke](engineering-laws.md) povezuje relevantna poglavlja knjige *Laws of Software Engineering* sa odlukama o razvoju Tracking Food-a.

### 13.1 Podrazumevani pristup
- **Gall’s Law:** razvijati najmanji koristan tok do upotrebljivog stanja pre širenja. Prvi vertikalni segment: prijava → unos obroka → trajno čuvanje → istorija → izmena/brisanje. Vlasnik u #18 daje prednost unosu simptoma pre izmena/brisanja obroka; Dashboard sledi kasnije.
- **KISS + YAGNI:** jedan Next.js projekat i PostgreSQL; nema dodatnog API-ja, mikroservisa, event bus-a, generičkog framework-a, AI integracije, mobilne aplikacije ili MCP-a bez konkretne potrebe. Ne uvoditi slojeve samo radi buduće fleksibilnosti.
- **Tesler’s Law + Least Astonishment:** minimizovati korake za unos; podrazumevano trenutno vreme, retroaktivna korekcija, jednostavan izbor prethodnog obroka. Ne skrivati korisniku značajne promene podataka niti automatski donositi medicinske zaključke.
- **Technical Debt + Boy Scout Rule:** kada je brži kompromis opravdan, evidentirati njegov razlog, uticaj i uslov za vraćanje; popravljati male probleme pri radu u neposrednom kodu. Ne prepravljati preventivno ceo sistem.
- **Testing Pyramid:** više brzih testova domena, ciljano testiranje baze/autorizacije i mali broj kritičnih E2E tokova. Bez fiksnih procenata pokrivenosti kao cilja samog za sebe.
- **First Principles + Sunk Cost:** preispitati unapred izabrane tehnologije kada postoje dokazi da ne rešavaju problem; prethodni trud nije argument da se loša odluka zadrži.

### 13.2 Kada je odluka potrebna
| Odluka | Trenutak / okidač | Šta ne radimo unapred |
|---|---|---|
| Autentifikacija | Pre prvog privatnog deploy-a ili implementacije zaštićenih tokova | Ne razvijamo sopstveni auth |
| Model baze i migracije | Pre implementacije prvog unosa i istorije obroka | Ne modelujemo unapred dijetetska pravila i analitiku |
| Hosting i backup/restore | Pre čuvanja stvarnih podataka | Ne biramo infrastrukturu prema hipotetičkom velikom opterećenju |
| Pravilo za istoimene obroke | Tokom implementacije autocomplete-a; testirati na stvarnim primerima | Ne pravimo sistem šablona/recepata |
| API za mobilni klijent | Tek kada postoji konkretan drugi klijent | Ne izlažemo REST API za moguću buduću aplikaciju |
| PWA, izveštaji i širenje AI pilota | Nakon korišćenja osnovnih funkcija i jasnog zahteva | MVP koristi AI samo za predloge obroka iz #31 |
| Novo arhitektonsko izdvajanje | Kada merljiv problem u održavanju, testiranju ili performansama opravda promenu | Ne uvodimo mikroservise radi predviđene skale |

### 13.3 Mini-protokol za sledeće zahteve i Codex
Pre svake značajne izmene: (1) definisati korisnički problem i kriterijum uspeha; (2) klasifikovati odluku kao **sada**, **kasnije uz okidač**, ili **nepotrebna**; (3) navesti relevantan princip, njegovu granicu i alternativu; (4) izabrati najmanju promenu koja čuva privatnost i integritet podataka; (5) dodati testove srazmerne riziku; (6) zabeležiti samo odluke koje imaju trajne posledice. Ako se principi sukobe, prednost imaju konkretni zahtevi, bezbednost podataka i dokazi iz korišćenja, a ne mehaničko praćenje jednog zakona.

**Status:** Ovo je smernica za buduće predloge i review; ne znači da su pomenute funkcionalnosti implementirane niti da su otvorene odluke rešene.

## Istorija izmena

- **0.16 · 08.12.2026.** — Issue #31 dodaje vlasnički pilot Gemini predloga, serverske režime za slanje plana i atomsku dnevnu kvotu.

- **0.15 · 06.12.2026.** — Issue #28 dodaje privatne planove ishrane, aditivnu migraciju i zaštićenu stranicu Dijeta.

- **0.14 · 06.12.2026.** — Definisan read-only pristup kroz Neon MCP pri razradi i implementaciji.

- **0.13 · 06.12.2026.** — Issue #25 uvodi vlasničke izmene obroka i simptoma, transakcione izmene veza i očuvanje originalnog vremena.

- **0.12 · 22.11.2026.** — Issue #23: grupa namirnica, aditivna migracija, vlasnički servisi i izvedeni obračun po lokalnom satu.

- **0.11 · 17.11.2026.** — Issue #18: aditivna tabela simptoma, privatni servis/action i responzivni unos/pregled sa testovima.

- **0.10 · 15.11.2026.** — Issue #16: nullable tip sa CHECK i validacijom novih unosa, lokalni predlog, privatni autocomplete i stabilan izbor poslednjeg pojedenog obroka.

- **0.9 · 15.11.2026.** — Issue #13: responzivni okvir i pregled, modalni unos i styling skill.

- **0.8 · 14.11.2026.** — Issue #11: PostgreSQL/Drizzle, trajni vlasnici, transakcioni unos sa napomenom, izolacija i testovi. Lokalni postupak migracija i provera: [setup](setup.md#postgresql-i-obroci-issue-11).

- **0.7 · 14.11.2026.** — Issue #7: Auth.js/Google i sedmodnevne JWT sesije; uklonjena pretpostavka jednog korisnika i posebne registracije. Baza i trajni korisnici odloženi do čuvanja dnevnika.

- **0.6 · 14.11.2026.** — Definisani Google prijava, lokalna provera, trajanje sesije i izolacija podataka po korisniku.

- **0.5 · 13.11.2026.** — Usklađene smernice iz knjige i postojeći tok rada u repozitorijumu.

- **0.4 · 12.11.2026.** — Dogovoren ručni tok od razrade tiketa do zasebnih coding/review sesija i vlasničkog merge-a.

- **0.3 · 11.11.2026. u 12:50** — Objedinjena arhitektura, razvojni tok i koraci za pokretanje projekta.
- **0.2 · 06.11.2026.** — Dodat plan rada sa Codexom, GitHub-om i MCP integracijama.
- **0.1 · 06.11.2026.** — Početni predlog arhitekture.
