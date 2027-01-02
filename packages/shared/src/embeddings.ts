import { z } from 'zod';

export const embeddingRequestSchema = z.object({
  texts: z.array(z.string().trim().min(1).max(2000)).min(1).max(16),
});

export type EmbeddingRequest = z.infer<typeof embeddingRequestSchema>;

export type EmbeddingPreview = {
  model: string;
  dimensions: number;
  items: Array<{ text: string; vector: number[]; norm: number }>;
  similarities: number[][];
};
