/**
 * Zero-native-dependency lightweight bilingual (CJK + English + JSON/Code)
 * token estimator. Avoids tiktoken/WASM/node-gyp build issues on Windows.
 */
/**
 * Estimate token count for an arbitrary UTF-8 string.
 * - CJK characters: ~0.65 tokens/char
 * - ASCII words: ~1.3 tokens/word (longer words split roughly every 4 chars)
 * - Punctuation/JSON symbols: ~0.45 tokens/symbol
 */
export declare function estimateTokens(text: string): number;
/** Estimate tokens for any JSON-serializable object (e.g. Tool Schema). */
export declare function estimateJsonTokens(value: unknown): {
    chars: number;
    tokens: number;
};
