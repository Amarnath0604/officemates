const MAX_TRACKS = 25;
const REQUEST_TIMEOUT_MS = 10000;
const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const jsonResponse = (statusCode, body) => ({
  statusCode,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  },
  body: JSON.stringify(body)
});

function validatePlaylistUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL((rawUrl || "").trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  const host = parsed.hostname.toLowerCase();

  if (host === "open.spotify.com" && /\/playlist\/([a-zA-Z0-9]+)/.test(parsed.pathname)) {
    const match = parsed.pathname.match(/\/playlist\/([a-zA-Z0-9]+)/);
    return { source: "spotify", playlistId: match[1], url: parsed.toString() };
  }

  if (host === "music.apple.com" && /\/playlist\//i.test(parsed.pathname)) {
    return { source: "apple_music", url: parsed.toString() };
  }

  return null;
}

async function fetchHtml(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      headers: {
        "user-agent": USER_AGENT,
        accept: "text/html,application/xhtml+xml",
        "accept-language": "en-US,en;q=0.9"
      },
      redirect: "follow",
      signal: controller.signal
    });
    if (!response.ok) {
      throw new Error(`Upstream returned HTTP ${response.status}`);
    }
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}

function decodeHtmlEntities(str = "") {
  return String(str)
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

function parseSpotifyEmbed(html) {
  const match = html.match(/<script\s+id="__NEXT_DATA__"\s+type="application\/json">([\s\S]*?)<\/script>/i);
  if (!match) {
    throw new Error("Could not read Spotify playlist data. Make sure the playlist is public.");
  }

  const data = JSON.parse(match[1]);
  const entity = data?.props?.pageProps?.state?.data?.entity;
  const trackList = entity?.trackList;

  if (!Array.isArray(trackList) || trackList.length === 0) {
    throw new Error("No tracks found in this Spotify playlist. Make sure it is public and not empty.");
  }

  const tracks = trackList
    .map((item) => ({
      title: (item?.title || "").trim(),
      artist: (item?.subtitle || "").replace(/\u00a0/g, " ").trim()
    }))
    .filter((t) => t.title);

  return {
    source: "spotify",
    playlistName: (entity?.name || entity?.title || "Spotify playlist").trim(),
    totalFound: tracks.length,
    tracks: tracks.slice(0, MAX_TRACKS)
  };
}

function collectAppleTracksFromObject(node, out, seen) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) collectAppleTracksFromObject(item, out, seen);
    return;
  }

  // Serialized server data items often carry title + subtitleLinks or artistName
  const title = typeof node.title === "string" ? node.title.trim() : "";
  const isTrackLike =
    (node.contentDescriptor?.kind === "song" ||
      node.playAction?.actionMetrics?.data?.some?.((m) => m?.targetType === "song") ||
      node.type === "songs" ||
      typeof node.artistName === "string");

  if (title && isTrackLike) {
    let artist = "";
    if (typeof node.artistName === "string") {
      artist = node.artistName.trim();
    } else if (Array.isArray(node.subtitleLinks) && node.subtitleLinks.length > 0) {
      artist = node.subtitleLinks.map((l) => l?.title).filter(Boolean).join(", ");
    } else if (typeof node.subtitle === "string") {
      artist = node.subtitle.trim();
    }

    const key = `${title.toLowerCase()}|${artist.toLowerCase()}`;
    if (artist && !seen.has(key)) {
      seen.add(key);
      out.push({ title, artist });
    }
  }

  // Avoid descending into huge unrelated arrays once we have plenty of tracks
  if (out.length >= MAX_TRACKS) return;

  for (const key of Object.keys(node)) {
    if (key === "artwork" || key === "editorialNotes" || key === "metrics") continue;
    collectAppleTracksFromObject(node[key], out, seen);
    if (out.length >= MAX_TRACKS) return;
  }
}

function parseAppleMusicHtml(html) {
  let playlistName = "Apple Music playlist";
  const ogTitle = html.match(/<meta\s+property="og:title"\s+content="([^"]+)"/i);
  if (ogTitle) {
    playlistName = decodeHtmlEntities(ogTitle[1]).replace(/\s+on Apple Music$/i, "").trim();
  }

  const tracks = [];
  const seen = new Set();

  // Strategy 1: JSON-LD MusicPlaylist schema
  const ldMatches = html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi);
  for (const match of ldMatches) {
    try {
      const json = JSON.parse(match[1]);
      const items = Array.isArray(json) ? json : [json];
      for (const entry of items) {
        if (entry?.name && playlistName === "Apple Music playlist") {
          playlistName = String(entry.name).trim();
        }
        if (Array.isArray(entry?.track)) {
          for (const t of entry.track) {
            const title = typeof t?.name === "string" ? t.name.trim() : "";
            const artist = typeof t?.byArtist === "string"
              ? t.byArtist.trim()
              : Array.isArray(t?.byArtist)
                ? t.byArtist.map((a) => a?.name).filter(Boolean).join(", ")
                : (t?.byArtist?.name || "").trim();
            const key = `${title.toLowerCase()}|${artist.toLowerCase()}`;
            if (title && !seen.has(key)) {
              seen.add(key);
              tracks.push({ title, artist });
            }
          }
        }
      }
    } catch { }
  }

  // Strategy 2: Apple Music serialized-server-data payload
  if (tracks.length === 0) {
    const serverDataMatch = html.match(
      /<script[^>]*id="serialized-server-data"[^>]*>([\s\S]*?)<\/script>/i
    );
    if (serverDataMatch) {
      try {
        const parsed = JSON.parse(serverDataMatch[1]);
        collectAppleTracksFromObject(parsed, tracks, seen);
      } catch { }
    }
  }

  if (tracks.length === 0) {
    throw new Error(
      "Could not read tracks from this Apple Music playlist. Make sure the link is a public playlist URL."
    );
  }

  return {
    source: "apple_music",
    playlistName,
    totalFound: tracks.length,
    tracks: tracks.slice(0, MAX_TRACKS)
  };
}

export async function handler(event) {
  const rawUrl = event?.queryStringParameters?.url || "";
  const target = validatePlaylistUrl(rawUrl);

  if (!target) {
    return jsonResponse(400, {
      error: "Please paste a valid public Spotify or Apple Music playlist URL."
    });
  }

  try {
    if (target.source === "spotify") {
      const embedUrl = `https://open.spotify.com/embed/playlist/${target.playlistId}`;
      const html = await fetchHtml(embedUrl);
      const result = parseSpotifyEmbed(html);
      return jsonResponse(200, result);
    }

    const html = await fetchHtml(target.url);
    const result = parseAppleMusicHtml(html);
    return jsonResponse(200, result);
  } catch (error) {
    return jsonResponse(502, {
      error: error?.message || "Failed to read playlist. Make sure the playlist is public."
    });
  }
}
