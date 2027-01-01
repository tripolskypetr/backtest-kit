import type { ReactNode } from "react";
import { Menu } from "@mantine/core";

import { t } from "../i18n";
import { MoreIcon } from "../app/icons";
import { IconButton } from "../widgets/common/IconButton";

export interface IModalMenuItem {
    label: string;
    icon?: ReactNode;
    onClick: () => void;
}

/** The "⋯" of a modal header */
export const ModalMenu = ({ items, ghost = false }: { items: IModalMenuItem[]; ghost?: boolean }) => (
    <Menu position="bottom-end" width={200} shadow="md">
        <Menu.Target>
            <IconButton label={t("Actions")} ghost={ghost}>
                <MoreIcon />
            </IconButton>
        </Menu.Target>
        <Menu.Dropdown>
            {items.map((item) => (
                <Menu.Item key={item.label} leftSection={item.icon} onClick={item.onClick}>
                    {item.label}
                </Menu.Item>
            ))}
        </Menu.Dropdown>
    </Menu>
);

export default ModalMenu;
