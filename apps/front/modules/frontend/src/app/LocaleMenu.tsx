import { Menu } from "@mantine/core";

import { localeLabels, localeMap, setLocale, useLocale, type Locale } from "../i18n";
import { GlobeIcon, CheckIcon } from "./icons";
import { IconButton } from "../widgets/common/IconButton";
import { t } from "../i18n";

interface ILocaleMenuProps {
    ghost?: boolean;
}

/** Globe button of the header: picks the interface language (`?locale=`) */
export const LocaleMenu = ({ ghost = false }: ILocaleMenuProps) => {
    const current = useLocale();
    return (
        <Menu position="bottom-end" width={180} shadow="md">
            <Menu.Target>
                <IconButton label={t("Language")} ghost={ghost}>
                    <GlobeIcon />
                </IconButton>
            </Menu.Target>
            <Menu.Dropdown>
                {(Object.keys(localeMap) as Locale[]).map((locale) => (
                    <Menu.Item
                        key={locale}
                        onClick={() => setLocale(locale)}
                        rightSection={locale === current ? <CheckIcon size={16} /> : null}
                    >
                        {localeLabels[locale]}
                    </Menu.Item>
                ))}
            </Menu.Dropdown>
        </Menu>
    );
};

export default LocaleMenu;
