import { useState } from "react";
import { TextInput, Textarea } from "@mantine/core";

import ioc from "../../lib";
import { t } from "../../i18n";
import { CheckIcon } from "../../app/icons";
import { Spinner } from "../../widgets/common/Spinner";
import { ErrorView } from "../../widgets/common/ErrorView";
import { formatMoney, formatPercent, formatPrice } from "../../utils/format";
import type { IControlContext } from "../../lib/services/base/ModalService";
import { WizardFrame, WizardWarning } from "./WizardFrame";
import { WizardBriefing } from "./WizardBriefing";
import { afterCommit, useWizardData } from "./useWizardData";

interface IProps {
    context: IControlContext;
    onClose: () => void;
}

const STEPS = [{ label: "Briefing" }, { label: "Input" }, { label: "Closing" }];

/** Close position: Briefing → Input (current price, unrealized PNL, note) → Closing (`control_close_pending`) */
export const ClosePendingWizard = ({ context, onClose }: IProps) => {
    const [step, setStep] = useState(0);
    const [note, setNote] = useState("");
    const [busy, setBusy] = useState(false);
    const [submitError, setSubmitError] = useState<Error | null>(null);
    const { data, loading, error, reload } = useWizardData(context);

    const pending = data?.status.pendingSignal || null;
    // Unrealized result against the entry at the current effective price
    const pnlPercent = pending && data ? ((data.price - pending.priceOpen) / pending.priceOpen) * 100 * (pending.position === "short" ? -1 : 1) : null;
    const pnlCost = pending && pnlPercent != null ? (pnlPercent / 100) * pending.cost : null;

    const handleNext = async () => {
        if (step === 0) {
            setStep(1);
            return;
        }
        setBusy(true);
        setSubmitError(null);
        try {
            await ioc.controlViewService.commitClosePending(context.symbol, { strategyName: context.strategyName, exchangeName: context.exchangeName }, { note });
            afterCommit();
            setStep(2);
        } catch (e) {
            setSubmitError(e instanceof Error ? e : new Error(String(e)));
        } finally {
            setBusy(false);
        }
    };

    return (
        <WizardFrame title={t("Close position")} steps={STEPS.map((entry) => ({ label: t(entry.label) }))} active={step} onClose={onClose} onBack={() => setStep(0)} onNext={() => void handleNext()} nextDisabled={!data} busy={busy}>
            {loading && !data && <Spinner fill />}
            {error && <ErrorView error={error} onRetry={() => void reload()} />}
            {data && step === 0 && (
                <WizardBriefing symbol={context.symbol} price={data.price} warning={t("Carefully verify that this is the coin you want to close the position on. Rely on the symbol AND the price.")} />
            )}
            {data && step === 1 && (
                <>
                    <TextInput label={t("Symbol")} value={context.symbol} readOnly />
                    <TextInput label={t("Current price")} value={formatPrice(data.price, 2)} readOnly classNames={{ input: "mono" }} />
                    <TextInput label={t("Unrealized PNL")} value={pnlPercent != null ? `${formatPercent(pnlPercent)} · ${formatMoney(pnlCost)}` : "—"} readOnly classNames={{ input: "mono" }} styles={{ input: pnlPercent != null ? { color: pnlPercent < 0 ? "var(--loss)" : "var(--profit)" } : undefined }} />
                    <Textarea label={t("Note")} placeholder={t("Reason for closing the position")} value={note} onChange={(event) => setNote(event.currentTarget.value)} rows={2} autosize minRows={2} />
                    {submitError && <ErrorView error={submitError} />}
                    <WizardWarning>{t("After pressing Next the closing will be performed IMMEDIATELY.")}</WizardWarning>
                </>
            )}
            {data && step === 2 && (
                <>
                    <div className="card wizard-result">
                        <span className="title"><CheckIcon size={16} />{t("Position closed")}</span>
                        <span className="text">{t("The close was sent to the engine. The position record reloads when you close this panel.")}</span>
                    </div>
                    <TextInput label={t("Symbol")} value={context.symbol} readOnly />
                    <TextInput label={t("Price")} value={formatPrice(data.price, 2)} readOnly classNames={{ input: "mono" }} />
                </>
            )}
        </WizardFrame>
    );
};

export default ClosePendingWizard;
