import { t } from "../../i18n";
import { AppLink } from "../../app/AppLink";
import { ChevronRightIcon } from "../../app/icons";
import { SECTION_ITEMS } from "../../app/nav";
import { useIsMobile } from "../../app/useIsMobile";

const TONE_COLOR = {
    accent: "var(--accent)",
    warn: "var(--warn)",
    profit: "var(--profit)",
};

/** "Sections" of Home: one card per sidebar item with its description */
export const SectionCards = () => {
    const isMobile = useIsMobile();
    return (
        <div style={{ display: "flex", flexDirection: "column", gap: isMobile ? 8 : 10 }}>
            <span className="k">{t("Sections")}</span>
            <div
                style={
                    isMobile
                        ? { display: "flex", flexDirection: "column", gap: 8 }
                        : { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(300px, 100%), 1fr))", gap: 12 }
                }
            >
                {SECTION_ITEMS.map((item) => {
                    const Icon = item.icon;
                    return (
                        <AppLink
                            key={item.path}
                            to={item.path}
                            className="card sec"
                            style={isMobile ? { padding: "12px 14px", alignItems: "center" } : undefined}
                        >
                            <span
                                style={{
                                    width: 36,
                                    height: 36,
                                    borderRadius: 9,
                                    background: "var(--raised)",
                                    color: TONE_COLOR[item.tone],
                                    display: "inline-flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    flex: "0 0 36px",
                                }}
                            >
                                <Icon />
                            </span>
                            <span style={{ display: "flex", flexDirection: "column", gap: isMobile ? 2 : 3, flex: 1, minWidth: 0 }}>
                                <span style={{ fontWeight: 600, fontSize: 13.5 }}>{t(item.label)}</span>
                                <span style={{ fontSize: 12, color: "var(--text-2)", lineHeight: 1.4 }}>
                                    {t(isMobile && item.descriptionMobile ? item.descriptionMobile : item.description)}
                                </span>
                            </span>
                            {isMobile && (
                                <span style={{ color: "var(--text-4)", display: "inline-flex" }}>
                                    <ChevronRightIcon />
                                </span>
                            )}
                        </AppLink>
                    );
                })}
            </div>
        </div>
    );
};

export default SectionCards;
