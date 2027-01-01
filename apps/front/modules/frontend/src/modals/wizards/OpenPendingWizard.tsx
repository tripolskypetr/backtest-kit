import { useState } from "react";
import { Select, TextInput, Textarea } from "@mantine/core";

import ioc from "../../lib";
import { t } from "../../i18n";
import { CheckIcon, CloseIcon } from "../../app/icons";
import { Spinner } from "../../widgets/common/Spinner";
import { ErrorView } from "../../widgets/common/ErrorView";
import { formatPrice } from "../../utils/format";
import { getBaseAsset } from "../../pages/view/status/statusMath";
import type { IControlContext } from "../../lib/services/base/ModalService";
import { WizardFrame, WizardWarning } from "./WizardFrame";
import { WizardBriefing } from "./WizardBriefing";
import { afterCommit, useWizardData } from "./useWizardData";

interface IProps {
    context: IControlContext;
    onClose: () => void;
}

const STEPS = [{ label: "Briefing" }, { label: "Input" }, { label: "Opening" }];

/** Open position: Briefing → Input (direction, amount, quantity, note) → Opening (`control_open_pending`) */
export const OpenPendingWizard = ({ context, onClose }: IProps) => {
    const [step, setStep] = useState(0);
    const [position, setPosition] = useState<"long" | "short">("long");
    const [cost, setCost] = useState("100");
    const [note, setNote] = useState("");
    const [busy, setBusy] = useState(false);
    const [submitError, setSubmitError] = useState<Error | null>(null);
    const { data, loading, error, reload } = useWizardData(context);

    const amount = parseFloat(cost) || 0;
    const quantity = data && data.price > 0 ? amount / data.price : 0;
    const asset = getBaseAsset(context.symbol);

    const handleNext = async () => {
        if (step === 0) {
            setStep(1);
            return;
        }
        setBusy(true);
        setSubmitError(null);
        try {
            await ioc.controlViewService.commitOpenPending(context.symbol, { strategyName: context.strategyName, exchangeName: context.exchangeName }, { position, cost: amount, note });
            afterCommit();
            setStep(2);
        } catch (e) {
            setSubmitError(e instanceof Error ? e : new Error(String(e)));
        } finally {
            setBusy(false);
        }
    };

    return (
        <WizardFrame
            title={t("Open position")}
            steps={STEPS.map((entry) => ({ label: t(entry.label) }))}
            active={step}
            onClose={onClose}
            onBack={() => setStep(0)}
            onNext={() => void handleNext()}
            nextDisabled={!data || (step === 1 && amount <= 0)}
            busy={busy}
        >
            {loading && !data && <Spinner fill />}
            {error && <ErrorView error={error} onRetry={() => void reload()} />}
            {data && step === 0 && (
                <WizardBriefing symbol={context.symbol} price={data.price} warning={t("Carefully verify that this is the coin you want to open a position on. Rely on the symbol AND the price.")} />
            )}
            {data && step === 1 && (
                <>
                    <Select label={t("Direction")} value={position} onChange={(value) => setPosition(value === "short" ? "short" : "long")} data={[{ value: "long", label: "long" }, { value: "short", label: "short" }]} allowDeselect={false} />
                    <TextInput
                        label={t("Amount USDT")}
                        value={cost}
                        onChange={(event) => setCost(event.currentTarget.value.replace(/[^\d.]/g, ""))}
                        inputMode="decimal"
                        classNames={{ input: "mono" }}
                        rightSection={cost ? <button type="button" aria-label={t("Clear")} onClick={() => setCost("")} style={{ width: 36, height: 36, border: 0, background: "transparent", color: "var(--text-2)", display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}><CloseIcon size={16} /></button> : undefined}
                        rightSectionWidth={36}
                    />
                    <TextInput label={t("Coin quantity")} description={t("amount ÷ price, computed live")} value={quantity ? quantity.toFixed(6) : "—"} readOnly classNames={{ input: "mono" }} />
                    <Textarea label={t("Note")} placeholder={t("Reason for opening the position")} value={note} onChange={(event) => setNote(event.currentTarget.value)} rows={2} autosize minRows={2} />
                    {submitError && <ErrorView error={submitError} />}
                    <WizardWarning>{t("After pressing Next the position will be opened IMMEDIATELY.")}</WizardWarning>
                </>
            )}
            {data && step === 2 && (
                <>
                    <div className="card wizard-result">
                        <span className="title"><CheckIcon size={16} />{t("Position opened")}</span>
                        <span className="text">{t("The order was sent to the exchange. The position record reloads when you close this panel.")}</span>
                    </div>
                    <TextInput label={t("Symbol")} value={context.symbol} readOnly />
                    <TextInput label={t("Direction")} value={position} readOnly />
                    <TextInput label={t("Amount")} value={`${amount} USDT · ${quantity.toFixed(6)} ${asset}`} readOnly classNames={{ input: "mono" }} />
                    <TextInput label={t("Price")} value={formatPrice(data.price, 2)} readOnly classNames={{ input: "mono" }} />
                </>
            )}
        </WizardFrame>
    );
};

export default OpenPendingWizard;
