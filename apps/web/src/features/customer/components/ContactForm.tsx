'use client';

// Contact form and submit (FE-3.1, FE-3.2). 202 → onSubmitted({ id, publicToken });
// 422 → server messages next to the fields; 429 → wait time; one request at a time.
import { zodResolver } from '@hookform/resolvers/zod';
import type { AddressSuggestion } from '@roofit/contracts';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Input';
import { ErrorState } from '@/components/ui/States';
import { ApiError } from '@/lib/api';
import { useCreateRoofRequest } from '../api/roof-requests';
import {
  CONTACT_FORM_DEFAULTS,
  contactFormSchema,
  mapServerFieldErrors,
  toCreateRequest,
  type ContactField,
  type ContactFormInput,
  type ContactFormValues,
} from '../contact-form';
import type { SubmittedRequest } from '../flow-store';
import { Textarea } from './Textarea';

type ErrorKey =
  | 'nameTooShort'
  | 'nameTooLong'
  | 'emailRequired'
  | 'emailInvalid'
  | 'emailTooLong'
  | 'phoneTooLong'
  | 'phoneInvalid'
  | 'notesTooLong'
  | 'consentRequired';

const PRIVACY_URL = process.env.NEXT_PUBLIC_PRIVACY_URL;

export interface ContactFormProps {
  address: AddressSuggestion;
  buildingId: string | null;
  /** CC-9: photos uploaded on the building step. */
  photoIds?: string[];
  /** Planner summary sent in the notes (the customer does not see or edit it). */
  extraNotes?: string;
  onSubmitted: (request: SubmittedRequest) => void;
}

export function ContactForm({
  address,
  buildingId,
  photoIds = [],
  extraNotes = '',
  onSubmitted,
}: ContactFormProps) {
  const t = useTranslations('customer.contact');
  const tc = useTranslations('common.states');
  const create = useCreateRoofRequest();
  // A ref, not state: a double click lands before React re-renders the disabled button.
  const inFlight = useRef(false);
  const [done, setDone] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ContactFormInput, unknown, ContactFormValues>({
    resolver: zodResolver(contactFormSchema),
    defaultValues: CONTACT_FORM_DEFAULTS,
    mode: 'onTouched',
  });

  /** Client checks give a message key; the server (422) gives ready Estonian text. */
  const fieldError = (field: ContactField) => {
    const e = errors[field];
    if (!e?.message) return undefined;
    return e.type === 'server' ? e.message : t(`errors.${e.message as ErrorKey}`);
  };

  async function onSubmit(values: ContactFormValues) {
    if (inFlight.current) return;
    inFlight.current = true;
    setFormError(null);
    try {
      const res = await create.mutateAsync(
        toCreateRequest(values, address, buildingId, photoIds, extraNotes),
      );
      setDone(true); // stay disabled while the status page loads
      onSubmitted({ id: res.id, publicToken: res.publicToken });
    } catch (err) {
      inFlight.current = false;
      if (err instanceof ApiError && err.status === 422) {
        const { fields, other } = mapServerFieldErrors(err.fieldErrors);
        Object.entries(fields).forEach(([field, message], i) =>
          setError(field as ContactField, { type: 'server', message }, { shouldFocus: i === 0 }),
        );
        if (other.length > 0 || Object.keys(fields).length === 0)
          setFormError(other.join(' ') || t('errors.generic'));
      } else if (err instanceof ApiError && err.status === 429) {
        setFormError(tc('rateLimited', { seconds: err.retryAfterS ?? 60 }));
      } else if (err instanceof ApiError && err.isNetworkError) {
        setFormError(tc('networkError'));
      } else {
        setFormError(t('errors.generic'));
      }
    }
  }

  const busy = isSubmitting || create.isPending || done;

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="relative flex flex-col gap-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <Input label={t('name')} autoComplete="name" error={fieldError('name')} {...register('name')} />
        <Input
          label={t('email')}
          type="email"
          inputMode="email"
          autoComplete="email"
          error={fieldError('email')}
          {...register('email')}
        />
        <Input
          label={t('phone')}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          hint={t('phoneHint')}
          error={fieldError('phone')}
          {...register('phone')}
        />
      </div>
      <Textarea
        label={t('notes')}
        hint={t('notesHint')}
        rows={4}
        error={fieldError('notes')}
        {...register('notes')}
      />
      <Checkbox
        label={t.rich('consent', {
          link: (chunks) =>
            PRIVACY_URL ? (
              <a
                href={PRIVACY_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-4 hover:text-accent-strong"
              >
                {chunks}
              </a>
            ) : (
              chunks
            ),
        })}
        error={fieldError('consent')}
        {...register('consent')}
      />

      {/* Honeypot (contract: website). Off-screen and hidden from assistive tech; people never fill it. */}
      <div aria-hidden="true" className="absolute -left-[9999px] top-0 h-px w-px overflow-hidden">
        <label htmlFor="contact-website">{t('honeypot')}</label>
        <input id="contact-website" type="text" tabIndex={-1} autoComplete="off" {...register('website')} />
      </div>

      {formError && <ErrorState title={formError} />}

      <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:gap-5">
        <Button
          type="submit"
          variant="accent"
          size="lg"
          trailingArrow
          loading={busy}
          className="w-full sm:w-auto"
        >
          {t('submit')}
        </Button>
        <p className="text-sm text-ink-muted">{t('afterSubmit')}</p>
      </div>
    </form>
  );
}
