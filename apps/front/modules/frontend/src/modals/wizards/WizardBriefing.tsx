import { TextInput } from "@mantine/core";

import { t } from "../../i18n";
import { formatPrice } from "../../utils/format";
import { WizardWarning } from "./WizardFrame";

interface IWizardBriefingProps {
    symbol: string;
    price: number | null;
    warning: string;
}

/** Step 1 of every wizard: symbol, current effective price, the "verify the coin" note */
export const WizardBriefing = ({ symbol, price, warning }: IWizardBriefingProps) => (
    <>
        <TextInput label={t("Symbol")} value={symbol} readOnly />
        <TextInput label={t("Coin price")} description={t("Current effective price")} value={price != null ? formatPrice(price, 2) : "—"} readOnly classNames={{ input: "mono" }} />
        <WizardWarning>{warning}</WizardWarning>
    </>
);

export default WizardBriefing;
