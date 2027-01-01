import { useState } from "react";
import { TextInput } from "@mantine/core";

import ioc from "../../lib";
import { t } from "../../i18n";
import { CheckIcon } from "../../app/icons";
import { Spinner } from "../../widgets/common/Spinner";
import { ErrorView } from "../../widgets/common/ErrorView";
import { formatPrice } from "../../utils/format";
import { getEffectiveAverage } from "../../pages/view/status/statusMath";
import type { IControlContext } from "../../lib/services/base/ModalService";
import { WizardFrame, WizardWarning } from "./WizardFrame";
import { WizardBriefing } from "./WizardBriefing";
import { afterCommit, useWizardData } from "./useWizardData";

interface IProps {
    context: IControlContext;
    onClose: () => void;
}

const STEPS = [{ label: "Briefing" }, { label: "Input" }, { label: "Breakeven" }];

/** Move to breakeven: Briefing → Input (current stop, breakeven price) → Breakeven (`control_breakeven`) */
export const BreakevenWizard = ({ context, onClose }: IProps) => {
    const [step, setStep] = useState(0);
    const [busy, setBusy] = useState(false);
    const [submitError, setSubmitError] = useState<Error | null>(null);
    const { data, loading, error, reload } = useWizardData(context);

    const pending = data?.status.pendingSignal || null;
    const entries = pending ? ((pending as unknown as { _entry?: { price: number; cost: number; timestamp: number }[] })._entry || []) : [];
    const breakeven = pending ? (entries.length ? getEffectiveAverage(entries) : pending.priceOpen) : null;

    const handleNext = async () => {
        if (step === 0) {
            setStep(1);
            return;
        }
        setBusy(true);
        setSubmitError(null);
        try {
            await ioc.controlViewService.commitBreakeven(context.symbol, { strategyName: context.strategyName, exchangeName: context.exchangeName });
            afterCommit();
            setStep(2);
        } catch (e) {
            setSubmitError(e instanceof Error ? e : new Error(String(e)));
        } finally {
            setBusy(false);
        }
    };

    return (
        <WizardFrame title={t("Move to breakeven")} steps={STEPS.map((entry) => ({ label: t(entry.label) }))} active={step} onClose={onClose} onBack={() => setStep(0)} onNext={() => void handleNext()} nextDisabled={!data} busy={busy}>
            {loading && !data && <Spinner fill />}
            {error && <ErrorView error={error} onRetry={() => void reload()} />}
            {data && step === 0 && (
                <WizardBriefing symbol={context.symbol} price={data.price} warning={t("Carefully verify that this is the coin whose stop you want to move to breakeven. Rely on the symbol AND the price.")} />
            )}
            {data && step === 1 && (
                <>
                    <div className="card" style={{ padding: 14, fontSize: 12.5, color: "var(--text-2)", lineHeight: 1.5 }}>
                        {t("The stop-loss will be moved to the breakeven point of the current position. No additional input is required.")}
                    </div>
                    <TextInput label={t("Symbol")} value={context.symbol} readOnly />
                    <TextInput label={t("Current stop loss")} value={pending ? formatPrice(pending.priceStopLoss, 2) : "—"} readOnly classNames={{ input: "mono" }} />
                    <TextInput label={t("Breakeven price")} description={t("effective entry incl. fees + slippage")} value={breakeven != null ? formatPrice(breakeven, 2) : "—"} readOnly classNames={{ input: "mono" }} />
                    {submitError && <ErrorView error={submitError} />}
                    <WizardWarning>{t("After pressing Next the move to breakeven will be performed IMMEDIATELY.")}</WizardWarning>
                </>
            )}
            {data && step === 2 && (
                <>
                    <div className="card wizard-result">
                        <span className="title"><CheckIcon size={16} />{t("Stop moved to breakeven")}</span>
                        <span className="text">{t("The breakeven was sent to the engine. The position record reloads when you close this panel.")}</span>
                    </div>
                    <TextInput label={t("Symbol")} value={context.symbol} readOnly />
                    <TextInput label={t("Breakeven price")} value={breakeven != null ? formatPrice(breakeven, 2) : "—"} readOnly classNames={{ input: "mono" }} />
                </>
            )}
        </WizardFrame>
    );
};

export default BreakevenWizard;
