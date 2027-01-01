import type { FieldValue, ITextField } from "./types";

const getByPath = (data: unknown, path: string): unknown =>
    path.split(".").reduce<unknown>((acc, key) => {
        if (acc == null) {
            return undefined;
        }
        return (acc as Record<string, unknown>)[key];
    }, data);

/** Value of a text field: `compute` wins, otherwise the dotted `name` path */
export const resolveFieldValue = <Data>(field: ITextField<Data>, data: Data): FieldValue => {
    if (field.compute) {
        return field.compute(data);
    }
    if (field.name) {
        const value = getByPath(data, field.name);
        if (value == null) {
            return value as null | undefined;
        }
        if (typeof value === "object") {
            return JSON.stringify(value);
        }
        return value as FieldValue;
    }
    return undefined;
};

export default resolveFieldValue;
