import { ttl } from "../../../utils/ttl";
import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import ExplorerHelperService from "../helpers/ExplorerHelperService";
import { request } from "../../api/request";
import type { ExplorerFile, ExplorerMap, ExplorerNode } from "../../../model/Explorer.model";

const TTL_TIMEOUT = 45_000;

export class ExplorerMockService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);
    private readonly explorerHelperService = inject<ExplorerHelperService>(TYPES.explorerHelperService);

    public getFolderTree = ttl(async (): Promise<ExplorerNode[]> => {
        this.loggerService.log("explorerMockService getFolderTree");
        return await request("/api/v1/explorer_mock/tree");
    }, { timeout: TTL_TIMEOUT });

    public getFolderMap = ttl(async (): Promise<ExplorerMap> => {
        this.loggerService.log("explorerMockService getFolderMap");
        const result: ExplorerMap = {};
        const folderTree = await this.getFolderTree();
        for (const node of this.explorerHelperService.deepFlat(folderTree)) {
            result[node.id] = node;
        }
        return result;
    }, { timeout: TTL_TIMEOUT });

    public getFileContent = async (path: string): Promise<string> => {
        this.loggerService.log("explorerMockService getFileContent", { path });
        return await request("/api/v1/explorer_mock/node", { path });
    };

    public getFileInfo = async (id: string): Promise<ExplorerFile> => {
        this.loggerService.log("explorerMockService getFileInfo", { id });
        const map = await this.getFolderMap();
        const value = map[id];
        if (!value) {
            throw new Error(`explorerMockService getFileInfo file not found id=${id}`);
        }
        if (value.type !== "file") {
            throw new Error(`explorerMockService getFileInfo not a file id=${id} type=${value.type}`);
        }
        return value;
    };

    public clear = () => {
        this.loggerService.log("explorerMockService clear");
        this.getFolderTree.clear();
        this.getFolderMap.clear();
    };
}

export default ExplorerMockService;
