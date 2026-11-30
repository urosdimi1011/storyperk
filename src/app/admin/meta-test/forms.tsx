"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui";
import { connectVenueIg, runGraphProbe, type ConnectState, type ProbeState } from "./actions";

const input = "mt-1 h-10 w-full rounded-lg border border-line bg-white px-3 text-sm font-normal outline-none focus:border-ink";

type VenueOption = { id: string; label: string };

export function ConnectForm({ venues }: { venues: VenueOption[] }) {
  const [state, action, pending] = useActionState<ConnectState, FormData>(connectVenueIg, {});
  return (
    <form action={action} className="grid gap-3 text-sm font-semibold sm:grid-cols-[1fr_1fr_2fr_auto] sm:items-end">
      <label className="block">
        Lokal
        <select name="venueId" required className={input}>
          {venues.map((v) => (
            <option key={v.id} value={v.id}>
              {v.label}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        Instagram account ID
        <input name="igUserId" required inputMode="numeric" placeholder="17841400000000000" className={input} />
      </label>
      <label className="block">
        Access token
        <input name="token" type="password" required autoComplete="off" placeholder="EAA…" className={input} />
      </label>
      <Button size="sm" disabled={pending} className="h-10">
        Sačuvaj
      </Button>
      {state.error && <p className="font-normal text-danger-ink sm:col-span-4">{state.error}</p>}
      {state.ok && <p className="font-normal text-ok-ink sm:col-span-4">Sačuvano. Sad uključi pretplatu upitom ispod.</p>}
    </form>
  );
}

/** Graph API upit; `defaultPath` dolazi iz pristiglog događaja ili iz brzih upita. */
export function ProbeForm({
  venues,
  defaultPath = "",
  defaultMethod = "GET",
  defaultVenueId,
  compact,
}: {
  venues: VenueOption[];
  defaultPath?: string;
  defaultMethod?: "GET" | "POST";
  defaultVenueId?: string;
  compact?: boolean;
}) {
  const [state, action, pending] = useActionState<ProbeState, FormData>(runGraphProbe, {});
  return (
    <div className="grid gap-2">
      <form action={action} className="flex flex-wrap items-center gap-2 text-sm">
        <select
          name="venueId"
          defaultValue={defaultVenueId}
          className={`h-9 rounded-lg border border-line bg-white px-2 ${compact ? "hidden" : ""}`}
          aria-label="Lokal čiji se token koristi"
        >
          {venues.map((v) => (
            <option key={v.id} value={v.id}>
              {v.label}
            </option>
          ))}
        </select>
        <select name="method" defaultValue={defaultMethod} className="h-9 rounded-lg border border-line bg-white px-2" aria-label="Metoda">
          <option>GET</option>
          <option>POST</option>
        </select>
        <input
          name="path"
          defaultValue={defaultPath}
          aria-label="Graph API putanja"
          className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-white px-3 font-mono text-xs"
        />
        <Button size="sm" variant="secondary" disabled={pending}>
          {pending ? "Šaljem…" : "Pošalji"}
        </Button>
      </form>
      {state.error && <p className="text-sm text-danger-ink">{state.error}</p>}
      {state.body !== undefined && (
        <div className="overflow-x-auto rounded-lg bg-mist p-3">
          <p className={`mb-1 text-xs font-semibold ${state.ok ? "text-ok-ink" : "text-danger-ink"}`}>HTTP {state.status}</p>
          <pre className="text-xs leading-5">{state.body}</pre>
        </div>
      )}
    </div>
  );
}
