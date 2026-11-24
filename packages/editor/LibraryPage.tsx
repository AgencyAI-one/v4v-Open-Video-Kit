
import { EditorMessage, useEditorTranslator } from "./i18n.js";
import { useEffect, useState } from "react";
import { editorRequest } from "./client.js";
type Item = { id: string; displayName: string; assetKind: string; url: string };
export function LibraryPage() {
  const uiT = useEditorTranslator();

  const [items, setItems] = useState<Item[]>([]), [cursor, setCursor] = useState(""), [error, setError] = useState("");
  const load = (next = "") => editorRequest<{ items: Item[]; nextCursor: string }>(`/api/workspace/assets?cursor=${next}`).then(data => { setItems(previous => next ? [...previous, ...data.items] : data.items); setCursor(data.nextCursor); }).catch(error => setError(error.message));
  useEffect(() => { void load(); }, []);
  return <main className="kit-library"><a href="/video-editor"><EditorMessage text={"← Back to Studio"} /></a><h1><EditorMessage text={"Your local library"} /></h1><p><EditorMessage text={"Uploaded media and finished renders, available to every project in this workspace."} /></p>{error ? <p role="alert">{<EditorMessage text={error} />}</p> : null}<div className="kit-library-grid">{items.map(item => <article key={item.id}>{item.assetKind === "image" ? <img src={item.url} alt={uiT(item.displayName)} /> : item.assetKind === "video" ? <video src={item.url} controls preload="metadata" /> : <audio src={item.url} controls preload="metadata" />}<h2>{item.displayName}</h2><a href={item.url} download={item.displayName}><EditorMessage text={"Download"} /></a></article>)}</div>{cursor ? <button onClick={() => void load(cursor)}><EditorMessage text={"Load more"} /></button> : !items.length ? <p><EditorMessage text={"Upload your first file in Studio, or render a film."} /></p> : null}</main>;
}
