# StoryPerk

Gost objavi Instagram story i označi lokal → dobije kupon u Instagram poruci → aktivira ga kad dođe na red i pokaže osoblju (važi 10 min).

## Pokretanje lokalno

```bash
npm install
cp .env.example .env.local   # pa i .env (drizzle-kit i seed čitaju .env)
npm run dev
```

`npm run dev` sam podiže lokalni PostgreSQL na portu 5455 (folder `.pgdata/`, bez Docker-a),
pri prvom pokretanju pravi tabele i demo podatke, pa pokreće Next.js.
Umesto toga može i `docker compose up -d` (isti port i `DATABASE_URL`).

- Promena šeme: `npm run db:push` (dok `npm run dev` radi).
- Neon (produkcija): `.env` puni `neon env pull` (`DATABASE_URL` pooled za aplikaciju, `DATABASE_URL_UNPOOLED` za migracije).
  Šema na Neon: `npm run db:push:neon`. Lokalne komande uvek čitaju `.env.local`, a `db:seed` odbija da radi van localhost-a.
- Vercel: u Environment Variables staviti `DATABASE_URL` (pooled) i `DATABASE_URL_UNPOOLED` iz Neon-a.
- Vraćanje demo podataka: `npm run db:seed`.
- Potpuno nova baza: zaustavi dev server i obriši `.pgdata/`.

## Stranice

| Adresa | Ko | Šta |
|---|---|---|
| `/` | svi | landing |
| `/l/[slug]` | gost (QR na stolu) | ponuda, uputstvo, uslovi |
| `/k/[token]` | gost (link iz DM-a) | kupon: spreman → aktivan (tajmer) → istekao |
| `/prijava` | lokal, admin | prijava kodom na e-mail (bez lozinke) |
| `/panel` | vlasnik lokala | ponuda, uključi/isključi, rezultati, QR |
| `/panel/qr` | vlasnik lokala | QR za štampu / PDF |
| `/admin` | StoryPerk tim | lokali, status ugovora, novi lokal |
| `/api/webhooks/instagram` | Meta | story mention webhook |

Demo nalozi posle seed-a: `vlasnik@lokal.rs` (panel), `admin@storyperk.rs` (admin).
Bez `RESEND_API_KEY` kod za prijavu se ispisuje u konzoli servera.

## Testiranje bez Instagrama

Sa `ENABLE_DEV_TOOLS=true`, na dnu `/l/kafe-komsiluk` postoje dugmad
„Objavio sam stori" (isti gost — proverava dnevni limit) i „…kao novi gost".
Ona idu kroz istu logiku kao webhook, samo umesto DM-a odmah otvaraju kupon.

## Pravila

- Jedan kupon dnevno po IG nalogu i lokalu; dan se menja u 00:00 (Europe/Belgrade). Čuva ga jedinstveni indeks u bazi.
- Kupon se mora aktivirati do kraja dana izdavanja; posle aktiviranja važi `active_minutes` (10).
- Izmena ponude ne menja već izdate kupone (nagrada se kopira u kupon).
- Lokal radi samo dok je pretplata `trial`/`active` i nije prošao datum `subscription_until`. Naplata je van aplikacije, po ugovoru.
- Story sadržaj se ne čuva (Meta pravila), samo CDN link.

## Instagram (još nije testirano sa pravim Meta nalogom)

1. Meta app (Business) → proizvod Instagram → „API setup with Instagram login".
2. Webhook URL: `https://<domen>/api/webhooks/instagram`, verify token = `META_WEBHOOK_VERIFY_TOKEN`, polje `messages`.
3. `META_APP_SECRET` za proveru potpisa.
4. Lokalu u bazi upisati `ig_user_id` i `ig_access_token` (OAuth povezivanje iz panela je sledeći korak).
5. Dok aplikacija nema Advanced Access, radi samo za naloge dodate kao Instagram testeri.

### Prvi test sa pravim nalogom

Kad stigne story oznaka, uz korisničko ime čitamo i broj pratilaca gosta, da li prati lokal, da li lokal prati njega
i da li je nalog verifikovan (`story_mentions`: `follower_count`, `follows_venue`, `venue_follows`, `is_verified`).
Ako Instagram ne da profil, oznaka se svejedno upisuje, a razlog ostaje u `profile_error`.

Posle prve oznake pogledati red u `story_mentions`:

- `username` i `follower_count` popunjeni: story oznaka daje pristup profilu gosta.
- `profile_error` popunjen: pročitati poruku (npr. „User consent is required"); gost tada nagradu potvrđuje linkom story-ja.
- Oznaka sa zaključanog profila: probati kad gost prati lokal i kad lokal prati gosta, pa uporediti `follows_venue` i `venue_follows`.

Posle izmene šeme: `npm run db:push` (lokalno) i `npm run db:push:neon` (produkcija).
