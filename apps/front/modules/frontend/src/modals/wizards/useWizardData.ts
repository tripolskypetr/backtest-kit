import ioc from "../../lib";
import { useAsync } from "../../hooks/useAsync";
import type { IControlContext } from "../../lib/services/base/ModalService";
import type { ControlStatusModel } from "../../model/ControlStatus.model";

export interface IWizardData {
    price: number;
    status: ControlStatusModel;
}

/** Briefing data of every wizard: `control_average_price` and `control_status` of the strategy */
export const useWizardData = (context: IControlContext) => {
    const strategyContext = { strategyName: context.strategyName, exchangeName: context.exchangeName };
    return useAsync<IWizardData>(async () => {
        const [price, status] = await Promise.all([
            ioc.controlViewService.getAveragePrice(context.symbol, strategyContext),
            ioc.controlViewService.getStrategyStatus(context.symbol, strategyContext),
        ]);
        return { price, status };
    }, [context.symbol, context.strategyName, context.exchangeName]);
};

/** After a commit the panel re-reads `control_status`; the cache is dropped so the next read is fresh */
export const afterCommit = () => {
    ioc.controlViewService.getStrategyStatus.clear();
    ioc.controlViewService.getAveragePrice.clear();
};

export default useWizardData;
