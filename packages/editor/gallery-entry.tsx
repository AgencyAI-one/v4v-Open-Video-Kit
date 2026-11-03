import { createRoot } from "react-dom/client";
import { CreativeGallery } from "./CreativeGallery.js";

createRoot(document.getElementById("root")!).render(<CreativeGallery initialId={new URLSearchParams(location.search).get("style") || undefined} assetUrl={file => `./library/${file}`} studioHref="" />);
