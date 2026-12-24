import 'server-only';
import { z } from 'zod';
import { isHexColor } from '@/lib/color';
import { slugProblem } from '@/lib/slug';
import { isTimeZone, zonedToInstant } from '@/lib/time';

const checkbox = z.preprocess((value) => value === 'on' || value === 'true' || value === true, z.boolean());
const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .optional()
    .transform((value) => value || null);

export const MAX_PROMPTS = 12;

/** The order form: everything a host decides about an event. */
export const eventInputSchema = z
  .object({
    title: z.string().trim().min(2, 'Add a name for the event.').max(80, 'Keep the name under 80 characters.'),
    eventDate: z.iso.date('Pick the date of the event.'),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .superRefine((slug, context) => {
        const problem = slugProblem(slug);
        if (problem) context.addIssue({ code: 'custom', message: problem });
      }),
    timezone: z.string().refine(isTimeZone, 'Unknown time zone.'),
    welcomeMessage: optionalText(200, 'Keep the welcome message under 200 characters.'),
    accentColor: z.string().refine(isHexColor, 'Pick a colour.'),
    mode: z.enum(['disposable', 'hybrid']),
    filmLook: z.enum(['golden', 'party', 'mono', 'clean']),
    dateStamp: checkbox,
    keepOriginals: checkbox,
    requireModeration: checkbox,
    requireJoinCode: checkbox,
    shotLimit: z.union([z.literal('unlimited'), z.coerce.number().int().min(1).max(500)], 'Pick how many shots each guest gets.'),
    reveal: z.enum(['instant', 'delayed']),
    revealLocal: z.string().optional(),
    prompts: z
      .string()
      .optional()
      .transform((value) =>
        (value ?? '')
          .split('\n')
          .map((line) => line.trim().slice(0, 80))
          .filter(Boolean)
          .slice(0, MAX_PROMPTS),
      ),
  })
  .transform((input, context) => {
    const { shotLimit, reveal, revealLocal, ...rest } = input;
    const revealAt = reveal === 'delayed' ? zonedToInstant(revealLocal ?? '', input.timezone) : null;
    if (reveal === 'delayed' && !revealAt) {
      context.addIssue({ code: 'custom', path: ['revealLocal'], message: 'Pick when the photos develop.' });
      return z.NEVER;
    }
    return { ...rest, shotLimitPerGuest: shotLimit === 'unlimited' ? null : shotLimit, revealAt };
  });

export type EventInput = z.output<typeof eventInputSchema>;

export interface EventFormState {
  errors: Partial<Record<string, string>>;
  message?: string;
  /** Changes on every submit so the form can react to a repeated result. */
  submittedAt?: number;
}

export function parseEventForm(
  formData: FormData,
): { ok: true; input: EventInput } | { ok: false; state: EventFormState } {
  const result = eventInputSchema.safeParse(Object.fromEntries(formData));
  if (result.success) return { ok: true, input: result.data };

  const errors: EventFormState['errors'] = {};
  for (const issue of result.error.issues) errors[String(issue.path[0] ?? 'form')] ??= issue.message;
  return { ok: false, state: { errors, message: 'Check the highlighted fields.', submittedAt: Date.now() } };
}
