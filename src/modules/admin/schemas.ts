import { z } from "zod";
import { adminPermissions } from "./types";

export const adminLoginSchema = z.object({ username: z.string().trim().min(1).max(120), password: z.string().min(12).max(256) }).strict();
export const adminPasswordSchema = z.object({ currentPassword: z.string().min(1).max(256), newPassword: z.string().min(12).max(256) }).strict();
export const privilegedReasonSchema = z.object({ reason: z.string().trim().min(3).max(500) }).strict();
export const blockUserSchema = privilegedReasonSchema.extend({ blocked: z.boolean() }).strict();
export const createAdminSchema = privilegedReasonSchema.extend({ password: z.string().min(12).max(256), roleIds: z.array(z.string().uuid()).min(1).max(10), username: z.string().trim().min(1).max(120) }).strict();
export const assignAdminRolesSchema = privilegedReasonSchema.extend({ roleIds: z.array(z.string().uuid()).min(1).max(10) }).strict();
export const resetAdminPasswordSchema = privilegedReasonSchema.extend({ password: z.string().min(12).max(256) }).strict();
export const roleSchema = privilegedReasonSchema.extend({ name: z.string().trim().min(2).max(120), permissions: z.array(z.enum(adminPermissions)).max(adminPermissions.length) }).strict();
export const entitlementGrantSchema = privilegedReasonSchema.extend({ expiresAt: z.string().datetime({ offset: true }).nullable().optional() }).strict();
