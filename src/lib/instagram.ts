import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Venue } from "@/db/schema";
import { verifyFromMention } from "./coupons";

/** Proverava X-Hub-Signature-256 ("sha256=<hex>") nad sirovim telom zahteva. */
export function verifySignature(rawBody: string, header: string | null): boolean {
  const secret = process.env.META_APP_SECRET;
  if (!secret || !header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest();
  const actual = Buffer.from(header.slice(7), "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

type MessagingEvent = {
  sender: { id: string };
  recipient: { id: string };
  message?: {
    mid: string;
    is_echo?: boolean;
    attachments?: { type: string; payload?: { url?: string } }[];
  };
};

type WebhookPayload = {
  object: string;
  entry?: { id: string; messaging?: MessagingEvent[] }[];
};

/** Vadi story mention-e iz "messages" webhook-a. */
export function extractStoryMentions(payload: WebhookPayload) {
  if (payload.object !== "instagram") return [];
  return (payload.entry ?? []).flatMap((entry) =>
    (entry.messaging ?? []).flatMap((ev) => {
      const story = ev.message?.attachments?.find((a) => a.type === "story_mention");
      if (!ev.message || ev.message.is_echo || !story) return [];
      return [
        {
          venueIgId: entry.id,
          guestIgId: ev.sender.id,
          messageId: ev.message.mid,
          storyUrl: story.payload?.url ?? null,
        },
      ];
    }),
  );
}

export type StoryMention = ReturnType<typeof extractStoryMentions>[number];

export type GuestProfile = {
  username: string | null;
  followerCount: number | null;
  followsVenue: boolean | null;
  venueFollows: boolean | null;
  isVerified: boolean | null;
};

const PROFILE_FIELDS = "username,follower_count,is_user_follow_business,is_business_follow_user,is_verified_user";

async function getProfile(venue: Venue, guestIgId: string, fields: string) {
  const version = process.env.META_GRAPH_VERSION ?? "v23.0";
  const res = await fetch(`https://graph.instagram.com/${version}/${guestIgId}?fields=${fields}`, {
    headers: { Authorization: `Bearer ${venue.igAccessToken}` },
  });
  const body = await res.text();
  return { ok: res.ok, status: res.status, body };
}

/**
 * Webhook šalje samo Instagram-scoped ID gosta, a gost na stranici unosi korisničko ime.
 * Ime i podatke za statistiku lokala čitamo preko User Profile API-ja (instagram_business_manage_messages).
 * Instagram daje profil tek kad gost "pošalje poruku"; da li se story oznaka tako računa još nije
 * potvrđeno testom, pa greška ne prekida obradu: beleži se u `error`, a oznaka se svejedno upisuje.
 * Ako ceo upit ne prođe, probamo samo korisničko ime, jer od njega zavisi potvrda nagrade.
 */
export async function fetchGuestProfile(
  venue: Venue,
  guestIgId: string,
): Promise<{ profile: GuestProfile | null; error: string | null }> {
  if (!venue.igAccessToken) return { profile: null, error: "Lokal nema Instagram token" };
  try {
    const full = await getProfile(venue, guestIgId, PROFILE_FIELDS);
    if (full.ok) {
      const d = JSON.parse(full.body) as {
        username?: string;
        follower_count?: number;
        is_user_follow_business?: boolean;
        is_business_follow_user?: boolean;
        is_verified_user?: boolean;
      };
      console.info("[instagram] profil gosta", { guestIgId, polja: Object.keys(d) });
      return {
        profile: {
          username: d.username?.toLowerCase() ?? null,
          followerCount: d.follower_count ?? null,
          followsVenue: d.is_user_follow_business ?? null,
          venueFollows: d.is_business_follow_user ?? null,
          isVerified: d.is_verified_user ?? null,
        },
        error: null,
      };
    }
    const error = `Instagram profile ${full.status}: ${full.body.slice(0, 500)}`;
    console.warn("[instagram] profil gosta nije pročitan", { guestIgId, error });
    const basic = await getProfile(venue, guestIgId, "username");
    const username = basic.ok ? ((JSON.parse(basic.body) as { username?: string }).username?.toLowerCase() ?? null) : null;
    return {
      profile: username ? { username, followerCount: null, followsVenue: null, venueFollows: null, isVerified: null } : null,
      error,
    };
  } catch (err) {
    console.warn("[instagram] profil gosta nije pročitan", { guestIgId, error: String(err) });
    return { profile: null, error: String(err).slice(0, 500) };
  }
}

/**
 * Obrada jednog story mention-a: upis i potvrda nagrade gosta koji je uneo taj nalog.
 * `username` šalje samo dev simulacija; u produkciji ga čitamo sa Instagrama.
 * Vraća null ako je isti događaj već obrađen.
 */
export async function handleStoryMention(
  venue: Venue,
  m: Omit<StoryMention, "venueIgId"> & { username?: string },
) {
  const fetched = m.username ? null : await fetchGuestProfile(venue, m.guestIgId);
  const username = m.username ?? fetched?.profile?.username ?? null;
  const [inserted] = await db
    .insert(schema.storyMentions)
    .values({
      venueId: venue.id,
      guestIgId: m.guestIgId,
      username,
      messageId: m.messageId,
      storyUrl: m.storyUrl,
      followerCount: fetched?.profile?.followerCount ?? null,
      followsVenue: fetched?.profile?.followsVenue ?? null,
      venueFollows: fetched?.profile?.venueFollows ?? null,
      isVerified: fetched?.profile?.isVerified ?? null,
      profileError: fetched?.error ?? null,
    })
    .onConflictDoNothing()
    .returning();
  if (!inserted) return null;
  // Ako gost još nije uneo nalog, startClaim će naći ovaj mention kad ga unese.
  return username ? ((await verifyFromMention(venue.id, username, m.guestIgId)) ?? "stored") : "stored";
}

export async function processWebhook(payload: WebhookPayload) {
  for (const m of extractStoryMentions(payload)) {
    const venue = await db.query.venues.findFirst({ where: eq(schema.venues.igUserId, m.venueIgId) });
    if (venue) await handleStoryMention(venue, m);
  }
}
