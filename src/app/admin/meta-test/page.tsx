import type { Metadata } from "next";
import Link from "next/link";
import { asc, desc } from "drizzle-orm";
import { db, schema } from "@/db";
import { LogoLink } from "@/components/brand";
import { Card, Chip } from "@/components/ui";
import { classifyPayload, suggestedLookup, type MetaItem } from "@/lib/meta";
import { requireSession } from "@/lib/session";
import { formatDateTime } from "@/lib/time";
import { ConnectForm, ProbeForm } from "./forms";

export const metadata: Metadata = { title: "Meta test" };

const kindLabel: Record<MetaItem["kind"], string> = {
  story_mention: "Story oznaka",
  message: "Poruka",
  mention: "@ u objavi / komentaru",
  comment: "Komentar",
  other: "Ostalo",
};

export default async function MetaTestPage() {
  await requireSession("admin");
  const [venues, events] = await Promise.all([
    db.select().from(schema.venues).orderBy(asc(schema.venues.name)),
    db.select().from(schema.webhookEvents).orderBy(desc(schema.webhookEvents.receivedAt)).limit(50),
  ]);

  const options = venues.map((v) => ({
    id: v.id,
    label: `${v.name} (@${v.igUsername})${v.igAccessToken ? "" : " – bez tokena"}`,
  }));
  const connected = venues.filter((v) => v.igUserId && v.igAccessToken);
  const first = connected[0];
  const venueByIg = new Map(connected.map((v) => [v.igUserId!, v.id]));

  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-6 lg:px-10">
      <header className="mb-8 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <LogoLink href="/admin" />
          <Chip>Meta test</Chip>
        </div>
        <Link href="/admin" className="text-sm font-semibold underline-offset-4 hover:underline">
          ← Admin
        </Link>
      </header>

      <h1 className="text-4xl font-bold">Instagram događaji</h1>
      <p className="mt-1 max-w-3xl text-sm text-ink-soft">
        Sve što Meta pošalje na webhook, bez izmena, najnovije gore. Ispod svake stavke je upit kojim se od Instagrama
        traži ime autora i detalji. Meta ne čuva istoriju, pa ovde vidiš samo ono što je stiglo do nas.
      </p>

      <section className="mt-8 grid gap-5">
        <Card className="p-6">
          <h2 className="text-lg font-bold">1. Test nalog lokala</h2>
          <p className="mb-4 mt-1 text-sm text-ink-soft">
            Iz Meta dashboard-a: Use cases → Customize → API setup with Unified login → korak 2. Lokal prvo dodaj na
            stranici Admin.
          </p>
          {options.length === 0 ? (
            <p className="text-sm text-ink-soft">
              Još nema lokala. <Link href="/admin" className="underline">Dodaj lokal</Link>, pa se vrati ovde.
            </p>
          ) : (
            <ConnectForm venues={options} />
          )}
        </Card>

        <Card className="p-6">
          <h2 className="text-lg font-bold">2. Upiti ka Instagramu</h2>
          {!first ? (
            <p className="mt-1 text-sm text-ink-soft">Upiti rade kad bar jedan lokal ima ID i token.</p>
          ) : (
            <div className="mt-4 grid gap-5">
              <QuickProbe title="Podaci naloga lokala" venues={options} venueId={first.id}
                path={`${first.igUserId}?fields=id,username,name,followers_count`} />
              <QuickProbe title="Uključi pretplatu na događaje (jednom po nalogu)" venues={options} venueId={first.id}
                method="POST" path={`${first.igUserId}/subscribed_apps?subscribed_fields=messages,mentions,comments`} />
              <QuickProbe title="Proveri pretplatu" venues={options} venueId={first.id}
                path={`${first.igUserId}/subscribed_apps`} />
              <QuickProbe title="Oznake na slikama (Tag people) — nema webhook, samo ovako" venues={options}
                venueId={first.id} path={`${first.igUserId}/tags?fields=id,username,caption,media_type,timestamp,permalink`} />
            </div>
          )}
        </Card>
      </section>

      <section className="mt-10">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-2xl font-bold">3. Pristigli događaji ({events.length})</h2>
          <Link href="/admin/meta-test" className="text-sm font-semibold underline">
            Osveži
          </Link>
        </div>
        <Card className="mt-4 divide-y divide-line">
          {events.length === 0 && (
            <p className="p-6 text-sm text-ink-soft">
              Još ništa nije stiglo. Proveri da je webhook podešen, da je pretplata uključena i da je aplikacija u Live
              režimu.
            </p>
          )}
          {events.map((e) => {
            const items = classifyPayload(e.payload);
            return (
              <div key={e.id} className="grid gap-3 p-5">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-semibold">{formatDateTime(e.receivedAt)}</span>
                  {items.length === 0 && <Chip tone="notice">Nepoznat oblik</Chip>}
                  {items.map((it, i) => (
                    <Chip key={i} tone={it.kind === "other" ? "notice" : "ok"}>
                      {kindLabel[it.kind]} · {it.field}
                    </Chip>
                  ))}
                  {e.error && <Chip tone="notice">Greška u obradi</Chip>}
                </div>

                {items.map((it, i) => {
                  const lookup = suggestedLookup(it);
                  return (
                    <div key={i} className="grid gap-2 rounded-xl border border-line p-3 text-sm">
                      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 font-mono text-xs">
                        <dt className="text-ink-soft">lokal</dt>
                        <dd className="break-all">{it.venueIgId}</dd>
                        {it.senderId && (<><dt className="text-ink-soft">autor ID</dt><dd className="break-all">{it.senderId}</dd></>)}
                        {it.username && (<><dt className="text-ink-soft">autor</dt><dd>@{it.username}</dd></>)}
                        {it.mediaId && (<><dt className="text-ink-soft">objava</dt><dd className="break-all">{it.mediaId}</dd></>)}
                        {it.commentId && (<><dt className="text-ink-soft">komentar</dt><dd className="break-all">{it.commentId}</dd></>)}
                        {it.text && (<><dt className="text-ink-soft">tekst</dt><dd className="break-words font-sans">{it.text}</dd></>)}
                      </dl>
                      {lookup && connected.length > 0 && (
                        <ProbeForm compact venues={options} defaultPath={lookup}
                          defaultVenueId={venueByIg.get(it.venueIgId) ?? first?.id} />
                      )}
                    </div>
                  );
                })}

                {e.error && <p className="text-xs text-danger-ink">{e.error}</p>}
                <details className="text-xs">
                  <summary className="cursor-pointer font-semibold text-ink-soft">Ceo JSON</summary>
                  <pre className="mt-2 overflow-x-auto rounded-lg bg-mist p-3 leading-5">
                    {JSON.stringify(e.payload, null, 2)}
                  </pre>
                </details>
              </div>
            );
          })}
        </Card>
      </section>
    </div>
  );
}

function QuickProbe(props: {
  title: string;
  venues: { id: string; label: string }[];
  venueId: string;
  path: string;
  method?: "GET" | "POST";
}) {
  return (
    <div className="grid gap-2">
      <p className="text-sm font-semibold">{props.title}</p>
      <ProbeForm venues={props.venues} defaultVenueId={props.venueId} defaultPath={props.path} defaultMethod={props.method} />
    </div>
  );
}
