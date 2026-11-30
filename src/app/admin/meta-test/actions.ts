"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { graphFetch } from "@/lib/meta";
import { requireSession } from "@/lib/session";

export type ConnectState = { ok?: boolean; error?: string };

const connectSchema = z.object({
  venueId: z.string().uuid("Izaberi lokal."),
  igUserId: z.string().trim().regex(/^\d{5,25}$/, "Instagram account ID su samo cifre."),
  token: z.string().trim().min(20, "Nalepi ceo token."),
});

/** Ručno povezivanje test naloga: ID i token iz Meta dashboard-a (Unified login → korak 2). */
export async function connectVenueIg(_: ConnectState, form: FormData): Promise<ConnectState> {
  await requireSession("admin");
  const parsed = connectSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  try {
    await db
      .update(schema.venues)
      .set({ igUserId: d.igUserId, igAccessToken: d.token })
      .where(eq(schema.venues.id, d.venueId));
  } catch {
    return { error: "Taj Instagram ID je već povezan sa drugim lokalom." };
  }
  revalidatePath("/admin/meta-test");
  return { ok: true };
}

export type ProbeState = { path?: string; status?: number; ok?: boolean; body?: string; error?: string };

const probeSchema = z.object({
  venueId: z.string().uuid("Izaberi lokal sa tokenom."),
  method: z.enum(["GET", "POST"]),
  path: z
    .string()
    .trim()
    .min(1, "Upiši upit.")
    .refine((p) => !p.includes("://") && !/access_token=/i.test(p), "Samo putanja, bez adrese i tokena."),
});

/** Proizvoljan Graph API upit sa tokenom lokala — za ispitivanje šta Meta stvarno vraća. */
export async function runGraphProbe(_: ProbeState, form: FormData): Promise<ProbeState> {
  await requireSession("admin");
  const parsed = probeSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  const venue = await db.query.venues.findFirst({ where: eq(schema.venues.id, d.venueId) });
  if (!venue?.igAccessToken) return { path: d.path, error: "Taj lokal nema token. Poveži ga gore." };
  try {
    const res = await graphFetch(venue.igAccessToken, d.path, d.method);
    return { path: d.path, status: res.status, ok: res.ok, body: JSON.stringify(res.body, null, 2) };
  } catch (err) {
    return { path: d.path, error: String(err) };
  }
}
