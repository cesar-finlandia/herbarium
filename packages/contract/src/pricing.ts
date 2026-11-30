// @fp/contract pricing — PricingDeclaration (contract #8)
import { z } from "zod";
import type { Money, UsageDimension } from "@fp/kernel";

export interface PricingDeclaration {
  planTiers: { planId: string; label: string; includedQuotas: Partial<Record<UsageDimension, number>> }[];
  meteredDimensions: UsageDimension[];
  customizationOffered: boolean;
  customizationStartingPrice?: Money;
}

export const PricingDeclarationSchema = z.object({
  planTiers: z.array(
    z.object({
      planId: z.string().regex(/^[a-z0-9_-]{1,64}$/),
      label: z.string().min(1).max(100),
      includedQuotas: z.record(z.number().int().min(0)),
    }),
  ),
  meteredDimensions: z.array(z.enum(['model_input_tokens', 'model_output_tokens', 'run', 'tool_call', 'storage_byte_day', 'seat'])),
  customizationOffered: z.boolean(),
  customizationStartingPrice: z.object({
    currency: z.enum(['EUR', 'USD', 'PEN']),
    amountMinor: z.number().int().min(0),
  }).optional(),
}).refine((v) => !v.customizationOffered || v.customizationStartingPrice !== undefined, {
  message: 'customizationOffered true requires customizationStartingPrice',
});
