import "server-only";

/**
 * Graph API poziv sa tokenom lokala.
 * Nove Meta aplikacije imaju samo "Unified login" (Facebook Login for Business), pa je podrazumevani
 * host graph.facebook.com. META_GRAPH_HOST=graph.instagram.com vraća stari "Instagram login".
 */
export async function graphFetch(token: string, path: string, method: "GET" | "POST" = "GET") {
  const host = process.env.META_GRAPH_HOST ?? "graph.facebook.com";
  const version = process.env.META_GRAPH_VERSION ?? "v27.0";
  const res = await fetch(`https://${host}/${version}/${path.replace(/^\/+/, "")}`, {
    method,
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  const text = await res.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {}
  return { ok: res.ok, status: res.status, body };
}

/** Jedna stavka iz webhook-a, svedena na ono što nam treba za test. */
export type MetaItem = {
  kind: "story_mention" | "message" | "mention" | "comment" | "other";
  field: string;
  venueIgId: string;
  senderId?: string;
  mediaId?: string;
  commentId?: string;
  username?: string;
  text?: string;
};

type Entry = {
  id: string;
  messaging?: {
    sender?: { id: string };
    message?: { is_echo?: boolean; text?: string; attachments?: { type: string }[] };
  }[];
  changes?: { field: string; value?: Record<string, unknown> }[];
};

const str = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : undefined);

/** Razvrstava sve što Meta pošalje (poruke, story oznake, pominjanja, komentare). */
export function classifyPayload(payload: unknown): MetaItem[] {
  const entries = ((payload as { entry?: Entry[] })?.entry ?? []) as Entry[];
  return entries.flatMap((entry): MetaItem[] => {
    const fromMessaging = (entry.messaging ?? []).map((ev): MetaItem => {
      const story = ev.message?.attachments?.some((a) => a.type === "story_mention");
      return {
        kind: story ? "story_mention" : ev.message ? "message" : "other",
        field: "messages",
        venueIgId: entry.id,
        senderId: ev.sender?.id,
        text: ev.message?.is_echo ? "(echo — naša poruka)" : ev.message?.text,
      };
    });
    const fromChanges = (entry.changes ?? []).map((ch): MetaItem => {
      const v = ch.value ?? {};
      const from = v.from as { id?: string; username?: string } | undefined;
      const media = v.media as { id?: string } | undefined;
      return {
        kind: ch.field === "mentions" ? "mention" : ch.field === "comments" ? "comment" : "other",
        field: ch.field,
        venueIgId: entry.id,
        senderId: from?.id,
        username: from?.username,
        mediaId: str(v.media_id) ?? media?.id,
        commentId: str(v.comment_id) ?? (ch.field === "comments" ? str(v.id) : undefined),
        text: str(v.text),
      };
    });
    return [...fromMessaging, ...fromChanges];
  });
}

/** Predlog Graph API upita kojim se za stavku dobija ime autora i detalji. */
export function suggestedLookup(item: MetaItem): string | null {
  if ((item.kind === "story_mention" || item.kind === "message") && item.senderId) {
    return `${item.senderId}?fields=username,name,is_user_follow_business,is_business_follow_user`;
  }
  if (item.kind === "mention" && item.commentId) {
    return `${item.venueIgId}?fields=mentioned_comment.comment_id(${item.commentId}){id,text,timestamp}`;
  }
  if (item.kind === "mention" && item.mediaId) {
    return `${item.venueIgId}?fields=mentioned_media.media_id(${item.mediaId}){id,username,caption,media_type,timestamp}`;
  }
  if (item.kind === "comment" && item.commentId) return `${item.commentId}?fields=id,text,username,timestamp,media`;
  return null;
}
