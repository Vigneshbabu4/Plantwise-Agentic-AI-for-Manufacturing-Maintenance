import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { X, Pause, Play } from "lucide-react";
import { useQuery, skipToken } from "@tanstack/react-query";
import "./PlantBot.css";

function RiskBadge({ params }: { params: string }) {
  // Observe the dashboard's existing snapshot without issuing another request.
  const { data, isError } = useQuery<{ metrics: number[] }>({
    queryKey: ["dashboard/summary?" + params],
    queryFn: skipToken,
  });
  const count = data?.metrics?.[2];
  if (isError || !count || count < 1) return null;
  const label =
    count +
    " high-risk " +
    (count === 1 ? "machine" : "machines") +
    " in the dashboard snapshot";
  return (
    <span className="pb-count" title={label}>
      {count}
      <span className="sr-only">
        {" "}
        high-risk machines in the dashboard snapshot
      </span>
    </span>
  );
}

function Robot() {
  return (
    <svg className="pb-robot" viewBox="0 0 120 128" aria-hidden="true">
      <defs>
        <linearGradient id="pb-shell" x2=".35" y2="1">
          <stop stopColor="#fff" />
          <stop offset=".56" stopColor="#f5fbff" />
          <stop offset="1" stopColor="#abc6df" />
        </linearGradient>
        <linearGradient id="pb-blue" x2=".6" y2="1">
          <stop stopColor="#45bcff" />
          <stop offset=".5" stopColor="#1875ec" />
          <stop offset="1" stopColor="#103e9a" />
        </linearGradient>
        <linearGradient id="pb-hat" x2=".3" y2="1">
          <stop stopColor="#ffda65" />
          <stop offset=".55" stopColor="#ff941e" />
          <stop offset="1" stopColor="#f45606" />
        </linearGradient>
      </defs>
      <ellipse cx="60" cy="120" rx="32" ry="4" fill="#0b2946" opacity=".19" />
      <g
        className="pb-float"
        stroke="#153961"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <g fill="url(#pb-blue)">
          <rect x="34" y="103" width="23" height="14" rx="7" />
          <rect x="63" y="103" width="23" height="14" rx="7" />
          <circle cx="30" cy="87" r="10" />
          <circle cx="87" cy="87" r="10" />
        </g>
        <rect
          x="18"
          y="85"
          width="15"
          height="22"
          rx="7"
          fill="url(#pb-shell)"
          transform="rotate(18 25 96)"
        />
        <g className="pb-arm">
          <path d="M89 88Q105 95 108 76" fill="none" strokeWidth="11" />
          <rect
            x="100"
            y="74"
            width="15"
            height="18"
            rx="7"
            fill="url(#pb-shell)"
            transform="rotate(23 108 83)"
          />
          <path
            d="M101 74Q94 65 98 63L102 66V57Q105 53 107 58V63L110 55Q114 54 114 59L112 65Q119 59 118 66L113 75Q107 79 101 74Z"
            fill="url(#pb-blue)"
          />
        </g>
        <path
          d="M32 85Q32 74 60 74T88 85L83 103Q81 111 60 111T37 103Z"
          fill="url(#pb-shell)"
        />
        <rect
          x="45"
          y="86"
          width="30"
          height="17"
          rx="8"
          fill="url(#pb-blue)"
        />
        <path
          d="M50 95H55L59 90L62 99L65 95H70"
          stroke="white"
          fill="none"
          strokeWidth="2.5"
        />
        <rect
          x="10"
          y="39"
          width="100"
          height="27"
          rx="11"
          fill="url(#pb-blue)"
        />
        <rect
          x="17"
          y="23"
          width="86"
          height="57"
          rx="24"
          fill="url(#pb-shell)"
        />
        <rect
          x="25"
          y="36"
          width="70"
          height="37"
          rx="17"
          fill="#092344"
          stroke="#7299bb"
        />
        <path
          d="M33 47Q35 41 45 41H70"
          stroke="#355678"
          fill="none"
          strokeWidth="3"
        />
        <g className="pb-eyes" fill="#68fbff" stroke="none">
          <rect x="40" y="46" width="8" height="14" rx="4" />
          <rect x="72" y="46" width="8" height="14" rx="4" />
        </g>
        <path
          d="M53 61Q60 69 67 61"
          stroke="#80faff"
          strokeWidth="3"
          fill="none"
        />
        <g fill="url(#pb-hat)" stroke="#af490a">
          <path d="M20 34Q24 6 60 6T100 34Z" />
          <path d="M51 27L49 8Q49 3 60 3T71 8L69 27" />
          <path d="M15 31Q60 22 105 31Q111 39 99 39Q60 34 21 39Q9 39 15 31Z" />
        </g>
        <path
          d="M31 25L38 17M89 25L82 17M59 9V20"
          stroke="#ffe69c"
          strokeWidth="4"
        />
      </g>
    </svg>
  );
}

export function entrance(time: number, range: number, scale: number) {
  const progress = Math.min(time / 1.6, 1);
  const drop = 1 - progress * progress * (3 - 2 * progress);
  const climb = Math.sin(progress * Math.PI) * Math.cos(progress * Math.PI * 4);
  const distance = Math.min(range, Math.max(0, time - 1.6) * scale * 3.72);
  const offset = range - distance;
  const walk = Math.min(1, offset / scale, distance / scale);
  return {
    drop,
    climb,
    offset,
    walk,
    phase: (distance * Math.PI) / (scale * 0.72),
    parked: !drop && !offset,
  };
}

function WalkingRobot() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current!;
    const host = el.closest<HTMLElement>(".plantbot")!;
    if (!window.matchMedia) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let view: ReturnType<typeof import("./PlantBotScene").mountBot> | undefined;
    let stopped = false,
      frame = 0,
      last = 0,
      time = 0,
      range = 0,
      depth = 0,
      scale = 1;
    function measure() {
      const style = getComputedStyle(host);
      range = Math.max(
        0,
        (document.documentElement.clientWidth - host.offsetWidth) / 2 -
          parseFloat(style.right),
      );
      depth = host.offsetHeight + parseFloat(style.bottom);
      scale = host.offsetHeight / 4.5;
    }
    const resize = new ResizeObserver(measure);
    resize.observe(host);
    resize.observe(document.documentElement);
    function animate(now: number) {
      if (stopped) return;
      if (now - last < 30) {
        frame = requestAnimationFrame(animate);
        return;
      }
      const dt = Math.min(0.065, (now - last) / 1000);
      last = now;
      if (host.matches(":focus-within") && time < 1.6) time = 1.6;
      if (
        time < 1.6 ||
        !(
          host.dataset.paused === "true" || host.matches(":hover,:focus-within")
        )
      )
        time += dt;
      const step = entrance(reduced.matches ? Infinity : time, range, scale);
      host.style.transform =
        "translate3d(" + -step.offset + "px," + step.drop * depth + "px,0)";
      host.classList.toggle("pb-climbing", step.drop > 0);
      view?.draw(step.phase, step.walk, step.walk, time + 1, step.climb);
      if (step.parked) {
        host.classList.add("pb-parked");
        resize.disconnect();
        return;
      }
      frame = requestAnimationFrame(animate);
    }
    function start() {
      if (stopped) return;
      measure();
      frame = requestAnimationFrame(animate);
    }
    if (window.WebGL2RenderingContext) {
      import("./PlantBotScene")
        .then(({ mountBot }) => {
          if (stopped) return;
          view = mountBot(el);
          view.draw(0, 0, 0, 1);
          host.classList.add("pb-ready");
        })
        .catch(() => {
          view?.dispose();
          view = undefined;
        })
        .finally(start);
    } else start();
    return () => {
      stopped = true;
      resize.disconnect();
      cancelAnimationFrame(frame);
      view?.dispose();
      host.classList.remove("pb-ready", "pb-climbing", "pb-parked");
    };
  }, []);
  return (
    <>
      <canvas aria-hidden="true" ref={canvas} />
      <Robot />
    </>
  );
}

const hints: Record<string, string> = {
  home: "Ask PlantBot about your plant",
  dashboard: "Which machines are at risk?",
  inventory: "Which parts need restocking?",
  production: "Ask about production plans",
  planning: "What maintenance is due?",
};
export default function PlantBot({
  page = "home",
  params,
}: {
  page?: string;
  params?: string;
}) {
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(
    () => !sessionStorage.getItem("pwBotHint"),
  );
  return (
    <div className="plantbot" data-paused={paused}>
      {visible && (
        <div className="pb-hint">
          <Link to="/chat">{hints[page] || "Ask about your machines"}</Link>
          <button
            type="button"
            aria-label="Dismiss PlantBot tip"
            onClick={() => {
              sessionStorage.setItem("pwBotHint", "1");
              setVisible(false);
            }}
          >
            <X />
          </button>
        </div>
      )}
      <Link
        className="pb-link"
        to="/chat"
        aria-label="Open PlantBot"
        title="Ask PlantBot"
      >
        <WalkingRobot />
        {page === "dashboard" && params && <RiskBadge params={params} />}
      </Link>
      <button
        className="pb-pause"
        type="button"
        aria-label={paused ? "Resume walking" : "Pause walking"}
        onClick={() => setPaused(!paused)}
      >
        {paused ? <Play /> : <Pause />}
      </button>
    </div>
  );
}
