import { z } from "zod";
import { brandSchema } from "./creative-schema.js";
import { validateBrandFont } from "./brand-font.js";
import { productionDefaultsSchema } from "./production-defaults.js";

export const MAX_BRAND_LOGO_BYTES = 4 * 1024 * 1024;
export const MAX_BRAND_KIT_BYTES = 10 * 1024 * 1024;
export const brandKitSchema = z.object({
  format: z.literal("v4v-brand-kit"), version: z.union([z.literal(1), z.literal(2)]), id: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/),
  name: z.string().trim().min(1).max(160), createdAt: z.string().datetime(), brand: brandSchema,
  defaults: productionDefaultsSchema.optional(),
  logo: z.object({
    assetId: z.string().regex(/^[a-zA-Z0-9:_-]{1,100}$/), name: z.string().min(1).max(255),
    sha256: z.string().regex(/^[a-f0-9]{64}$/), data: z.string().min(16).max(Math.ceil(MAX_BRAND_LOGO_BYTES / 3) * 4).regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/),
    source: z.string().max(8192), license: z.string().max(500),
  }).strict().optional(),
}).strict().superRefine((kit, ctx) => {
  if (kit.version === 1 && kit.defaults) ctx.addIssue({ code: "custom", path: ["defaults"], message: "Production defaults require brand kit version 2." });
  if (kit.brand.logoAssetId !== kit.logo?.assetId) ctx.addIssue({ code: "custom", path: ["logo"], message: "A portable brand kit must include exactly the logo referenced by its brand." });
});
export type BrandKit = z.infer<typeof brandKitSchema>;
export async function validateBrandKit(raw: unknown) {
  const kit = brandKitSchema.parse(raw);
  if (kit.brand.customFont) await validateBrandFont(kit.brand.customFont);
  if (kit.logo) {
    const bytes = Uint8Array.from(atob(kit.logo.data), c => c.charCodeAt(0));
    const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map(b => b.toString(16).padStart(2, "0")).join("");
    if (bytes.length > MAX_BRAND_LOGO_BYTES || hash !== kit.logo.sha256) throw new Error("The brand logo failed its integrity check.");
  }
  return kit;
}
