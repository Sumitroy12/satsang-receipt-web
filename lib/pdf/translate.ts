"use client";
export type TranslationLanguage = "hi" | "bn";
type TranslatePipeline = (
  texts: string[],
  options?: Record<string, unknown>,
) => Promise<{ translation_text: string }[]>;
type ProgressListener = (fraction: number) => void;
const models = {
  hi: {
    id: "udgamlabs/Paar-en-hi",
    revision: "6fe2e2d30d4bc0576a536b1a71ac563dd982fb29",
  },
  bn: {
    id: "udgamlabs/Paar-en-bn",
    revision: "7ead4df9382146546848c13c3c17fcc5d42a27d4",
  },
};
const pipelines = new Map<TranslationLanguage, Promise<TranslatePipeline>>();
const ready = new Set<TranslationLanguage>();
const listeners = new Map<TranslationLanguage, Set<ProgressListener>>();
const cache = new Map<TranslationLanguage, Map<string, string>>();
const progress = new Map<TranslationLanguage, number>();
let automaticDownload: Promise<void> | undefined;
const preferenceKey = (lang: TranslationLanguage) =>
  `satsang-translation-${lang}`;
export function onTranslationProgress(
  fn: ProgressListener,
  lang: TranslationLanguage = "hi",
): () => void {
  const set = listeners.get(lang) ?? new Set<ProgressListener>();
  set.add(fn);
  listeners.set(lang, set);
  return () => {
    set.delete(fn);
  };
}
function emit(lang: TranslationLanguage, fraction: number) {
  progress.set(lang, fraction);
  listeners.get(lang)?.forEach((fn) => fn(Math.max(0, Math.min(1, fraction))));
}
interface ProgressEvent {
  status: string;
  file?: string;
  loaded?: number;
  total?: number;
}
async function getPipeline(
  lang: TranslationLanguage,
): Promise<TranslatePipeline> {
  let promise = pipelines.get(lang);
  if (!promise) {
    promise = (async () => {
      const { pipeline } = await import("@huggingface/transformers");
      const totals = new Map<string, number>(),
        loaded = new Map<string, number>();
      const model = models[lang];
      const translator = await pipeline("translation", model.id, {
        dtype: "q8",
        revision: model.revision,
        progress_callback: (data: ProgressEvent) => {
          if (data.file && data.total) totals.set(data.file, data.total);
          if (data.file && data.loaded !== undefined)
            loaded.set(data.file, data.loaded);
          if (data.status === "done" && data.file)
            loaded.set(data.file, totals.get(data.file) ?? 0);
          const total = [...totals.values()].reduce((a, b) => a + b, 0);
          if (total)
            emit(lang, [...loaded.values()].reduce((a, b) => a + b, 0) / total);
        },
      });
      ready.add(lang);
      emit(lang, 1);
      return (async (texts: string[]) => {
        const output = await translator(texts, { max_new_tokens: 160 });
        return (Array.isArray(output) ? output : [output]) as {
          translation_text: string;
        }[];
      }) as TranslatePipeline;
    })();
    pipelines.set(lang, promise);
    emit(lang, 0);
    promise.catch(() => {
      pipelines.delete(lang);
      ready.delete(lang);
      emit(lang, 0);
    });
  }
  return promise;
}
export async function downloadTranslationModel(
  lang: TranslationLanguage = "hi",
): Promise<boolean> {
  try {
    await getPipeline(lang);
    try {
      localStorage.setItem(preferenceKey(lang), "enabled");
    } catch {
      /* Translation also works without persistent preferences. */
    }
    return true;
  } catch (error) {
    console.warn(`${lang} translation download failed`, error);
    return false;
  }
}
export function isTranslationModelReady(
  lang: TranslationLanguage = "hi",
): boolean {
  return ready.has(lang);
}
export function translationDownloadState(lang: TranslationLanguage) {
  return {
    ready: ready.has(lang),
    downloading: pipelines.has(lang) && !ready.has(lang),
    progress: progress.get(lang) || 0,
  };
}
export function autoDownloadTranslationModels(): Promise<void> {
  automaticDownload ??= (async () => {
    for (const lang of ["hi", "bn"] as const)
      await downloadTranslationModel(lang);
  })();
  return automaticDownload;
}
function enabled(lang: TranslationLanguage): boolean {
  if (pipelines.has(lang)) return true;
  try {
    return localStorage.getItem(preferenceKey(lang)) === "enabled";
  } catch {
    return false;
  }
}
export async function translateTexts(
  texts: string[],
  lang: TranslationLanguage,
): Promise<Map<string, string>> {
  const saved = cache.get(lang) ?? new Map<string, string>();
  cache.set(lang, saved);
  const todo = [...new Set(texts.filter((t) => t.trim() && !saved.has(t)))];
  if (todo.length && enabled(lang)) {
    try {
      const translator = await getPipeline(lang);
      const output = await translator(todo);
      todo.forEach((text, i) => {
        const translated = output[i]?.translation_text?.trim();
        if (translated && !/[⁇�]|<unk>/.test(translated))
          saved.set(text, translated);
      });
    } catch (error) {
      console.warn(`${lang} translation failed`, error);
    }
  }
  return new Map(texts.map((text) => [text, saved.get(text) ?? ""]));
}
