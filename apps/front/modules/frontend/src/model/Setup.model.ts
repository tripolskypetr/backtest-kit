/** `view/setup_data` */
export interface SetupData {
    config: Record<string, unknown>;
    broker_enabled: boolean;
    dump_enabled: boolean;
    markdown_enabled: boolean;
    memory_enabled: boolean;
    notification_enabled: boolean;
    recent_enabled: boolean;
    report_enabled: boolean;
    state_enabled: boolean;
    storage_enabled: boolean;
    running_mode: "backtest" | "live" | "none";
    enable_long: boolean;
    enable_short: boolean;
}

export default SetupData;
