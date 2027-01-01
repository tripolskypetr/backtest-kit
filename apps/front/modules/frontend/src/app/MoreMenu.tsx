import { Menu } from "@mantine/core";

import { t } from "../i18n";
import { MoreIcon, ExternalIcon, FullscreenIcon } from "./icons";
import { IconButton } from "../widgets/common/IconButton";
import { toggleFullscreen } from "./fullscreen";
import { CC_PACKAGE_REPOSITORY } from "../config/params";

const GITHUB_URL = CC_PACKAGE_REPOSITORY;

interface IMoreMenuProps {
    ghost?: boolean;
    /** The mobile app bar has no fullscreen button, so the menu carries it */
    withFullscreen?: boolean;
}

/** The "⋯" of the header: GitHub link (and fullscreen on mobile) */
export const MoreMenu = ({ ghost = false, withFullscreen = false }: IMoreMenuProps) => (
    <Menu position="bottom-end" width={200} shadow="md">
        <Menu.Target>
            <IconButton label={t("More")} ghost={ghost}>
                <MoreIcon />
            </IconButton>
        </Menu.Target>
        <Menu.Dropdown>
            {withFullscreen && (
                <Menu.Item leftSection={<FullscreenIcon size={16} />} onClick={() => void toggleFullscreen()}>
                    {t("Fullscreen")}
                </Menu.Item>
            )}
            <Menu.Item
                leftSection={<ExternalIcon size={16} />}
                component="a"
                href={GITHUB_URL}
                target="_blank"
                rel="noopener"
            >
                {t("Open GitHub")}
            </Menu.Item>
        </Menu.Dropdown>
    </Menu>
);

export default MoreMenu;
