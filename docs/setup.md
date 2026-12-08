# Tracking Food — Next Steps

## Početno podešavanje

- [x] Kreiran je repozitorijum `e1imba/tracking-food`.
- [x] Starter kit je uklopljen u repo, a Next.js scaffold i healthcheck su spojeni kroz [PR #5](https://github.com/e1imba/tracking-food/pull/5).
- [x] Funkcionalna i tehnička dokumentacija su u [docs/](./).
- [ ] Potvrdi željenu vidljivost repozitorijuma. Trenutno je javan.
- [ ] U Codex Cloudu izaberi `e1imba/tracking-food` i proveri da sesija čita `AGENTS.md`, obe specifikacije i [vodič za inženjerske odluke](engineering-laws.md).
- [ ] U VS Code-u prijavi se u Codex, kloniraj repo ako već nemaš lokalnu kopiju i proveri lokalni pristup.
- [ ] Podesi lokalni Google OAuth klijent i proveri prijavu/odjavu prema [README](../README.md#google-oauth-on-localhost) i [ADR-001](decisions/001-google-auth.md).
- [ ] Pre čuvanja obroka dogovori razvojnu PostgreSQL bazu, Drizzle migracije i trajne korisnike. Pre unosa stvarnih podataka proveri rezervne kopije i oporavak.

## Rad na tiketima

Prati [tok od ideje do merge-a](workflow.md). Razradu, implementaciju i pregled pokreće vlasnik. GitHub tiketi i PR-ovi nose kontekst, a specifikacije opisuju dogovoreno ponašanje i tehničke odluke.

MCP integracije uvodi kad postoji konkretan zadatak koji ih traži. Kandidati za pregled su u [tehničkoj specifikaciji](technical-spec.md#124-mcp-integracije--kandidati-za-pregled).

## PostgreSQL i obroci (issue #11)

Na Windows radnoj stanici sa postojećim PostgreSQL paketom u `.local/pgsql`
i bazom u `.local/pgdata`, `npm run dev` automatski pokreće bazu ako je zaustavljena.
Već pokrenuta baza ostaje aktivna i posle zaustavljanja Next.js procesa.
Za zaustavljanje ove lokalne Windows baze pokrenite `npm run db:stop`.
Na ostalim računarima bazu pokrenite prema svom lokalnom podešavanju.

Koristiti samo sintetičke podatke dok hosting, backup i restore nisu dogovoreni.
Lokalno pokrenite PostgreSQL 17 (lozinku izaberite lokalno):

```bash
docker run --name tracking-food-dev -e POSTGRES_USER=tracking_food \
  -e POSTGRES_PASSWORD='<local-password>' -e POSTGRES_DB=tracking_food_dev \
  -p 127.0.0.1:5432:5432 -d postgres:17-alpine
export DATABASE_URL='postgresql://tracking_food:<local-password>@localhost:5432/tracking_food_dev'
npm run db:migrate
npm run dev
```

Za Next.js dodajte `DATABASE_URL` i u ignorisani `.env.local`, uz postojeće auth
varijable. Drizzle CLI čita shell environment; ne učitava automatski `.env.local`.
`npm run db:generate` pravi migraciju nakon izmene šeme;
pregledajte SQL i commit-ujte `drizzle/` uključujući metadata. `db:migrate` primenjuje
samo neprimenjene migracije. Build ne pristupa bazi niti primenjuje migracije.
Prva migracija samo dodaje tabele i ograničenja. Ne koristiti `push` ili destruktivni
reset na bazi sa podacima. Migracije za produkciju zahtevaju zaseban pregled i
odobrenje; ovaj postupak je samo za lokalni razvoj.

Za testove napravite **odvojenu praznu** bazu `tracking_food_test` (možete pokrenuti
drugi kontejner na portu 5433 sa `POSTGRES_DB=tracking_food_test`). Zatim:

```bash
export TEST_DATABASE_URL='postgresql://tracking_food:<local-password>@localhost:5433/tracking_food_test'
DATABASE_URL="$TEST_DATABASE_URL" npm run db:migrate
npm run test:integration
npm run build
npx playwright install chromium
npm run test:e2e
```

Integracioni testovi odbijaju implicitni fallback na aplikacionu bazu i naziv koji
ne završava na `_test`. Dodaju sintetičke naloge i privremeni trigger za simulaciju
greške upisa; uklanjaju svoje podatke/trigger po završetku. Playwright namerno
ostavlja sintetičke unose u disposable test bazi; ne čuvati prave podatke u njoj.
Testove ne pokretati istovremeno nad istom bazom. Playwright prosleđuje isključivo
`TEST_DATABASE_URL` svom serveru, uz sintetičke auth tajne.

Ručna provera: otvoriti `/meals` posle prijave, sačuvati samo naziv, zatim obrok sa
više namirnica, višerednom napomenom i ranijim lokalnim vremenom. Osvežiti, proveriti
redosled, namirnice i napomenu. Prijaviti drugi nalog i proveriti prazan privatni
dnevnik/katalog; odjaviti se i otvoriti `/meals` direktno. Nepostojeće vreme pri DST
prelazu se odbija; ponovljeni sat koristi prvi trenutak. Pravu Google OAuth proveru
uraditi prema README-u, bez unošenja stvarnih zdravstvenih podataka.

## Ručna provera istorijskog redizajna (issue #13)

Aktuelna pravila i snimci su u [styling skill-u](../.agents/skills/styling/SKILL.md) i [vizuelnom dokazu za #33](screenshots/issue-33/README.md). Koraci ispod opisuju prethodnu verziju.

Sa sintetičkim nalogom otvoriti `/` i proveriti preusmerenje na `/meals`.
Na 360/390/768/1440 px proveriti prazan pregled, više datuma, dugačke reči i
napomene, proširenje sadržaja, izbor postojećih i novih namirnica i retroaktivni
unos. Na desktopu je tabela, ispod 1024 px grupisani redovi. Skrol do kraja ne
sme sakriti poslednji unos iza island-a. Meni i dijalog proveriti Tab/Shift+Tab,
Escape i vraćanje fokusa; odustati od potvrde odbacivanja pa nastaviti unos.
Simulirati neuspeh mreže i proveriti da polja ostaju popunjena.

Na fizičkom telefonu dodatno proveriti otvorenu softversku tastaturu (naziv i
napomena), dostupnost dugmeta za čuvanje i safe-area u portrait/landscape režimu.
Playwright smanjenje viewport-a proverava raspored, ali ne zamenjuje ovu proveru
u Safari/Chrome uređaja. Vizuelni primeri sa sintetičkim podacima su u
`screenshots/issue-13-*.png`. Za ponovno snimanje: `CAPTURE_UI=1 npm run test:e2e`.

## Unos i predlozi obroka (issue #16)

Pre pokretanja nove verzije primeniti `npm run db:migrate` nad lokalnom razvojnom
bazom. Migracija `0001_magical_marvex.sql` dodaje nullable `meal_type` sa CHECK;
postojeći obroci zadržavaju podatke i tip NULL („—“). Server zahteva validan tip za
svaki novi unos. Produkciona migracija ostaje zasebno odobrena operacija.

Sa sintetičkim nalogom proveriti tipove na granicama 00:00/04:00/12:00/17:00,
retroaktivno lokalno vreme, ručni izbor Užine i novu formu koja ponovo prati vreme.
Sačuvati dva istoimena obroka sa različitim namirnicama; kasnije evidentiran
stariji obrok ne sme pobediti poslednji pojeden. „Sen“ daje jedan predlog za
„Sendvič“ i poseban za „Sendvič prazan“. Izbor praznog briše trenutne tagove;
izbor drugog popunjava njegove namirnice bez promene tipa, vremena i napomene.
Promeniti tagove, sačuvati, osvežiti i proveriti da prethodni obroci ostaju isti.
Drugi nalog nema te predloge. Proveriti Tab, strelice, Enter, Escape i neuspeo upis.

Playwright pokriva desktop i mobilni Chromium, kao i postojeći pregled na
360/390/768/1440 px. `CAPTURE_UI_ISSUE16=1 npm run test:e2e` obnavlja sintetičke
[390 px](screenshots/issue-16-form-390.png) i
[1440 px](screenshots/issue-16-form-1440.png) snimke autocomplete forme.
Fizički telefon, prava softverska tastatura i safe area u Safari/Chrome ostaju
ručna provera; browser emulacija nije zamena za njih.

## Pilot AI predloga obroka (issue #31)

Pored postojećih `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`,
`AUTH_URL` i `DATABASE_URL`, pilot traži sledeće serverske varijable.

| Varijabla | Vrednost |
|---|---|
| `AI_MEALS_PILOT_GOOGLE_SUB` | `users.google_sub` vlasnikovog Google naloga. Red se kreira kada se posle prijave otvori privatni dnevnik. |
| `GEMINI_API_KEY` | Serverski API ključ preuzet iz Google AI Studio → API Keys. |
| `AI_MEALS_GEMINI_MODE` | `synthetic` za izolovanu bazu sa sintetičkim katalogom, smernicama i planom. `paid` za stvarne podatke bez slanja plana. `paid-with-diet` dodatno nudi pregled i potvrdu slanja stvarnog plana. Oba plaćena režima zahtevaju ključ projekta sa aktivnim Cloud Billing-om. |
| `GEMINI_MODEL` | Opciono. Podrazumevano `gemini-3.1-flash-lite`. Drugi model mora da podržava strukturisani JSON izlaz. |

**Lokalno.** Na Node.js 24 kopirati `.env.example` u `.env.local` i popuniti
varijable. `AUTH_URL=http://localhost:3000` i Google callback
`http://localhost:3000/api/auth/callback/google` odgovaraju lokalnom pokretanju.
Pokrenuti razvojni PostgreSQL i iz root-a repozitorijuma izvršiti:

```bash
npm ci
node --env-file=.env.local ./node_modules/drizzle-kit/bin.cjs migrate
npm run dev
```

**Vercel.** U projektu otvoriti **Settings → Environment Variables** i
dodati `GEMINI_API_KEY` kao **Sensitive** uz ostale varijable pilota. Za besplatni
Preview izabrati režim `synthetic` i razvojnu bazu sa isključivo sintetičkim podacima.
Za Production sa stvarnim ličnim podacima koristiti odvojeni ključ Gemini projekta
sa aktivnim Cloud Billing-om i odgovarajući plaćeni režim. Vercel primenjuje promene
varijabli od narednog deploymenta. Registrovati OAuth callback na stabilnom hostu
aplikacije. `AUTH_URL` je osnovni
URL te instalacije, a Google OAuth callback je isti URL sa
`/api/auth/callback/google`. Za serverless runtime koristiti pooled
`DATABASE_URL`. Pre prvog korišćenja pilota primeniti Drizzle migracije na
odgovarajuću bazu, preko direktne konekcije iz odobrenog okruženja.

Pre aktivacije potvrditi da ključ ima pristup izabranom modelu. Za Gemini Free Tier
koristiti isključivo sintetičke podatke, uključujući slobodno unete smernice.
Podešen režim beleži izbor okruženja. Status Cloud Billing-a proverava se u projektu
koji je izdao ključ. [Google AI Studio → API Keys](https://aistudio.google.com/api-keys) · [Gemini API uslovi](https://ai.google.dev/gemini-api/terms)
