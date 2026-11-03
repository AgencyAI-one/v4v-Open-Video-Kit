import { useEffect, useState } from "react";
import { editorRequest } from "./client.js";
type Item = { id: string; displayName: string; assetKind: string; url: string };
export function LibraryPage() {
  const [items, setItems] = useState<Item[]>([]), [cursor, setCursor] = useState(""), [error, setError] = useState("");
  const load = (next = "") => editorRequest<{ items: Item[]; nextCursor: string }>(`/api/workspace/assets?cursor=${next}`).then(data => { setItems(previous => next ? [...previous, ...data.items] : data.items); setCursor(data.nextCursor); }).catch(error => setError(error.message));
  useEffect(() => { void load(); }, []);
  return <main className="kit-library"><a href="/video-editor">← Back to Studio</a><h1>Your local library</h1><p>Uploaded media and finished renders, available to every project in this workspace.</p>{error ? <p role="alert">{error}</p> : null}<div className="kit-library-grid">{items.map(item => <article key={item.id}>{item.assetKind === "image" ? <img src={item.url} alt={item.displayName} /> : item.assetKind === "video" ? <video src={item.url} controls preload="metadata" /> : <audio src={item.url} controls preload="metadata" />}<h2>{item.displayName}</h2><a href={item.url} download={item.displayName}>Download</a></article>)}</div>{cursor ? <button onClick={() => void load(cursor)}>Load more</button> : !items.length ? <p>Upload your first file in Studio, or render a film.</p> : null}</main>;
}
