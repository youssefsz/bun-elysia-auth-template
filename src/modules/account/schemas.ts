import { z } from "zod";

const accountEmailSchema = z.string().trim().email().max(320);

export const updateAccountBodySchema = z.object({
  expectedUpdatedAt: z.string().datetime({ offset: true }),
  name: z.string().trim().min(1).max(120),
});

export const deleteAccountBodySchema = z.object({
  confirmEmail: accountEmailSchema,
});

export type UpdateAccountBody = z.infer<typeof updateAccountBodySchema>;
export type DeleteAccountBody = z.infer<typeof deleteAccountBodySchema>;
