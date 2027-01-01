/** One strategy run as `global/backtest_list` and `global/live_list` return it */
export interface IRunRow {
    id: string;
    symbol: string;
    strategyName: string;
    exchangeName: string;
    frameName: string;
    status: string;
}

export default IRunRow;
