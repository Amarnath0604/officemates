import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Play,
  Pause,
  SkipForward,
  Volume2,
  VolumeX,
  Music2,
  Headphones,
  AlignLeft,
  Loader2
} from "lucide-react";

const formatTime = (seconds = 0) => {
  const value = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
};

const parseLrc = (lrcText = "") => {
  const lines = [];
  const lineRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)/;
  for (const raw of lrcText.split(/\r?\n/)) {
    const match = raw.match(lineRegex);
    if (!match) continue;
    const mins = Number(match[1]);
    const secs = Number(match[2]);
    const frac = match[3] ? Number(match[3].padEnd(3, "0")) / 1000 : 0;
    const text = match[4].trim();
    if (!text) continue;
    lines.push({ time: mins * 60 + secs + frac, text });
  }
  return lines.sort((a, b) => a.time - b.time);
};

const buildLyricQueries = (rawTitle = "") => {
  const cleanNoise = (s) =>
    s
      .replace(/\([^)]*(official|video|audio|lyrics?|hd|4k|8k|mv|visualizer|full\s*song|from|remaster|ft\.?|feat\.?)[^)]*\)/gi, " ")
      .replace(/\[[^\]]*(official|video|audio|lyrics?|hd|4k|8k|mv|visualizer|full\s*song|from|remaster|ft\.?|feat\.?)[^\]]*\]/gi, " ")
      .replace(/\b(official|music\s*video|video\s*song|lyric\s*video|full\s*video|full\s*song|audio\s*song|hd|4k|8k|mv|remastered)\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim();

  const queries = [];
  const pipeParts = rawTitle.split("|").map((p) => cleanNoise(p)).filter(Boolean);
  const firstSegment = pipeParts[0] || cleanNoise(rawTitle);

  if (firstSegment) queries.push(firstSegment);

  // For titles like "Movie Name - Song Name" or "Artist - Song Name", also try the song segment.
  const dashParts = firstSegment.split(/\s+[-–—]\s+/).map((p) => p.trim()).filter(Boolean);
  if (dashParts.length >= 2) {
    const right = cleanNoise(dashParts[1]);
    const left = cleanNoise(dashParts[0]);
    if (right && right.length >= 3) queries.push(right);
    if (right && left) queries.push(`${right} ${left}`);
  }

  return [...new Set(queries.filter((q) => q.length >= 2))];
};

function CustomSlider({ value, max, disabled, label, onSeek }) {
  const trackRef = useRef(null);
  const safeMax = Math.max(1, Number(max) || 1);
  const pct = Math.min(100, Math.max(0, ((Number(value) || 0) / safeMax) * 100));

  const seekFromClientX = useCallback(
    (clientX) => {
      if (disabled || !trackRef.current) return;
      const rect = trackRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      onSeek?.(ratio * safeMax);
    },
    [disabled, safeMax, onSeek]
  );

  const handlePointerDown = (event) => {
    if (disabled) return;
    seekFromClientX(event.clientX);
  };

  const handleKeyDown = (event) => {
    if (disabled) return;
    const step = Math.max(5, safeMax * 0.02);
    if (event.key === "ArrowRight") {
      event.preventDefault();
      onSeek?.(Math.min(safeMax, (Number(value) || 0) + step));
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      onSeek?.(Math.max(0, (Number(value) || 0) - step));
    }
  };

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.round(safeMax)}
      aria-valuenow={Math.round(Number(value) || 0)}
      aria-disabled={disabled}
      className={`ap-slider ${disabled ? "disabled" : ""}`}
      onPointerDown={handlePointerDown}
      onKeyDown={handleKeyDown}
    >
      <div className="ap-slider-track">
        <div className="ap-slider-fill" style={{ width: `${pct}%` }} />
        <div className="ap-slider-thumb" style={{ left: `${pct}%` }} />
      </div>
    </div>
  );
}

/**
 * Lightweight audio-mode player card inspired by @chetanverma16/audio-player (21st.dev)
 * with Apple Music-style synced lyrics powered by LRCLIB.
 */
export function AudioPlayerCard({
  videoId,
  title,
  isPlaying,
  localPaused,
  currentTime,
  duration,
  muted,
  volume,
  canSkip,
  playerReady,
  onPlay,
  onPause,
  onNext,
  onSeek,
  onToggleMute,
  onVolumeChange
}) {
  const effectivePlaying = isPlaying && !localPaused;
  const coverUrl = videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : "";

  const [showLyrics, setShowLyrics] = useState(false);
  const [lyricsState, setLyricsState] = useState({
    loading: false,
    synced: [],
    plain: [],
    trackLabel: "",
    error: ""
  });
  const lyricsCacheRef = useRef(new Map());
  const lyricsScrollRef = useRef(null);
  const activeLineRef = useRef(null);

  useEffect(() => {
    if (!showLyrics || !videoId || !title) return;

    if (lyricsCacheRef.current.has(videoId)) {
      setLyricsState({ loading: false, ...lyricsCacheRef.current.get(videoId) });
      return;
    }

    let cancelled = false;
    setLyricsState({ loading: true, synced: [], plain: [], trackLabel: "", error: "" });

    (async () => {
      const queries = buildLyricQueries(title);
      let bestSynced = null;
      let bestPlain = null;

      for (const q of queries) {
        if (cancelled) return;
        try {
          const res = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`);
          if (!res.ok) continue;
          const items = await res.json();
          if (!Array.isArray(items) || !items.length) continue;

          const withSynced = items.find((it) => it?.syncedLyrics && parseLrc(it.syncedLyrics).length > 0);
          if (withSynced) {
            bestSynced = withSynced;
            break;
          }
          if (!bestPlain) {
            const withPlain = items.find((it) => it?.plainLyrics?.trim());
            if (withPlain) bestPlain = withPlain;
          }
        } catch { }
      }

      if (cancelled) return;

      let result;
      if (bestSynced) {
        result = {
          synced: parseLrc(bestSynced.syncedLyrics),
          plain: [],
          trackLabel: [bestSynced.trackName, bestSynced.artistName].filter(Boolean).join(" · "),
          error: ""
        };
      } else if (bestPlain) {
        result = {
          synced: [],
          plain: bestPlain.plainLyrics
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean),
          trackLabel: [bestPlain.trackName, bestPlain.artistName].filter(Boolean).join(" · "),
          error: ""
        };
      } else {
        result = {
          synced: [],
          plain: [],
          trackLabel: "",
          error: "No lyrics found for this track."
        };
      }

      lyricsCacheRef.current.set(videoId, result);
      setLyricsState({ loading: false, ...result });
    })();

    return () => {
      cancelled = true;
    };
  }, [showLyrics, videoId, title]);

  const activeLineIndex = useMemo(() => {
    const synced = lyricsState.synced;
    if (!synced.length) return -1;
    let idx = -1;
    for (let i = 0; i < synced.length; i += 1) {
      if (currentTime + 0.35 >= synced[i].time) idx = i;
      else break;
    }
    return idx;
  }, [lyricsState.synced, currentTime]);

  // Smoothly scroll ONLY the inner lyrics container (never the whole page).
  useEffect(() => {
    if (!showLyrics || activeLineIndex < 0) return;
    const container = lyricsScrollRef.current;
    const lineEl = activeLineRef.current;
    if (!container || !lineEl) return;
    const targetTop =
      lineEl.offsetTop - container.clientHeight * 0.36 + lineEl.clientHeight * 0.5;
    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: "smooth"
    });
  }, [activeLineIndex, showLyrics]);

  return (
    <div className={`ap-card ${effectivePlaying ? "is-playing" : ""} ${showLyrics ? "showing-lyrics" : ""}`}>
      {coverUrl && (
        <div
          className="ap-ambient"
          style={{ backgroundImage: `url(${coverUrl})` }}
          aria-hidden="true"
        />
      )}

      <div className="ap-inner">
        <div className="ap-top">
          <div className="ap-cover-wrap">
            {coverUrl ? (
              <img className="ap-cover" src={coverUrl} alt="" />
            ) : (
              <div className="ap-cover ap-cover-empty">
                <Music2 size={32} />
              </div>
            )}
          </div>

          <div className="ap-info">
            <span className="ap-badge">
              <Headphones size={12} />
              <span>AUDIO MODE</span>
            </span>
            <h2 className="ap-title">{title}</h2>
            <p className="ap-subtitle">
              {!videoId
                ? "Search or import a playlist to start listening."
                : !playerReady
                  ? "Connecting audio stream…"
                  : isPlaying
                    ? localPaused
                      ? "Playing for room · Paused for you"
                      : muted || volume === 0
                        ? "Playing for room · Muted for you"
                        : "Playing in sync for everyone"
                    : "Paused for everyone"}
            </p>
          </div>
        </div>

        {showLyrics && (
          <div className="ap-lyrics-panel" ref={lyricsScrollRef} aria-label="Song lyrics">
            {!videoId ? (
              <p className="ap-lyrics-status">Play a song to view lyrics.</p>
            ) : lyricsState.loading ? (
              <div className="ap-lyrics-status">
                <Loader2 size={18} className="spin" />
                <span>Searching lyrics…</span>
              </div>
            ) : lyricsState.error ? (
              <p className="ap-lyrics-status">{lyricsState.error}</p>
            ) : lyricsState.synced.length > 0 ? (
              <div className="ap-lyrics-list">
                {lyricsState.synced.map((line, index) => {
                  const isActive = index === activeLineIndex;
                  const distance = activeLineIndex < 0 ? 1 : Math.abs(index - activeLineIndex);
                  const stateClass = isActive
                    ? "active"
                    : index < activeLineIndex
                      ? "past"
                      : "upcoming";
                  return (
                    <button
                      key={`${line.time}-${index}`}
                      ref={isActive ? activeLineRef : null}
                      type="button"
                      className={`ap-lyric-line ${stateClass} ${distance >= 3 ? "far" : ""}`}
                      onClick={() => onSeek?.(line.time)}
                    >
                      {line.text}
                    </button>
                  );
                })}
                {lyricsState.trackLabel && (
                  <p className="ap-lyrics-credit">{lyricsState.trackLabel} · LRCLIB</p>
                )}
              </div>
            ) : (
              <div className="ap-lyrics-list plain">
                {lyricsState.plain.map((line, index) => (
                  <p key={index} className="ap-lyric-line plain">
                    {line}
                  </p>
                ))}
                {lyricsState.trackLabel && (
                  <p className="ap-lyrics-credit">{lyricsState.trackLabel} · Unsynced lyrics · LRCLIB</p>
                )}
              </div>
            )}
          </div>
        )}

        <div className="ap-progress">
          <CustomSlider
            value={Math.min(currentTime, duration || 0)}
            max={duration || 1}
            disabled={!duration || !videoId}
            label="Playback position"
            onSeek={onSeek}
          />
          <div className="ap-times">
            <span>{formatTime(currentTime)}</span>
            <span>{formatTime(duration)}</span>
          </div>
        </div>

        <div className="ap-controls">
          <div className="ap-volume">
            <button
              type="button"
              className={`ap-icon-btn ${muted || volume === 0 ? "is-muted" : ""}`}
              title={muted || volume === 0 ? "Unmute for me" : "Mute for me"}
              aria-label={muted || volume === 0 ? "Unmute my audio" : "Mute my audio"}
              aria-pressed={muted || volume === 0}
              onClick={onToggleMute}
            >
              {muted || volume === 0 ? <VolumeX size={17} /> : <Volume2 size={17} />}
            </button>
            <input
              type="range"
              className="ap-volume-slider"
              min="0"
              max="100"
              value={muted ? 0 : volume}
              aria-label="My volume"
              onChange={(e) => onVolumeChange(e.target.value)}
            />
          </div>

          <div className="ap-transport">
            <button
              type="button"
              className="ap-play-btn"
              disabled={!videoId}
              aria-label={effectivePlaying ? "Pause for everyone" : localPaused && isPlaying ? "Resume and sync to room" : "Play for everyone"}
              title={effectivePlaying ? "Pause" : localPaused && isPlaying ? "Resume & sync to room" : "Play"}
              onClick={() => (effectivePlaying ? onPause() : onPlay())}
            >
              {effectivePlaying ? (
                <Pause size={22} fill="currentColor" />
              ) : (
                <Play size={22} fill="currentColor" className="ap-play-icon" />
              )}
            </button>

            <button
              type="button"
              className="ap-icon-btn ap-next-btn"
              disabled={!canSkip}
              aria-label="Play next song"
              title="Play next"
              onClick={onNext}
            >
              <SkipForward size={18} fill="currentColor" />
            </button>
          </div>

          <div className="ap-right-actions">
            <button
              type="button"
              className={`ap-lyrics-toggle ${showLyrics ? "active" : ""}`}
              aria-pressed={showLyrics}
              aria-label={showLyrics ? "Hide lyrics" : "Show lyrics"}
              title="Toggle synced lyrics"
              onClick={() => setShowLyrics((prev) => !prev)}
            >
              <AlignLeft size={15} />
              <span>Lyrics</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
