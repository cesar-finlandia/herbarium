// @fp/contract trust — TrustProfile (contract #7)
import { z } from "zod";
import type { SensitiveClass } from "@fp/kernel";
import type { RetentionClass } from "./entities.js";

export interface TrustProfile {
  subprocessors: { name: string; purpose: string; region: string }[];
  dataCategories: SensitiveClass[];
  customerDataToModel: boolean;
  modelRetentionTerms: string;
  artifactRetention: RetentionClass;
  humanInTheLoopPoints: string[];
  residencyOptions: string[];
}

export const TrustProfileSchema = z.object({
  subprocessors: z.array(
    z.object({
      name: z.string().min(1),
      purpose: z.string().min(10).max(500),
      region: z.string().min(1),
    }),
  ),
  dataCategories: z.array(z.enum(['pii_name', 'pii_email', 'pii_phone', 'pii_address', 'secret', 'financial', 'health', 'customer_content'])),
  customerDataToModel: z.boolean(),
  modelRetentionTerms: z.string().min(10).max(2000),
  artifactRetention: z.enum(['ephemeral_24h', 'short_30d', 'standard_1y', 'contractual_7y', 'clinical_20y', 'until_deletion']),
  humanInTheLoopPoints: z.array(z.string().min(5).max(500)),
  residencyOptions: z.array(z.string().min(1)),
});
