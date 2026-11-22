// Contact form (FE-3.1): validation mirrors the contract (Contact, CreateRoofRequest), messages are
// keys under customer.contact.errors.* so the texts stay in messages/et/customer.json.
import type { AddressSuggestion, CreateRoofRequest } from '@roofit/contracts';
import { z } from 'zod';

/** Version of the consent text shown next to the checkbox; stored with the request. */
export const CONSENT_TEXT_VERSION = 'privacy-2026-11';

export const contactFormSchema = z.object({
  name: z.string().trim().min(2, 'nameTooShort').max(120, 'nameTooLong'),
  email: z.string().trim().min(1, 'emailRequired').pipe(z.email('emailInvalid').max(200, 'emailTooLong')),
  phone: z
    .string()
    .trim()
    .max(40, 'phoneTooLong')
    .regex(/^[+\d\s()-]*$/, 'phoneInvalid'),
  notes: z.string().trim().max(2000, 'notesTooLong'),
  consent: z.boolean().refine((v) => v, 'consentRequired'),
  /** Honeypot: hidden from people, bots fill it in. */
  website: z.string().max(200),
});

export type ContactFormInput = z.input<typeof contactFormSchema>;
export type ContactFormValues = z.output<typeof contactFormSchema>;
export type ContactField = keyof ContactFormInput;

export const CONTACT_FORM_DEFAULTS: ContactFormInput = {
  name: '',
  email: '',
  phone: '',
  notes: '',
  consent: false,
  website: '',
};

export function toCreateRequest(
  values: ContactFormValues,
  address: AddressSuggestion,
  buildingId: string | null,
  photoIds: string[] = [],
  /** The 3D planner's choices (product, quantities, gutters, prices), after the customer's own notes. */
  extraNotes = '',
): CreateRoofRequest {
  const notes = [values.notes, extraNotes].filter(Boolean).join('\n\n').slice(0, 2000);
  return {
    address,
    buildingId,
    // CC-9: photos from the building step
    ...(buildingId && photoIds.length > 0 ? { photoIds } : {}),
    contact: { name: values.name, email: values.email, phone: values.phone || null },
    notes: notes || null,
    consent: { accepted: true, textVersion: CONSENT_TEXT_VERSION },
    ...(values.website ? { website: values.website } : {}),
  };
}

/** 422 field paths from the API → form fields. Anything else is shown above the submit button. */
const SERVER_FIELDS: Record<string, ContactField> = {
  'contact.name': 'name',
  'contact.email': 'email',
  'contact.phone': 'phone',
  notes: 'notes',
  'consent.accepted': 'consent',
  consent: 'consent',
};

export function mapServerFieldErrors(fieldErrors: Record<string, string>): {
  fields: Partial<Record<ContactField, string>>;
  other: string[];
} {
  const fields: Partial<Record<ContactField, string>> = {};
  const other: string[] = [];
  for (const [path, message] of Object.entries(fieldErrors)) {
    const field = SERVER_FIELDS[path];
    if (field) fields[field] = message;
    else other.push(message);
  }
  return { fields, other };
}
