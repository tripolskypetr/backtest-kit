import dayjs from "dayjs";
import isToday from "dayjs/plugin/isToday";
import localeData from "dayjs/plugin/localeData";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";

import "dayjs/locale/en-gb";
import "dayjs/locale/ru";
import "dayjs/locale/tr";
import "dayjs/locale/zh-cn";
import "dayjs/locale/hi";
import "dayjs/locale/es";
import "dayjs/locale/pt";

import { getLocale, localeChangedSubject, type Locale } from "../i18n/t";

// Keys match localeMap of i18n, values are the dayjs locale names (en -> en-gb, zh -> zh-cn)
const DAYJS_LOCALE_MAP: Record<Locale, string> = {
    en: "en-gb",
    ru: "ru",
    tr: "tr",
    zh: "zh-cn",
    hi: "hi",
    es: "es",
    pt: "pt",
};

{
    dayjs.extend(localeData);
    dayjs.extend(utc);
    dayjs.extend(isToday);
    dayjs.extend(timezone);
}

const applyLocale = () => {
    dayjs.locale(DAYJS_LOCALE_MAP[getLocale()] || "en-gb");
};

{
    applyLocale();
    localeChangedSubject.subscribe(applyLocale);
}
