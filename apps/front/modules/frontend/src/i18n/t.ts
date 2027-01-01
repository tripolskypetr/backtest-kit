import { Subject, singleshot } from "functools-kit";

import { LOCALE as LOCALE_EN } from "./locale/locale.en";
import { LOCALE as LOCALE_RU } from "./locale/locale.ru";
import { LOCALE as LOCALE_TR } from "./locale/locale.tr";
import { LOCALE as LOCALE_ZH } from "./locale/locale.zh";
import { LOCALE as LOCALE_HI } from "./locale/locale.hi";
import { LOCALE as LOCALE_ES } from "./locale/locale.es";
import { LOCALE as LOCALE_PT } from "./locale/locale.pt";

export const localeMap = {
    en: LOCALE_EN,
    ru: LOCALE_RU,
    tr: LOCALE_TR,
    zh: LOCALE_ZH,
    hi: LOCALE_HI,
    es: LOCALE_ES,
    pt: LOCALE_PT,
};

export type Locale = keyof typeof localeMap;

export const localeLabels: Record<Locale, string> = {
    en: "English",
    ru: "Русский",
    tr: "Türkçe",
    zh: "中文",
    hi: "हिन्दी",
    es: "Español",
    pt: "Português",
};

const isLocale = (value: string | null): value is Locale => !!value && value in localeMap;

/** The language lives in the `?locale=` query so a link carries it along */
export const getLocale = singleshot((): Locale => {
    const url = new URL(location.href, location.origin);
    const locale = url.searchParams.get("locale");
    return isLocale(locale) ? locale : "en";
});

export const localeChangedSubject = new Subject<Locale>();

export const setLocale = (locale: Locale) => {
    const url = new URL(location.href, location.origin);
    url.searchParams.set("locale", locale);
    getLocale.clear();
    window.history.replaceState(window.history.state, "", url);
    localeChangedSubject.next(locale);
};

/** Dictionary lookup keyed by the English text; unknown strings pass through */
export function t(str: string): string {
    const locale = localeMap[getLocale()] as Record<string, string> | undefined;
    return (locale && locale[str]) || str;
}

export default t;
