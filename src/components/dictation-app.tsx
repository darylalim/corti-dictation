"use client";

import type { CortiDictation } from "@corti/dictation-web";
import type { Corti } from "@corti/sdk";
import { CircleHelp, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { SECTION_KEYS, SECTIONS, sectionLabel, type SectionKey } from "@/lib/sections";
import { deleteLastSentence } from "@/lib/sentences";

// The build skill mandates a bare side-effect import here, but the package
// extends HTMLElement at module scope, which crashes Next's server prerender
// pass ("ReferenceError: HTMLElement is not defined" — verified with `next
// build`). Custom elements only exist in the browser, so the registration
// import is browser-gated; property wiring below waits on
// customElements.whenDefined() so the element is always upgraded before it is
// configured (a pre-upgrade assignment would shadow the class accessors).
// The promise is kept so a failed chunk load surfaces in the UI instead of
// leaving a hidden mic with no error.
const dictationWebReady =
  typeof window !== "undefined" ? import("@corti/dictation-web") : null;

const CORTI_LOGO_URL =
  "https://cdn.prod.website-files.com/679910de24e675a93f045f3b/68417ed4368d812aef21ec5a_corti-logo-black.svg";

// Every phrase starts with an action verb so commands only fire when the user
// is plainly issuing one — a bare "{section} section" pattern would swallow
// dictation like "I am dictating into the subjective section now".
const DICTATION_CONFIG: Corti.TranscribeConfig = {
  primaryLanguage: "en",
  interimResults: true,
  automaticPunctuation: true,
  spokenPunctuation: false,
  formatting: {
    numbers: "numerals_above_nine",
    measurements: "abbreviated",
  },
  commands: [
    {
      id: "go_to_section",
      phrases: ["go to {section} section", "switch to {section} section"],
      variables: [
        {
          key: "section",
          type: "enum",
          enum: [...SECTION_KEYS, "next", "previous"],
        },
      ],
    },
    {
      id: "delete_last_sentence",
      phrases: ["delete the last sentence", "delete that"],
    },
    {
      id: "clear_section",
      phrases: ["clear section"],
    },
  ],
};

const VOICE_COMMANDS = [
  {
    group: "Navigate",
    rows: [
      { phrase: "“Go to assessment section”", desc: "jump to a section" },
      { phrase: "“Switch to plan section”", desc: "same, alternate phrasing" },
      { phrase: "“Go to next section”", desc: "move forward" },
      { phrase: "“Go to previous section”", desc: "move back" },
    ],
  },
  {
    group: "Edit",
    rows: [
      { phrase: "“Delete the last sentence”", desc: "remove last sentence" },
      { phrase: "“Delete that”", desc: "same, shorter" },
      { phrase: "“Clear section”", desc: "empty the active section" },
    ],
  },
];

type TokenResponse = { accessToken: string; expiresIn: number };

async function fetchToken(): Promise<TokenResponse> {
  const res = await fetch("/api/token", { method: "POST" });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.accessToken) {
    throw new Error(body?.error ?? `Token request failed (HTTP ${res.status}).`);
  }
  return { accessToken: body.accessToken, expiresIn: body.expiresIn };
}

const EMPTY_SECTIONS: Record<SectionKey, string> = {
  subjective: "",
  objective: "",
  assessment: "",
  plan: "",
};

export default function DictationApp({ region }: { region: string }) {
  const [sections, setSections] = useState(EMPTY_SECTIONS);
  const [activeKey, setActiveKey] = useState<SectionKey>("subjective");
  const [interim, setInterim] = useState("");
  const [credits, setCredits] = useState<number | null>(null);
  const [sessionActive, setSessionActive] = useState(false);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastCommand, setLastCommand] = useState<string | null>(null);
  const [commandsOpen, setCommandsOpen] = useState(false);

  const dictationRef = useRef<CortiDictation>(null);
  const textareaRefs = useRef<Partial<Record<SectionKey, HTMLTextAreaElement>>>({});
  const activeKeyRef = useRef(activeKey);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const commandsWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    textareaRefs.current[activeKey]?.focus();
  }, [activeKey]);

  // The ref must update synchronously: transcript frames can arrive in the
  // same network burst as the command that switched sections, before React's
  // scheduled render/effect pass — a passive effect-based sync would append
  // dictation to the previous section.
  const selectSection = useCallback((key: SectionKey) => {
    activeKeyRef.current = key;
    setActiveKey(key);
  }, []);

  const flashCommand = useCallback((message: string) => {
    setLastCommand(message);
    if (flashTimer.current) {
      clearTimeout(flashTimer.current);
    }
    flashTimer.current = setTimeout(() => setLastCommand(null), 2500);
  }, []);

  const goToSection = useCallback(
    (target: string) => {
      let nextKey: SectionKey | undefined;
      if (target === "next" || target === "previous") {
        const index = SECTION_KEYS.indexOf(activeKeyRef.current);
        const move = target === "next" ? 1 : -1;
        const clamped = Math.max(0, Math.min(index + move, SECTION_KEYS.length - 1));
        nextKey = SECTION_KEYS[clamped];
      } else if ((SECTION_KEYS as string[]).includes(target)) {
        nextKey = target as SectionKey;
      }
      if (!nextKey) {
        return;
      }
      if (nextKey === activeKeyRef.current) {
        flashCommand(`Already at ${sectionLabel(nextKey)}`);
        return;
      }
      selectSection(nextKey);
      flashCommand(`Switched to ${sectionLabel(nextKey)}`);
    },
    [flashCommand, selectSection],
  );

  useEffect(() => {
    const el = dictationRef.current;
    if (!el) {
      return;
    }
    let cancelled = false;

    const handleTranscript = (event: Event) => {
      const { data } = (event as CustomEvent<Corti.TranscribeTranscriptMessage>).detail;
      setSessionActive(true);
      if (data.isFinal) {
        setInterim("");
        const text = data.text.trim();
        if (text) {
          const key = activeKeyRef.current;
          setSections((prev) => {
            // Preserve a deliberate trailing newline; only strip trailing
            // spaces/tabs so dictation joins the current line with one space.
            const base = prev[key].replace(/[ \t]+$/, "");
            const next =
              base.trim() === ""
                ? text
                : base.endsWith("\n")
                  ? `${base}${text}`
                  : `${base} ${text}`;
            return { ...prev, [key]: next };
          });
        }
      } else {
        setInterim(data.rawTranscriptText);
      }
    };

    const handleCommand = (event: Event) => {
      const { data } = (event as CustomEvent<Corti.TranscribeCommandMessage>).detail;
      setInterim("");
      if (data.id === "go_to_section") {
        const target = data.variables?.section?.toLowerCase();
        if (target) {
          goToSection(target);
        }
      } else if (data.id === "delete_last_sentence") {
        const key = activeKeyRef.current;
        setSections((prev) => ({ ...prev, [key]: deleteLastSentence(prev[key]) }));
        flashCommand("Deleted the last sentence");
      } else if (data.id === "clear_section") {
        const key = activeKeyRef.current;
        setSections((prev) => ({ ...prev, [key]: "" }));
        flashCommand(`Cleared ${sectionLabel(key)}`);
      }
    };

    const handleUsage = (event: Event) => {
      const detail = (event as CustomEvent<Corti.TranscribeUsageMessage>).detail;
      if (typeof detail?.credits === "number") {
        setCredits(detail.credits);
      }
    };

    const handleDeltaUsage = (event: Event) => {
      const detail = (event as CustomEvent<Corti.TranscribeDeltaUsageMessage>).detail;
      if (typeof detail?.credits === "number") {
        setCredits(detail.credits);
      }
    };

    const handleError = (event: Event) => {
      const detail = (event as CustomEvent<{ message: string }>).detail;
      setInterim("");
      setError(detail?.message ?? "Unknown dictation error.");
    };

    const handleRecordingState = (event: Event) => {
      const detail = (event as CustomEvent<{ state: string }>).detail;
      setRecording(detail?.state === "recording");
      if (detail?.state === "recording") {
        // A session is actually starting — any earlier failure is stale.
        setError(null);
      }
      if (detail?.state === "stopped") {
        // No final frame will follow an aborted utterance.
        setInterim("");
      }
    };

    dictationWebReady
      ?.then(() => customElements.whenDefined("corti-dictation"))
      .then(async () => {
        if (cancelled) {
          return;
        }
        el.dictationConfig = DICTATION_CONFIG;
        el.addEventListener("transcript", handleTranscript);
        el.addEventListener("command", handleCommand);
        el.addEventListener("usage", handleUsage);
        el.addEventListener("delta-usage", handleDeltaUsage);
        el.addEventListener("error", handleError);
        el.addEventListener("recording-state-changed", handleRecordingState);

        try {
          const token = await fetchToken();
          if (cancelled) {
            return;
          }
          el.authConfig = {
            accessToken: token.accessToken,
            expiresIn: token.expiresIn,
            refreshAccessToken: fetchToken,
          };
        } catch (tokenError) {
          if (cancelled) {
            return;
          }
          setError(
            tokenError instanceof Error
              ? tokenError.message
              : "Could not fetch a Corti token.",
          );
          // Keep the widget visible. With no accessToken present, the
          // component immediately calls refreshAccessToken again and then on
          // demand; once a session starts, the recording-state handler clears
          // the stale error.
          el.authConfig = { refreshAccessToken: fetchToken };
        }
      })
      .catch((loadError) => {
        if (!cancelled) {
          setError(
            `Could not load the dictation component: ${
              loadError instanceof Error ? loadError.message : String(loadError)
            }. Reload the page to try again.`,
          );
        }
      });

    return () => {
      cancelled = true;
      el.removeEventListener("transcript", handleTranscript);
      el.removeEventListener("command", handleCommand);
      el.removeEventListener("usage", handleUsage);
      el.removeEventListener("delta-usage", handleDeltaUsage);
      el.removeEventListener("error", handleError);
      el.removeEventListener("recording-state-changed", handleRecordingState);
      // Sends "end" and waits for "ended" so the final usage frame arrives.
      el.closeConnection?.().catch(() => undefined);
    };
  }, [flashCommand, goToSection]);

  useEffect(() => {
    if (!commandsOpen) {
      return;
    }
    const handlePointerDown = (event: MouseEvent) => {
      if (!commandsWrapRef.current?.contains(event.target as Node)) {
        setCommandsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setCommandsOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [commandsOpen]);

  useEffect(
    () => () => {
      if (flashTimer.current) {
        clearTimeout(flashTimer.current);
      }
    },
    [],
  );

  const creditsDisplay =
    credits !== null ? credits.toFixed(4) : sessionActive ? "pending…" : "—";

  return (
    <div className="app">
      <header className="header">
        {/* eslint-disable-next-line @next/next/no-img-element -- brand asset served from the Corti CDN, not bundled locally */}
        <img className="brand-logo" src={CORTI_LOGO_URL} alt="Corti" />
        <div className="header-divider" />
        <h1 className="app-title">Medical Dictation</h1>
        <span className="header-note">SOAP note</span>
        <span className="header-meta">
          {DICTATION_CONFIG.primaryLanguage} · {region}
        </span>
      </header>

      <main className="grid">
        {SECTIONS.map(({ key, label, placeholder }) => {
          const isActive = key === activeKey;
          return (
            <section key={key} className={isActive ? "card active" : "card"}>
              <div className="card-head">
                <span className="dot" aria-hidden="true" />
                <h2 className="card-title">{label}</h2>
                {isActive && recording && (
                  <span className="rec-dot" role="img" aria-label="Recording" />
                )}
              </div>
              <textarea
                ref={(node) => {
                  textareaRefs.current[key] = node ?? undefined;
                }}
                value={sections[key]}
                placeholder={placeholder}
                aria-label={`${label} section`}
                onFocus={() => selectSection(key)}
                onChange={(event) =>
                  setSections((prev) => ({ ...prev, [key]: event.target.value }))
                }
              />
              <div className="interim" aria-live="polite">
                <span className="interim-text">{isActive ? interim : ""}</span>
              </div>
            </section>
          );
        })}
      </main>

      <footer className="footer">
        <corti-dictation ref={dictationRef} />

        <div className="commands-wrap" ref={commandsWrapRef}>
          <button
            type="button"
            className="commands-btn"
            aria-expanded={commandsOpen}
            aria-controls="voice-commands-popover"
            onClick={() => setCommandsOpen((open) => !open)}
          >
            <CircleHelp size={15} aria-hidden="true" />
            Voice commands
          </button>
          {commandsOpen && (
            <div className="commands-pop" id="voice-commands-popover">
              {VOICE_COMMANDS.map(({ group, rows }) => (
                <div className="cmd-group" key={group}>
                  <h3>{group}</h3>
                  {rows.map(({ phrase, desc }) => (
                    <div className="cmd-row" key={phrase}>
                      <span className="cmd-phrase">{phrase}</span>
                      <span className="cmd-desc">{desc}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="status">
          <span>
            Dictating into <strong>{sectionLabel(activeKey)}</strong>
          </span>
          {/* Always mounted so screen readers announce command confirmations. */}
          <span className="cmd-flash" role="status">
            {lastCommand}
          </span>
          {error && (
            <span className="error-strip" role="alert">
              <span>{error}</span>
              <button
                type="button"
                className="error-dismiss"
                aria-label="Dismiss error"
                onClick={() => setError(null)}
              >
                <X size={13} aria-hidden="true" />
              </button>
            </span>
          )}
        </div>

        <div className="credits">
          <span className="credits-label">Credits</span>
          <span className="credits-value">{creditsDisplay}</span>
        </div>
      </footer>
    </div>
  );
}
