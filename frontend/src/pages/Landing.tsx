import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  Moon,
  Sun,
  ArrowRight,
  ArrowUpRight,
  Boxes,
  CalendarCheck,
  ChevronDown,
  Clock3,
  Database,
  Factory,
  MoveHorizontal,
  Pause,
  Play,
  ScanSearch,
  Waypoints,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../services/common";
import "./landing.css";

export function FactoryView() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const model = useRef<ReturnType<
    typeof import("../components/FactoryScene").factory
  > | null>(null);
  const [playing, play] = useState(
    () => !matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [status, set] = useState("loading");
  const last = useRef(0);
  useEffect(() => {
    let alive = true;
    import("../components/FactoryScene")
      .then(({ factory }) => {
        if (!alive || !canvas.current) return;
        model.current = factory(canvas.current);
        set("ready");
      })
      .catch(() => {
        if (alive) set("still");
      });
    return () => {
      alive = false;
      model.current?.dispose();
      model.current = null;
    };
  }, []);
  useEffect(() => {
    model.current?.play(playing);
  }, [playing, status]);
  return (
    <div className="pw-view">
      <div className="pw-grid" />
      <canvas
        ref={canvas}
        aria-label="Illustrative 3D production cell. Drag to rotate or use left and right arrows."
        tabIndex={status === "ready" ? 0 : -1}
        onPointerDown={(e) => {
          last.current = e.clientX;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            model.current?.turn((last.current - e.clientX) * 0.009);
            last.current = e.clientX;
          }
        }}
        onKeyDown={(e) => {
          if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
            e.preventDefault();
            model.current?.turn(e.key === "ArrowLeft" ? -0.2 : 0.2);
          }
        }}
      />
      {status !== "ready" && (
        <img
          src="/production-cell.png"
          alt="Industrial robot arm over a conveyor and machining station"
        />
      )}
      {status === "ready" && (
        <div className="pw-controls">
          <MoveHorizontal /> Drag to rotate{" "}
          <button
            aria-label={playing ? "Pause animation" : "Play animation"}
            title={playing ? "Pause animation" : "Play animation"}
            onClick={() => play(!playing)}
          >
            {playing ? <Pause /> : <Play />}
          </button>
        </div>
      )}
    </div>
  );
}

const actions = [
  {
    title: "Explore your plants",
    text: "Compare downtime across plants and see which machines need attention.",
    url: "/plants",
    icon: Activity,
    link: "View plants",
  },
  {
    title: "Investigate a change",
    text: "Ask why vibration is rising on M001. Check the AI explanation against readings and repair records.",
    url: "/investigate/M001",
    icon: ScanSearch,
    link: "Investigate M001",
  },
  {
    title: "Plan an inspection",
    text: "Compare proposed time slots, technician skills and costs before requesting human review.",
    url: "/planning",
    icon: CalendarCheck,
    link: "Explore planning",
  },
];
export default function Landing() {
  const { data, isError, refetch } = useQuery({
    queryKey: ["snapshot"],
    queryFn: () => api("snapshot"),
    retry: 1,
  });
  const { dark, themeButton } = usePublicTheme();
  const [menu, toggle] = useState(false);
  const nav = (
    <>
      <a href="#project" onClick={() => toggle(false)}>
        About the project
      </a>
      <a href="#workflow" onClick={() => toggle(false)}>
        How it works
      </a>
      <a href="#team" onClick={() => toggle(false)}>
        Team
      </a>
    </>
  );
  const facts = [
    [Factory, "Plants", data?.plants],
    [Boxes, "Machines", data?.machines],
    [Waypoints, "Sensors", data?.sensors],
    [Database, "Sensor readings", data?.readings],
  ] as const;
  const date = (v: string) =>
    new Date(v).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  return (
    <div className={dark ? "pw-home pw-night" : "pw-home"}>
      <div className="pw-bar">
        <div className="pw-wrap">
          <a className="pw-logo" href="#project" aria-label="Plantwise home">
            <Factory />
            Plantwise
          </a>
          <div className="pw-nav">{nav}</div>
          <button
            className="pw-mobile"
            aria-expanded={menu}
            onClick={() => toggle(!menu)}
          >
            Explore <ChevronDown />
          </button>
          <div className="pw-access">
            {themeButton}
            <Link className="pw-toplink" to="/login">
              Sign in <ArrowUpRight />
            </Link>
          </div>
          {menu && <div className="pw-menu">{nav}</div>}
        </div>
      </div>
      <div id="project" className="pw-hero">
        <div className="pw-wrap pw-row">
          <div className="pw-intro">
            <div className="pw-eyebrow">
              <span /> Manufacturing intelligence
            </div>
            <h1>
              Know what needs{" "}
              <em>
                maintenance<span>.</span>
              </em>
            </h1>
            <p>
              Plantwise helps you spot changes in machine health, investigate
              causes with AI and plan inspections across your factories.
            </p>
            <div className="pw-actions">
              <Link className="pw-primary" to="/dashboard">
                Open dashboard <ArrowRight />
              </Link>
              <Link className="pw-secondary" to="/chat">
                <ScanSearch />
                Ask Plantwise
              </Link>
            </div>
            <div className="pw-hint">
              <Clock3 />
              Historical simulation{" "}
              {data && (
                <span>
                  {date(data.first)} – {date(data.last)}
                </span>
              )}
            </div>
          </div>
          <FactoryView />
        </div>
      </div>
      <div className="pw-band">
        <div className="pw-wrap pw-facts">
          {isError ? (
            <button onClick={() => refetch()}>
              Snapshot unavailable. Retry
            </button>
          ) : (
            facts.map(([Icon, label, n]) => (
              <div key={label}>
                <Icon />
                <div>
                  <b>{n?.toLocaleString("en-IN") ?? "—"}</b>
                  {label}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
      <div className="pw-wrap pw-guide" id="workflow">
        <div className="pw-eyebrow">
          <span />
          How it works
        </div>
        <h2>From a sensor reading to an inspection</h2>
        <div className="pw-steps">
          {actions.map(({ title, text, url, icon: Icon, link }, i) => (
            <Link key={url} to={url}>
              <div>
                <Icon />
                <span>0{i + 1}</span>
              </div>
              <h3>{title}</h3>
              <p>{text}</p>
              <strong>
                {link}
                <ArrowRight />
              </strong>
            </Link>
          ))}
        </div>
      </div>
      <div id="team" className="pw-bottom">
        <div className="pw-wrap">
          <div>
            <b>Project team</b>
            <p>{data?.team || "Plantwise"}</p>
          </div>
          <span>
            Historical data only. All maintenance actions are simulated.
          </span>
        </div>
      </div>
    </div>
  );
}

export function usePublicTheme() {
  const [dark, setDark] = useState(() => {
    const saved = localStorage.getItem("pwLandingTheme");
    return saved
      ? saved === "dark"
      : matchMedia("(prefers-color-scheme: dark)").matches;
  });
  return {
    dark,
    themeButton: (
      <button
        className="pw-theme"
        type="button"
        aria-label="Dark mode"
        aria-pressed={dark}
        title={dark ? "Switch to light mode" : "Switch to dark mode"}
        onClick={() => {
          setDark(!dark);
          localStorage.setItem("pwLandingTheme", dark ? "light" : "dark");
        }}
      >
        {dark ? <Sun /> : <Moon />}
      </button>
    ),
  };
}
