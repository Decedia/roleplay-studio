"use client";

import { useRef, useState } from "react";
import type { Instruction } from "@/lib/types";
import { importStyleFile, type StyleImport } from "@/lib/st-import";
import { Sheet } from "@/components/app/Sheet";

interface StyleImportButtonProps {
  existingNames: string[];
  onImport: (name: string, parts: Instruction[]) => void;
}

/** Import button for SillyTavern presets and exported styles, with a sheet that says what came in. */
export function StyleImportButton({ existingNames, onImport }: StyleImportButtonProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<StyleImport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const read = async (file: File) => {
    try {
      let json: unknown;
      try {
        json = JSON.parse(await file.text());
      } catch {
        throw new Error("This file isn't JSON. SillyTavern presets are .json files.");
      }
      const imported = importStyleFile(json, file.name);
      let name = imported.name;
      for (let n = 2; existingNames.includes(name); n++) name = `${imported.name} (${n})`;
      onImport(name, imported.parts);
      setResult({ ...imported, name });
      setError(null);
    } catch (e) {
      setResult(null);
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <>
      <button onClick={() => fileRef.current?.click()} className="btn-quiet h-12">Import</button>
      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) read(file);
          e.target.value = "";
        }}
      />

      {(result || error) && (
        <Sheet label="Import result" onClose={() => { setResult(null); setError(null); }}>
          <div className="flex flex-col gap-3">
            {result ? (
              <>
                <h2 className="m-0 font-story text-[22px] font-medium text-fg">Imported “{result.name}”</h2>
                <p className="m-0 text-[14px] text-fg-soft">
                  {result.parts.length} {result.parts.length === 1 ? "part" : "parts"} added
                  {result.parts.some((p) => !p.enabled) ? `, ${result.parts.filter((p) => !p.enabled).length} switched off as in the preset` : ""}. It&apos;s now your story style.
                </p>
                {result.skipped.length > 0 && (
                  <section>
                    <h3 className="m-0 mb-1 label-mono">Left out</h3>
                    <ul className="m-0 pl-5 list-disc text-[13px] leading-relaxed text-fg-muted">
                      {result.skipped.map((s) => <li key={s}>{s}</li>)}
                    </ul>
                  </section>
                )}
                {result.notes.length > 0 && (
                  <section>
                    <h3 className="m-0 mb-1 label-mono">Good to know</h3>
                    <ul className="m-0 pl-5 list-disc text-[13px] leading-relaxed text-fg-muted">
                      {result.notes.map((s) => <li key={s}>{s}</li>)}
                    </ul>
                  </section>
                )}
              </>
            ) : (
              <>
                <h2 className="m-0 font-story text-[22px] font-medium text-fg">Couldn&apos;t import</h2>
                <p className="m-0 text-[14px] leading-relaxed text-fg-soft">{error}</p>
              </>
            )}
            <button onClick={() => { setResult(null); setError(null); }} className="btn-pen h-12">Done</button>
          </div>
        </Sheet>
      )}
    </>
  );
}
