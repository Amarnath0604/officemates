import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";

import { createClient } from "@supabase/supabase-js";
import {
  Search, Plus, Play, Pause, SkipForward, Users, Copy, Check,
  Music2, Youtube, Link2, X, Radio, Headphones, ListMusic, Loader2
} from "lucide-react";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const YOUTUBE_KEY = import.meta.env.VITE_YOUTUBE_API_KEY;
const supabase = SUPABASE_URL && SUPABASE_KEY
  ? createClient(SUPABASE_URL, SUPABASE_KEY)
  : null;

const getRoomFromUrl = () => new URLSearchParams(location.search).get("room");
const makeRoomCode = () => Math.random().toString(36).slice(2, 8).toUpperCase();
const videoIdFromUrl = (value) => {
  try {
    const url = new URL(value);
    if (url.hostname.includes("youtu.be")) return url.pathname.slice(1).split("/")[0];
    if (url.hostname.includes("youtube.com")) {
      if (url.pathname === "/watch") return url.searchParams.get("v");
      const parts = url.pathname.split("/");
      const marker = parts.findIndex((p) => ["embed", "shorts", "live"].includes(p));
      if (marker >= 0) return parts[marker + 1];
    }
  } catch {}
  return /^[\w-]{11}$/.test(value.trim()) ? value.trim() : null;
};

export default function App() {
  const [roomId, setRoomId] = useState(getRoomFromUrl() || "");
  const [roomReady, setRoomReady] = useState(false);
  const [roomError, setRoomError] = useState("");
  const [name, setName] = useState(localStorage.getItem("tuneroom-name") || "");
  const [nameDraft, setNameDraft] = useState(localStorage.getItem("tuneroom-name") || "");
  const [copied, setCopied] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [queue, setQueue] = useState([]);
  const [room, setRoom] = useState(null);
  const [addingId, setAddingId] = useState("");
  const [pasteUrl, setPasteUrl] = useState("");
  const [showAddLink, setShowAddLink] = useState(false);
  const [notice, setNotice] = useState("");
  const playerRef = useRef(null);
  const playerReadyRef = useRef(false);
  const channelRef = useRef(null);
  const applyingRemoteRef = useRef(false);
  const lastVideoRef = useRef("");
  const [playerReady, setPlayerReady] = useState(false);

  const shareUrl = useMemo(() => {
    const url = new URL(location.href);
    url.searchParams.set("room", roomId);
    return url.toString();
  }, [roomId]);

  const flash = (message) => {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 2600);
  };

  const createRoom = () => {
    const code = makeRoomCode();
    history.replaceState({}, "", `?room=${code}`);
    setRoomId(code);
    setRoomReady(false);
  };

  const enterRoom = async () => {
    if (!supabase) {
      setRoomError("Add your Supabase URL and anon key to the Netlify environment variables first. See README.md.");
      return;
    }
    if (!roomId.trim()) {
      const code = makeRoomCode();
      history.replaceState({}, "", `?room=${code}`);
      setRoomId(code);
    }
    if (!nameDraft.trim()) {
      setRoomError("Enter a name so your friends know who's adding songs.");
      return;
    }
    const displayName = nameDraft.trim().slice(0, 24);
    localStorage.setItem("tuneroom-name", displayName);
    setName(displayName);
    setRoomError("");
    const code = (roomId || new URLSearchParams(location.search).get("room") || makeRoomCode()).toUpperCase();
    history.replaceState({}, "", `?room=${code}`);
    setRoomId(code);
    const { error } = await supabase.from("rooms").upsert({ id: code }, { onConflict: "id", ignoreDuplicates: true });
    if (error) {
      setRoomError(`Couldn't join room: ${error.message}`);
      return;
    }
    setRoomReady(true);
  };

  const loadRoomData = useCallback(async () => {
    if (!supabase || !roomId) return;
    const [{ data: roomData }, { data: queueData }] = await Promise.all([
      supabase.from("rooms").select("*").eq("id", roomId).maybeSingle(),
      supabase.from("queue_items").select("*").eq("room_id", roomId).order("created_at", { ascending: true })
    ]);
    if (roomData) setRoom(roomData);
    if (queueData) setQueue(queueData);
  }, [roomId]);

  useEffect(() => {
    if (!roomReady || !supabase) return;
    loadRoomData();
    const channel = supabase.channel(`room-${roomId}`, { config: { broadcast: { self: false } } })
      .on("postgres_changes", { event: "*", schema: "public", table: "rooms", filter: `id=eq.${roomId}` }, (payload) => {
        if (payload.new) setRoom(payload.new);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "queue_items", filter: `room_id=eq.${roomId}` }, loadRoomData)
      .on("broadcast", { event: "player-control" }, ({ payload }) => {
        const p = playerRef.current;
        if (!p || !playerReadyRef.current || !payload) return;
        applyingRemoteRef.current = true;
        if (payload.action === "play") p.playVideo();
        if (payload.action === "pause") p.pauseVideo();
        if (payload.action === "seek") p.seekTo(payload.time || 0, true);
        window.setTimeout(() => { applyingRemoteRef.current = false; }, 350);
      })
      .subscribe();
    channelRef.current = channel;
    return () => {
      supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [roomReady, roomId, loadRoomData]);

  const broadcastControl = (action, extra = {}) => {
    if (applyingRemoteRef.current) return;
    channelRef.current?.send({ type: "broadcast", event: "player-control", payload: { action, ...extra } });
    if (supabase && roomId && action !== "seek") {
      supabase.from("rooms").update({
        playback_state: action,
        current_time: playerRef.current?.getCurrentTime?.() || 0,
        updated_at: new Date().toISOString()
      }).eq("id", roomId);
    }
    if (action === "seek" && supabase) {
      supabase.from("rooms").update({
        current_time: extra.time || 0,
        updated_at: new Date().toISOString()
      }).eq("id", roomId);
    }
  };

  useEffect(() => {
    if (!roomReady) return;
    if (window.YT?.Player) {
      createPlayer();
      return;
    }
    const existing = document.querySelector('script[data-youtube-iframe]');
    if (!existing) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.dataset.youtubeIframe = "true";
      document.head.appendChild(script);
    }
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      createPlayer();
    };
    return () => { window.onYouTubeIframeAPIReady = previous || null; };
  }, [roomReady]);

  const createPlayer = () => {
    if (!window.YT?.Player || playerRef.current) return;

    playerRef.current = new window.YT.Player("youtube-player", {
      width: "100%",
      height: "100%",
      playerVars: {
        autoplay: 0,
        controls: 1,
        rel: 0,
        modestbranding: 1,
        playsinline: 1
      },
      events: {
        onReady: (event) => {
          playerReadyRef.current = true;
          setPlayerReady(true);

          if (room?.current_video_id) {
            event.target.loadVideoById(
              room.current_video_id,
              room.current_time || 0
            );

            if (room.playback_state !== "playing") {
              event.target.pauseVideo();
            }
          }
        },

        onStateChange: (event) => {
          if (applyingRemoteRef.current) return;

          if (event.data === window.YT.PlayerState.PLAYING) {
            broadcastControl("play");
          }

          if (event.data === window.YT.PlayerState.PAUSED) {
            broadcastControl("pause");
          }

          if (event.data === window.YT.PlayerState.ENDED) {
            playNext();
          }
        }
      }
    });
  };
  
  useEffect(() => {
    if (!playerReady || !room?.current_video_id || !playerRef.current) return;
    if (lastVideoRef.current === room.current_video_id) return;
    lastVideoRef.current = room.current_video_id;
    playerRef.current.loadVideoById(room.current_video_id, 0);
  }, [room?.current_video_id, playerReady]);

  const searchYouTube = async (event) => {
    event?.preventDefault();
    if (!query.trim()) return;
    if (!YOUTUBE_KEY) {
      setSearchError("YouTube search needs a YouTube Data API key. You can still add a video using its YouTube URL below.");
      return;
    }
    setSearching(true);
    setSearchError("");
    try {
      const params = new URLSearchParams({
        part: "snippet", type: "video", maxResults: "12",
        q: query.trim(), key: YOUTUBE_KEY, videoEmbeddable: "true", safeSearch: "none"
      });
      const response = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message || "YouTube search failed.");
      setResults((data.items || []).map((item) => ({
        video_id: item.id.videoId,
        title: item.snippet.title,
        channel: item.snippet.channelTitle,
        thumbnail: item.snippet.thumbnails?.medium?.url || item.snippet.thumbnails?.default?.url
      })));
      if (!data.items?.length) setSearchError("No videos found. Try another search.");
    } catch (error) {
      setSearchError(error.message);
    } finally {
      setSearching(false);
    }
  };

  const addVideo = async (video) => {
    if (!supabase || !roomId) return;
    setAddingId(video.video_id);
    const { data: current } = await supabase.from("rooms").select("current_video_id").eq("id", roomId).maybeSingle();
    if (!current?.current_video_id) {
      const { error } = await supabase.from("rooms").update({
        current_video_id: video.video_id,
        current_video_title: video.title,
        playback_state: "paused",
        current_time: 0,
        updated_at: new Date().toISOString()
      }).eq("id", roomId);
      if (error) flash(error.message);
    } else {
      const { error } = await supabase.from("queue_items").insert({
        room_id: roomId, video_id: video.video_id, title: video.title,
        thumbnail: video.thumbnail || `https://i.ytimg.com/vi/${video.video_id}/mqdefault.jpg`,
        added_by: name
      });
      if (error) flash(error.message);
      else flash("Added to the room queue");
    }
    setAddingId("");
  };

  const addFromLink = async (event) => {
    event.preventDefault();
    const id = videoIdFromUrl(pasteUrl);
    if (!id) { flash("That doesn't look like a valid YouTube URL or video ID."); return; }
    let title = `YouTube video (${id})`;
    let thumbnail = `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
    if (YOUTUBE_KEY) {
      try {
        const response = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${id}&key=${YOUTUBE_KEY}`);
        const data = await response.json();
        if (data.items?.[0]) {
          title = data.items[0].snippet.title;
          thumbnail = data.items[0].snippet.thumbnails?.medium?.url || thumbnail;
        }
      } catch {}
    }
    await addVideo({ video_id: id, title, thumbnail });
    setPasteUrl("");
    setShowAddLink(false);
  };

  const playNext = async () => {
    if (!supabase || !roomId) return;
    const { data: next } = await supabase.from("queue_items").select("*").eq("room_id", roomId).order("created_at", { ascending: true }).limit(1).maybeSingle();
    if (!next) {
      await supabase.from("rooms").update({ current_video_id: null, current_video_title: null, playback_state: "paused", current_time: 0 }).eq("id", roomId);
      return;
    }
    await supabase.from("rooms").update({
      current_video_id: next.video_id, current_video_title: next.title,
      playback_state: "playing", current_time: 0, updated_at: new Date().toISOString()
    }).eq("id", roomId);
    await supabase.from("queue_items").delete().eq("id", next.id);
  };

  const removeFromQueue = async (id) => {
    const { error } = await supabase.from("queue_items").delete().eq("id", id);
    if (error) flash(error.message);
  };

  const copyRoomLink = async () => {
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const currentTitle = room?.current_video_title || "Pick a song to get the room started";
  const playerIsPlaying = room?.playback_state === "playing";

  if (!roomReady) {
    return (
      <main className="landing">
        <div className="landing-glow" />
        <div className="brand"><span className="brand-icon"><Headphones size={22} /></span><span>TuneRoom</span></div>
        <section className="join-card">
          <div className="eyebrow"><Radio size={14} /> YOUR PRIVATE LISTENING ROOM</div>
          <h1>Good music.<br /><em>Better together.</em></h1>
          <p className="landing-copy">Create a room, invite your friends, and build one shared YouTube queue. Anyone can be the DJ.</p>
          <label className="field-label" htmlFor="nickname">YOUR NAME</label>
          <input id="nickname" className="text-input" value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} placeholder="What should friends call you?" maxLength={24} />
          <label className="field-label" htmlFor="roomcode">ROOM CODE <span>Optional</span></label>
          <input id="roomcode" className="text-input room-input" value={roomId} onChange={(e) => setRoomId(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12))} placeholder="Enter a friend's code" maxLength={12} />
          {roomError && <div className="error-box">{roomError}</div>}
          <button className="primary-btn join-btn" onClick={enterRoom}>Join room <span>→</span></button>
          <div className="or-line"><span>OR</span></div>
          <button className="secondary-btn" onClick={createRoom}>Create a new room</button>
          <div className="landing-foot"><span><Users size={14} /> Made for your crew</span><span><Youtube size={14} /> Powered by YouTube</span></div>
        </section>
        <p className="fine-print">No account needed. Just bring your friends.</p>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" onClick={(e) => { e.preventDefault(); history.replaceState({}, "", "/"); setRoomId(""); setRoomReady(false); }}><span className="brand-icon"><Headphones size={20} /></span><span>TuneRoom</span></a>
        <div className="room-pill"><span className="live-dot" /> ROOM <b>{roomId}</b></div>
        <button className="share-btn" onClick={copyRoomLink}>{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? "Copied!" : "Invite friends"}</button>
      </header>

      <div className="workspace">
        <section className="main-column">
          <div className="now-playing-head">
            <div><div className="section-kicker"><span className="live-dot" /> NOW PLAYING</div><h1>{currentTitle}</h1><p>Everyone in this room listens together.</p></div>
            <div className="listeners"><Users size={16} /><span>Shared room</span></div>
          </div>
          <div className="player-frame">
            <div id="youtube-player" />
            {!room?.current_video_id && <div className="player-empty"><div className="empty-disc"><Music2 size={30} /></div><h3>Your room is ready</h3><p>Search for a song or paste a YouTube link to start listening.</p></div>}
          </div>
          <div className="player-toolbar">
            <div className="track-state"><span className={playerIsPlaying ? "equalizer active" : "equalizer"}><i/><i/><i/><i/></span><span>{playerIsPlaying ? "Playing for everyone" : "Ready when you are"}</span></div>
            <div className="transport">
              <button title="Play" onClick={() => { playerRef.current?.playVideo(); broadcastControl("play"); }}><Play size={17} fill="currentColor" /></button>
              <button title="Pause" onClick={() => { playerRef.current?.pauseVideo(); broadcastControl("pause"); }}><Pause size={17} fill="currentColor" /></button>
              <button className="next-btn" title="Play next" onClick={playNext}><SkipForward size={17} fill="currentColor" /></button>
            </div>
          </div>

          <section className="search-section">
            <div className="section-heading"><div><div className="section-kicker">FIND YOUR NEXT TRACK</div><h2>Search YouTube</h2></div><span className="youtube-label"><Youtube size={17} /> YouTube</span></div>
            <form className="search-form" onSubmit={searchYouTube}>
              <Search size={19} />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search songs, artists, videos..." />
              <button type="submit" disabled={searching}>{searching ? <Loader2 className="spin" size={18} /> : "Search"}</button>
            </form>
            {searchError && <p className="search-message">{searchError}</p>}
            {results.length > 0 && <div className="results-list">
              {results.map((video) => <div className="video-result" key={video.video_id}>
                <img src={video.thumbnail} alt="" />
                <div className="video-meta"><b>{video.title}</b><span>{video.channel}</span></div>
                <button className="add-btn" disabled={addingId === video.video_id} onClick={() => addVideo(video)}>{addingId === video.video_id ? <Loader2 className="spin" size={17}/> : <Plus size={18}/>}<span>Add</span></button>
              </div>)}
            </div>}
            <button className="link-add-toggle" onClick={() => setShowAddLink(!showAddLink)}><Link2 size={15} /> Add using a YouTube link instead</button>
            {showAddLink && <form className="link-form" onSubmit={addFromLink}><input value={pasteUrl} onChange={(e) => setPasteUrl(e.target.value)} placeholder="Paste a YouTube video URL" /><button type="submit"><Plus size={16}/> Add</button></form>}
          </section>
        </section>

        <aside className="queue-panel">
          <div className="queue-header"><div><div className="section-kicker">THE ROOM PLAYLIST</div><h2><ListMusic size={21}/> Up next <span>{queue.length}</span></h2></div><div className="queue-note">Anyone can add</div></div>
          <div className="current-card">
            <div className="current-thumb">{room?.current_video_id ? <img src={`https://i.ytimg.com/vi/${room.current_video_id}/mqdefault.jpg`} alt="" /> : <Music2 size={25}/>}<span className="current-tag">NOW</span></div>
            <div className="current-meta"><b>{currentTitle}</b><span>{room?.current_video_id ? "Playing in this room" : "Waiting for the first song"}</span></div>
          </div>
          <div className="queue-list">
            {queue.length === 0 ? <div className="queue-empty"><div className="queue-empty-icon"><Music2 size={22}/></div><b>The queue is wide open</b><p>Search YouTube and add a song. Your friends can add theirs too.</p></div> :
              queue.map((item, index) => <div className="queue-item" key={item.id}>
                <span className="queue-index">{String(index + 1).padStart(2, "0")}</span>
                <img src={item.thumbnail || `https://i.ytimg.com/vi/${item.video_id}/default.jpg`} alt="" />
                <div className="queue-item-meta"><b>{item.title}</b><span>Added by {item.added_by || "a friend"}</span></div>
                <button className="remove-btn" title="Remove from queue" onClick={() => removeFromQueue(item.id)}><X size={16}/></button>
              </div>)
            }
          </div>
          <div className="queue-footer"><Users size={15}/><span>Share the room link so friends can join the queue.</span></div>
        </aside>
      </div>
      {notice && <div className="toast">{notice}</div>}
      <footer className="app-footer"><span>TuneRoom</span><span>Listen together, from anywhere.</span><span>Video playback by YouTube</span></footer>
    </main>
  );
}
