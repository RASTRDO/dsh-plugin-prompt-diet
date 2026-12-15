/**
 * Built-in plain-Chinese glossary for DeepSeek Harness (DSH) prompt sections,
 * dynamic contexts, pre-step context injections, and built-in tools.
 * Includes smart fallback for unknown / third-party plugin items.
 */
export type GlossaryAdvice = 'cut' | 'keep' | 'optional' | 'caution';
export interface GlossaryEntry {
    title: string;
    description: string;
    advice: GlossaryAdvice;
    isCustom?: boolean;
}
export declare const BUILTIN_GLOSSARY: Readonly<Record<string, GlossaryEntry>>;
export declare const BUILTIN_GLOSSARY_COUNT: number;
/**
 * Resolve plain-Chinese glossary metadata for any prompt block, injection, or tool.
 * Automatically provides smart fallback for unknown / third-party plugin items.
 */
export declare function resolveGlossaryMeta(name: string, fallbackText?: string): GlossaryEntry;
