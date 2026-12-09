"use client";
// English -> Hindi, in the browser, via Transformers.js (udgamlabs/Paar-en-hi, ~29 MB int8 model).
// The model downloads once from the Hugging Face CDN and the browser caches it after that — no
// server of ours is involved. Bengali is not covered: there is no small enough model for it yet,
// so Bengali receipts show only what the user actually typed in Bengali.

// Minimal shape of what we use from the pipeline; the full library type is heavy to import here.
type TranslatePipeline = (texts: string[]) => Promise<{ translation_text: string }[]>;

let pipelinePromise: Promise<TranslatePipeline> | null = null;
type ProgressListener = (fraction: number) => void;
let listeners: ProgressListener[] = [];

export function onTranslationProgress(fn: ProgressListener): () => void {
  listeners.push(fn);
  return () => {
    listeners = listeners.filter((l) => l !== fn);
  };
}

interface ProgressEvent {
  status: string;
  file?: string;
  loaded?: number;
  total?: number;
}

function reportProgress(totals: Map<string, number>, loaded: Map<string, number>) {
  const totalBytes = [...totals.values()].reduce((a, b) => a + b, 0);
  const loadedBytes = [...loaded.values()].reduce((a, b) => a + b, 0);
  const frac = totalBytes ? loadedBytes / totalBytes : 0;
  listeners.forEach((l) => l(frac));
}

async function getPipeline(): Promise<TranslatePipeline> {
  if (!pipelinePromise) {
    pipelinePromise = (async () => {
      const { pipeline } = await import("@huggingface/transformers");
      const totals = new Map<string, number>();
      const loaded = new Map<string, number>();

      // ponytail: timeout 5min, typical model is ~29MB, should finish in ~1-2min on decent connections
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("translation model download timeout")), 5 * 60 * 1000)
      );

      const p = await Promise.race([
        pipeline("translation", "udgamlabs/Paar-en-hi", {
          dtype: "q8",
          progress_callback: (data: ProgressEvent) => {
            if (data.status === "progress" && data.file && data.total) {
              totals.set(data.file, data.total);
              loaded.set(data.file, data.loaded ?? 0);
              reportProgress(totals, loaded);
            }
            if (data.status === "done" && data.file) {
              loaded.set(data.file, totals.get(data.file) ?? loaded.get(data.file) ?? 0);
              reportProgress(totals, loaded);
            }
          },
        }),
        timeoutPromise,
      ]);

      return (async (texts: string[]) => {
        const out = (await p(texts)) as unknown;
        const list = Array.isArray(out) ? out : [out];
        return list as { translation_text: string }[];
      }) as TranslatePipeline;
    })();
  }
  return pipelinePromise;
}

const cache = new Map<string, string>();

/** Starts the one-time model download (the Settings button). Resolves true once ready to translate. */
export async function downloadTranslationModel(): Promise<boolean> {
  try {
    await getPipeline();
    return true;
  } catch (e) {
    console.warn("translation model download failed", e);
    pipelinePromise = null;
    return false;
  }
}

export function isTranslationModelReady(): boolean {
  return pipelinePromise !== null;
}

/**
 * English -> Hindi for each text. Returns "" for any text that fails or while the model has not
 * been downloaded yet (the receipt still prints; that field is just left blank until it is).
 */
export async function translateToHindi(texts: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const todo = texts.filter((t) => t.trim() && !cache.has(t));
  if (todo.length > 0 && isTranslationModelReady()) {
    try {
      const p = await getPipeline();
      const out = await p(todo);
      todo.forEach((t, i) => cache.set(t, out[i]?.translation_text ?? ""));
    } catch (e) {
      console.warn("translation failed", e);
      todo.forEach((t) => cache.set(t, ""));
    }
  }
  for (const t of texts) result.set(t, cache.get(t) ?? "");
  return result;
}
