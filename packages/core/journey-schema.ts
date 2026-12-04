import { createHash } from 'node:crypto';
import { z } from 'zod';

const reference = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/);
const bound = z.number().int().min(1).max(40);
const roles = z.enum(['button', 'link', 'checkbox', 'radio', 'textbox', 'combobox', 'tab', 'dialog', 'menuitem', 'status', 'heading']);
const route = z.string().max(256).refine(value =>
  /^\/(?:[A-Za-z0-9._~-]+\/)*[A-Za-z0-9._~-]*$/.test(value)
  && !value.split('/').some(part => part === '.' || part === '..'), 'Expected a literal local route');
const exactText = z.string().trim().min(1).max(500);

export const targetSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('testId'), value: reference }),
  z.strictObject({ kind: z.literal('domId'), value: reference }),
  z.strictObject({ kind: z.literal('role'), value: roles, roleName: z.string().trim().min(1).max(128) }),
]);

export const checkSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('reachableByTab'), maxSteps: bound,
    direction: z.enum(['forward', 'backward']).optional(), target: targetSchema.optional() }),
  z.strictObject({ kind: z.literal('activatesWithKeyboard'), maxSteps: bound, key: z.enum(['Enter', 'Space']),
    target: targetSchema.optional(), effect: z.strictObject({ target: targetSchema, text: exactText }) }),
  z.strictObject({ kind: z.literal('focusRestoredOnClose'), opener: targetSchema.optional(), dialog: targetSchema,
    maxSteps: bound, closeKey: z.literal('Escape') }),
  z.strictObject({ kind: z.literal('modalContainsFocus'), opener: targetSchema.optional(), dialog: targetSchema,
    requireTraversal: z.literal(true).optional(),
    minimumDistinctStops: z.number().int().min(2).max(13).optional(),
    maxSteps: bound, steps: z.number().int().min(2).max(12) }).refine(
    check => (check.minimumDistinctStops ?? 1) <= check.steps + 1,
    { path: ['minimumDistinctStops'], message: 'The distinct stop count cannot exceed the number of observable stops.' }),
]);

export const reviewedFields = ['goal', 'target', 'route', 'bound', 'effects'] as const;

export const journeySchema = z.strictObject({
  schemaVersion: z.literal(1),
  id: reference,
  title: z.string().trim().min(1).max(200),
  sourceReportId: reference.optional(),
  evidenceIds: z.array(reference).max(20).default([]),
  review: z.strictObject({
    state: z.enum(['draft', 'approved']),
    reviewedFields: z.array(z.enum(reviewedFields)).max(reviewedFields.length),
    reviewedAt: z.iso.datetime().optional(),
  }),
  route,
  setup: z.strictObject({ kind: z.literal('fresh-page') }),
  target: targetSchema,
  checks: z.array(checkSchema).min(1).max(8),
  limits: z.strictObject({ timeoutMs: z.number().int().min(1000).max(30000) }),
  expected: exactText,
  limitations: z.array(exactText).max(6).default([]),
}).superRefine((contract, context) => {
  if (new Set(contract.evidenceIds).size !== contract.evidenceIds.length) {
    context.addIssue({ code: 'custom', path: ['evidenceIds'], message: 'Evidence IDs must be unique.' });
  }
  if (contract.review.state === 'approved' && (!contract.review.reviewedAt
    || !reviewedFields.every(field => contract.review.reviewedFields.includes(field)))) {
    context.addIssue({ code: 'custom', path: ['review'], message: 'Approval requires review of all execution fields and a timestamp.' });
  }
});

export type Journey = z.infer<typeof journeySchema>;
export type JourneyCheck = z.infer<typeof checkSchema>;
export type JourneyTarget = z.infer<typeof targetSchema>;

export function canonicalJSON(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonicalJSON).join(',') + ']';
  if (value !== null && typeof value === 'object') {
    return '{' + Object.entries(value).filter(([, child]) => child !== undefined)
      .sort(([a],[b]) => a < b ? -1 : a === b ? 0 : 1)
      .map(([key, child]) => JSON.stringify(key) + ':' + canonicalJSON(child)).join(',') + '}';
  }
  return JSON.stringify(value);
}

export function digestJSON(value: unknown): string {
  return createHash('sha256').update(canonicalJSON(value)).digest('hex');
}
