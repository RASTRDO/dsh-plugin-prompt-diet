/**
 * Zero-native-dependency lightweight bilingual (CJK + English + JSON/Code)
 * token estimator. Avoids tiktoken/WASM/node-gyp build issues on Windows.
 */
const CJK_REGEX = /[\u3000-\u303f\u3040-\u309f\u30a0-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uffef]/g;
const ASCII_WORD_REGEX = /[A-Za-z0-9_]+/g;
const PUNCT_SYMBOL_REGEX = /[^\s\u3000-\u303f\u3040-\u309f\u30a0-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uffefA-Za-z0-9_]/g;
/**
 * Estimate token count for an arbitrary UTF-8 string.
 * - CJK characters: ~0.65 tokens/char
 * - ASCII words: ~1.3 tokens/word (longer words split roughly every 4 chars)
 * - Punctuation/JSON symbols: ~0.45 tokens/symbol
 */
export function estimateTokens(text) {
    if (!text)
        return 0;
    const cjkMatches = text.match(CJK_REGEX);
    const cjkCount = cjkMatches ? cjkMatches.length : 0;
    const wordMatches = text.match(ASCII_WORD_REGEX);
    let wordTokens = 0;
    if (wordMatches) {
        for (const w of wordMatches) {
            if (w.length <= 4)
                wordTokens += 1;
            else
                wordTokens += Math.ceil(w.length / 4) * 1.1;
        }
    }
    const punctMatches = text.match(PUNCT_SYMBOL_REGEX);
    const punctCount = punctMatches ? punctMatches.length : 0;
    const total = cjkCount * 0.65 + wordTokens + punctCount * 0.45;
    return Math.max(1, Math.round(total));
}
/** Estimate tokens for any JSON-serializable object (e.g. Tool Schema). */
export function estimateJsonTokens(value) {
    if (value === undefined || value === null)
        return { chars: 0, tokens: 0 };
    const serialized = typeof value === 'string' ? value : JSON.stringify(value);
    if (!serialized)
        return { chars: 0, tokens: 0 };
    return {
        chars: serialized.length,
        tokens: estimateTokens(serialized),
    };
}
//# sourceMappingURL=token-estimator.js.map