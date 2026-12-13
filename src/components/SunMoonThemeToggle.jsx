import React, {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState
} from "react";

const THEME_STORAGE_KEY = "tuneroom-theme";
const THEME_SYNC_EVENT = "tuneroom-theme-change";

export function getInitialTheme() {
  if (typeof window === "undefined") return "dark";
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch { }
  return "dark";
}

export function applyDocumentTheme(theme, transitionMs = 450) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const isDark = theme === "dark";

  const reducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

  if (!reducedMotion && transitionMs > 0) {
    root.style.setProperty("--theme-transition-ms", `${Math.min(transitionMs, 750)}ms`);
    root.classList.add("theme-transitioning");
    window.clearTimeout(root.__themeFadeTimer);
    root.__themeFadeTimer = window.setTimeout(() => {
      root.classList.remove("theme-transitioning");
    }, Math.min(transitionMs, 750) + 50);
  }

  root.classList.toggle("dark", isDark);
  root.classList.toggle("light", !isDark);
  root.dataset.theme = theme;

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute("content", isDark ? "#101114" : "#f5f4ef");
  }
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeInOutCubic = (t) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const easeInCubic = (t) => t * t * t;
const easeOutBack = (t) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

/**
 * Animated Sun/Moon dark-mode theme toggle inspired by @dhxwhy/sun-moon-theme-toggle.
 * Progress p runs from 0 (day/light) to 1 (night/dark), supporting mid-flight reversal.
 */
export const SunMoonThemeToggle = forwardRef(function SunMoonThemeToggle(
  {
    size = 36,
    duration = 1740,
    autoplay = false,
    sky = true,
    className = "",
    onThemeChange,
    ...props
  },
  ref
) {
  const uid = useId().replace(/:/g, "");
  const [theme, setTheme] = useState(getInitialTheme);
  // progress: 0 = light (sun), 1 = dark (moon)
  const [progress, setProgress] = useState(() => (getInitialTheme() === "dark" ? 1 : 0));

  const progressRef = useRef(progress);
  const targetRef = useRef(progress);
  const rafRef = useRef(null);
  const lastFrameRef = useRef(null);
  const autoplayDoneRef = useRef(false);

  const animateTo = useCallback(
    (nextTarget) => {
      targetRef.current = nextTarget;
      const reducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

      if (reducedMotion || duration <= 0) {
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
        progressRef.current = nextTarget;
        setProgress(nextTarget);
        return;
      }

      if (rafRef.current) return;
      lastFrameRef.current = performance.now();

      const step = (now) => {
        const dt = Math.max(0, now - (lastFrameRef.current || now));
        lastFrameRef.current = now;
        const delta = dt / duration;
        const cur = progressRef.current;
        const tgt = targetRef.current;

        if (Math.abs(tgt - cur) <= delta) {
          progressRef.current = tgt;
          setProgress(tgt);
          rafRef.current = null;
          lastFrameRef.current = null;
          return;
        }

        const next = cur < tgt ? Math.min(tgt, cur + delta) : Math.max(tgt, cur - delta);
        progressRef.current = next;
        setProgress(next);
        rafRef.current = requestAnimationFrame(step);
      };

      rafRef.current = requestAnimationFrame(step);
    },
    [duration]
  );

  useEffect(() => {
    applyDocumentTheme(theme, duration);
    onThemeChange?.(theme);
  }, [theme, duration, onThemeChange]);

  useEffect(() => {
    if (!autoplay || autoplayDoneRef.current) return;
    autoplayDoneRef.current = true;
    const initial = getInitialTheme() === "dark" ? 1 : 0;
    progressRef.current = initial === 1 ? 0.25 : 0.75;
    setProgress(progressRef.current);
    animateTo(initial);
  }, [autoplay, animateTo]);

  useEffect(() => {
    const syncHandler = (event) => {
      const nextTheme = event.detail || getInitialTheme();
      if (nextTheme === "dark" || nextTheme === "light") {
        setTheme(nextTheme);
        animateTo(nextTheme === "dark" ? 1 : 0);
      }
    };

    const storageHandler = (event) => {
      if (event.key === THEME_STORAGE_KEY && (event.newValue === "dark" || event.newValue === "light")) {
        setTheme(event.newValue);
        animateTo(event.newValue === "dark" ? 1 : 0);
      }
    };

    window.addEventListener(THEME_SYNC_EVENT, syncHandler);
    window.addEventListener("storage", storageHandler);
    return () => {
      window.removeEventListener(THEME_SYNC_EVENT, syncHandler);
      window.removeEventListener("storage", storageHandler);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [animateTo]);

  const handleToggle = () => {
    const nextTheme = theme === "dark" ? "light" : "dark";
    setTheme(nextTheme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch { }
    window.dispatchEvent(new CustomEvent(THEME_SYNC_EVENT, { detail: nextTheme }));
    animateTo(nextTheme === "dark" ? 1 : 0);
  };

  const p = clamp01(progress);
  const nightOpacity = easeInOutCubic(p);

  // Moon: centered at p=1, swoops slow-then-fast to lower-left as p -> 0
  const moonDepart = easeInCubic(1 - p);
  const moonX = 50 - moonDepart * 58;
  const moonY = 50 + moonDepart * 58;
  const moonScale = 1 - moonDepart * 0.45;
  const moonRotate = -12 - moonDepart * 28;
  const moonOpacity = clamp01((p - 0.12) / 0.65);

  // Sun: centered at p=0, swoops/pops up from lower-right as p -> 0
  const sunAppear = easeOutBack(clamp01((1 - p - 0.18) / 0.82));
  const sunSwoop = 1 - sunAppear;
  const sunX = 50 + sunSwoop * 54;
  const sunY = 50 + sunSwoop * 54;
  const sunScale = Math.max(0.35, sunAppear);
  const sunOpacity = clamp01((1 - p - 0.15) / 0.6);
  const sunRayRotate = (1 - p) * 45;

  // Stars & Clouds crossfade
  const starsOpacity = clamp01((p - 0.35) / 0.5);
  const cloudsOpacity = clamp01((0.65 - p) / 0.5);

  const isDark = theme === "dark";

  return (
    <button
      ref={ref}
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={handleToggle}
      className={`sun-moon-toggle ${isDark ? "is-dark" : "is-light"} ${className}`.trim()}
      style={{ width: `${size}px`, height: `${size}px` }}
      {...props}
    >
      <svg
        viewBox="0 0 100 100"
        width="100%"
        height="100%"
        aria-hidden="true"
        className="sun-moon-svg"
      >
        <defs>
          <linearGradient id={`day-sky-${uid}`} x1="0" y1="0" x2="0.4" y2="1">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="55%" stopColor="#60c8fb" />
            <stop offset="100%" stopColor="#bae6fd" />
          </linearGradient>
          <linearGradient id={`night-sky-${uid}`} x1="0" y1="0" x2="0.3" y2="1">
            <stop offset="0%" stopColor="#0b1120" />
            <stop offset="60%" stopColor="#162036" />
            <stop offset="100%" stopColor="#1e293b" />
          </linearGradient>
          <radialGradient id={`sun-glow-${uid}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fef08a" stopOpacity="0.95" />
            <stop offset="55%" stopColor="#fbbf24" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`moon-grad-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fef9c3" />
            <stop offset="100%" stopColor="#fde68a" />
          </linearGradient>
          <mask id={`crescent-${uid}`}>
            <rect x="0" y="0" width="100" height="100" fill="white" />
            <circle cx="62" cy="39" r="19" fill="black" />
          </mask>
          <clipPath id={`sky-clip-${uid}`}>
            <rect x="0" y="0" width="100" height="100" rx="22" ry="22" />
          </clipPath>
        </defs>

        <g clipPath={`url(#sky-clip-${uid})`}>
          {sky ? (
            <>
              <rect x="0" y="0" width="100" height="100" fill={`url(#day-sky-${uid})`} />
              <rect
                x="0"
                y="0"
                width="100"
                height="100"
                fill={`url(#night-sky-${uid})`}
                opacity={nightOpacity}
              />
            </>
          ) : (
            <rect
              x="0"
              y="0"
              width="100"
              height="100"
              fill={isDark ? "#202126" : "#f1efe9"}
            />
          )}

          {sky && (
            <g opacity={cloudsOpacity}>
              <ellipse cx="22" cy="79" rx="24" ry="12" fill="#ffffff" opacity="0.65" />
              <ellipse cx="42" cy="84" rx="26" ry="11" fill="#ffffff" opacity="0.55" />
              <ellipse cx="82" cy="76" rx="20" ry="10" fill="#ffffff" opacity="0.5" />
            </g>
          )}

          {sky && (
            <g opacity={starsOpacity} fill="#f8fafc">
              <circle cx="22" cy="24" r="2.2" opacity="0.9" />
              <circle cx="76" cy="22" r="2.6" opacity="0.95" />
              <circle cx="34" cy="72" r="1.7" opacity="0.7" />
              <circle cx="80" cy="64" r="1.9" opacity="0.8" />
              <circle cx="18" cy="52" r="1.5" opacity="0.65" />
              <path
                d="M66 28 L67.6 32 L71.6 33.6 L67.6 35.2 L66 39.2 L64.4 35.2 L60.4 33.6 L64.4 32 Z"
                opacity="0.9"
              />
            </g>
          )}

          {/* Sun */}
          <g
            opacity={sunOpacity}
            transform={`translate(${sunX}, ${sunY}) scale(${sunScale})`}
          >
            <circle cx="0" cy="0" r="32" fill={`url(#sun-glow-${uid})`} />
            <g transform={`rotate(${sunRayRotate})`} stroke="#fde047" strokeWidth="4.2" strokeLinecap="round">
              <line x1="0" y1="-24" x2="0" y2="-29" />
              <line x1="0" y1="24" x2="0" y2="29" />
              <line x1="-24" y1="0" x2="-29" y2="0" />
              <line x1="24" y1="0" x2="29" y2="0" />
              <line x1="-17" y1="-17" x2="-20.5" y2="-20.5" />
              <line x1="17" y1="17" x2="20.5" y2="20.5" />
              <line x1="17" y1="-17" x2="20.5" y2="-20.5" />
              <line x1="-17" y1="17" x2="-20.5" y2="20.5" />
            </g>
            <circle cx="0" cy="0" r="16.5" fill="#fbbf24" stroke="#fef08a" strokeWidth="1.5" />
          </g>

          {/* Moon */}
          <g
            opacity={moonOpacity}
            transform={`translate(${moonX}, ${moonY}) scale(${moonScale}) rotate(${moonRotate})`}
          >
            <g transform="translate(-50, -50)">
              <circle
                cx="50"
                cy="50"
                r="22"
                fill={`url(#moon-grad-${uid})`}
                mask={`url(#crescent-${uid})`}
              />
            </g>
          </g>
        </g>
      </svg>
    </button>
  );
});
