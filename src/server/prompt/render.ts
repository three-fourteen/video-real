/** Placeholders a template may use. Unknown ones are rejected on save. */
export const TEMPLATE_VARS = ["room", "camera", "keep", "lighting", "transition"] as const;
export type TemplateVar = (typeof TEMPLATE_VARS)[number];
export type TemplateVars = Record<TemplateVar, string>;

const PLACEHOLDER = /\{\{\s*([a-zA-Z_]+)\s*\}\}/g;

/** Returns the placeholders used by a template that the compiler doesn't know. */
export function unknownPlaceholders(template: string): string[] {
  const known = new Set<string>(TEMPLATE_VARS);
  return [...new Set([...template.matchAll(PLACEHOLDER)].map((m) => m[1]).filter((v) => !known.has(v)))];
}

/** Fills `{{var}}` placeholders and tidies the spacing left by empty clauses. */
export function renderTemplate(template: string, vars: TemplateVars): string {
  const bad = unknownPlaceholders(template);
  if (bad.length) throw new Error(`Variables desconocidas en la plantilla: ${bad.join(", ")}`);
  return template
    .replace(PLACEHOLDER, (_, name: TemplateVar) => vars[name])
    .replace(/\s+/g, " ")
    .replace(/\s+([.,;])/g, "$1")
    .replace(/([.,;])\1+/g, "$1")
    .trim();
}
