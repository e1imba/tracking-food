# Tracking Food — Funkcionalna dokumentacija

Funkcionalna dokumentacija · Verzija 0.14 · 08.12.2026.

Tracking Food je radni naziv ličnog dnevnika ishrane i simptoma. Svaki korisnik pristupa svom privatnom dnevniku preko Google naloga. Služi za brz unos sa telefona, pregled istorije i kasniju pripremu izveštaja za razgovor sa lekarom.

## Prijava i odjava

- Dugme „Nastavi preko Google-a“ otvara izbor Google naloga. Svaki nalog koji Google uspešno autentifikuje može da pristupi aplikaciji, bez aplikacione liste dozvoljenih naloga, posebne registracije ili lozinke. Prvi i ponovljeni pristup koriste isti tok.
- Početna stranica `/` je zaštićena i prijavljenog korisnika preusmerava na `/meals`. Bez važeće sesije korisnik ide na `/login`. Svaki Google nalog ima nezavisnu sesiju, koja ostaje aktivna posle osvežavanja; podrazumevano traje 7 dana. Istek traži novu prijavu.
- „Odjavi se“ završava sesiju u tom pregledaču i vraća ekran za prijavu. Ponovno direktno otvaranje ili osvežavanje početne stranice traži prijavu. Google nalog u pregledaču ostaje prijavljen kod Google-a.
- Za ovu fazu tok se proverava lokalno na `localhost`; Apple i hosting dolaze u posebnim tiketima. Issue #11 uvodi trajne korisnike i privatni unos/istoriju obroka. Svaki korisnik može da pristupi samo svojim unosima i izveštajima; svaki serverski pristup mora proveriti vlasništvo.

## Obroci

- Pregled je početni ekran. Na desktopu tabela ima kolone Datum/vreme, Obrok, Namirnice, Napomena, Ocena i Izmena. Na telefonu su kompaktni redovi grupisani po lokalnom datumu. Dugi sadržaj može da se proširi preko „Prikaži više“.

- Zaštićeni ekran `/meals` omogućava unos i privatnu istoriju od najnovijeg ka najstarijem po vremenu obroka. Unosi ostaju posle osvežavanja. Privatni predlozi naziva uvedeni su u #16.

- „Izmeni“ na redu obroka otvara isti formular sa sačuvanim nazivom, tipom, vremenom, namirnicama i napomenom. Moguće je dodati novu namirnicu u katalog tokom izmene. Sačuvane namirnice zadržavaju istorijske nazive dok su povezane sa obrokom. Izmena vremena zadržava postojeći tip dok korisnik izričito ne izabere drugi. Stari obrok može ostati bez tipa. Čuvanje zatvara formu i osvežava redosled i ocenu. Na grešci forma zadržava unete vrednosti, a zatvaranje izmenjene forme traži potvrdu. Neizmenjeno polje vremena čuva originalni trenutak, uključujući sekunde i ponovljeni sat pri povratku na zimsko računanje.

- Unos se otvara plutajućim dugmetom sa „+“ i ikonicom pribora za jelo, pristupačnog naziva „Dodaj obrok“. Na telefonu unos obroka ispunjava vidljivi ekran i ima akcije za zatvaranje i čuvanje u zaglavlju. Na desktopu se otvara centrirani modal. Telo formulara skroluje, a fokusirano polje ostaje dostupno kad se otvori tastatura. Namirnice se biraju iz predloga ili dodaju dugmetom + desno u polju. Tačno podudaranje bira se iz predloga, dok se nova namirnica odmah prikazuje kao uklonjiva oznaka, uz fokus za sledeći unos. Ako je namirnica već dodata, prikazuje se poruka i sprečava duplikat. Uspeh zatvara panel, osvežava pregled i prikazuje potvrdu; greška čuva unos. Zatvaranje popunjene forme traži potvrdu odbacivanja.

- Formular sadrži naziv u slobodnom tekstu, tip obroka, višestruki izbor namirnica, opcionu višerednu Napomenu i datum i vreme. Podrazumevano vreme je sada, uz mogućnost retroaktivnog unosa. Nova namirnica može da se doda u katalog tokom unosa.

- Naziv od prvog nepraznog znaka predlaže sopstvene ranije obroke po prefiksu, bez fuzzy pretrage. Isti puni naziv se deduplikuje preko NFKC, trim, sažimanja belina i lowercase, uz očuvanje dijakritike. „Sendvič“ i „Sendvič sa pavlakom“ ostaju različiti predlozi. Novi naziv može slobodno da se sačuva.

- Samo eksplicitni izbor predloga zamenjuje namirnice skupom poslednjeg pojedenog istoimenog obroka (vreme obroka, pa vreme kreiranja i ID silazno), uključujući prazan skup. Tip, vreme i napomena se ne kopiraju. Korisnik može da promeni tagove; prethodni obroci ostaju nepromenjeni. Samo kucanje ili naknadna izmena naziva ne menja namirnice.

- Tačno pet fiksnih tipova: Doručak, Ručak, Večera, Užina i Ostalo. Lokalno polje „Datum i vreme“ automatski predlaže Doručak od 04:00 do 11:59, Ručak od 12:00 do 16:59, Večeru od 17:00 do 23:59 i Ostalo od 00:00 do 03:59. Užina se bira ručno. Promena vremena prati predlog dok korisnik ručno ne izabere tip; zatim se njegov izbor zadržava. Svaka nova forma resetuje taj režim. Inicijalni predlog nije izmena, ručni izbor i promena vremena jesu. Novi obroci obavezno čuvaju tip; stari ostaju bez tipa i prikazuju „—“.

- Dropdown-i rade tastaturom: strelice menjaju aktivni predlog, Enter bira bez slanja forme, Escape prvo zatvara otvoreni dropdown. Izabrane namirnice se ne nude ponovo. Katalog zadržava contains pretragu.

- Napomena se čuva uz obrok i prikazuje kao običan tekst u privatnoj istoriji; prazan unos ili same beline znače da napomene nema. Obrok radi i sa praznim katalogom i bez namirnica. Nove namirnice i obrok čuvaju se zajedno; pri grešci ništa od tog unosa ne ostaje delimično sačuvano.

- Vreme se unosi i prikazuje u lokalnoj zoni uređaja. Nepostojeće vreme pri prelasku na letnje računanje se odbija; ponovljeni sat pri povratku koristi prvi trenutak.

- Svaki unos čuva svoj skup namirnica. Naziv je dovoljan za opis obroka. Fiksni tip obroka je obavezan za nove unose; korisničke kategorije i poseban editor recepata ili šablona nisu deo ove faze.

- Lista prikazuje ocenu usklađenosti sa ličnim pravilima i pokrivenost, npr. „3,5/5 · 2/5 ocenjenih“. Prosek računa samo ocenjene namirnice, a broj ukupnih uključuje sve povezane namirnice. Ako nijedna nema ocenu za taj termin, piše „Nije ocenjeno“. Ocena koristi lokalno vreme konzumiranja u trenutnoj zoni uređaja. Vreme unosa i tip obroka ne učestvuju u obračunu.

### AI predlog obroka (#31)

- Za nalog sa uključenim pilotom, ikonica „AI predlog obroka“ je uz „Dodaj obrok“ na telefonu i desktopu. Otvara isti modal u AI režimu. Korisnik bira 1–20 polaznih namirnica iz kataloga, tip i lokalno vreme i može da doda smernicu do 300 znakova.
- Dijeta je početno isključena. Kada okruženje dozvoljava slanje plana, korisnik prvo vidi ceo tekst i tek tada može da potvrdi slanje Google-u. U sintetičkom okruženju koristi se testni plan. Stvarni plan zahteva konfigurisan Gemini Paid Services režim sa posebno uključenim slanjem plana. Predlog radi i bez sačuvanog plana i kad je slanje plana isključeno. Izmenjen plan zahteva ponovni pregled.
- Predlog popunjava naziv, konačne namirnice i napomenu sa pripremom u 2–3 rečenice. AI može izostaviti izabrane namirnice i dodati druge iz kataloga. So, mast, ulje, šećer, Vegeta i biber se po potrebi navode u napomeni, uz primenu uključenih smernica ishrane. Korisnik pregleda i menja polja i čuva obrok postojećom akcijom „Sačuvaj“.
- Uspešan predlog briše prvobitnu AI smernicu. Greška, istek vremena ili odgovor kojim AI traži pojašnjenje ili odbija predlog zadržava unos. Dok zahtev traje nema ponovnog slanja. Ako se unos promeni tokom zahteva, odgovor se odbacuje i korisnik može zatražiti novi predlog.
- Pilot ima do 10 zahteva po UTC danu. Predlog može pomoći pri sastavljanju obroka, a usklađenost sa dijetom procenjuje korisnik.

## Namirnice

- Zaštićena stranica `/foods` ima tabove „Sve namirnice“ i „Grupe“. Katalog prikazuje sve namirnice prijavljenog korisnika, uključujući neocenjene, uz pretragu po nazivu i filtere po oceni i grupi. Unos direktno u katalogu, unos obroka i uređivanje grupe koriste isti katalog. Isti naziv posle postojeće normalizacije koristi postojeću namirnicu.
- Grupa ima naziv, opcioni opis do 200 znakova, obaveznu osnovnu ocenu 1–5 i opcione vremenske ocene 1–5. U grupu se mogu pretraživanjem dodati postojeće namirnice ili upisati nove. Plutajuća akcija dodavanja prati aktivni tab. Uređivanje koristi isti mobilni dijalog kao Obroci, sa akcijom čuvanja u zaglavlju.
- Jedna namirnica ima najviše jednu grupu. Dodavanje u drugu grupu premešta namirnicu. Članovi preuzimaju osnovnu ocenu i vremenska pravila grupe, a samostalna pravila se uklanjaju kad se dodela sačuva. Ako korisnik pre čuvanja vrati izbor na „Bez grupe“, vraćaju se samostalna pravila iz nacrta. Izvan grupe korisnik može da postavi samostalnu osnovnu ocenu, vremenske ocene ili ostavi namirnicu neocenjenu. Po uklanjanju iz grupe namirnica je neocenjena dok joj korisnik ne dodeli pravila.
- Posle čuvanja izmene fokus se vraća na dugme za uređivanje ili na „Prikaži“ ako namirnica više ne odgovara filteru.
- Vremenski intervali koriste lokalne cele sate. Početak je uključen, kraj isključen, a kraj pre početka označava prelaz preko ponoći. Intervali istog pravila imaju različite početak i kraj i ne mogu da se preklapaju. Za nepokriveno vreme koristi se osnovna ocena ako postoji.
- Izmene ocena, intervala i pripadnosti grupi primenjuju se i na stare obroke. Ove izmene čuvaju istorijski naziv, sastojke i trenutak konzumiranja obroka.

## Simptomi

- Issue #18 isporučuje zaštićenu stranicu `/symptoms`, dodavanje i privatnu istoriju, najnoviji početak prvi. Prikazuju se naziv, lokalni datum/vreme početka, opciona jačina i napomena, uz prazno stanje.
- Plutajuće dugme „Dodaj simptom“ sa plusom i ikonicom pulsa otvara formu preko celog vidljivog ekrana na telefonu, sa zatvaranjem i čuvanjem u zaglavlju. Na desktopu se otvara centrirani modal sa čuvanjem u podnožju. Telo forme se skroluje, a fokusirano polje ostaje dostupno uz otvorenu tastaturu. Obavezni su naziv u slobodnom tekstu i datum/vreme početka (podrazumevano sada, ranije vreme dozvoljeno); jačina 1–10 i napomena su opcione. Uspeh zatvara unos i osvežava istoriju; greška čuva polja, a zatvaranje izmenjene forme traži potvrdu.
- Novi simptomi imaju prazno vreme završetka i ostaju aktivni. Više aktivnih simptoma je dozvoljeno; svaki nalog vidi samo svoje unose, uključujući posle osvežavanja.
- „Izmeni“ na redu simptoma otvara isti formular sa sačuvanim nazivom, početkom, jačinom i napomenom. Čuvanje zatvara formu i osvežava redosled po početku. Neizmenjeno polje početka čuva originalni trenutak. Greška zadržava vrednosti, a zatvaranje izmenjene forme traži potvrdu.
- **Planirano za naredni tiket životnog ciklusa:** završavanje (sada ili ranije, od početka nadalje), brisanje, odvojeni završeni simptomi i trajanje. Predlozi naziva čekaju konkretan zahtev za ponavljani unos.

## Dashboard i navigacija

- Dashboard prikazuje aktivne simptome i zajedničku hronologiju obroka, početaka i završetaka simptoma za izabrani dan ili period.

- Trenutni okvir ima bočni meni od 1024 px i kompaktno zaglavlje sa levim drawer menijem na manjim ekranima. Meni prikazuje Obroke, Simptome, Namirnice, Dijetu, nalog i odjavu. Aktivna stranica je označena. Plutajuće akcije za obrok su centrirane pri dnu na telefonu i dole desno na desktopu. Nalog u pilotu ima i AI ikonicu. Simptomi imaju odgovarajuću plutajuću akciju za unos, a Dashboard dobija navigaciju u svom tiketu.

- Podaci se čuvaju na serveru. Pristup je privatan, uz prijavu i kontrolu pristupa. Osnovna rezervna kopija je deo prve verzije.

## Izveštaji i plan ishrane

- Izveštaji za poslednjih 1, 2 ili 3 meseca prikazuju unose, učestalost namirnica i simptoma, trendove i vremenska poklapanja. PDF izvoz za lekara je deo ove faze. Poklapanja služe za pregled evidencije i razgovor sa lekarom.

- Na zaštićenoj stranici „Dijeta“ (`/diet`) svaki nalog ima jedan privatan plan u polju „Smernice ishrane“. Mogu se slobodno opisati izbor i ograničenja namirnica, način pripreme i vreme obroka. Polje je prazno dok korisnik nema opis.
- „Sačuvaj izmene“ čuva do 5000 znakova običnog teksta. Spoljašnje beline se uklanjaju, unutrašnji prelomi redova se čuvaju, a prazan unos uklanja opis. Sačuvani tekst ostaje nakon osvežavanja i ponovne prijave. Forma potvrđuje čuvanje, a pri grešci zadržava nacrt.
- Ocena usklađenosti na listi Obroci i dalje se računa iz pravila sa stranice Namirnice (#23). Tekst dijete čuva se odvojeno od kataloga, grupa, ocena, obroka i simptoma. Služi kao opcioni kontekst za [AI predlog obroka](#ai-predlog-obroka-31). Pregled učestalosti odstupanja i PDF izveštaji pripadaju narednim fazama.

### AI predlozi obroka — planirano, sledeći zaseban tiket

- Korisnik bira namirnice koje želi da koristi ili trenutno ima na raspolaganju, a aplikacija koristi njegov sačuvani opis dijete kao kontekst. Tip obroka i vreme mogu biti dodatni ulaz; detalje forme dogovoriti pri razradi AI tiketa.
- Predlog prikazuje naziv, namirnice, predložene količine i način pripreme. Uvažava konkretne smernice korisnika i ne pretpostavlja jedinstvenu dijetu na osnovu dijagnoze. Ako nema dovoljno podataka ili su ograničenja međusobno nespojiva, traži pojašnjenje ili navodi da nema odgovarajućeg predloga, umesto da ih prećutno zaobiđe.
- Predlog nije evidentiran kao pojeden obrok dok korisnik izričito ne potvrdi unos; korisnik može da pregleda i prilagodi rezultat. AI ne menja dijetu, katalog ni postojeće ocene. Predlog nije medicinski verifikovan niti zamena za preporuke lekara.

### Potencijalna komercijalna evolucija — odloženo

- Više ličnih planova, naziv plana i izbor aktivne dijete kada se pojavi konkretna potreba za prebacivanjem između planova. Istorija i periodi važenja tek kada ih izveštaji zahtevaju.
- Katalog unapred definisanih dijeta/šablona, izbor i lično prilagođavanje, uz primere obroka ili recepte za svaku dijetu, tek nakon odluke o komercijalnoj upotrebi i provere stvarnih potreba korisnika.
- Zdravstveni profil (opciona dijagnoza, odvojena od dijete), poreklo smernica i preporuke lekara/nutricioniste tek uz opravdanu potrebu i definisanu privatnost. Za medicinske šablone zahtevati stručnu verifikaciju; izbor dijagnoze sam po sebi ne određuje bezbedan plan.
- Ovo su mogućnosti, ne obavezan roadmap ni deo trenutne implementacije.

## Redosled razvoja i otvorene odluke

- Redosled razvoja MVP-a je prijava i odjava, zatim unos i istorija obroka, zatim simptomi i Namirnice sa ocenom obroka. Osnovni Dashboard, izveštaji i analitika slede u narednim fazama.

- Kalorije i makronutrijenti izostavljeni su iz MVP-a. AI je ograničen na pilot predloga obroka (#31). PWA i zasebna nativna mobilna aplikacija ostaju opcije za kasnije.

- Otvorena je potvrda brisanja ili vraćanje unosa, detalji PDF izveštaja i konačan naziv proizvoda. Ponderisanje količinama i istorijske verzije pravila odloženi su do konkretne potrebe.

## Principi proizvoda i redosled odluka

Vodič za razvoj je knjiga dr Milana Milanovića „Laws of Software Engineering“ (2026). Primena njenih principa na ovaj projekat opisana je u [vodiču za inženjerske odluke](engineering-laws.md).

- Gall’s Law: isporučiti prvo kompletan, upotrebljiv tok za obroke (unos, čuvanje, istorija, izmena i brisanje), proveriti iskustvo korišćenja. Potvrđeni prioritet vlasnika u #18 uvodi unos simptoma pre izmena/brisanja obroka; Dashboard ostaje kasnije.

- KISS i YAGNI: ne širiti obim MVP-a na recepte, kalorije, AI, PWA ili napredne izveštaje pre konkretne potrebe.

- Tesler’s Law: složenost obrade predloga obroka, vremena i namirnica treba da preuzme aplikacija kad god to pojednostavljuje unos; korisnik uvek može da pregleda i ispravi rezultat.

- Princip najmanjeg iznenađenja: retroaktivni unos, promena vremena, završavanje simptoma i brisanje moraju imati očekivano i jasno ponašanje. Ne sugerisati uzročno-posledičnu vezu između obroka i simptoma.

- Pravilo istoimenih obroka rešava #16 (poslednji pojeden); odluke o potvrdi brisanja donositi pri izradi tog toka; dizajn izveštaja rešiti u njihovoj fazi. Pravila ishrane i skala 1–5 dogovoreni su u #23.

- Zahtev za novu funkcionalnost prvo proceniti: potreba sada, odluka kasnije uz konkretan okidač ili funkcionalnost van obima. Prednost imaju brzina unosa, pouzdana istorija, privatnost i jednostavnost.

## Istorija izmena

0.14 · 08.12.2026. — Issue #31 uvodi pilot Gemini predloga iz privatnog kataloga, opcioni plan ishrane i pregled predloga pre čuvanja.

0.13 · 06.12.2026. — Issue #28 uvodi privatne tekstualne smernice na stranici Dijeta.

0.12 · 06.12.2026. — Issue #25 uvodi izmenu postojećih obroka i simptoma iz privatne istorije.

0.11 · 22.11.2026. — Issue #23: katalog Namirnice, grupe, vremenska pravila i retroaktivna ocena obroka.

0.10 · 17.11.2026. — Issue #18: unos simptoma, privatna istorija i navigacija; životni ciklus odložen.

0.9 · 15.11.2026. — Issue #16: pet tipova sa lokalnim predlogom, autocomplete naziva i namirnica, poslednji pojeden istoimeni obrok.

0.8 · 15.11.2026. — Issue #13: početni pregled, sidebar/drawer, island i izdvojen unos.

0.7 · 14.11.2026. — Issue #11: privatni unos i trajna istorija, opciona napomena i lokalno vreme.

0.6 · 14.11.2026. — Issue #7: Google prijava za svaki nalog, nezavisne sedmodnevne sesije i odjava; izolacija budućih dnevnika po korisniku.

0.5 · 14.11.2026. — Dogovoreni Google prijava i odjava, trajanje sesije i vlasništvo nad unosima.

0.4 · 12.11.2026. — Dodat vodič za prioritizaciju i pravovremeno donošenje odluka prema knjizi Laws of Software Engineering.

0.3 · 11.11.2026. u 12:50 (Europe/Belgrade) — Objedinjeni osnovni zahtevi, funkcionalna dopuna i plan razvoja.
