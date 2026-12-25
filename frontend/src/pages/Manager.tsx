import { DocumentEvidence } from "../components/DocumentEvidence";
import { useState, useRef, useEffect } from "react";
import { Link } from "react-router-dom";
import { Mic, Send, Volume2, Square, MessageCircle, Plus } from "lucide-react";
import { api, Row, useScope, useData } from "../services/common";
import { Button } from "../components/ui/button";
import "./manager.css";

const examples: Record<string, string[]> = {
  "te-IN": [
    "ఏ యంత్రాలకు అత్యధిక ప్రమాదం ఉంది?",
    "M001 వైబ్రేషన్ ఎందుకు పెరుగుతోంది?",
    "మొత్తం డౌన్‌టైమ్ ఎంత?",
  ],
  "hi-IN": [
    "सबसे अधिक जोखिम किन मशीनों में है?",
    "M001 का कंपन क्यों बढ़ रहा है?",
    "कुल डाउनटाइम कितना है?",
  ],
  "en-IN": [
    "Which machines have the highest risk?",
    "Why is vibration increasing on M001?",
    "Compare downtime by plant.",
  ],
};
export function ManagerChat() {
  const { role, full } = useScope();
  const reminders = useData(full ? "chat/reminders" : "");
  const topics: Record<string, string[]> = {
    Technician: [
      "Which tasks are assigned to me?",
      "నా పనులు ఏమిటి?",
      "मेरे काम क्या हैं?",
    ],
    "Production Manager": [
      "Summarise production orders.",
      "ఉత్పత్తి ఆర్డర్లు వివరించండి.",
      "उत्पादन ऑर्डर बताएं।",
    ],
    "Finance Manager": [
      "How much budget remains?",
      "బడ్జెట్ ఎంత మిగిలింది?",
      "कितना बजट बचा है?",
    ],
    "Inventory Manager": [
      "How many reorder alerts are there?",
      "ఎన్ని స్టాక్ హెచ్చరికలు ఉన్నాయి?",
      "कितने स्टॉक अलर्ट हैं?",
    ],
  };
  const [lang, language] = useState(localStorage.pwLanguage || "en-IN");
  const [messages, save] = useState<Row[]>(() =>
    JSON.parse(sessionStorage.pwThread || "[]"),
  );
  const [draft, type] = useState(""),
    [busy, setBusy] = useState(""),
    [error, warn] = useState(""),
    [recording, listen] = useState(false),
    [reading, read] = useState(-1),
    [automatic, auto] = useState(false);
  const last = messages.at(-1);
  const end = useRef<HTMLDivElement>(null),
    stopRecording = useRef(() => {}),
    voice = useRef<HTMLAudioElement | null>(null),
    seq = useRef(0),
    alive = useRef(true);
  useEffect(() => {
    sessionStorage.pwThread = JSON.stringify(messages);
    if (messages.length) end.current?.scrollIntoView({ block: "nearest" });
  }, [messages]);
  function stop() {
    seq.current++;
    voice.current?.pause();
    window.speechSynthesis?.cancel();
    read(-1);
  }
  useEffect(
    () => () => {
      alive.current = false;
      stopRecording.current();
      stop();
    },
    [],
  );
  async function speak(r: Row, i: number) {
    stop();
    warn("");
    const token = seq.current;
    read(i);
    const finished = () => {
      if (seq.current === token) read(-1);
    };
    const synth = window.speechSynthesis;
    const v = synth
      ?.getVoices()
      .find((x) => x.lang.toLowerCase().startsWith(r.language.slice(0, 2)));
    if (v) {
      const u = new SpeechSynthesisUtterance(r.answer);
      u.lang = r.language;
      u.voice = v;
      u.onend = finished;
      u.onerror = finished;
      synth.speak(u);
      return;
    }
    try {
      const result = await fetch("/api/chat/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: r.language, text: r.answer }),
      });
      if (!result.ok) throw Error();
      const blob = await result.blob();
      if (seq.current !== token) return;
      const url = URL.createObjectURL(blob);
      const player = (voice.current = new Audio(url));
      player.onended = () => {
        URL.revokeObjectURL(url);
        finished();
      };
      await player.play();
    } catch {
      if (token === seq.current)
        warn("Audio unavailable. Check your language voice or Gemini quota.");
      finished();
    }
  }
  async function mic() {
    stop();
    warn("");
    if (recording) {
      stopRecording.current();
      return;
    }
    const Recognition =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition;
    if (Recognition) {
      const rec = new Recognition();
      rec.lang = lang;
      rec.interimResults = false;
      rec.onresult = (e: any) => {
        type(e.results[0][0].transcript);
        auto(true);
      };
      rec.onerror = (e: any) =>
        warn(
          "Speech recognition: " +
            e.error +
            ". Check microphone access or use the recording option.",
        );
      rec.onend = () => listen(false);
      stopRecording.current = () => rec.stop();
      try {
        rec.start();
        listen(true);
      } catch {
        warn("Microphone unavailable.");
      }
    } else await record();
  }
  async function record() {
    stop();
    warn("");
    setBusy("Opening microphone…");
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!alive.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => chunks.push(e.data);
      const halt = () => {
        if (recorder.state === "recording") recorder.stop();
        stream?.getTracks().forEach((t) => t.stop());
      };
      stopRecording.current = halt;
      const timer = setTimeout(halt, 25000);
      recorder.onstop = async () => {
        clearTimeout(timer);
        halt();
        if (!alive.current) return;
        listen(false);
        setBusy("Transcribing…");
        const form = new FormData();
        form.append(
          "file",
          new Blob(chunks, { type: recorder.mimeType.split(";")[0] }),
          "voice",
        );
        form.append("language", lang);
        try {
          type((await api("chat/transcribe", form)).text);
          auto(true);
        } catch (e: any) {
          warn(e.message);
        } finally {
          setBusy("");
        }
      };
      recorder.start();
      listen(true);
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      warn(
        "Microphone unavailable. Allow microphone access on localhost or type your question.",
      );
    } finally {
      setBusy("");
    }
  }
  async function ask(text: string) {
    if (!text.trim() || busy || recording) return;
    stop();
    warn("");
    setBusy("Checking machine records…");
    try {
      const response = await api("chat", {
        text,
        language: lang,
        machine: last?.machine || "",
        plant: last?.plant || "",
        previous: messages.slice(-3).flatMap((x) => [x.question, x.answer]),
      });
      if (!alive.current) return;
      const next = [...messages, { ...response, question: text }].slice(-40);
      save(next);
      type("");
      if (automatic) void speak(response, next.length - 1);
    } catch (e: any) {
      warn(e.message);
    } finally {
      setBusy("");
    }
  }
  return (
    <div className="manager-chat">
      <section>
        <div className="manager-tools">
          <select
            aria-label="Conversation language"
            disabled={recording || !!busy}
            value={lang}
            onChange={(e) => {
              stop();
              language(e.target.value);
              localStorage.pwLanguage = e.target.value;
            }}
          >
            <option value="en-IN">English</option>
            <option value="te-IN">తెలుగు</option>
            <option value="hi-IN">हिन्दी</option>
          </select>
          <label>
            <input
              type="checkbox"
              checked={automatic}
              onChange={(e) => auto(e.target.checked)}
            />{" "}
            Read replies aloud
          </label>
          <button
            disabled={!!busy || recording}
            onClick={() => {
              stop();
              save([]);
              type("");
              warn("");
            }}
          >
            <Plus />
            New chat
          </button>
        </div>
        {reminders && (
          <button
            className="planHint"
            disabled={!!busy || recording}
            onClick={() =>
              ask(
                lang === "te-IN"
                  ? "రాబోయే పనుల ప్రణాళిక"
                  : lang === "hi-IN"
                    ? "आगामी रखरखाव योजना"
                    : "Plan upcoming maintenance",
              )
            }
          >
            Plan upcoming work · {reminders.overdue} overdue · {reminders.high}{" "}
            high priority · through {reminders.until}
          </button>
        )}
        <div className="thread" aria-live="polite">
          {!messages.length && (
            <div className="welcome">
              <MessageCircle />
              <h2>
                {lang === "te-IN"
                  ? "యంత్రాల గురించి అడగండి"
                  : lang === "hi-IN"
                    ? "मशीनों के बारे में पूछें"
                    : full
                      ? "Ask about your machines"
                      : role + " assistant"}
              </h2>
              <p>
                Choose a question or use the microphone. Review the transcript
                before sending.
              </p>
              {(full
                ? examples[lang]
                : [topics[role]?.[["en-IN", "te-IN", "hi-IN"].indexOf(lang)]]
              ).map((q) => (
                <button
                  key={q}
                  disabled={!!busy || recording}
                  onClick={() => {
                    type(q);
                    ask(q);
                  }}
                >
                  {q}
                </button>
              ))}
            </div>
          )}
          {messages.map((m, i) => (
            <div key={i} lang={m.language}>
              <div className="question">{m.question}</div>
              <div className="reply">
                <small>
                  PlantBot · {m.source} · {m.as_of} {m.plant}
                </small>
                {m.answer}
                <DocumentEvidence data={m.documents} />
                {m.plan?.map((r: Row) => (
                  <details key={r.machine} className="planCard">
                    <summary>
                      {r.machine} · {r.risk} · {r.work} {r.due} · {r.action}
                    </summary>
                    <p>
                      {r.plant} · {r.status} · {r.evidence}
                    </p>
                    <p>
                      Sensor coverage · {r.reliability}. Last service ·{" "}
                      {r.last_service || "Unknown"}. Recorded failures ·{" "}
                      {r.failures}.
                    </p>
                    <p>
                      {r.stock} · Technician · {r.candidate}
                    </p>
                    <p>
                      Proposed window · {r.proposal || "Unscheduled"} ·{" "}
                      {r.production} · {r.funding}{" "}
                      {r.estimated_inr != null && " · ₹" + r.estimated_inr}
                    </p>
                    <p>
                      {r.agent ? "Agent suggestion" : "Rule-based suggestion"} ·{" "}
                      {r.action}. Repair status · {r.approval || "No request"}
                      {r.verification &&
                        " · Latest repair reading: " + r.verification}
                      . A plan never authorizes work.
                    </p>
                    <Link to={"/investigate/" + r.machine}>
                      Investigate evidence
                    </Link>
                    {r.active && (
                      <Link to={"/live?tab=Requests&plant=" + r.plant}>
                        Review existing request
                      </Link>
                    )}
                    {!r.active &&
                      ["Administrator", "Maintenance Engineer"].includes(
                        role,
                      ) && (
                        <Link
                          to={
                            "/live?tab=Add+data&plant=" +
                            r.plant +
                            "&repair=" +
                            r.machine
                          }
                        >
                          Draft repair request
                        </Link>
                      )}
                  </details>
                ))}
                <div className="manager-tools">
                  {m.machines.map((id: string) => (
                    <Link key={id} to={"/machines/" + id}>
                      {id}
                    </Link>
                  ))}
                  <button
                    onClick={() => (reading === i ? stop() : speak(m, i))}
                  >
                    {reading === i ? (
                      <>
                        <Square />
                        Stop
                      </>
                    ) : (
                      <>
                        <Volume2 />
                        Listen
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          ))}
          <div ref={end} />
        </div>
        {error && <p role="alert">{error}</p>}
        {(busy || recording) && (
          <p>{busy || "Listening… Press stop when finished."}</p>
        )}
        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault();
            ask(draft);
          }}
        >
          <button
            type="button"
            title={recording ? "Stop" : "Microphone"}
            disabled={!!busy}
            onClick={mic}
          >
            {recording ? <Square /> : <Mic />}
          </button>
          <input
            aria-label="Question"
            value={draft}
            maxLength={1200}
            onChange={(e) => type(e.target.value)}
            placeholder={
              lang === "te-IN"
                ? "మీ ప్రశ్న అడగండి…"
                : lang === "hi-IN"
                  ? "अपना सवाल पूछें…"
                  : "Ask a question…"
            }
          />
          <Button disabled={!draft.trim() || !!busy || recording}>
            <Send />
            Send
          </Button>
        </form>
        <div className="manager-tools">
          <button disabled={!!busy || recording} onClick={record}>
            Record with Gemini · 25 sec
          </button>
          {last && (
            <small>
              Context · {last.machine || last.plant || "All plants"}
            </small>
          )}
        </div>
        <small>
          Browser speech may use online services. Gemini receives questions,
          recent context and selected records. Cloud recording sends audio to
          Gemini, as does speech input when browser recognition is unavailable.
          Voice input turns on spoken replies. Replies use Gemini audio if no
          local voice matches. No operational clearance.
        </small>
      </section>
    </div>
  );
}
