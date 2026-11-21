import admin from '../../messages/et/admin.json';
import common from '../../messages/et/common.json';
import customer from '../../messages/et/customer.json';

/** MVP is Estonian only; texts live in messages/et/*.json (one namespace per file). */
export const locale = 'et';
export const timeZone = 'Europe/Tallinn';
export const messages = { common, customer, admin };
export type Messages = typeof messages;
