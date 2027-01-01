import { ttl } from "../../../utils/ttl";
import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import ExplorerMockService from "../mock/ExplorerMockService";
import ExplorerHelperService from "../helpers/ExplorerHelperService";
import { request } from "../../api/request";
import { CC_ENABLE_MOCK } from "../../../config/params";
import type { ExplorerFile, ExplorerMap, ExplorerNode } from "../../../model/Explorer.model";

const TTL_TIMEOUT = 45_000;

export class ExplorerViewService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);
    private readonly explorerMockService = inject<ExplorerMockService>(TYPES.explorerMockService);
    private readonly explorerHelperService = inject<ExplorerHelperService>(TYPES.explorerHelperService);

    public getFolderTree = ttl(async (): Promise<ExplorerNode[]> => {
        this.loggerService.log("explorerViewService getFolderTree");
        if (CC_ENABLE_MOCK) {
            return await this.explorerMockService.getFolderTree();
        }
        return await request("/api/v1/explorer_view/tree");
    }, { timeout: TTL_TIMEOUT });

    public getFolderMap = ttl(async (): Promise<ExplorerMap> => {
        this.loggerService.log("explorerViewService getFolderMap");
        if (CC_ENABLE_MOCK) {
            return await this.explorerMockService.getFolderMap();
        }
        const result: ExplorerMap = {};
        const folderTree = await this.getFolderTree();
        for (const node of this.explorerHelperService.deepFlat(folderTree)) {
            result[node.id] = node;
        }
        return result;
    }, { timeout: TTL_TIMEOUT });

    public getFileContent = async (path: string): Promise<string> => {
        this.loggerService.log("explorerViewService getFileContent", { path });
        if (CC_ENABLE_MOCK) {
            return await this.explorerMockService.getFileContent(path);
        }
        return await request("/api/v1/explorer_view/node", { path });
    };

    /** Link of the file download endpoint; it serves files relative to the dump folder, so the root segment goes */
    public getDownloadUrl = (path: string): string =>
        `/api/v1/file/download/${path.replace(/^dump[\\/]/, "").split("/").map(encodeURIComponent).join("/")}`;

    public getFileInfo = async (id: string): Promise<ExplorerFile> => {
        this.loggerService.log("explorerViewService getFileInfo", { id });
        if (CC_ENABLE_MOCK) {
            return await this.explorerMockService.getFileInfo(id);
        }
        const map = await this.getFolderMap();
        const value = map[id];
        if (!value) {
            throw new Error(`explorerViewService getFileInfo file not found id=${id}`);
        }
        if (value.type !== "file") {
            throw new Error(`explorerViewService getFileInfo not a file id=${id} type=${value.type}`);
        }
        return value;
    };

    public clear = () => {
        this.loggerService.log("explorerViewService clear");
        if (CC_ENABLE_MOCK) {
            this.explorerMockService.clear();
        }
        this.getFolderTree.clear();
        this.getFolderMap.clear();
    };
}

export default ExplorerViewService;
