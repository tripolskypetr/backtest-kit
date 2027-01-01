import { TextInput } from "@mantine/core";
import type { IPublicSignalRow } from "backtest-kit";

import ioc from "../../../lib";
import { t } from "../../../i18n";
import { useIsMobile } from "../../../app/useIsMobile";
import { CloseIcon } from "../../../app/icons";
import { IconButton } from "../../../widgets/common/IconButton";
import { Dialog } from "../../../modals/Dialog";
import { formatPrice } from "../../../utils/format";

interface IChartInfoDialogProps {
    signal: IPublicSignalRow;
    onClose: () => void;
}

/** Price chart › Info: the pending signal as read-only fields, "Show details" opens the signal modal */
export const ChartInfoDialog = ({ signal, onClose }: IChartInfoDialogProps) => {
    const isMobile = useIsMobile();
    const positionLabel = signal.position === "long" ? `LONG (${t("profit on rise")})` : `SHORT (${t("profit on fall")})`;
    const positionColor = signal.position === "long" ? "var(--long)" : "var(--short)";
    return (
        <Dialog
            title={t("Info")}
            width={440}
            onClose={onClose}
            actions={
                <button className="btn" type="button" onClick={onClose} style={{ flex: 1, justifyContent: "center" }}>
                    {t("Back")}
                </button>
            }
        >
            {!isMobile && (
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ flex: 1 }} />
                    <button
                        className="btn"
                        type="button"
                        onClick={() => {
                            onClose();
                            ioc.modalService.pickSignal(signal.id);
                        }}
                    >
                        {t("Show details")}
                    </button>
                    <IconButton label={t("Close")} onClick={onClose}>
                        <CloseIcon />
                    </IconButton>
                </div>
            )}
            <TextInput label={t("Symbol")} value={signal.symbol} readOnly />
            <TextInput label={t("Position")} value={positionLabel} readOnly styles={{ input: { color: positionColor } }} />
            <TextInput label={t("Entry")} value={formatPrice(signal.priceOpen, 2)} readOnly />
            <TextInput label={t("Take profit")} value={formatPrice(signal.priceTakeProfit, 2)} readOnly styles={{ input: { color: "var(--profit)" } }} />
            <TextInput label={t("Stop loss")} value={formatPrice(signal.priceStopLoss, 2)} readOnly styles={{ input: { color: "var(--loss)" } }} />
            {isMobile && (
                <button
                    className="btn"
                    type="button"
                    style={{ justifyContent: "center" }}
                    onClick={() => {
                        onClose();
                        ioc.modalService.pickSignal(signal.id);
                    }}
                >
                    {t("Show details")}
                </button>
            )}
        </Dialog>
    );
};

export default ChartInfoDialog;
