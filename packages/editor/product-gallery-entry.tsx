import { createRoot } from "react-dom/client";
import { ProductGallery } from "./ProductGallery.js";
const root = createRoot(document.getElementById("root")!);
const mode = document.body.dataset.mode === "recipes" ? "recipes" : "hooks";
const readIndex = <T,>(file: string) => fetch(file).then(response => { if (!response.ok) throw new Error("Example index could not load."); return response.json() as Promise<T>; });
void Promise.all([readIndex<{ kind: string; id: string }[]>("../examples.json"), readIndex<{ id: string }[]>("../reference-pairs.json")]).then(([examples, pairs]) => {
  root.render(<ProductGallery mode={mode} availableIds={examples.filter(entry => entry.kind === mode).map(entry => entry.id)} referencePairIds={pairs.map(pair => pair.id)} assetUrl={file => `../library/${file}`} editorHref="https://v4v.ai/video-editor" hooksHref="../hooks/" recipesHref="../product-videos/" />);
}).catch(error => root.render(<p role="alert">{error.message}</p>));
