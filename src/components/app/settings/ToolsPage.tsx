"use client";

import { useState } from "react";
import { clearLogs, exportLogs, getLogs, type LogEntry } from "@/lib/debugLogger";
import { Card, Segmented, SettingsPage } from "./ui";

type Tab = "tags" | "logs" | "debug";

interface ToolsPageProps {
  onBack: () => void;
  /** Custom tags from the open story's replies; undefined when no story is open. */
  tags?: { line: number; name: string; content: string }[];
  lastPayload: string | null;
  onClearPayload: () => void;
}

const copy = (text: string) => navigator.clipboard?.writeText(text).catch(() => {});

/** Tools: tags from the story, the error log, and the last request sent. */
export function ToolsPage({ onBack, tags, lastPayload, onClearPayload }: ToolsPageProps) {
  const [tab, setTab] = useState<Tab>("logs");
  const [logs, setLogs] = useState<LogEntry[]>(() => getLogs());

  return (
    <SettingsPage title="Tools" onBack={onBack}>
      <Segmented label="Tool" value={tab} onChange={(t) => { setTab(t); if (t === "logs") setLogs(getLogs()); }} options={[{ id: "tags", label: "Tags" }, { id: "logs", label: "Logs" }, { id: "debug", label: "Last request" }]} />

      {tab === "tags" && (
        !tags ? (
          <Empty title="No story open" hint="Open a story to see the custom tags in its replies." />
        ) : tags.length === 0 ? (
          <Empty title="No tags yet" hint="Custom tags from replies, like <status>, show up here." />
        ) : (
          <div className="flex flex-col gap-2">
            {tags.map((t, i) => (
              <Card key={i} className="p-3">
                <div className="flex items-center gap-2 mb-1.5">
                  <span className="font-mono text-[12px] font-semibold text-pen">&lt;{t.name}&gt;</span>
                  <span className="label-mono">line {t.line}</span>
                </div>
                <p className="m-0 text-[13.5px] leading-relaxed text-fg-soft whitespace-pre-wrap">{t.content}</p>
              </Card>
            ))}
          </div>
        )
      )}

      {tab === "logs" && (
        <>
          {logs.length === 0 ? (
            <Empty title="No logs yet" hint="Errors and warnings are saved here, so you can copy them when something goes wrong." />
          ) : (
            <div className="flex flex-col gap-2">
              {logs.slice().reverse().map((log, i) => (
                <Card key={`${log.timestamp}-${i}`} className={`p-3 ${log.level === "error" ? "border-pen-line bg-pen-tint" : log.level === "warn" ? "border-warn-line bg-warn-tint" : ""}`}>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className={`font-mono text-[11px] font-semibold uppercase ${log.level === "error" ? "text-pen" : log.level === "warn" ? "text-warn-strong" : "text-fg-muted"}`}>{log.level}</span>
                    <span className="font-mono text-[11px] text-fg-muted">{new Date(log.timestamp).toLocaleTimeString()}</span>
                  </div>
                  <p className="m-0 font-mono text-[12px] leading-relaxed text-fg-soft whitespace-pre-wrap break-words">{log.args.join("\n")}</p>
                </Card>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => copy(exportLogs())} disabled={logs.length === 0} className="btn-quiet h-12">Copy log</button>
            <button onClick={() => { clearLogs(); setLogs([]); }} disabled={logs.length === 0} className="btn-quiet h-12">Clear</button>
          </div>
        </>
      )}

      {tab === "debug" && (
        lastPayload ? (
          <>
            <pre className="m-0 rounded-2xl border border-line bg-raised p-3 font-mono text-[11.5px] leading-relaxed text-fg-soft whitespace-pre-wrap break-words max-h-[60vh] overflow-y-auto">{lastPayload}</pre>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => copy(lastPayload)} className="btn-quiet h-12">Copy</button>
              <button onClick={onClearPayload} className="btn-quiet h-12">Clear</button>
            </div>
          </>
        ) : (
          <Empty title="Nothing sent yet" hint="After you send a message, the full request shows here." />
        )
      )}
    </SettingsPage>
  );
}

function Empty({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="py-12 text-center">
      <p className="m-0 font-story text-[19px] text-fg">{title}</p>
      <p className="m-0 mt-1 text-[13px] text-fg-muted">{hint}</p>
    </div>
  );
}
