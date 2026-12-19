---
title: docs/function/renderMustache
group: docs
---

# renderMustache

```ts
declare function renderMustache(path: string, view?: any): Promise<any>;
```

Renders a Mustache template file with the given view.

The template is read from `path` (relative to the current working directory
or absolute) and cached per path; `mustache` itself is an optional
dependency resolved on the first call. Rendering uses Mustache defaults:
`{{name}}` HTML-escapes the value (`&`, `&lt;`, `&gt;`, `"`, `'`), `{{{name}}}`
inserts it verbatim. Templates that produce plain text or markdown (an LLM
prompt, a report) should use the triple form for free-text values.

## Parameters

| Parameter | Description |
|-----------|-------------|
| `path` | Path of the template file |
| `view` | Values the template refers to (default: `{}`) |
