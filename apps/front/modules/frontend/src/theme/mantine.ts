import { createTheme, type CSSVariablesResolver, type MantineColorsTuple } from "@mantine/core";

const accent: MantineColorsTuple = [
    "#eef0ff",
    "#dce0ff",
    "#c5cbff",
    "#a5b0ff",
    "#8e9bff",
    "#7c8cff",
    "#6b7beb",
    "#5a69d1",
    "#4a58b3",
    "#3b4796",
];

/** Mantine only styles the fields/forms and overlays; everything else is the token CSS */
export const mantineTheme = createTheme({
    fontFamily: '"Intel One Mono", ui-monospace, monospace',
    fontFamilyMonospace: '"Intel One Mono", ui-monospace, monospace',
    primaryColor: "accent",
    primaryShade: 5,
    colors: {
        accent,
    },
    defaultRadius: 4,
    radius: {
        xs: "4px",
        sm: "6px",
        md: "8px",
        lg: "12px",
        xl: "14px",
    },
    fontSizes: {
        xs: "11.5px",
        sm: "13px",
        md: "14px",
        lg: "16px",
        xl: "18px",
    },
    headings: {
        fontFamily: '"Intel One Mono", ui-monospace, monospace',
        fontWeight: "700",
    },
    components: {
        TextInput: { defaultProps: { size: "sm", radius: 4 } },
        NumberInput: { defaultProps: { size: "sm", radius: 4 } },
        Select: { defaultProps: { size: "sm", radius: 4 } },
        Textarea: { defaultProps: { size: "sm", radius: 4 } },
        Fieldset: { defaultProps: { radius: 4 } },
    },
});

/** Dark scheme variables mapped onto the design tokens */
export const cssVariablesResolver: CSSVariablesResolver = () => ({
    variables: {},
    light: {},
    dark: {
        "--mantine-color-body": "#0b0e14",
        "--mantine-color-text": "#e6eaf2",
        "--mantine-color-dimmed": "#a3acbf",
        "--mantine-color-placeholder": "#7c869c",
        "--mantine-color-anchor": "#7c8cff",
        "--mantine-color-default": "#151b27",
        "--mantine-color-default-hover": "#1a2234",
        "--mantine-color-default-color": "#e6eaf2",
        "--mantine-color-default-border": "#2b3649",
        "--mantine-color-dark-6": "#121722",
        "--mantine-color-dark-7": "#0e121a",
        "--mantine-color-dark-8": "#0b0e14",
        "--mantine-color-dark-4": "#2b3649",
        "--mantine-color-dark-5": "#232c3b",
        "--mantine-color-error": "#ff7b7b",
    },
});
