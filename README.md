# TuneRoom

A small, deployable YouTube listening room for friends. Create a room, share its URL, search YouTube from inside the room, and add videos to one shared queue.

## Features

- YouTube video search inside the room (YouTube Data API v3).
- Add songs/videos to a shared queue.
- Shared queue updates live across room members.
- YouTube embedded player with shared play, pause, and next controls.
- Join by room link; no TuneRoom account required.
- Add a YouTube URL directly if you have not configured YouTube search yet.
- Responsive dark interface.

## Important notes

- The app uses the official YouTube embedded player. YouTube's own ads may still appear; this app does not control or remove them.
- Each person plays the YouTube embed in their own browser, so playback can drift slightly. This MVP broadcasts play/pause/seek actions but is not frame-perfect synchronization.
- YouTube videos can disallow embedding. Those videos will show an error in the player.
- You need a Supabase project for shared rooms and realtime queue updates.
- You need a YouTube Data API v3 key for in-app search. The key is used in the browser, so restrict it by HTTP referrer in Google Cloud Console and restrict it to the YouTube Data API v3.

## 1. Create the Supabase backend

1. Create a free project at https://supabase.com/.
2. Open **SQL Editor** in the Supabase dashboard.
3. Paste and run the contents of `supabase/schema.sql`.
4. Open **Project Settings → API**.
5. Copy the Project URL and the `anon` / publishable public key.

This starter uses an open guest-room policy so anyone who knows a room code can read and modify that room's queue. Use non-sensitive room content only. For a public production service, add authentication, per-room membership checks, abuse prevention, and rate limits.

## 2. Get a YouTube API key

1. Open https://console.cloud.google.com/.
2. Create/select a Google Cloud project.
3. Enable **YouTube Data API v3**.
4. Create an API key.
5. Restrict the key to **YouTube Data API v3** and add your deployed Netlify domain under HTTP referrer restrictions.

You can still add videos by pasting YouTube URLs without this key, but search will be disabled.

## 3. Run locally

```bash
npm install
cp .env.example .env
```

Fill in `.env`:

```env
VITE_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_PUBLIC_KEY
VITE_YOUTUBE_API_KEY=YOUR_YOUTUBE_DATA_API_KEY
```

Then:

```bash
npm run dev
```

## 4. Deploy to Netlify

### Option A: Git deployment (recommended)

1. Push this project to a GitHub repository.
2. In Netlify, choose **Add new site → Import an existing project**.
3. Select your repository.
4. Build command: `npm run build`
5. Publish directory: `dist`
6. In **Site configuration → Environment variables**, add:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_YOUTUBE_API_KEY`
7. Trigger a new deploy after adding variables.

The included `netlify.toml` already sets the build and publish settings.

### Option B: Netlify CLI

```bash
npm install
npm run build
npx netlify deploy --prod --dir=dist
```

Set the same environment variables in the Netlify site settings before building/deploying.

## How friends use it

1. Open the site and enter a display name.
2. Click **Create a new room**.
3. Copy **Invite friends** and send the link to your friends.
4. Friends open the link, enter their names, and join.
5. Anyone can search YouTube and click **Add**. Songs appear in the shared queue.

## Current MVP limitations

- The room code is a lightweight shared secret, not user authentication.
- All room members can add/remove queue entries and control playback.
- The shared transport controls send realtime play/pause/seek events. Native player controls are also available, but browser autoplay policies may require each guest to interact with the page first.
- Queue advancement is intentionally simple; simultaneous "next" actions from multiple users can race.
- YouTube Data API quota limits apply to searches.
- This is a starter project, not a hardened public SaaS service.
