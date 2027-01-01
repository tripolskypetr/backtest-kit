import dayjs from "dayjs";

import { t } from "../../../i18n";
import type { StatusModel } from "../../../model/Status.model";
import { formatMinutes } from "../../../utils/formatMinutes";
import { formatMoney, formatNumber, formatPercent } from "../../../utils/format";
import { getAccrualTotals, getBaseAsset, getClosePrice, getEffectiveAverage, getExecutedPercent, getInvested } from "./statusMath";

/** Markdown of a pending position for Print */
export const statusMarkdown = (data: StatusModel): string => {
    const accruals = getAccrualTotals(data);
    const lines: string[] = [
        `## ${data.symbol} · ${data.strategyName} · ${data.exchangeName}`,
        "",
        `**${t("Position")}:** ${data.position.toUpperCase()}  `,
        `**${t("Signal ID")}:** ${data.signalId}  `,
        `**${t("Entry")}:** ${formatNumber(data.priceOpen)}  `,
        `**${t("Take profit")}:** ${formatNumber(data.priceTakeProfit)}  `,
        `**${t("Stop loss")}:** ${formatNumber(data.priceStopLoss)}  `,
        `**${t("Lifetime")}:** ${formatMinutes(data.minuteEstimatedTime)}  `,
        `**${t("Opened")}:** ${dayjs(data.pendingAt).format("DD.MM.YYYY HH:mm")}  `,
        "",
        `## ${t("Result")}`,
        "",
        `**${t("PNL %")}:** ${formatPercent(data.pnlPercentage)}  `,
        `**${t("PNL $")}:** ${formatMoney(data.pnlCost)}  `,
        `**${t("Close price")}:** ${formatNumber(getClosePrice(data))}  `,
        `**${t("Invested")}:** ${formatNumber(getInvested(data.positionEntries))} $  `,
        `**${t("Entries")}:** ${data.totalEntries}  `,
        `**${t("Multiplier")}:** ${data.multiplier}×  `,
        `**${t("Partials")}:** ${data.totalPartials} · ${getExecutedPercent(data)}%  `,
        `**${t("Peak profit")}:** ${formatPercent(data._peak?.pnlPercentage ?? null)}  `,
        `**${t("Max drawdown")}:** ${formatPercent(data._fall?.pnlPercentage ?? null)}  `,
        "",
    ];
    if (data.positionEntries.length) {
        lines.push(`## ${t("Dollar cost averaging")}`, "", `**${t("Eff. avg")}:** ${formatNumber(getEffectiveAverage(data.positionEntries))} $  `);
        data.positionEntries.forEach((entry, index) => {
            lines.push(`**${t("Rung")} ${index + 1}:** ${formatNumber(entry.price)} · ${formatNumber(entry.cost, 0)} $ · ${dayjs(entry.timestamp).format("DD.MM.YYYY HH:mm")}${entry.note ? ` · ${entry.note}` : ""}  `);
        });
        lines.push("");
    }
    if (data.positionPartials.length) {
        lines.push(`## ${t("Partial exits")}`, "");
        for (const partial of data.positionPartials) {
            lines.push(`**${partial.type} ${partial.percent}%:** ${formatNumber(partial.currentPrice)} · ${t("basis")} ${formatNumber(partial.costBasisAtClose, 0)} $ · ${dayjs(partial.timestamp).format("DD.MM.YYYY HH:mm")}${partial.note ? ` · ${partial.note}` : ""}  `);
        }
        lines.push("");
    }
    if (data.positionAccruals.length) {
        lines.push(`## ${t("Accruals")}`, "", `**${t("Total")}:** ${accruals.asset ? `${accruals.asset} ${getBaseAsset(data.symbol)}` : ""}${accruals.cash ? ` ${formatMoney(accruals.cash, 2, false)}` : ""}  `);
        for (const accrual of data.positionAccruals) {
            lines.push(`**${accrual.type}:** ${accrual.amount} · ${formatNumber(accrual.currentPrice)} · ${dayjs(accrual.timestamp).format("DD.MM.YYYY HH:mm")}${accrual.note ? ` · ${accrual.note}` : ""}  `);
        }
        lines.push("");
    }
    return lines.join("\n");
};

export default statusMarkdown;
