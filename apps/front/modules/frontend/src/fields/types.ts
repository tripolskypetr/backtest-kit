export type FieldValue = string | number | boolean | null | undefined;

export type FieldTone = "profit" | "loss" | "long" | "short" | "warn" | "accent";

/** One read-only value of a detail view (Mantine TextInput anatomy) */
export interface ITextField<Data> {
    type: "text";
    /** Dotted path into the data when no `compute` is given */
    name?: string;
    title?: string;
    compute?: (data: Data) => FieldValue;
    /** Monospace value (ids, timestamps, numbers) */
    mono?: boolean;
    /** Colour of the value; when omitted the view derives it from `name` and the value */
    tone?: (data: Data) => FieldTone | undefined;
    /** Copy button in the right section */
    copy?: boolean;
    /** Arrow in the right section; `action` runs on click */
    link?: boolean;
    /** Grid columns taken by the field */
    span?: number;
    /** Click opens something (a modal, a page) */
    action?: (data: Data) => void;
    isVisible?: (data: Data) => boolean;
    /** Skipped by Print / Copy (markdown export) */
    noPrint?: boolean;
}

/** Markdown block spanning the whole grid (notes) */
export interface IMarkdownField<Data> {
    type: "markdown";
    compute: (data: Data) => FieldValue;
    isVisible?: (data: Data) => boolean;
    noPrint?: boolean;
}

/** Partials / entries / accruals of the public row (`partials`, `entries`, `accruals`) */
export interface IHistoryField {
    type: "history";
}

/** fieldset + legend with a grid of fields */
export interface IGroupField<Data> {
    type: "group";
    title?: string;
    fields: FieldDescriptor<Data>[];
    /** Force a single column (Timestamps on mobile) */
    columns?: 1 | 2;
    isVisible?: (data: Data) => boolean;
    noPrint?: boolean;
}

export type FieldDescriptor<Data> = ITextField<Data> | IMarkdownField<Data> | IHistoryField | IGroupField<Data>;
