# TuneRoom

A lightweight, real-time shared YouTube listening room built for friends. Create a room, share the invite link, queue songs together from YouTube, Spotify, Apple Music, or YouTube Music, and listen in sync from any browser.

**Created by [Amar](https://amarr.netlify.app)**

---

## Features

- **Shared Listening Rooms:** Instant guest sign-in (Supabase Anonymous Auth) with shareable invite links (`?room=CODE`) and live member presence in the header.
- **Unified Search & Playlist Importer:**
  - Search YouTube directly inside the room.
  - Paste a YouTube video URL/ID to add it immediately.
  - Import **YouTube Music / YouTube playlists** (`playlistItems` API — up to 25 videos, 1 quota unit total).
  - Import **public Spotify & Apple Music playlists** via a Netlify Function (`/.netlify/functions/import-playlist`), with optional Supabase `track_cache` caching so repeat imports use 0 YouTube search quota.
- **Collaborative Queue:** Add, optimistically remove, and drag-and-drop reorder tracks in real time.
- **Video & Lightweight Audio Modes:**
  - **Video Mode:** Official YouTube embed with native Quality, Captions (CC), Speed, Fullscreen, and a slim shared room control bar below.
  - **Audio Mode:** Collapses the video frame while keeping audio playing seamlessly in sync, paired with a compact player card, custom scrubber, local volume/mute, and **synced lyrics** powered by [LRCLIB](https://lrclib.net/).
- **Disruption-Free Listening:**
  - **Local Mute & Volume:** Mute or adjust volume for yourself without affecting the room.
  - **Individual Earphone Pause:** Removing earphones or pressing headset pause pauses *only your player*; pressing play again immediately syncs you back to the live room position.
- **Session Chat & Theme:** Header chat notification icon with unread badge and popup temporary chat, plus an animated **Sun/Moon dark & light mode toggle**.
- **Privacy & Accessibility:** Built-in Privacy & Cookie Policy and Terms & Conditions modal, keyboard-friendly forms, and accessible button labels.

---

## Tech Stack

- **Frontend:** React 18, Vite 6, vanilla CSS, `lucide-react`
- **Backend & Realtime:** Supabase (Anonymous Auth, Postgres, Realtime, RPC)
- **Hosting & Serverless:** Netlify + Netlify Functions
- **External APIs:** YouTube Data API v3, YouTube IFrame Player API, LRCLIB (optional lyrics), Google Tag Manager (`GTM-NTMZ525R`)

---

## Project Structure

```text
officemates/
├── index.html                        # Entry HTML, favicon & GTM snippet
├── netlify.toml                      # Build config, functions path & SPA redirect
├── netlify/
│   └── functions/
│       └── import-playlist.js        # Parses public Spotify & Apple Music playlists
├── public/
│   └── favicon.svg                   # TuneRoom favicon
├── src/
│   ├── main.jsx                      # React root
│   ├── App.jsx                       # Room sync, player, search, queue & chat
│   ├── styles.css                    # Dark/light theme variables & responsive styles
│   └── components/
│       ├── AudioPlayerCard.jsx       # Lightweight Audio mode & synced lyrics
│       ├── LegalModal.jsx            # Privacy, Cookies & Terms modal
│       └── SunMoonThemeToggle.jsx    # Animated dark/light mode switch
├── supabase/
│   └── schema.sql                    # Base Supabase schema
├── .env.example                      # Required environment variable template
└── package.json
```

---

## Environment Variables

Copy `.env.example` to `.env.local` and fill in your own keys (never commit `.env` or `.env.local`):

```env
VITE_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_PUBLIC_KEY
VITE_YOUTUBE_API_KEY=YOUR_YOUTUBE_DATA_API_KEY
```

> **Note:** Never place a Supabase `service_role` key in any `VITE_*` variable — all `VITE_*` values are bundled into the public frontend.

---

## Local Development

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure `.env.local` using `.env.example`.
3. Run the app:
   - Standard frontend dev server:
     ```bash
     npm run dev
     ```
   - With Netlify Functions enabled (required to test **Spotify / Apple Music** playlist imports locally):
     ```bash
     npx netlify dev
     ```
4. Build for production:
   ```bash
   npm run build
   ```

---

## Supabase Setup

1. Create a project at [supabase.com](https://supabase.com/).
2. Enable **Anonymous Sign-ins** under **Authentication → Providers**.
3. Run the SQL schema in **SQL Editor**:
   - Base starter tables are in `supabase/schema.sql`.
   - Ensure your database also includes the live tables/RPC used by the app: `room_members`, `room_messages`, `advance_room_queue` RPC, `rooms.owner_id`, `queue_items.position`, `queue_items.added_by_user_id`, and optional `track_cache` for playlist import caching.
4. Enable **Realtime** for `rooms`, `queue_items`, `room_members`, and `room_messages`.
5. **Security note for public deployments:** Replace permissive `using (true)` / `with check (true)` starter policies with room-member-scoped RLS policies requiring `auth.role() = 'authenticated'`.

---

## YouTube API Setup

1. Create a project in [Google Cloud Console](https://console.cloud.google.com/) and enable **YouTube Data API v3**.
2. Create an API key and **restrict it**:
   - **Application restriction:** HTTP referrers — add your Netlify domain (`https://YOUR-SITE.netlify.app/*`) and `http://localhost:5173/*` for local development.
   - **API restriction:** Restrict strictly to **YouTube Data API v3**.

Without this key, you can still add videos by pasting direct YouTube URLs/IDs, while search, Spotify/Apple Music matching, and YouTube Music playlist imports will be disabled.

---

## Deploy to Netlify

1. Push the repository to GitHub.
2. In Netlify, choose **Add new site → Import an existing project** and select this repo.
3. The included `netlify.toml` automatically configures:
   - **Build command:** `npm run build`
   - **Publish directory:** `dist`
   - **Functions directory:** `netlify/functions`
   - **SPA redirect:** `/* → /index.html (200)`
4. Under **Site configuration → Environment variables**, add `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_YOUTUBE_API_KEY`.
5. Trigger a deploy.

---

## Important Notes

- Playback uses the official YouTube embedded player. YouTube ads and embed restrictions are controlled by YouTube.
- Playback sync across devices is best-effort and may vary slightly with network latency or browser autoplay rules.
- Spotify and Apple Music playlist imports work with **public playlists only** and match up to 12 tracks per import to preserve your daily YouTube Data API quota.
- Do not share sensitive or private information in open room codes or temporary room chat.

---

## Contact

Built by [Amar](https://amarr.netlify.app) · `amarnathravi0604@gmail.com`
