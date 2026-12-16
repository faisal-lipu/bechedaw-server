import { z } from 'zod';

export const aiChatSchema = z.object({
  message: z
    .string()
    .trim()
    .min(2, 'Please enter a message for Bechedaw Assistant.')
    .max(1000, 'Message cannot exceed 1000 characters.'),
  previousInteractionId: z.string().trim().optional(),
});

export type AiChatInput = z.infer<typeof aiChatSchema>;
