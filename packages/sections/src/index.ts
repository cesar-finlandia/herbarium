// @fp/sections public surface (DPS-SECTIONS).
export {
  SECTION_TYPES,
  SectionTypeSchema,
  SectionIdSchema,
  SectionInstanceSchema,
  LandingSectionsSchema,
  LandingDocSchema,
  SECTION_PROPS_SCHEMAS,
} from "./schemas.js";
export type { SectionProps } from "./schemas.js";
export { SECTION_REGISTRY } from "./registry.js";
export type { RegistryEntry } from "./registry.js";
export { brandCss, LANDING_CSS } from "./theme.js";
export { renderLanding, SiteShell } from "./render.js";
export { LOGIN_MODULE_STUB, renderLoginEntry } from "./modules/login.js";
export type { LoginModule } from "./modules/login.js";
export type {
  DerivedPalette,
  FontId,
  SectionType,
  SectionInstance,
  NavItem,
  FooterDoc,
  LandingDoc,
  AssetRef,
  RenderCtx,
} from "./types.js";
