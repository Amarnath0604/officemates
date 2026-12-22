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
  Music2, Youtube, X, Radio, Headphones, ListMusic, Loader2,
  Crown, GripVertical, ShieldCheck, Clock3, LogOut, MessageCircle, Send, ArrowRight, Tv
} from "lucide-react";
import {
  SunMoonThemeToggle,
  applyDocumentTheme,
  getInitialTheme
} from "./components/SunMoonThemeToggle";
import { LegalModal } from "./components/LegalModal";
import { AudioPlayerCard } from "./components/AudioPlayerCard";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const YOUTUBE_KEY = import.meta.env.VITE_YOUTUBE_API_KEY;
const supabase = SUPABASE_URL && SUPABASE_KEY ? createClient(SUPABASE_URL, SUPABASE_KEY) : null;
const DEFAULT_AVATAR = "🎧";
const roomCode = () => Math.random().toString(36).slice(2, 8).toUpperCase();
const videoIdFromUrl = (value) => {
  const trimmed = value.trim();
  try {
    const url = new URL(trimmed);
    if (url.hostname.includes("youtu.be")) return url.pathname.slice(1).split("/")[0];
    if (url.hostname.includes("youtube.com")) {
      if (url.pathname === "/watch") return url.searchParams.get("v");
      const parts = url.pathname.split("/");
      const marker = parts.findIndex((part) => ["embed", "shorts", "live"].includes(part));
      if (marker >= 0) return parts[marker + 1];
    }
  } catch { }
  return /^[\w-]{11}$/.test(trimmed) ? trimmed : null;
};
const detectPlaylistUrl = (value) => {
  try {
    const url = new URL(value.trim());
    const host = url.hostname.toLowerCase();
    if (host === "open.spotify.com" && /\/playlist\/[a-zA-Z0-9]+/.test(url.pathname)) return "spotify";
    if (host === "music.apple.com" && /\/playlist\//i.test(url.pathname)) return "apple_music";
    if (
      (host === "music.youtube.com" || host === "www.youtube.com" || host === "youtube.com") &&
      url.searchParams.get("list")
    ) {
      return "youtube_music";
    }
  } catch { }
  return null;
};
const playlistIdFromUrl = (value) => {
  try {
    return new URL(value.trim()).searchParams.get("list");
  } catch {
    return null;
  }
};
const MAX_PLAYLIST_IMPORT = 12;
const MAX_YT_PLAYLIST_IMPORT = 25;
const trackCacheKey = (title = "", artist = "") =>
  `${title} ${artist}`
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);

export default function App() {
  const [roomId, setRoomId] = useState(new URLSearchParams(location.search).get("room") || "");
  const [roomReady, setRoomReady] = useState(false);
  const [roomError, setRoomError] = useState("");
  const [nameDraft, setNameDraft] = useState(localStorage.getItem("tuneroom-name") || "");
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
  const [addingId, setAddingId] = useState("");
  const [importStatus, setImportStatus] = useState("");
  const [importHintSource, setImportHintSource] = useState("");
  const [notice, setNotice] = useState("");
  const searchInputRef = useRef(null);
  const [draggedId, setDraggedId] = useState("");
  const [chatMessages, setChatMessages] = useState([]);
  const [chatDraft, setChatDraft] = useState("");
  const [chatSending, setChatSending] = useState(false);
  const [chatError, setChatError] = useState("");
  const [chatOpen, setChatOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playerReady, setPlayerReady] = useState(false);
  const [ytApiReady, setYtApiReady] = useState(() => Boolean(typeof window !== "undefined" && window.YT?.Player));
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(() => {
    try {
      const saved = localStorage.getItem("tuneroom-volume");
      const parsed = saved === null ? 100 : Number(saved);
      return Number.isFinite(parsed) ? Math.min(100, Math.max(0, parsed)) : 100;
    } catch {
      return 100;
    }
  });
  const [mediaMode, setMediaMode] = useState(() => {
    try {
      return localStorage.getItem("tuneroom-media-mode") === "audio" ? "audio" : "video";
    } catch {
      return "video";
    }
  });
  const [localPaused, setLocalPaused] = useState(false);
  const [legalTab, setLegalTab] = useState("");
  const mutedRef = useRef(false);
  const volumeRef = useRef(volume);
  const localPausedRef = useRef(false);
  const playerContainerRef = useRef(null);
  const playerRef = useRef(null);
  const playerReadyRef = useRef(false);
  const channelRef = useRef(null);
  const roomRef = useRef(null);
  const isApplyingRemoteRef = useRef(false);
  const remoteActionUntilRef = useRef(0);
  const remoteTimerRef = useRef(null);
  const lastLoadedVideoRef = useRef("");
  const lastSeekAtRef = useRef(0);
  const lastPlayAttemptAtRef = useRef(0);
  const checkpointAnchorRef = useRef(null);
  const hasInitialSyncRef = useRef(false);
  const heartbeatRef = useRef(null);
  const progressRef = useRef(null);
  const syncTimerRef = useRef(null);
  const advancingRef = useRef(false);
  const endedVideoRef = useRef("");
  const roomControlRef = useRef(null);
  const playNextRef = useRef(null);
  const pauseLocallyRef = useRef(null);
  const resumeLocallyRef = useRef(null);
  const chatOpenRef = useRef(false);
  const chatWrapRef = useRef(null);
  const chatListRef = useRef(null);
  const seenMsgIdsRef = useRef(new Set());
  const chatBootstrappedRef = useRef(false);
  const isHost = Boolean(room?.owner_id && myUserId && room.owner_id === myUserId);
  const isMemberOnline = (member) => Date.now() - new Date(member.last_seen_at).getTime() < 60000;
  const onlineMembers = members.filter(isMemberOnline);
  const headerMembers = [...members].sort((a, b) => Number(isMemberOnline(b)) - Number(isMemberOnline(a)));
  const shareUrl = useMemo(() => {
    const url = new URL(location.href);
    url.searchParams.set("room", roomId);
    return url.toString();
  }, [roomId]);

  useEffect(() => {
    applyDocumentTheme(getInitialTheme(), 0);
  }, []);

  useEffect(() => { roomRef.current = room; }, [room]);
  useEffect(() => { chatOpenRef.current = chatOpen; }, [chatOpen]);
  useEffect(() => { mutedRef.current = muted; }, [muted]);
  useEffect(() => { volumeRef.current = volume; }, [volume]);
  useEffect(() => { localPausedRef.current = localPaused; }, [localPaused]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player || !playerReady) return;
    try {
      player.setVolume?.(volume);
      if (muted || volume === 0) player.mute?.();
      else player.unMute?.();
    } catch { }
  }, [muted, volume, playerReady]);

  const markRemoteAction = useCallback((ms = 1200) => {
    isApplyingRemoteRef.current = true;
    remoteActionUntilRef.current = Date.now() + ms;
    window.clearTimeout(remoteTimerRef.current);
    remoteTimerRef.current = window.setTimeout(() => {
      if (Date.now() >= remoteActionUntilRef.current - 20) {
        isApplyingRemoteRef.current = false;
      }
    }, ms);
  }, []);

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
      const avatar = DEFAULT_AVATAR;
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
        room_id: code, user_id: user.id, display_name: displayName, avatar, last_seen_at: new Date().toISOString()
      }, { onConflict: "room_id,user_id" });
      if (memberError) throw memberError;
      setName(displayName);
      setMyUserId(user.id);
      lastLoadedVideoRef.current = "";
      endedVideoRef.current = "";
      lastSeekAtRef.current = 0;
      lastPlayAttemptAtRef.current = 0;
      checkpointAnchorRef.current = null;
      hasInitialSyncRef.current = false;
      localPausedRef.current = false;
      setLocalPaused(false);
      roomRef.current = roomRow;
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
    if (roomData) { roomRef.current = roomData; setRoom(roomData); }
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

    const nextMessages = data || [];
    setChatMessages(nextMessages);
    setChatError("");

    if (!chatBootstrappedRef.current) {
      chatBootstrappedRef.current = true;
      nextMessages.forEach((msg) => seenMsgIdsRef.current.add(msg.id));
      if (chatOpenRef.current) setUnreadCount(0);
    } else {
      let newlyArrived = 0;
      for (const msg of nextMessages) {
        if (!seenMsgIdsRef.current.has(msg.id)) {
          seenMsgIdsRef.current.add(msg.id);
          if (!chatOpenRef.current && msg.user_id !== myUserId) {
            newlyArrived += 1;
          }
        }
      }
      if (newlyArrived > 0) {
        setUnreadCount((prev) => prev + newlyArrived);
      }
    }
  }, [roomId, myUserId]);

  useEffect(() => {
    if (!roomReady || !supabase) return;
    loadRoomData();
    loadChatMessages();
    const channel = supabase.channel(`room-${roomId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "rooms", filter: `id=eq.${roomId}` }, (payload) => {
        if (payload.new) { roomRef.current = payload.new; setRoom(payload.new); }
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

    if (!player || !playerReadyRef.current) return;

    if (nextRoom?.current_video_id !== lastLoadedVideoRef.current) {
      endedVideoRef.current = "";
    }

    // An empty room must stop the old YouTube video. Otherwise the iframe
    // can keep playing the last track after the database queue is exhausted.
    if (!nextRoom?.current_video_id) {
      try {
        player.stopVideo?.();
      } catch (error) {
        console.error("Could not stop the player:", error);
      }
      lastLoadedVideoRef.current = "";
      isApplyingRemoteRef.current = false;
      remoteActionUntilRef.current = 0;
      lastSeekAtRef.current = 0;
      lastPlayAttemptAtRef.current = 0;
      checkpointAnchorRef.current = null;
      setCurrentTime(0);
      setDuration(0);
      return;
    }

    try {
      const checkpointTime = Math.max(0, Number(nextRoom.current_time) || 0);
      const signature = `${nextRoom.current_video_id}|${nextRoom.playback_state}|${checkpointTime}|${nextRoom.updated_at || ""}`;

      // Anchor each new room checkpoint to local monotonic time so server/client
      // clock skew never freezes or rewinds targetTime on 1-second sync ticks.
      if (checkpointAnchorRef.current?.signature !== signature) {
        let baseTime = checkpointTime;
        if (!hasInitialSyncRef.current) {
          hasInitialSyncRef.current = true;
          const checkpointTimestamp = Date.parse(nextRoom.updated_at || "");
          const rawAge = Number.isFinite(checkpointTimestamp)
            ? (Date.now() - checkpointTimestamp) / 1000
            : 0;
          const initialAge = rawAge > 0 && rawAge < 3600 ? rawAge : 0;
          baseTime = checkpointTime + (nextRoom.playback_state === "playing" ? initialAge : 0);
        }
        checkpointAnchorRef.current = {
          signature,
          baseTime,
          anchoredAt: Date.now()
        };
      }

      const anchor = checkpointAnchorRef.current;
      let targetTime = anchor.baseTime + (
        nextRoom.playback_state === "playing"
          ? Math.max(0, (Date.now() - anchor.anchoredAt) / 1000)
          : 0
      );

      const knownDuration = player.getDuration?.() || 0;
      if (knownDuration > 0) {
        targetTime = Math.min(targetTime, Math.max(0, knownDuration - 0.5));
      }

      if (nextRoom.playback_state !== "playing" && localPausedRef.current) {
        localPausedRef.current = false;
        setLocalPaused(false);
      }

      const currentVideo = player.getVideoData?.()?.video_id || "";

      if (currentVideo !== nextRoom.current_video_id) {
        if (lastLoadedVideoRef.current !== nextRoom.current_video_id) {
          lastLoadedVideoRef.current = nextRoom.current_video_id;
          lastSeekAtRef.current = Date.now();
          lastPlayAttemptAtRef.current = Date.now();
          markRemoteAction(2500);

          // loadVideoById starts playback; cueVideoById keeps a paused room (or locally paused user) paused.
          if (nextRoom.playback_state === "playing" && !localPausedRef.current) {
            player.loadVideoById(nextRoom.current_video_id, targetTime);
          } else {
            player.cueVideoById(nextRoom.current_video_id, targetTime);
          }
          if (mutedRef.current || volumeRef.current === 0) player.mute?.();
          else player.unMute?.();
          player.setVolume?.(volumeRef.current);
        }
        return;
      }

      lastLoadedVideoRef.current = nextRoom.current_video_id;

      const state = nextRoom.playback_state;
      const playerState = player.getPlayerState?.();
      const isPlayingState = playerState === window.YT.PlayerState.PLAYING;
      const isBufferingState = playerState === window.YT.PlayerState.BUFFERING;

      if (localPausedRef.current) {
        if (isPlayingState || isBufferingState) {
          markRemoteAction(1500);
          player.pauseVideo();
        }
        return;
      }

      const seekCooldown = Date.now() - lastSeekAtRef.current < 3500;
      const playAttemptCooldown = Date.now() - lastPlayAttemptAtRef.current < 3500;
      const actualTime = player.getCurrentTime?.() || 0;
      const drift = Math.abs(actualTime - targetTime);

      if (state === "playing" && !isPlayingState && !isBufferingState) {
        if (force || !playAttemptCooldown) {
          if (!seekCooldown && targetTime > 1.5 && drift > 1.5) {
            lastSeekAtRef.current = Date.now();
            player.seekTo(targetTime, true);
          }
          lastPlayAttemptAtRef.current = Date.now();
          markRemoteAction(2500);
          player.playVideo();
        }
        return;
      }

      if (state !== "playing" && (isPlayingState || isBufferingState)) {
        markRemoteAction(1500);
        player.pauseVideo();
        return;
      }

      // Only correct drift while actually playing (or when paused/forced),
      // and never re-seek within the cooldown window while YouTube is buffering.
      if (
        !seekCooldown &&
        !isBufferingState &&
        ((force && drift > 1.5) ||
          (state !== "playing" && drift > 1.5) ||
          (isPlayingState && drift > 3.5))
      ) {
        markRemoteAction(2000);
        lastSeekAtRef.current = Date.now();
        player.seekTo(targetTime, true);
      }
    } catch (error) {
      console.error("Playback synchronization error:", error);
    }
  }, [markRemoteAction]);

  useEffect(() => {
    if (room && playerReady) syncPlayerToRoom(room, true);
  }, [room?.current_video_id, room?.playback_state, playerReady, syncPlayerToRoom]);

  useEffect(() => {
    if (room && playerReady) syncPlayerToRoom(room, false);
  }, [room?.current_time, room?.updated_at, playerReady, syncPlayerToRoom]);

  const createPlayer = useCallback(() => {
    const container = playerContainerRef.current;
    const initialVideoId = roomRef.current?.current_video_id;
    if (!container || !initialVideoId || !window.YT?.Player || playerRef.current) return;

    container.innerHTML = "";
    const mountNode = document.createElement("div");
    container.appendChild(mountNode);

    playerRef.current = new window.YT.Player(mountNode, {
      width: "100%",
      height: "100%",
      videoId: initialVideoId,
      playerVars: {
        autoplay: 0,
        controls: 1,
        fs: 1,
        rel: 0,
        modestbranding: 1,
        playsinline: 1,
        disablekb: 0,
        origin: window.location.origin
      },
      events: {
        onReady: (event) => {
          playerReadyRef.current = true;
          try {
            event.target.setVolume?.(volumeRef.current);
            if (mutedRef.current || volumeRef.current === 0) event.target.mute?.();
            else event.target.unMute?.();
          } catch { }
          setPlayerReady(true);
        },
        onError: () => {
          playerReadyRef.current = true;
          setPlayerReady(true);
          flash("This YouTube video cannot be embedded. Try another track or skip next.");
        },
        onStateChange: (event) => {
          const currentRoom = roomRef.current;
          if (!currentRoom) return;

          if (event.data === window.YT.PlayerState.PLAYING) {
            setDuration(event.target.getDuration?.() || 0);
            try {
              if (mutedRef.current && !event.target.isMuted?.()) event.target.mute?.();
            } catch { }
          }

          if (event.data === window.YT.PlayerState.ENDED) {
            const endedId = event.target.getVideoData?.()?.video_id || "";
            const sharedId = currentRoom.current_video_id;

            // Ignore a late ENDED event from the previous video after a remote
            // Next action, but advance once when the currently shared track ends.
            if (sharedId && endedId === sharedId && endedVideoRef.current !== sharedId) {
              endedVideoRef.current = sharedId;
              playNextRef.current?.(sharedId);
            }
            return;
          }

          // Hardware/earphone pause (e.g. removing earphones) only pauses this user locally
          // so everyone else in the room continues listening uninterrupted.
          if (
            !isApplyingRemoteRef.current &&
            Date.now() >= remoteActionUntilRef.current &&
            Date.now() - lastSeekAtRef.current > 2500 &&
            currentRoom.current_video_id
          ) {
            const activeId = event.target.getVideoData?.()?.video_id || "";
            if (activeId && activeId !== currentRoom.current_video_id) return;

            const cur = event.target.getCurrentTime?.() || 0;
            const dur = event.target.getDuration?.() || 0;

            if (
              event.data === window.YT.PlayerState.PAUSED &&
              currentRoom.playback_state === "playing" &&
              !(dur > 0 && cur >= dur - 1.2)
            ) {
              pauseLocallyRef.current?.();
            } else if (event.data === window.YT.PlayerState.PLAYING) {
              if (localPausedRef.current) {
                resumeLocallyRef.current?.();
              } else if (currentRoom.playback_state !== "playing") {
                roomControlRef.current?.("play", cur);
              }
            }
          }
        }
      }
    });
  }, []);

  useEffect(() => {
    if (!roomReady) return;
    if (window.YT?.Player) {
      setYtApiReady(true);
      return;
    }
    if (!document.querySelector('script[data-youtube-iframe]')) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.dataset.youtubeIframe = "true";
      document.head.appendChild(script);
    }
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      setYtApiReady(true);
    };
    if (typeof window.YT?.ready === "function") {
      window.YT.ready(() => setYtApiReady(true));
    }
    return () => {
      window.onYouTubeIframeAPIReady = previous || null;
    };
  }, [roomReady]);

  useEffect(() => {
    if (!roomReady || !ytApiReady || !room?.current_video_id) return;
    createPlayer();
  }, [roomReady, ytApiReady, room?.current_video_id, createPlayer]);

  useEffect(() => {
    return () => {
      if (playerRef.current?.destroy) playerRef.current.destroy();
      playerRef.current = null;
      playerReadyRef.current = false;
      setPlayerReady(false);
      if (playerContainerRef.current) playerContainerRef.current.innerHTML = "";
    };
  }, [roomReady]);

  // Host periodically publishes a playback checkpoint; guests correct drift against it.
  useEffect(() => {
    if (!roomReady || !isHost) return;
    syncTimerRef.current = window.setInterval(async () => {
      const player = playerRef.current;
      if (!player || !playerReadyRef.current || !roomRef.current?.current_video_id) return;
      const state = player.getPlayerState?.();
      if (state !== window.YT.PlayerState.PLAYING) return;
      if (Date.now() - lastSeekAtRef.current < 2000) return;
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
      const cur = player.getCurrentTime?.() || 0;
      const dur = player.getDuration?.() || 0;
      setCurrentTime(cur);
      setDuration(dur);
      if (roomRef.current) syncPlayerToRoom(roomRef.current);
      if (
        "mediaSession" in navigator &&
        typeof navigator.mediaSession.setPositionState === "function" &&
        roomRef.current?.current_video_id &&
        dur > 0
      ) {
        try {
          navigator.mediaSession.setPositionState({
            duration: dur,
            playbackRate: 1,
            position: Math.min(Math.max(0, cur), dur)
          });
        } catch { }
      }
    }, 1000);
    return () => window.clearInterval(progressRef.current);
  }, [roomReady, syncPlayerToRoom]);

  const importYouTubePlaylist = async (playlistUrl) => {
    if (!YOUTUBE_KEY) {
      setSearchError("Importing a YouTube Music playlist needs a YouTube Data API key.");
      return;
    }
    const listId = playlistIdFromUrl(playlistUrl);
    if (!listId) {
      setSearchError("Please paste a valid YouTube Music or YouTube playlist link.");
      return;
    }

    setSearching(true);
    setSearchError("");
    setImportStatus("Reading YouTube Music playlist…");

    try {
      const params = new URLSearchParams({
        part: "snippet",
        maxResults: String(MAX_YT_PLAYLIST_IMPORT),
        playlistId: listId,
        key: YOUTUBE_KEY
      });
      const response = await fetch(`https://www.googleapis.com/youtube/v3/playlistItems?${params}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error?.message || "Could not load this YouTube Music playlist.");

      const items = (data.items || []).filter((item) => {
        const title = item?.snippet?.title || "";
        const videoId = item?.snippet?.resourceId?.videoId;
        return videoId && title !== "Deleted video" && title !== "Private video";
      });

      if (!items.length) {
        setSearchError("No playable videos found in this playlist. Make sure it is public or unlisted.");
        return;
      }

      const existingIds = new Set([
        ...queue.map((item) => item.video_id),
        roomRef.current?.current_video_id
      ].filter(Boolean));
      let nextPosition = queue.length ? Math.max(...queue.map((item) => Number(item.position) || 0)) + 1 : 1;
      let addedCount = 0;

      for (const item of items) {
        const videoId = item.snippet.resourceId.videoId;
        if (existingIds.has(videoId)) continue;

        const { error: insertError } = await supabase.from("queue_items").insert({
          room_id: roomId,
          video_id: videoId,
          title: item.snippet.title || `YouTube video (${videoId})`,
          thumbnail:
            item.snippet.thumbnails?.medium?.url ||
            item.snippet.thumbnails?.default?.url ||
            `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
          added_by: name || "YouTube Music",
          added_by_user_id: myUserId,
          position: nextPosition
        });

        if (!insertError) {
          existingIds.add(videoId);
          nextPosition += 1;
          addedCount += 1;
          if (!roomRef.current?.current_video_id) {
            await playNext(null);
          }
        }
      }

      setQuery("");
      setImportHintSource("");
      if (addedCount > 0) {
        flash(`Imported ${addedCount} songs from YouTube Music`);
      } else {
        setSearchError("All songs from this playlist are already in the room.");
      }
    } catch (error) {
      setSearchError(error?.message || "Could not import YouTube Music playlist.");
    } finally {
      setImportStatus("");
      setSearching(false);
    }
  };

  const importExternalPlaylist = async (playlistUrl, source) => {
    if (source === "youtube_music") {
      await importYouTubePlaylist(playlistUrl);
      return;
    }
    const label = source === "spotify" ? "Spotify" : "Apple Music";
    if (!YOUTUBE_KEY) {
      setSearchError(`Importing from ${label} needs a YouTube Data API key to match songs on YouTube.`);
      return;
    }

    setSearching(true);
    setSearchError("");
    setImportStatus(`Reading ${label} playlist…`);

    try {
      const response = await fetch(`/.netlify/functions/import-playlist?url=${encodeURIComponent(playlistUrl)}`);
      const contentType = response.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        throw new Error(
          "Playlist import needs the Netlify Function endpoint (/.netlify/functions/import-playlist). Deploy to Netlify or run with 'netlify dev'."
        );
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error || `Could not import ${label} playlist.`);

      const tracks = (data.tracks || []).slice(0, MAX_PLAYLIST_IMPORT);
      if (!tracks.length) {
        setSearchError(`No tracks found in this ${label} playlist.`);
        return;
      }

      const existingIds = new Set([
        ...queue.map((item) => item.video_id),
        roomRef.current?.current_video_id
      ].filter(Boolean));
      let nextPosition = queue.length ? Math.max(...queue.map((item) => Number(item.position) || 0)) + 1 : 1;
      let addedCount = 0;
      let cachedHits = 0;

      // Batch-read previously matched songs from Supabase track_cache (0 YouTube quota).
      const keys = tracks.map((t) => trackCacheKey(t.title, t.artist)).filter(Boolean);
      const cacheMap = new Map();
      let cacheAvailable = false;
      if (supabase && keys.length > 0) {
        const { data: cachedRows, error: cacheError } = await supabase
          .from("track_cache")
          .select("cache_key, video_id, title, thumbnail")
          .in("cache_key", keys);
        if (!cacheError && Array.isArray(cachedRows)) {
          cacheAvailable = true;
          for (const row of cachedRows) {
            cacheMap.set(row.cache_key, row);
          }
        }
      }

      for (let i = 0; i < tracks.length; i += 1) {
        const track = tracks[i];
        const cacheKey = trackCacheKey(track.title, track.artist);
        const cached = cacheKey ? cacheMap.get(cacheKey) : null;

        setImportStatus(
          cached
            ? `Loading cached ${i + 1}/${tracks.length}: ${track.title}`
            : `Matching ${i + 1}/${tracks.length}: ${track.title}`
        );

        try {
          let videoId = cached?.video_id || "";
          let videoTitle = cached?.title || "";
          let videoThumb = cached?.thumbnail || "";

          if (cached) {
            cachedHits += 1;
          } else {
            const params = new URLSearchParams({
              part: "snippet",
              type: "video",
              videoCategoryId: "10",
              videoEmbeddable: "true",
              maxResults: "1",
              q: `${track.title} ${track.artist}`.trim(),
              key: YOUTUBE_KEY
            });
            const ytRes = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`);
            const ytData = await ytRes.json();
            if (!ytRes.ok) {
              if (ytRes.status === 403) {
                throw new Error(ytData?.error?.message || "YouTube API quota exceeded.");
              }
              continue;
            }

            const item = ytData.items?.[0];
            videoId = item?.id?.videoId || "";
            if (!videoId) continue;

            videoTitle = item.snippet.title || `${track.title} - ${track.artist}`;
            videoThumb =
              item.snippet.thumbnails?.medium?.url ||
              item.snippet.thumbnails?.default?.url ||
              `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;

            // Persist resolved match in Supabase so future imports use 0 YouTube quota.
            if (cacheAvailable && cacheKey) {
              supabase
                .from("track_cache")
                .upsert(
                  {
                    cache_key: cacheKey,
                    video_id: videoId,
                    title: videoTitle,
                    thumbnail: videoThumb,
                    updated_at: new Date().toISOString()
                  },
                  { onConflict: "cache_key" }
                )
                .then(({ error: upsertError }) => {
                  if (upsertError) console.error("track_cache upsert error:", upsertError);
                });
            }
          }

          if (!videoId || existingIds.has(videoId)) continue;

          const { error: insertError } = await supabase.from("queue_items").insert({
            room_id: roomId,
            video_id: videoId,
            title: videoTitle || `${track.title} - ${track.artist}`,
            thumbnail: videoThumb || `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
            added_by: name || label,
            added_by_user_id: myUserId,
            position: nextPosition
          });

          if (!insertError) {
            existingIds.add(videoId);
            nextPosition += 1;
            addedCount += 1;

            // Start playback immediately after the first track is queued.
            if (!roomRef.current?.current_video_id) {
              await playNext(null);
            }
          }
        } catch (err) {
          if (/quota/i.test(err?.message || "")) throw err;
        }
      }

      setQuery("");
      setImportHintSource("");
      if (addedCount > 0) {
        const cacheNote = cachedHits > 0 ? ` · ${cachedHits} cached` : "";
        const extraNote = data.totalFound > MAX_PLAYLIST_IMPORT
          ? ` (first ${MAX_PLAYLIST_IMPORT} of ${data.totalFound})`
          : "";
        flash(`Imported ${addedCount} songs from ${data.playlistName || label}${cacheNote}${extraNote}`);
      } else {
        setSearchError(`Could not match any new songs from this ${label} playlist.`);
      }
    } catch (error) {
      setSearchError(error?.message || `Could not import ${label} playlist.`);
    } finally {
      setImportStatus("");
      setSearching(false);
    }
  };

  const searchYouTube = async (event) => {
    event?.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;

    const playlistSource = detectPlaylistUrl(trimmed);
    if (playlistSource) {
      await importExternalPlaylist(trimmed, playlistSource);
      return;
    }

    const directId = videoIdFromUrl(trimmed);
    if (directId) {
      setSearching(true);
      setSearchError("");
      try {
        let title = `YouTube video (${directId})`;
        let thumbnail = `https://i.ytimg.com/vi/${directId}/mqdefault.jpg`;
        if (YOUTUBE_KEY) {
          try {
            const response = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${directId}&key=${YOUTUBE_KEY}`);
            const data = await response.json();
            if (data.items?.[0]) {
              title = data.items[0].snippet.title;
              thumbnail = data.items[0].snippet.thumbnails?.medium?.url || thumbnail;
            }
          } catch { }
        }
        await addVideo({ video_id: directId, title, thumbnail });
        setQuery("");
      } finally {
        setSearching(false);
      }
      return;
    }

    if (!YOUTUBE_KEY) { setSearchError("YouTube search needs a YouTube Data API key. You can still paste a YouTube URL here to add it directly."); return; }
    setSearching(true); setSearchError("");
    try {
      const params = new URLSearchParams({ part: "snippet", type: "video", maxResults: "12", q: trimmed, key: YOUTUBE_KEY, videoEmbeddable: "true" });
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

  const playNext = async (expectedVideoId = roomRef.current?.current_video_id) => {
    if (!supabase || !roomId || advancingRef.current) return;

    advancingRef.current = true;
    try {
      // The RPC must lock the room row and compare expected_video so that
      // simultaneous ENDED events from different members advance only once.
      const { data, error } = await supabase.rpc("advance_room_queue", {
        target_room: roomId,
        expected_video: expectedVideoId ?? null
      });

      if (error) {
        flash(`Could not play the next song: ${error.message}`);
      } else {
        if (data?.advanced && !data?.video_id) flash("Queue finished");
        // Re-read after the RPC so this device updates even if its Realtime
        // event arrives late. Other members receive the same rooms row change.
        await loadRoomData();
      }
    } finally {
      advancingRef.current = false;
    }
  };

  const roomControl = useCallback(async (action, time) => {
    if (!supabase || !roomId || !roomRef.current?.current_video_id) return;

    const prevRoom = roomRef.current;
    const player = playerRef.current;
    const currentPosition = Number.isFinite(time)
      ? Math.max(0, time)
      : (player?.getCurrentTime?.() || Number(prevRoom.current_time) || 0);

    const update = action === "play"
      ? { playback_state: "playing", current_time: currentPosition, updated_at: new Date().toISOString() }
      : action === "pause"
        ? { playback_state: "paused", current_time: currentPosition, updated_at: new Date().toISOString() }
        : action === "seek"
          ? { current_time: currentPosition, updated_at: new Date().toISOString() }
          : null;

    if (!update) return;

    // Apply locally immediately so earphone/hardware controls and UI stay snappy
    // and the 1s sync loop never fights an in-flight Supabase update.
    if (action === "play" || action === "pause") {
      localPausedRef.current = false;
      setLocalPaused(false);
    }
    if (player && playerReadyRef.current) {
      markRemoteAction(1500);
      if (action === "seek") lastSeekAtRef.current = Date.now();
      if (action === "play") lastPlayAttemptAtRef.current = Date.now();
      try {
        if (action === "play") player.playVideo?.();
        else if (action === "pause") player.pauseVideo?.();
        else if (action === "seek") player.seekTo?.(currentPosition, true);
      } catch { }
    }

    const nextRoom = { ...prevRoom, ...update };
    checkpointAnchorRef.current = {
      signature: `${nextRoom.current_video_id}|${nextRoom.playback_state}|${Math.max(0, Number(nextRoom.current_time) || 0)}|${nextRoom.updated_at || ""}`,
      baseTime: currentPosition,
      anchoredAt: Date.now()
    };
    hasInitialSyncRef.current = true;
    roomRef.current = nextRoom;
    setRoom(nextRoom);

    // Every member writes the same shared room row. The room's Realtime event
    // drives playback on every participant.
    const { error } = await supabase
      .from("rooms")
      .update(update)
      .eq("id", roomId);

    if (error) {
      roomRef.current = prevRoom;
      setRoom(prevRoom);
      flash(`Playback update failed: ${error.message}`);
    }
  }, [roomId, markRemoteAction]);

  const pauseLocally = useCallback(() => {
    if (!roomRef.current?.current_video_id || roomRef.current.playback_state !== "playing") return;
    if (localPausedRef.current) return;
    localPausedRef.current = true;
    setLocalPaused(true);
    const player = playerRef.current;
    if (player && playerReadyRef.current) {
      markRemoteAction(1500);
      try {
        player.pauseVideo?.();
      } catch { }
    }
    flash("Paused for you — room keeps playing");
  }, [markRemoteAction]);

  const resumeLocally = useCallback(() => {
    if (!roomRef.current?.current_video_id) return;
    if (roomRef.current.playback_state !== "playing") {
      localPausedRef.current = false;
      setLocalPaused(false);
      roomControlRef.current?.("play");
      return;
    }
    localPausedRef.current = false;
    setLocalPaused(false);
    syncPlayerToRoom(roomRef.current, true);
    flash("Synced back to the room");
  }, [syncPlayerToRoom]);

  roomControlRef.current = roomControl;
  playNextRef.current = playNext;
  pauseLocallyRef.current = pauseLocally;
  resumeLocallyRef.current = resumeLocally;

  const removeQueueItem = async (item) => {
    setQueue((prev) => prev.filter((queued) => queued.id !== item.id));
    const { error } = await supabase.from("queue_items").delete().eq("id", item.id);
    if (error) {
      flash(error.message);
      await loadRoomData();
    }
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

  const copyRoomLink = async () => {
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true); window.setTimeout(() => setCopied(false), 1800);
  };

  const toggleMute = () => {
    const nextMuted = !(mutedRef.current || volumeRef.current === 0);
    mutedRef.current = nextMuted;
    setMuted(nextMuted);

    let nextVolume = volumeRef.current;
    if (!nextMuted && nextVolume === 0) {
      nextVolume = 70;
      volumeRef.current = nextVolume;
      setVolume(nextVolume);
      try { localStorage.setItem("tuneroom-volume", String(nextVolume)); } catch { }
    }

    const player = playerRef.current;
    if (player && playerReadyRef.current) {
      try {
        player.setVolume?.(nextVolume);
        if (nextMuted) player.mute?.();
        else player.unMute?.();
      } catch { }
    }
    flash(nextMuted ? "Muted for you — room keeps playing" : "Audio unmuted");
  };

  const handleVolumeChange = (nextValue) => {
    const clamped = Math.min(100, Math.max(0, Math.round(Number(nextValue) || 0)));
    volumeRef.current = clamped;
    setVolume(clamped);
    const shouldMute = clamped === 0;
    mutedRef.current = shouldMute;
    setMuted(shouldMute);
    try { localStorage.setItem("tuneroom-volume", String(clamped)); } catch { }
    const player = playerRef.current;
    if (player && playerReadyRef.current) {
      try {
        player.setVolume?.(clamped);
        if (shouldMute) player.mute?.();
        else player.unMute?.();
      } catch { }
    }
  };

  const changeMediaMode = (nextMode) => {
    setMediaMode(nextMode);
    try { localStorage.setItem("tuneroom-media-mode", nextMode); } catch { }
    flash(nextMode === "audio" ? "Switched to lightweight Audio mode" : "Switched to Video mode");
  };

  const leaveRoom = async () => {
    if (supabase && myUserId) await supabase.from("room_members").delete().eq("room_id", roomId).eq("user_id", myUserId);
    window.clearTimeout(remoteTimerRef.current);
    isApplyingRemoteRef.current = false;
    remoteActionUntilRef.current = 0;
    lastLoadedVideoRef.current = "";
    endedVideoRef.current = "";
    lastSeekAtRef.current = 0;
    lastPlayAttemptAtRef.current = 0;
    checkpointAnchorRef.current = null;
    hasInitialSyncRef.current = false;
    if (playerRef.current?.destroy) playerRef.current.destroy();
    playerRef.current = null; playerReadyRef.current = false; setPlayerReady(false);
    setRoomReady(false);
    setRoom(null);
    setQueue([]);
    setMembers([]);
    setChatMessages([]);
    setChatDraft("");
    setChatError("");
    setChatOpen(false);
    setUnreadCount(0);
    setMuted(false);
    mutedRef.current = false;
    setLocalPaused(false);
    localPausedRef.current = false;
    seenMsgIdsRef.current.clear();
    chatBootstrappedRef.current = false;
    setMyUserId("");
    history.replaceState({}, "", "/"); setRoomId("");
  };

  const currentTitle = room?.current_video_title || "Pick a song to get the room started";
  const isPlaying = room?.playback_state === "playing";

  useEffect(() => {
    if (!chatOpen) return;
    setUnreadCount(0);
    chatMessages.forEach((msg) => seenMsgIdsRef.current.add(msg.id));
    if (chatListRef.current) {
      chatListRef.current.scrollTop = chatListRef.current.scrollHeight;
    }
  }, [chatOpen, chatMessages]);

  useEffect(() => {
    if (!chatOpen) return;
    const onPointerDown = (event) => {
      if (chatWrapRef.current && !chatWrapRef.current.contains(event.target)) {
        setChatOpen(false);
      }
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") setChatOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [chatOpen]);

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;

    const mediaSession = navigator.mediaSession;
    if (typeof window.MediaMetadata === "function" && room?.current_video_id) {
      mediaSession.metadata = new window.MediaMetadata({
        title: currentTitle,
        artist: "TuneRoom",
        album: `Room ${roomId}`,
        artwork: [
          {
            src: `https://i.ytimg.com/vi/${room.current_video_id}/hqdefault.jpg`,
            sizes: "480x360",
            type: "image/jpeg"
          }
        ]
      });
    } else {
      mediaSession.metadata = null;
    }

    const effectivePlaying = isPlaying && !localPaused;
    mediaSession.playbackState = room?.current_video_id
      ? (effectivePlaying ? "playing" : "paused")
      : "none";

    const handlers = {
      play: () => {
        if (localPausedRef.current || roomRef.current?.playback_state === "playing") {
          resumeLocallyRef.current?.();
        } else {
          roomControlRef.current?.("play");
        }
      },
      pause: () => {
        if (roomRef.current?.playback_state === "playing") {
          pauseLocallyRef.current?.();
        } else {
          roomControlRef.current?.("pause");
        }
      },
      stop: () => {
        if (roomRef.current?.playback_state === "playing") {
          pauseLocallyRef.current?.();
        } else {
          roomControlRef.current?.("pause");
        }
      },
      nexttrack: () => playNextRef.current?.(roomRef.current?.current_video_id),
      seekto: (event) => {
        if (Number.isFinite(event.seekTime)) roomControlRef.current?.("seek", event.seekTime);
      }
    };

    for (const [action, handler] of Object.entries(handlers)) {
      try {
        mediaSession.setActionHandler(action, handler);
      } catch {
        // Some browsers implement Media Session without supporting every action.
      }
    }

    return () => {
      for (const action of Object.keys(handlers)) {
        try {
          mediaSession.setActionHandler(action, null);
        } catch { }
      }
    };
  }, [roomId, room?.current_video_id, currentTitle, isPlaying, localPaused]);

  if (!roomReady) {
    return (
      <main className="landing">
        <div className="landing-glow" />
        <div className="brand"><span className="brand-icon"><Headphones size={22} /></span><span>TuneRoom</span></div>
        <section className="join-card">
          <div className="eyebrow"><Radio size={14} /> YOUR PRIVATE LISTENING ROOM</div>
          <h1>Good music.<br /><em>Better together.</em></h1>
          <p className="landing-copy">Create a room, invite your friends, and build one shared YouTube queue. Anyone can be the DJ's music scout.</p>
          <form onSubmit={(e) => { e.preventDefault(); joinOrCreateRoom(false); }}>
            <label className="field-label" htmlFor="displayname">YOUR NAME</label>
            <input id="displayname" className="text-input" autoComplete="nickname" value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} placeholder="What should friends call you?" maxLength={24} />
            <label className="field-label" htmlFor="roomcode">ROOM CODE <span>Optional — leave empty to create a room</span></label>
            <input id="roomcode" className="text-input room-input" autoComplete="off" value={roomId} onChange={(e) => setRoomId(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12))} placeholder="Enter a friend's code" maxLength={12} />
            {roomError && <div className="error-box" role="alert">{roomError}</div>}
            <div className="landing-actions">
              <button type="submit" className="primary-btn join-btn">
                <span>Join room</span>
                <ArrowRight size={16} />
              </button>
              <button type="button" className="secondary-btn" onClick={() => joinOrCreateRoom(true)}>Create room</button>
            </div>
            <p className="form-consent">
              By joining, you agree to our{" "}
              <button type="button" className="text-link-btn" onClick={() => setLegalTab("terms")}>Terms</button>
              {" & "}
              <button type="button" className="text-link-btn" onClick={() => setLegalTab("privacy")}>Privacy &amp; Cookie Policy</button>.
            </p>
          </form>
        </section>
        <p className="fine-print">
          Guest sign-in · Shared queue · Best-effort sync ·{" "}
          <span>
            Developed by{" "}
            <a className="creator-link" href="https://amarr.netlify.app" target="_blank" rel="noopener noreferrer">Amar</a>
          </span>
        </p>
        <LegalModal tab={legalTab} onTabChange={setLegalTab} onClose={() => setLegalTab("")} />
      </main>
    );
  }

  const isDirectLink = Boolean(videoIdFromUrl(query));
  const playlistSource = detectPlaylistUrl(query);
  const activeSource = playlistSource || importHintSource;
  const searchPlaceholder =
    activeSource === "spotify"
      ? "Paste a public Spotify playlist link…"
      : activeSource === "apple_music"
        ? "Paste a public Apple Music playlist link…"
        : activeSource === "youtube_music"
          ? "Paste a YouTube Music playlist link…"
          : "Search songs or paste a playlist link…";

  const selectImportSource = (source) => {
    setSearchError("");
    setImportHintSource((prev) => (prev === source ? "" : source));
    window.setTimeout(() => searchInputRef.current?.focus(), 0);
  };

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" onClick={(e) => { e.preventDefault(); leaveRoom(); }}><span className="brand-icon"><Headphones size={20} /></span><span>TuneRoom</span></a>
        <div className="room-pill"><span className="live-dot" /> ROOM <b>{roomId}</b></div>
        <div className="top-actions">
          <div className="header-friends" aria-label={`${members.length} friends in this room, ${onlineMembers.length} online`}>
            <div className="avatar-stack">
              {headerMembers.slice(0, 5).map((member) => {
                const online = isMemberOnline(member);
                return (
                  <span
                    key={member.user_id}
                    className={`header-avatar ${online ? "online" : "away"}`}
                    title={`${member.display_name}${member.user_id === myUserId ? " (you)" : ""} · ${online ? "Online" : "Away"}`}
                  >
                    {member.avatar || "🎧"}
                    <i className="avatar-presence" />
                  </span>
                );
              })}
              {headerMembers.length > 5 && (
                <span className="avatar-overflow" title={`${headerMembers.length - 5} more friends`}>
                  +{headerMembers.length - 5}
                </span>
              )}
            </div>
            <span className="header-friends-count">{onlineMembers.length} online</span>
          </div>
          <button type="button" className="share-btn" aria-label={copied ? "Room invite link copied" : "Copy room invite link"} onClick={copyRoomLink}>
            {copied ? <Check size={16} /> : <Copy size={16} />}
            <span className="share-label">{copied ? "Copied!" : "Invite friends"}</span>
          </button>
          <div className="chat-trigger-wrap" ref={chatWrapRef}>
            <button
              type="button"
              className={`icon-btn chat-trigger-btn ${chatOpen ? "active" : ""}`}
              title="Room conversation"
              aria-label="Room conversation"
              aria-expanded={chatOpen}
              onClick={() => setChatOpen((prev) => !prev)}
            >
              <MessageCircle size={16} />
              {unreadCount > 0 && (
                <span className="chat-badge" aria-label={`${unreadCount} unread messages`}>
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </button>

            {chatOpen && (
              <section className="chat-popup" role="dialog" aria-label="Room conversation">
                <div className="chat-header">
                  <div>
                    <div className="section-kicker">ROOM CONVERSATION</div>
                    <h2>
                      <Users size={16} />
                      Temporary chat
                    </h2>
                  </div>

                  <div className="chat-header-right">
                    <span className="chat-expiry">
                      <Clock3 size={12} />
                      Session only
                    </span>
                    <button
                      type="button"
                      className="chat-close-btn"
                      aria-label="Close chat"
                      onClick={() => setChatOpen(false)}
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>

                <div className="chat-messages" ref={chatListRef}>
                  {chatMessages.length === 0 ? (
                    <div className="chat-empty">
                      <div className="chat-empty-icon">
                        <Radio size={20} />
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
                      <Loader2 size={16} className="spin" />
                    ) : (
                      <Send size={15} />
                    )}
                  </button>
                </form>

                <div className="chat-footnote">
                  <Clock3 size={11} />
                  Messages disappear when everyone leaves.
                </div>
              </section>
            )}
          </div>
          <SunMoonThemeToggle size={36} duration={1740} />
          <button type="button" className="icon-btn leave-btn" title="Leave room" aria-label="Leave room" onClick={leaveRoom}><LogOut size={16} /></button>
        </div>
      </header>

      <div className="workspace">
        <section className="main-column">
          <div className={mediaMode === "audio" ? "now-playing-head audio-mode" : "now-playing-head"}>
            <div className="now-playing-top">
              <div className="section-kicker"><span className="live-dot" /> NOW PLAYING</div>
              <div className="now-playing-meta">
                <div className="mode-switch" role="group" aria-label="Player display mode">
                  <button
                    type="button"
                    className={mediaMode === "video" ? "active" : ""}
                    aria-pressed={mediaMode === "video"}
                    onClick={() => changeMediaMode("video")}
                  >
                    <Tv size={13} />
                    <span>Video</span>
                  </button>
                  <button
                    type="button"
                    className={mediaMode === "audio" ? "active" : ""}
                    aria-pressed={mediaMode === "audio"}
                    onClick={() => changeMediaMode("audio")}
                  >
                    <Headphones size={13} />
                    <span>Audio</span>
                  </button>
                </div>
                <div className="host-chip">{isHost ? <><Crown size={14} /> HOST</> : <><Users size={14} /> MEMBER</>}</div>
              </div>
            </div>
            {mediaMode === "video" && (
              <div className="now-playing-title-block">
                <h1>{currentTitle}</h1>
                <p>Everyone in this room can control playback and the shared queue.</p>
              </div>
            )}
          </div>

          <div className={mediaMode === "audio" ? "player-frame audio-hidden" : "player-frame"}>
            <div ref={playerContainerRef} className="yt-player-slot" />
            {!room?.current_video_id && <div className="player-empty"><div className="empty-disc"><Music2 size={30} /></div><h3>Your room is ready</h3><p>Search for a song or paste a YouTube link. Anyone in the room can start the queue.</p></div>}
            {room?.current_video_id && !playerReady && <div className="player-loading"><Loader2 className="spin" size={24} /><span>Connecting to YouTube player…</span></div>}
          </div>

          {mediaMode === "audio" ? (
            <AudioPlayerCard
              videoId={room?.current_video_id || ""}
              title={currentTitle}
              isPlaying={isPlaying}
              localPaused={localPaused}
              currentTime={currentTime}
              duration={duration}
              muted={muted}
              volume={volume}
              canSkip={Boolean(queue.length || room?.current_video_id)}
              playerReady={playerReady}
              onPlay={() => (localPaused && isPlaying ? resumeLocally() : roomControl("play"))}
              onPause={() => roomControl("pause")}
              onNext={() => playNext(room?.current_video_id)}
              onSeek={(pos) => {
                setCurrentTime(pos);
                roomControl("seek", pos);
              }}
              onToggleMute={toggleMute}
              onVolumeChange={handleVolumeChange}
            />
          ) : (
            <div className="player-toolbar">
              <div className="track-state">
                <span className={isPlaying && !localPaused ? "equalizer active" : "equalizer"}><i /><i /><i /><i /></span>
                <span>
                  {isPlaying
                    ? (localPaused
                        ? "Playing for room · Paused for you"
                        : muted
                          ? "Playing for room · Muted for you"
                          : "Playing for everyone")
                    : (muted ? "Paused · Muted for you" : "Paused for everyone")}
                </span>
              </div>
              <div className="transport">
                <button
                  type="button"
                  className={localPaused && isPlaying ? "resume-sync-btn" : ""}
                  title={localPaused && isPlaying ? "Resume & sync to room" : "Play"}
                  aria-label={localPaused && isPlaying ? "Resume and sync to live room playback" : "Play for everyone"}
                  disabled={!room?.current_video_id}
                  onClick={() => (localPaused && isPlaying ? resumeLocally() : roomControl("play"))}
                >
                  <Play size={17} fill="currentColor" />
                </button>
                <button type="button" title="Pause" aria-label="Pause for everyone" disabled={!room?.current_video_id} onClick={() => roomControl("pause")}><Pause size={17} fill="currentColor" /></button>
                <button type="button" className="next-btn" title="Play next" aria-label="Play next song" disabled={!queue.length && !room?.current_video_id} onClick={() => playNext(room?.current_video_id)}><SkipForward size={17} fill="currentColor" /></button>
              </div>
            </div>
          )}
        </section>

        <aside className="side-column">
          <section className="search-section">
            <div className="section-heading">
              <div>
                <div className="section-kicker">FIND YOUR NEXT TRACK</div>
                <h2>Search YouTube</h2>
              </div>

              <span className="youtube-label">
                <Youtube size={16} /> YouTube
              </span>
            </div>
            <form className={`search-form ${activeSource ? `mode-${activeSource}` : ""}`} onSubmit={searchYouTube}>
              <Search size={17} />
              <input
                ref={searchInputRef}
                aria-label="Search YouTube, or paste a YouTube, YouTube Music, Spotify, or Apple Music link"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
              />
              <button
                type="submit"
                disabled={searching}
                aria-label={playlistSource ? "Import playlist to queue" : isDirectLink ? "Add YouTube link to queue" : "Search YouTube"}
              >
                {searching
                  ? <Loader2 className="spin" size={16} />
                  : playlistSource
                    ? <><Plus size={15} /> Import</>
                    : isDirectLink
                      ? <><Plus size={15} /> Add</>
                      : "Search"}
              </button>
            </form>
            <div className="source-pills" role="group" aria-label="Import a playlist">
              <span className="source-pills-label">Import playlist</span>
              <button
                type="button"
                className={`source-pill spotify ${activeSource === "spotify" ? "active" : ""}`}
                aria-pressed={activeSource === "spotify"}
                onClick={() => selectImportSource("spotify")}
              >
                <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
                  <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm4.59 14.42a.62.62 0 0 1-.86.21c-2.36-1.44-5.33-1.77-8.83-.97a.62.62 0 1 1-.28-1.22c3.83-.87 7.11-.5 9.76 1.12.29.18.39.57.21.86zm1.22-2.72a.78.78 0 0 1-1.07.26c-2.7-1.66-6.82-2.14-10.01-1.17a.78.78 0 1 1-.45-1.5c3.65-1.11 8.19-.57 11.27 1.33.37.23.48.71.26 1.08zm.11-2.83C14.68 8.95 9.33 8.77 6.24 9.71a.94.94 0 1 1-.54-1.79c3.55-1.08 9.45-.87 13.17 1.34a.94.94 0 0 1-.95 1.61z" />
                </svg>
                <span>Spotify</span>
              </button>
              <button
                type="button"
                className={`source-pill apple ${activeSource === "apple_music" ? "active" : ""}`}
                aria-pressed={activeSource === "apple_music"}
                onClick={() => selectImportSource("apple_music")}
              >
                <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
                  <path d="M16.4 3.2v10.22a3.34 3.34 0 1 1-1.5-2.79V6.82l-6.6 1.54v7.06a3.34 3.34 0 1 1-1.5-2.79V7.16c0-.68.46-1.27 1.12-1.43l7.32-1.72a1 1 0 0 1 1.16.99z" />
                </svg>
                <span>Apple Music</span>
              </button>
              <button
                type="button"
                className={`source-pill ytm ${activeSource === "youtube_music" ? "active" : ""}`}
                aria-pressed={activeSource === "youtube_music"}
                onClick={() => selectImportSource("youtube_music")}
              >
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" aria-hidden="true">
                  <circle cx="12" cy="12" r="9.5" fill="currentColor" opacity="0.18" />
                  <circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeWidth="1.8" />
                  <circle cx="12" cy="12" r="5.5" stroke="currentColor" strokeWidth="1.4" />
                  <polygon points="10.6,9.5 14.8,12 10.6,14.5" fill="currentColor" />
                </svg>
                <span>YT Music</span>
              </button>
            </div>
            {importHintSource && !playlistSource && (
              <p className="source-hint">
                {importHintSource === "spotify"
                  ? "Paste a public open.spotify.com/playlist/… link above and click Import."
                  : importHintSource === "apple_music"
                    ? "Paste a public music.apple.com/…/playlist/… link above and click Import."
                    : "Paste a public music.youtube.com/playlist?list=… link above and click Import."}
              </p>
            )}
            {importStatus && <p className="search-message">{importStatus}</p>}
            {searchError && <p className="search-message">{searchError}</p>}
            {results.length > 0 && (
              <>
                <div className="results-header">
                  <span>{results.length} RESULTS</span>
                  <button type="button" className="results-clear-btn" onClick={() => setResults([])}>
                    <X size={12} /> Clear
                  </button>
                </div>
                <div className="results-list">{results.map((video) => <div className="video-result" key={video.video_id}>
                  <img src={video.thumbnail} alt="" /><div className="video-meta"><b>{video.title}</b><span>{video.channel}</span></div>
                  <button className="add-btn" disabled={addingId === video.video_id} onClick={() => addVideo(video)}>{addingId === video.video_id ? <Loader2 className="spin" size={16} /> : <Plus size={16} />}<span>Add</span></button>
                </div>)}</div>
              </>
            )}
          </section>

          <aside className="queue-panel">
            <div className="queue-header"><div><div className="section-kicker">THE ROOM PLAYLIST</div><h2><ListMusic size={20} /> Up next <span>{queue.length}</span></h2></div><div className="queue-note">Everyone can edit</div></div>
            <div className="current-card">
              <div className="current-thumb">{room?.current_video_id ? <img src={`https://i.ytimg.com/vi/${room.current_video_id}/mqdefault.jpg`} alt="" /> : <Music2 size={25} />}<span className="current-tag">NOW</span></div>
              <div className="current-meta"><b>{currentTitle}</b><span>{room?.current_video_id ? (isPlaying ? "Playing in this room" : "Paused") : "Waiting for the first song"}</span></div>
            </div>
            <div className="queue-list">
              {queue.length === 0 ? <div className="queue-empty"><div className="queue-empty-icon"><Music2 size={22} /></div><b>The queue is wide open</b><p>Search YouTube and add a song. Your friends can add theirs too.</p></div> :
                queue.map((item, index) => <div className={`queue-item ${draggedId === item.id ? "dragging" : ""}`} key={item.id}
                  draggable={true} onDragStart={() => setDraggedId(item.id)} onDragOver={(e) => e.preventDefault()} onDrop={() => reorderQueue(item.id)} onDragEnd={() => setDraggedId("")}>
                  <GripVertical size={14} className="drag-handle" />
                  <img src={item.thumbnail || `https://i.ytimg.com/vi/${item.video_id}/default.jpg`} alt="" />
                  <div className="queue-item-meta"><b>{item.title}</b><span>Added by {item.added_by || "a friend"}</span></div>
                  <button type="button" className="remove-btn" title="Remove from queue" aria-label={`Remove ${item.title} from queue`} onClick={() => removeQueueItem(item)}><X size={16} /></button>
                </div>)
              }
            </div>
            <div className="queue-footer"><ShieldCheck size={15} /><span>Everyone can add, remove, reorder, and control playback.</span></div>
          </aside>
        </aside>
      </div>
      {notice && <div className="toast" role="status" aria-live="polite">{notice}</div>}
      <footer className="app-footer">
        <span>TuneRoom</span>
        <span className="footer-links">
          <button type="button" className="text-link-btn" onClick={() => setLegalTab("privacy")}>Privacy &amp; Cookies</button>
          <span aria-hidden="true">·</span>
          <button type="button" className="text-link-btn" onClick={() => setLegalTab("terms")}>Terms</button>
          <span className="footer-tagline" aria-hidden="true">·</span>
          <span className="footer-tagline">Listen together, from anywhere</span>
        </span>
        <span>
          Developed by{" "}
          <a className="creator-link" href="https://amarr.netlify.app" target="_blank" rel="noopener noreferrer">Amar</a>
        </span>
      </footer>
      <LegalModal tab={legalTab} onTabChange={setLegalTab} onClose={() => setLegalTab("")} />
    </main>
  );
}
