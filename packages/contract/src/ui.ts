// @fp/contract ui — UiSurfaceDeclaration (contract #9)
import { z } from "zod";

export interface UiSurfaceDeclaration {
  routes: { path: string; title: string; componentModule: string }[];
  marketingContentDir: string;
  docsDir: string;
}

export const UiSurfaceDeclarationSchema = z.object({
  routes: z.array(
    z.object({
      path: z.string().regex(/^\//),
      title: z.string().min(1).max(100),
      componentModule: z.string().min(1),
    }),
  ),
  marketingContentDir: z.string().min(1),
  docsDir: z.string().min(1),
});
