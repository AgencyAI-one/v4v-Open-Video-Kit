import { createRoot } from "react-dom/client";
import { CreativeGallery } from "./CreativeGallery.js";

createRoot(document.getElementById("root")!).render(<CreativeGallery initialTechniqueId={new URLSearchParams(location.search).get("technique") || undefined} initialId={new URLSearchParams(location.search).get("style") || undefined} assetUrl={file => `./library/${file}`} studioHref="" />);
