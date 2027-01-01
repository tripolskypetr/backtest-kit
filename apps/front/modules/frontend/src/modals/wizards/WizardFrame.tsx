import type { ReactNode } from "react";
import { useEffect } from "react";
import { Stepper } from "@mantine/core";

import { t } from "../../i18n";
import { useIsMobile } from "../../app/useIsMobile";
import { BackIcon, ChevronRightIcon, CloseIcon, WarningIcon } from "../../app/icons";
import { IconButton } from "../../widgets/common/IconButton";
import "./WizardFrame.css";

export interface IWizardStep {
    label: string;
}

interface IWizardFrameProps {
    title: string;
    steps: IWizardStep[];
    /** 0-based active step */
    active: number;
    onClose: () => void;
    /** Back button of the footer (hidden on the first and the last step) */
    onBack?: () => void;
    /** Next button of the footer; on the last step the primary button closes */
    onNext?: () => void;
    nextLabel?: string;
    nextDisabled?: boolean;
    busy?: boolean;
    children: ReactNode;
}

/** Manual control wizard chrome: right drawer 460 on desktop, bottom sheet on mobile; Stepper Briefing → Input → Submit */
export const WizardFrame = ({ title, steps, active, onClose, onBack, onNext, nextLabel, nextDisabled = false, busy = false, children }: IWizardFrameProps) => {
    const isMobile = useIsMobile();
    const last = active >= steps.length - 1;

    useEffect(() => {
        const handler = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                onClose();
            }
        };
        window.addEventListener("keydown", handler);
        return () => window.removeEventListener("keydown", handler);
    }, [onClose]);

    return (
        <div className="wizard-overlay" onClick={onClose}>
            <div role="dialog" aria-modal="true" aria-label={title} className={`wizard${isMobile ? " sheet" : ""}`} onClick={(event) => event.stopPropagation()}>
                {isMobile && (
                    <div style={{ display: "flex", justifyContent: "center", paddingTop: 8 }}>
                        <span style={{ width: 40, height: 4, borderRadius: 2, background: "var(--border-3)" }} />
                    </div>
                )}
                <div className="wizard-head">
                    <span style={{ fontSize: 16, fontWeight: 700, flex: 1 }}>{title}</span>
                    <IconButton label={t("Close")} ghost onClick={onClose}>
                        <CloseIcon />
                    </IconButton>
                </div>
                <div className="wizard-stepper">
                    <Stepper active={active} size="sm" allowNextStepsSelect={false}>
                        {steps.map((step) => (
                            <Stepper.Step key={step.label} label={step.label} />
                        ))}
                    </Stepper>
                </div>
                <div className="wizard-body">{children}</div>
                <div className="wizard-foot">
                    {!last && active > 0 && onBack && (
                        <button className="btn" type="button" onClick={onBack} disabled={busy}>
                            <BackIcon />
                            {t("Back")}
                        </button>
                    )}
                    {!last && active === 0 && (
                        <button className="btn" type="button" onClick={onClose}>
                            {t("Close")}
                        </button>
                    )}
                    <span style={{ flex: 1 }} />
                    {last ? (
                        <button className="btn p" type="button" onClick={onClose}>
                            {t("Close")}
                        </button>
                    ) : (
                        <button className="btn p" type="button" onClick={onNext} disabled={nextDisabled || busy}>
                            {busy ? t("Working…") : nextLabel || t("Next")}
                            <ChevronRightIcon />
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
};

/** Orange note of the wizard steps */
export const WizardWarning = ({ children }: { children: ReactNode }) => (
    <div className="wizard-warning">
        <span style={{ display: "inline-flex", flex: "0 0 auto" }}><WarningIcon size={16} /></span>
        <span>{children}</span>
    </div>
);

export default WizardFrame;
