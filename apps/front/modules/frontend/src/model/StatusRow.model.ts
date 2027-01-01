/** One active signal as `view/status_list` returns it (left column of Pending Status) */
export interface IStatusRow {
    id: string;
    symbol: string;
    strategyName: string;
    exchangeName: string;
    frameName?: string;
    position?: "long" | "short";
    status?: string;
    [key: string]: unknown;
}

export default IStatusRow;
