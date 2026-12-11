// next-intl request config without locale-prefixed routing.
// Admin, portal and kiosk: locale comes from the NEXT_LOCALE cookie (set from the user's profile on login).
// Public site: layouts call setRequestLocale('en') so no cookie is read and pages stay static.
import { cookies } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';
import { defaultLocale, isLocale, LOCALE_COOKIE, type Locale } from './config';

export default getRequestConfig(async ({ requestLocale }) => {
  let locale: Locale = defaultLocale;
  const requested = await requestLocale;
  if (isLocale(requested)) {
    locale = requested;
  } else {
    const fromCookie = (await cookies()).get(LOCALE_COOKIE)?.value;
    if (isLocale(fromCookie)) locale = fromCookie;
  }
  const messages = (await import(`../../messages/${locale}.json`)) as { default: Record<string, unknown> };
  return { locale, messages: messages.default, timeZone: 'Asia/Kolkata' };
});
