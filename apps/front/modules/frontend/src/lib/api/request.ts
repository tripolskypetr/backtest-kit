import { randomString } from "functools-kit";
import { CC_CLIENT_ID, CC_SERVICE_NAME, CC_USER_ID } from "../../config/params";

interface IEnvelope<T> {
    status: "ok" | "error";
    data?: T;
    error?: string;
}

/**
 * POST to the backend with the request envelope every route expects
 * (`clientId`, `serviceName`, `userId`, `requestId`). The backend answers
 * HTTP 200 with `{ status, data | error }`; an `error` status is thrown.
 */
export const request = async <T = unknown>(
    url: string,
    body: Record<string, unknown> = {},
): Promise<T> => {
    const response = await fetch(url, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            clientId: CC_CLIENT_ID,
            serviceName: CC_SERVICE_NAME,
            userId: CC_USER_ID,
            requestId: randomString(),
            ...body,
        }),
    });
    if (!response.ok) {
        throw new Error(`${url} ${response.status} ${response.statusText}`);
    }
    const envelope: IEnvelope<T> = await response.json();
    if (envelope.status === "error" || envelope.error) {
        throw new Error(envelope.error || `${url} request failed`);
    }
    return envelope.data as T;
};

export default request;
