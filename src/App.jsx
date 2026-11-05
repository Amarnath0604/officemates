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
  Music2, Youtube, Link2, X, Radio, Headphones, ListMusic, Loader2,
  Crown, GripVertical, ShieldCheck, Clock3, Volume2, LogOut, Sparkles
} from "lucide-react";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const YOUTUBE_KEY = import.meta.env.VITE_YOUTUBE_API_KEY;
const supabase = SUPABASE_URL && SUPABASE_KEY ? createClient(SUPABASE_URL, SUPABASE_KEY) : null;
const AVATARS = ["🎧", "🐱", "🐼", "🦊", "🐸", "🐻", "🐯", "🐰", "🦄", "🐙"];
const roomCode = () => Math.random().toString(36).slice(2, 8).toUpperCase();
const videoIdFromUrl = (value) => {
  try {
    const url = new URL(value);
    if (url.hostname.includes("youtu.be")) return url.pathname.slice(1).split("/")[0];
    if (url.hostname.includes("youtube.com")) {
      if (url.pathname === "/watch") return url.searchParams.get("v");
      const parts = url.pathname.split("/");
      const marker = parts.findIndex((part) => ["embed", "shorts", "live"].includes(part));
      if (marker >= 0) return parts[marker + 1];
    }
  } catch {}
  return /^[\w-]{11}$/.test(value.trim()) ? value.trim() : null;
};
const formatTime = (seconds = 0) => {
  const value = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
};

export default function App() {
  const [roomId, setRoomId] = useState(new URLSearchParams(location.search).get("room") || "");
  const [roomReady, setRoomReady] = useState(false);
  const [roomError, setRoomError] = useState("");
  const [nameDraft, setNameDraft] = useState(localStorage.getItem("tuneroom-name") || "");
  const [avatarDraft, setAvatarDraft] = useState(localStorage.getItem("tuneroom-avatar") || "🎧");
  const [name, setName] = useState("");
  const [myUserId, setMyUserId] = useState("");
  const [room, setRoom] = useState(null);
  const [members, setMembers] = useState([]);
  const [queue, setQueue] = useState([]);
  const [copied, setCopied] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [suggestionError, setSuggestionError] = useState("");
  const [addingId, setAddingId] = useState("");
  const [pasteUrl, setPasteUrl] = useState("");
  const [showAddLink, setShowAddLink] = useState(false);
  const [notice, setNotice] = useState("");
  const [draggedId, setDraggedId] = useState("");
  const [chatMessages, setChatMessages] = useState([]);
  const [chatDraft, setChatDraft] = useState("");
  const [chatSending, setChatSending] = useState(false);
  const [chatError, setChatError] = useState("");
  const chatEndRef = useRef(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playerReady, setPlayerReady] = useState(false);
  const playerRef = useRef(null);
  const playerReadyRef = useRef(false);
  const channelRef = useRef(null);
  const roomRef = useRef(null);
  const isApplyingRemoteRef = useRef(false);
  const lastLoadedVideoRef = useRef("");
  const heartbeatRef = useRef(null);
  const progressRef = useRef(null);
  const syncTimerRef = useRef(null);
  const isHost = Boolean(room?.owner_id && myUserId && room.owner_id === myUserId);
  const myMember = members.find((member) => member.user_id === myUserId);
  const onlineMembers = members.filter((member) => Date.now() - new Date(member.last_seen_at).getTime() < 60000);
  const shareUrl = useMemo(() => {
    const url = new URL(location.href);
    url.searchParams.set("room", roomId);
    return url.toString();
  }, [roomId]);

  useEffect(() => { roomRef.current = room; }, [room]);

  const flash = (message) => {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 2600);
  };

  const ensureSession = async () => {
    if (!supabase) throw new Error("Supabase is not configured. Add the environment variables in Netlify.");
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    if (sessionData.session?.user) return sessionData.session.user;
    const { data, error } = await supabase.auth.signInAnonymously();
    if (error) throw new Error(`Could not start a guest session: ${error.message}. Enable Anonymous Sign-ins in Supabase Authentication settings.`);
    return data.user;
  };

  const joinOrCreateRoom = async (createNew = false) => {
    setRoomError("");
    if (!nameDraft.trim()) { setRoomError("Enter a display name first."); return; }
    try {
      const user = await ensureSession();
      const code = (createNew || !roomId.trim() ? roomCode() : roomId.trim().toUpperCase());
      const displayName = nameDraft.trim().slice(0, 24);
      localStorage.setItem("tuneroom-name", displayName);
      localStorage.setItem("tuneroom-avatar", avatarDraft);
      let roomRow;
      if (createNew || !roomId.trim()) {
        const { data, error } = await supabase.from("rooms").insert({ id: code, owner_id: user.id }).select().single();
        if (error) throw error;
        roomRow = data;
      } else {
        const { data, error } = await supabase.from("rooms").select("*").eq("id", code).maybeSingle();
        if (error) throw error;
        if (!data) throw new Error("Room not found. Check the invite link or room code.");
        roomRow = data;
        // Rooms created by TuneRoom 1.0 have no owner. The first authenticated
        // member to join claims host permissions for the upgraded room.
        if (!roomRow.owner_id) {
          const { data: claimedRoom, error: claimError } = await supabase
            .from("rooms").update({ owner_id: user.id }).eq("id", code).is("owner_id", null).select().maybeSingle();
          if (claimError) throw claimError;
          if (claimedRoom) roomRow = claimedRoom;
          else {
            const { data: refreshedRoom, error: refreshError } = await supabase.from("rooms").select("*").eq("id", code).single();
            if (refreshError) throw refreshError;
            roomRow = refreshedRoom;
          }
        }
      }
      // Remove members from abandoned sessions before a new join.
      // If they were the final members, the database trigger
      // automatically deletes that room's old chat messages.
      const { error: staleMemberError } = await supabase
        .from("room_members")
        .delete()
        .eq("room_id", code)
        .lt(
          "last_seen_at",
          new Date(Date.now() - 75000).toISOString()
        );

      if (staleMemberError) throw staleMemberError;
      const { error: memberError } = await supabase.from("room_members").upsert({
        room_id: code, user_id: user.id, display_name: displayName, avatar: avatarDraft, last_seen_at: new Date().toISOString()
      }, { onConflict: "room_id,user_id" });
      if (memberError) throw memberError;
      setName(displayName);
      setMyUserId(user.id);
      setRoom(roomRow);
      history.replaceState({}, "", `?room=${code}`);
      setRoomId(code);
      setRoomReady(true);
    } catch (error) {
      setRoomError(error.message || "Unable to join this room.");
    }
  };

  const loadRoomData = useCallback(async () => {
    if (!supabase || !roomId) return;
    const [{ data: roomData, error: roomError }, { data: queueData, error: queueError }, { data: memberData, error: memberError }] = await Promise.all([
      supabase.from("rooms").select("*").eq("id", roomId).maybeSingle(),
      supabase.from("queue_items").select("*").eq("room_id", roomId).order("position", { ascending: true }).order("created_at", { ascending: true }),
      supabase.from("room_members").select("*").eq("room_id", roomId).order("joined_at", { ascending: true })
    ]);
    if (roomError) console.error(roomError);
    if (queueError) console.error(queueError);
    if (memberError) console.error(memberError);
    if (roomData) setRoom(roomData);
    if (queueData) setQueue(queueData);
    if (memberData) setMembers(memberData);
  }, [roomId]);

  const loadChatMessages = useCallback(async () => {
    if (!supabase || !roomId) return;

    const { data, error } = await supabase
      .from("room_messages")
      .select("*")
      .eq("room_id", roomId)
      .order("created_at", { ascending: true })
      .limit(100);

    if (error) {
      console.error("Chat loading error:", error);
      setChatError("Unable to load chat messages.");
      return;
    }

    setChatMessages(data || []);
    setChatError("");
  }, [roomId]);

  useEffect(() => {
    if (!roomReady || !supabase) return;
    loadRoomData();
    const channel = supabase.channel(`room-${roomId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "rooms", filter: `id=eq.${roomId}` }, (payload) => {
        if (payload.new) setRoom(payload.new);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "queue_items", filter: `room_id=eq.${roomId}` }, loadRoomData)
      .on("postgres_changes", { event: "*", schema: "public", table: "room_members", filter: `room_id=eq.${roomId}` }, loadRoomData)
      .on("postgres_changes", { event: "*", schema: "public", table: "room_messages", filter: `room_id=eq.${roomId}` }, loadChatMessages)
      .subscribe();
    channelRef.current = channel;

    const heartbeat = async () => {
      await supabase.from("room_members").update({ last_seen_at: new Date().toISOString() })
        .eq("room_id", roomId).eq("user_id", myUserId);
      loadRoomData();
      loadChatMessages();
    };
    heartbeatRef.current = window.setInterval(heartbeat, 20000);

    return () => {
      supabase.removeChannel(channel);
      channelRef.current = null;
      window.clearInterval(heartbeatRef.current);
    };
  }, [roomReady, roomId, myUserId, loadRoomData, loadChatMessages]);

  const syncPlayerToRoom = useCallback((nextRoom, force = false) => {
    const player = playerRef.current;

    if (
      !player ||
      !playerReadyRef.current ||
      !nextRoom?.current_video_id
    ) {
      return;
    }

    try {
      const checkpointTime = Math.max(
        0,
        Number(nextRoom.current_time) || 0
      );

      // Supabase stores periodic checkpoints, not a continuously moving clock.
      // Advance the checkpoint by its age so clients do not seek backwards
      // to the same old timestamp on every synchronization tick.
      const checkpointTimestamp = Date.parse(nextRoom.updated_at || "");
      const elapsed = Number.isFinite(checkpointTimestamp)
        ? Math.max(0, (Date.now() - checkpointTimestamp) / 1000)
        : 0;
      const targetTime = checkpointTime + (
        nextRoom.playback_state === "playing" ? elapsed : 0
      );

      const currentVideo = player.getVideoData?.()?.video_id || "";

      if (currentVideo !== nextRoom.current_video_id) {
        if (lastLoadedVideoRef.current !== nextRoom.current_video_id) {
          lastLoadedVideoRef.current = nextRoom.current_video_id;
          isApplyingRemoteRef.current = true;

          player.loadVideoById(nextRoom.current_video_id, targetTime);

          window.setTimeout(() => {
            isApplyingRemoteRef.current = false;
          }, 1500);
        }
        return;
      }

      lastLoadedVideoRef.current = nextRoom.current_video_id;

      const actualTime = player.getCurrentTime?.() || 0;
      const drift = Math.abs(actualTime - targetTime);

      if (force || drift > 3) {
        isApplyingRemoteRef.current = true;
        player.seekTo(targetTime, true);

        window.setTimeout(() => {
          isApplyingRemoteRef.current = false;
        }, 700);
      }

      const state = nextRoom.playback_state;
      const playerState = player.getPlayerState?.();

      if (
        state === "playing" &&
        playerState !== window.YT.PlayerState.PLAYING &&
        playerState !== window.YT.PlayerState.BUFFERING
      ) {
        isApplyingRemoteRef.current = true;
        player.playVideo();

        window.setTimeout(() => {
          isApplyingRemoteRef.current = false;
        }, 700);
      } else if (
        state !== "playing" &&
        playerState === window.YT.PlayerState.PLAYING
      ) {
        isApplyingRemoteRef.current = true;
        player.pauseVideo();

        window.setTimeout(() => {
          isApplyingRemoteRef.current = false;
        }, 700);
      }
    } catch (error) {
      console.error("Playback synchronization error:", error);
    }
  }, []);

  useEffect(() => {
    if (room && playerReady) syncPlayerToRoom(room, true);
  }, [room?.current_video_id, room?.playback_state, playerReady, syncPlayerToRoom]);

  const createPlayer = () => {
    if (!window.YT?.Player || playerRef.current) return;
    playerRef.current = new window.YT.Player("youtube-player", {
      width: "100%", height: "100%",
      videoId: roomRef.current?.current_video_id || undefined,
      playerVars: { autoplay: 0, controls: 0, rel: 0, modestbranding: 1, playsinline: 1, disablekb: 1 },
      events: {
        onReady: () => {
          playerReadyRef.current = true;
          setPlayerReady(true);
        },
        onStateChange: async (event) => {
          if (isApplyingRemoteRef.current || !roomRef.current) return;
          if (event.data === window.YT.PlayerState.PLAYING) {
            setDuration(event.target.getDuration?.() || 0);

          }
          if (event.data === window.YT.PlayerState.ENDED) playNext(roomRef.current?.current_video_id);
        }
      }
    });
  };

  useEffect(() => {
    if (!roomReady) return;
    if (window.YT?.Player) { createPlayer(); return; }
    if (!document.querySelector('script[data-youtube-iframe]')) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.dataset.youtubeIframe = "true";
      document.head.appendChild(script);
    }
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { previous?.(); createPlayer(); };
    return () => { window.onYouTubeIframeAPIReady = previous || null; };
  }, [roomReady]);

  // Host periodically publishes a playback checkpoint; guests correct drift against it.
  useEffect(() => {
    if (!roomReady || !isHost) return;
    syncTimerRef.current = window.setInterval(async () => {
      const player = playerRef.current;
      if (!player || !playerReadyRef.current || !roomRef.current?.current_video_id) return;
      const state = player.getPlayerState?.();
      const time = player.getCurrentTime?.() || 0;
      setCurrentTime(time);
      setDuration(player.getDuration?.() || 0);
      // Checkpoint only the position. Playback state is written immediately by
      // whichever member presses Play/Pause, avoiding stale host state overwrites.
      await supabase.from("rooms").update({
        current_time: time,
        updated_at: new Date().toISOString()
      }).eq("id", roomId);
    }, 5000);
    return () => window.clearInterval(syncTimerRef.current);
  }, [roomReady, isHost, roomId]);

  useEffect(() => {
    if (!roomReady) return;
    progressRef.current = window.setInterval(() => {
      const player = playerRef.current;
      if (!player || !playerReadyRef.current) return;
      setCurrentTime(player.getCurrentTime?.() || 0);
      setDuration(player.getDuration?.() || 0);
      if (roomRef.current) syncPlayerToRoom(roomRef.current);
    }, 1000);
    return () => window.clearInterval(progressRef.current);
  }, [roomReady, syncPlayerToRoom]);

  const searchYouTube = async (event) => {
    event?.preventDefault();
    if (!query.trim()) return;
    if (!YOUTUBE_KEY) { setSearchError("YouTube search needs a YouTube Data API key. You can still add a video using its YouTube URL."); return; }
    setSearching(true); setSearchError("");
    try {
      const params = new URLSearchParams({ part: "snippet", type: "video", maxResults: "12", q: query.trim(), key: YOUTUBE_KEY, videoEmbeddable: "true" });
      const response = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message || "YouTube search failed.");
      setResults((data.items || []).map((item) => ({
        video_id: item.id.videoId, title: item.snippet.title, channel: item.snippet.channelTitle,
        thumbnail: item.snippet.thumbnails?.medium?.url || item.snippet.thumbnails?.default?.url
      })));
      if (!data.items?.length) setSearchError("No videos found. Try another search.");
    } catch (error) { setSearchError(error.message); }
    finally { setSearching(false); }
  };

  const loadSongSuggestions = async () => {
    if (!room?.current_video_id) {
      setSuggestionError("Play a song first to discover similar music.");
      return;
    }

    if (!YOUTUBE_KEY) {
      setSuggestionError("YouTube API key is missing.");
      return;
    }

    setLoadingSuggestions(true);
    setSuggestionError("");
    setSuggestions([]);

    try {
      const currentTitle =
        room.current_video_title || "music";

      const params = new URLSearchParams({
        part: "snippet",
        type: "video",
        maxResults: "12",
        q: `${currentTitle} similar songs`,
        videoEmbeddable: "true",
        key: YOUTUBE_KEY
      });

      const response = await fetch(
        `https://www.googleapis.com/youtube/v3/search?${params}`
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error?.message || "Unable to load song suggestions."
        );
      }

      // Exclude the currently playing song and queued songs.
      const existingIds = new Set([
        room.current_video_id,
        ...queue.map((item) => item.video_id)
      ]);

      const recommended = (data.items || [])
        .filter((item) => {
          const id = item.id?.videoId;

          return id && !existingIds.has(id);
        })
        .map((item) => ({
          video_id: item.id.videoId,
          title: item.snippet.title,
          channel: item.snippet.channelTitle,
          thumbnail:
            item.snippet.thumbnails?.medium?.url ||
            item.snippet.thumbnails?.default?.url
        }));

      setSuggestions(recommended);

      if (!recommended.length) {
        setSuggestionError("No new suggestions found. Try again later.");
      }
    } catch (error) {
      setSuggestionError(error.message);
    } finally {
      setLoadingSuggestions(false);
    }
  };

  useEffect(() => {
    setSuggestions([]);
    setSuggestionError("");
  }, [room?.current_video_id]);

  const addVideo = async (video) => {
    if (!supabase || !roomId) return;
    setAddingId(video.video_id);
    const duplicate = queue.some((item) => item.video_id === video.video_id) || room?.current_video_id === video.video_id;
    if (duplicate) { flash("That video is already in this room."); setAddingId(""); return; }
    const nextPosition = queue.length ? Math.max(...queue.map((item) => Number(item.position) || 0)) + 1 : 1;
    const { error } = await supabase.from("queue_items").insert({
      room_id: roomId, video_id: video.video_id, title: video.title,
      thumbnail: video.thumbnail || `https://i.ytimg.com/vi/${video.video_id}/mqdefault.jpg`,
      added_by: name, added_by_user_id: myUserId, position: nextPosition
    });
    if (error) flash(error.message);
    else {
      flash("Added to the shared queue");
      // If the room is idle, the first queued song starts automatically.
      if (!roomRef.current?.current_video_id) await playNext(null);
    }
    setAddingId("");
  };

  const addFromLink = async (event) => {
    event.preventDefault();
    const id = videoIdFromUrl(pasteUrl);
    if (!id) { flash("Paste a valid YouTube URL or 11-character video ID."); return; }
    let title = `YouTube video (${id})`;
    let thumbnail = `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
    if (YOUTUBE_KEY) {
      try {
        const response = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${id}&key=${YOUTUBE_KEY}`);
        const data = await response.json();
        if (data.items?.[0]) { title = data.items[0].snippet.title; thumbnail = data.items[0].snippet.thumbnails?.medium?.url || thumbnail; }
      } catch {}
    }
    await addVideo({ video_id: id, title, thumbnail });
    setPasteUrl(""); setShowAddLink(false);
  };

  const playNext = async (expectedVideoId = roomRef.current?.current_video_id) => {
    if (!supabase || !roomId) return;
    // The database function locks the room row, so simultaneous ENDED events
    // from several members can only advance the queue once.
    const { data, error } = await supabase.rpc("advance_room_queue", {
      target_room: roomId,
      expected_video: expectedVideoId
    });
    if (error) flash(error.message);
    else if (data?.advanced && !data?.video_id) flash("Queue finished");
  };

  const roomControl = async (action, time) => {
    if (!playerRef.current || !supabase) return;
    const player = playerRef.current;
    if (action === "play") {
      player.playVideo();
      await supabase.from("rooms").update({ playback_state: "playing", current_time: player.getCurrentTime?.() || 0, updated_at: new Date().toISOString() }).eq("id", roomId);
    }
    if (action === "pause") {
      player.pauseVideo();
      await supabase.from("rooms").update({ playback_state: "paused", current_time: player.getCurrentTime?.() || 0, updated_at: new Date().toISOString() }).eq("id", roomId);
    }
    if (action === "seek") {
      player.seekTo(time, true);
      await supabase.from("rooms").update({ current_time: time, updated_at: new Date().toISOString() }).eq("id", roomId);
    }
  };

  const removeQueueItem = async (item) => {
    const { error } = await supabase.from("queue_items").delete().eq("id", item.id);
    if (error) flash(error.message);
  };

  const reorderQueue = async (targetId) => {
    if (!draggedId || draggedId === targetId) return;
    const next = [...queue];
    const from = next.findIndex((item) => item.id === draggedId);
    const to = next.findIndex((item) => item.id === targetId);
    if (from < 0 || to < 0) return;
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    setQueue(next);
    setDraggedId("");
    for (let index = 0; index < next.length; index++) {
      const { error } = await supabase.from("queue_items").update({ position: index + 1 }).eq("id", next[index].id);
      if (error) { flash(error.message); await loadRoomData(); break; }
    }
  };

  const sendChatMessage = async (event) => {
    event.preventDefault();

    const body = chatDraft.trim();

    if (!body || !roomId || !myUserId || chatSending) return;

    setChatSending(true);
    setChatError("");

    const { error } = await supabase
      .from("room_messages")
      .insert({
        room_id: roomId,
        user_id: myUserId,
        display_name: name,
        body
      });

    if (error) {
      console.error("Chat send error:", error);
      setChatError("Message could not be sent. Please try again.");
    } else {
      setChatDraft("");
    }

    setChatSending(false);
  };

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "end"
    });
  }, [chatMessages]);

  const copyRoomLink = async () => {
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true); window.setTimeout(() => setCopied(false), 1800);
  };

  const leaveRoom = async () => {
    if (supabase && myUserId) await supabase.from("room_members").delete().eq("room_id", roomId).eq("user_id", myUserId);
    if (playerRef.current?.destroy) playerRef.current.destroy();
    playerRef.current = null; playerReadyRef.current = false; setPlayerReady(false);
    setRoomReady(false);
    setRoom(null);
    setQueue([]);
    setMembers([]);
    setChatMessages([]);
    setChatDraft("");
    setChatError("");
    setMyUserId("");
    history.replaceState({}, "", "/"); setRoomId("");
  };

  const currentTitle = room?.current_video_title || "Pick a song to get the room started";
  const isPlaying = room?.playback_state === "playing";

  if (!roomReady) {
    return (
      <main className="landing">
        <div className="landing-glow" />
        <div className="brand"><span className="brand-icon"><Headphones size={22} /></span><span>TuneRoom</span><span className="version-tag">2.0</span></div>
        <section className="join-card">
          <div className="eyebrow"><Radio size={14} /> YOUR PRIVATE LISTENING ROOM</div>
          <h1>Good music.<br /><em>Better together.</em></h1>
          <p className="landing-copy">Create a room, invite your friends, and build one shared YouTube queue. Anyone can be the DJ's music scout.</p>
          <label className="field-label">YOUR NAME</label>
          <input className="text-input" value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} placeholder="What should friends call you?" maxLength={24} />
          <label className="field-label">YOUR AVATAR</label>
          <div className="avatar-picker">{AVATARS.map((avatar) => <button type="button" key={avatar} className={avatarDraft === avatar ? "avatar-choice selected" : "avatar-choice"} onClick={() => setAvatarDraft(avatar)}>{avatar}</button>)}</div>
          <label className="field-label" htmlFor="roomcode">ROOM CODE <span>Optional — leave empty to create a room</span></label>
          <input id="roomcode" className="text-input room-input" value={roomId} onChange={(e) => setRoomId(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12))} placeholder="Enter a friend's code" maxLength={12} />
          {roomError && <div className="error-box">{roomError}</div>}
          <button className="primary-btn join-btn" onClick={() => joinOrCreateRoom(false)}>Join room <span>→</span></button>
          <div className="or-line"><span>OR</span></div>
          <button className="secondary-btn" onClick={() => joinOrCreateRoom(true)}>Create a new room</button>
          <div className="landing-foot"><span><Users size={14} /> Up to your crew</span><span><Youtube size={14} /> Powered by YouTube</span></div>
        </section>
        <p className="fine-print">Guest sign-in · Shared queue · Everyone controls playback</p>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" onClick={(e) => { e.preventDefault(); leaveRoom(); }}><span className="brand-icon"><Headphones size={20} /></span><span>TuneRoom</span><span className="version-tag">2.0</span></a>
        <div className="room-pill"><span className="live-dot" /> ROOM <b>{roomId}</b></div>
        <div className="top-actions">
          <button className="share-btn" onClick={copyRoomLink}>{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? "Copied!" : "Invite friends"}</button>
          <button className="icon-btn leave-btn" title="Leave room" onClick={leaveRoom}><LogOut size={16}/></button>
        </div>
      </header>

      <div className="workspace">
        <section className="main-column">
          <div className="now-playing-head">
            <div><div className="section-kicker"><span className="live-dot" /> NOW PLAYING</div><h1>{currentTitle}</h1><p>Everyone in this room can control playback and the shared queue.</p></div>
            <div className="host-chip">{isHost ? <><Crown size={14}/> HOST</> : <><Users size={14}/> MEMBER</>}</div>
          </div>
          <div className="player-frame">
            <div id="youtube-player" />
            {!room?.current_video_id && <div className="player-empty"><div className="empty-disc"><Music2 size={30} /></div><h3>Your room is ready</h3><p>Search for a song or paste a YouTube link. The host can start the queue.</p></div>}
            {room?.current_video_id && !playerReady && <div className="player-loading"><Loader2 className="spin" size={24}/><span>Connecting to YouTube player…</span></div>}
          </div>
          <div className="player-toolbar">
            <div className="track-state"><span className={isPlaying ? "equalizer active" : "equalizer"}><i/><i/><i/><i/></span><span>{isPlaying ? "Playing for everyone" : "Paused for everyone"}</span></div>
            <div className="transport">
              <button title="Play" disabled={!room?.current_video_id} onClick={() => roomControl("play")}><Play size={17} fill="currentColor" /></button>
              <button title="Pause" disabled={!room?.current_video_id} onClick={() => roomControl("pause")}><Pause size={17} fill="currentColor" /></button>
              <button className="next-btn" title="Play next" disabled={!queue.length && !room?.current_video_id} onClick={() => playNext(room?.current_video_id)}><SkipForward size={17} fill="currentColor" /></button>
            </div>
          </div>
          <div className="timeline">
            <span>{formatTime(currentTime)}</span>
            <input aria-label="Playback position" type="range" min="0" max={Math.max(1, duration)} value={Math.min(currentTime, duration || 0)} disabled={!duration} onChange={(e) => setCurrentTime(Number(e.target.value))} onMouseUp={(e) => roomControl("seek", Number(e.currentTarget.value))} onTouchEnd={(e) => roomControl("seek", Number(e.currentTarget.value))}/>
            <span>{formatTime(duration)}</span>
          </div>

          <section className="search-section">
            <div className="section-heading">
              <div>
                <div className="section-kicker">FIND YOUR NEXT TRACK</div>
                <h2>Search YouTube</h2>
              </div>

              <div style={{
                display: "flex",
                alignItems: "center",
                gap: "12px"
              }}>
                <button
                  type="button"
                  className="link-add-toggle"
                  onClick={loadSongSuggestions}
                  disabled={loadingSuggestions || !room?.current_video_id}
                >
                  {loadingSuggestions ? (
                    <Loader2 size={16} className="spin" />
                  ) : (
                    <Sparkles size={16} />
                  )}

                  {loadingSuggestions ? "Finding..." : "Suggestions"}
                </button>

                <span className="youtube-label">
                  <Youtube size={17} /> YouTube
                </span>
              </div>
            </div>
            <form className="search-form" onSubmit={searchYouTube}>
              <Search size={19} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search songs, artists, videos..." />
              <button type="submit" disabled={searching}>{searching ? <Loader2 className="spin" size={18} /> : "Search"}</button>
            </form>
            {searchError && <p className="search-message">{searchError}</p>}
            {/* YouTube song suggestions */}
            {suggestionError && (
              <p className="search-message">
                {suggestionError}
              </p>
            )}

            {suggestions.length > 0 && (
              <div className="suggestions-section">
                <div className="section-kicker">
                  <Sparkles size={14} />
                  RECOMMENDED FOR THIS SONG
                </div>

                <div className="results-list">
                  {suggestions.map((video) => (
                    <div
                      className="video-result"
                      key={video.video_id}
                    >
                      <img
                        src={video.thumbnail}
                        alt=""
                      />

                      <div className="video-meta">
                        <b>{video.title}</b>
                        <span>{video.channel}</span>
                      </div>

                      <button
                        className="add-btn"
                        disabled={addingId === video.video_id}
                        onClick={() => addVideo(video)}
                      >
                        {addingId === video.video_id ? (
                          <Loader2 size={17} className="spin" />
                        ) : (
                          <Plus size={18} />
                        )}

                        <span>Add</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {results.length > 0 && <div className="results-list">{results.map((video) => <div className="video-result" key={video.video_id}>
              <img src={video.thumbnail} alt="" /><div className="video-meta"><b>{video.title}</b><span>{video.channel}</span></div>
              <button className="add-btn" disabled={addingId === video.video_id} onClick={() => addVideo(video)}>{addingId === video.video_id ? <Loader2 className="spin" size={17}/> : <Plus size={18}/>}<span>Add</span></button>
            </div>)}</div>}
            <button className="link-add-toggle" onClick={() => setShowAddLink(!showAddLink)}><Link2 size={15} /> Add using a YouTube link instead</button>
            {showAddLink && <form className="link-form" onSubmit={addFromLink}><input value={pasteUrl} onChange={(e) => setPasteUrl(e.target.value)} placeholder="Paste a YouTube video URL" /><button type="submit"><Plus size={16}/> Add</button></form>}
          </section>
        </section>

        <aside className="side-column">
          <section className="people-panel">
            <div className="panel-title"><div><div className="section-kicker">IN THE ROOM</div><h2><Users size={19}/> Friends <span className="count-pill">{onlineMembers.length}</span></h2></div><span className="online-label"><i/> {onlineMembers.length} online</span></div>
            <div className="people-list">
              {members.map((member) => {
                const online = Date.now() - new Date(member.last_seen_at).getTime() < 60000;
                return <div className="person-row" key={member.user_id}>
                  <div className={`person-avatar ${online ? "online" : ""}`}>{member.avatar || "🎧"}</div>
                  <div className="person-info"><b>{member.display_name}{member.user_id === myUserId ? " (you)" : ""}</b><span>{online ? "In the room" : "Away"}</span></div>
                  {room?.owner_id === member.user_id && <span className="host-mark" title="Room host"><Crown size={14}/></span>}
                  <span className={online ? "presence-dot on" : "presence-dot"}/>
                </div>;
              })}
            </div>
            <button className="invite-inline" onClick={copyRoomLink}><Plus size={15}/> Invite another friend</button>
          </section>

          <section className="chat-panel">
            <div className="chat-header">
              <div>
                <div className="section-kicker">ROOM CONVERSATION</div>
                <h2>
                  <Users size={18} />
                  Temporary chat
                </h2>
              </div>

              <span className="chat-expiry">
                <Clock3 size={13} />
                Session only
              </span>
            </div>

            <div className="chat-messages">
              {chatMessages.length === 0 ? (
                <div className="chat-empty">
                  <div className="chat-empty-icon">
                    <Radio size={22} />
                  </div>
                  <b>No messages yet</b>
                  <p>Say hello to your listening crew.</p>
                </div>
              ) : (
                chatMessages.map((message) => {
                  const mine = message.user_id === myUserId;

                  return (
                    <div
                      key={message.id}
                      className={mine ? "chat-message mine" : "chat-message"}
                    >
                      {!mine && (
                        <span className="chat-sender">
                          {message.display_name}
                        </span>
                      )}

                      <div className="chat-bubble">
                        {message.body}
                      </div>

                      <span className="chat-time">
                        {new Date(message.created_at).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit"
                        })}
                      </span>
                    </div>
                  );
                })
              )}

              <div ref={chatEndRef} />
            </div>

            {chatError && (
              <p className="chat-error">{chatError}</p>
            )}

            <form className="chat-form" onSubmit={sendChatMessage}>
              <input
                value={chatDraft}
                onChange={(event) => setChatDraft(event.target.value)}
                placeholder="Message your friends..."
                maxLength={1000}
                aria-label="Chat message"
              />

              <button
                type="submit"
                disabled={!chatDraft.trim() || chatSending}
                aria-label="Send message"
              >
                {chatSending ? (
                  <Loader2 size={17} className="spin" />
                ) : (
                  <Plus size={18} />
                )}
              </button>
            </form>

            <div className="chat-footnote">
              <Clock3 size={12} />
              Messages disappear when everyone leaves.
            </div>
          </section>

          <aside className="queue-panel">
            <div className="queue-header"><div><div className="section-kicker">THE ROOM PLAYLIST</div><h2><ListMusic size={20}/> Up next <span>{queue.length}</span></h2></div><div className="queue-note">Everyone can edit</div></div>
            <div className="current-card">
              <div className="current-thumb">{room?.current_video_id ? <img src={`https://i.ytimg.com/vi/${room.current_video_id}/mqdefault.jpg`} alt="" /> : <Music2 size={25}/>}<span className="current-tag">NOW</span></div>
              <div className="current-meta"><b>{currentTitle}</b><span>{room?.current_video_id ? (isPlaying ? "Playing in this room" : "Paused") : "Waiting for the first song"}</span></div>
            </div>
            <div className="queue-list">
              {queue.length === 0 ? <div className="queue-empty"><div className="queue-empty-icon"><Music2 size={22}/></div><b>The queue is wide open</b><p>Search YouTube and add a song. Your friends can add theirs too.</p></div> :
                queue.map((item, index) => <div className={`queue-item ${draggedId === item.id ? "dragging" : ""}`} key={item.id}
                  draggable={true} onDragStart={() => setDraggedId(item.id)} onDragOver={(e) => e.preventDefault()} onDrop={() => reorderQueue(item.id)} onDragEnd={() => setDraggedId("")}>
                  <GripVertical size={14} className="drag-handle"/>
                  <img src={item.thumbnail || `https://i.ytimg.com/vi/${item.video_id}/default.jpg`} alt="" />
                  <div className="queue-item-meta"><b>{item.title}</b><span>Added by {item.added_by || "a friend"}</span></div>
                  <button className="remove-btn" title="Remove from queue" onClick={() => removeQueueItem(item)}><X size={16}/></button>
                </div>)
              }
            </div>
            <div className="queue-footer"><ShieldCheck size={15}/><span>Everyone can add, remove, reorder, and control playback.</span></div>
          </aside>
        </aside>
      </div>
      {notice && <div className="toast">{notice}</div>}
      <footer className="app-footer"><span>TuneRoom 2.0</span><span>Listen together, from anywhere.</span><span>Video playback by YouTube</span></footer>
    </main>
  );
}
