import type { Messages } from './i18n/messages';

// Type-safe translation keys: t('orientation.SE') is checked against messages/et/*.json.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface IntlMessages extends Messages {}
}
