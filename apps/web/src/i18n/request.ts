import { getRequestConfig } from 'next-intl/server';
import { locale, messages, timeZone } from './messages';

// next-intl without locale routing: one language (et), messages bundled.
export default getRequestConfig(async () => ({ locale, messages, timeZone }));
