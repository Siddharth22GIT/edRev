"use client";

import { useId, useRef, useState, type DragEvent } from "react";

// B8 (docs/modules/ui-shell.md): one file picker for the whole app, instead of the browser's own "Choose File" button.
// Drag and drop or click, keyboard reachable, shows the file name, size and a preview, and checks type and size
// before reading. The server still checks the real bytes (utils/uploads.ts); this is only a friendlier first check.

export interface PickedFile {
  dataUrl: string;
  name: string;
  size: number;
}

const formatSize = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

export function FileDrop({
  kind,
  label,
  hint,
  value,
  onChange,
  maxBytes = 10 * 1024 * 1024,
  required = false,
}: {
  kind: "image" | "pdf";
  label: string;
  hint?: string;
  value: PickedFile | null;
  onChange: (file: PickedFile | null) => void;
  maxBytes?: number;
  required?: boolean;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const accept = kind === "image" ? "image/png,image/jpeg,image/webp" : "application/pdf";

  const read = (file: File | undefined) => {
    if (!file) return;
    const okType = kind === "image" ? /^image\/(png|jpeg|webp)$/.test(file.type) : file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    if (!okType) return setProblem(kind === "image" ? "Choose a PNG, JPG or WEBP image." : "Choose a PDF file.");
    if (file.size > maxBytes) return setProblem(`That file is ${formatSize(file.size)}. The limit is ${formatSize(maxBytes)}.`);
    setProblem(null);
    const reader = new FileReader();
    reader.onload = () => onChange({ dataUrl: String(reader.result), name: file.name, size: file.size });
    reader.onerror = () => setProblem("Couldn't read that file. Try another one.");
    reader.readAsDataURL(file);
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    read(e.dataTransfer.files?.[0]);
  };

  return (
    <div>
      <p className="block text-xs font-bold uppercase tracking-wider text-brand-text-muted" id={`${id}-label`}>
        {label}
        {!required && <span className="ml-1 font-semibold normal-case tracking-normal text-[#8C93A0]">(optional)</span>}
      </p>
      {value ? (
        <div className="mt-1.5 flex items-center gap-3 rounded-xl border border-brand-border bg-white p-3">
          {kind === "image" ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img alt={`Preview of ${value.name}`} className="h-14 w-20 shrink-0 rounded-lg border border-brand-border object-cover" src={value.dataUrl} />
          ) : (
            <span aria-hidden className="grid h-14 w-12 shrink-0 place-items-center rounded-lg bg-rose-50 text-[11px] font-black text-rose-700 ring-1 ring-rose-200">
              PDF
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-brand-text" title={value.name}>
              {value.name}
            </p>
            <p className="text-xs text-brand-text-muted">{formatSize(value.size)} · ready to send</p>
          </div>
          <button className="rounded-lg px-2.5 py-1.5 text-xs font-bold text-brand-text-muted hover:bg-[#F7F7F6] hover:text-brand-text" onClick={() => input.current?.click()} type="button">
            Replace
          </button>
          <button className="rounded-lg px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-50" onClick={() => onChange(null)} type="button">
            Remove
          </button>
        </div>
      ) : (
        <button
          aria-describedby={hint ? `${id}-hint` : undefined}
          aria-labelledby={`${id}-label`}
          className={`mt-1.5 flex w-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed px-4 py-6 text-center transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-blue ${
            over ? "border-brand-orange bg-[#FEF6EE]" : "border-brand-border bg-[#F7F7F6] hover:border-[#C2DCF2] hover:bg-white"
          }`}
          onClick={() => input.current?.click()}
          onDragLeave={() => setOver(false)}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDrop={onDrop}
          type="button"
        >
          <span className="text-sm font-bold text-brand-text">
            Drop {kind === "image" ? "an image" : "a PDF"} here, or <span className="text-brand-blue underline">choose a file</span>
          </span>
          {hint && (
            <span className="text-xs text-brand-text-muted" id={`${id}-hint`}>
              {hint}
            </span>
          )}
        </button>
      )}
      <input
        accept={accept}
        aria-label={label}
        className="sr-only"
        onChange={(e) => {
          read(e.target.files?.[0]);
          e.target.value = "";
        }}
        ref={input}
        tabIndex={-1}
        type="file"
      />
      {problem && <p className="mt-1.5 text-xs font-semibold text-rose-600">{problem}</p>}
    </div>
  );
}
