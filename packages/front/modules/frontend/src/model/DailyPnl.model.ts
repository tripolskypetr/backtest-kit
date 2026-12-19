/**
 * Realized portfolio PNL of one calendar day, built from the closed positions
 * whose close moment falls into that day (local time).
 */
export interface IDailyPnl {
    /** Start of the day in milliseconds (local time) */
    stamp: number;
    /** Sum of pnlCost over the positions closed that day */
    pnl: number;
    /** Running total of `pnl` up to and including this day */
    cumulative: number;
    /** Positions closed that day */
    count: number;
    /** Positions closed with a positive pnlCost */
    wins: number;
    /** Positions closed with a negative pnlCost */
    losses: number;
}

export default IDailyPnl;
