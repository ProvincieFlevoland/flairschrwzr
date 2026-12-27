/**
 * The "te lang" signal: the word count of an onderdeel against its guideline, worked out in code.
 *
 * The guideline is the whole-text word rule in the onderdeel's Structuur instruction ("• Maximaal 100 woorden" for
 * Kern voorstel, "• Maximaal 5 woorden" for Onderwerp), found by `findLengthRules` the same way the backend finds it
 * for the prompt. The count is `countWords` (punctuation and list markers do not count); an untouched instruction of
 * the template in the onderdeel does not count. The signal is shown on its own in the sidebar, so a rewrite suggestion
 * of the AI, accepted or rejected, never takes its place; the AI's own word-limit remark ("Woordenlimiet") is replaced
 * by it, so the two cannot contradict each other.
 */
import { countWords, findLengthRules } from './textCount.js';
import { isTemplatePlaceholderText } from './notaTitle.js';

/** `key` of the signal when it is added to a structuur suggestion's `ruleDetails`. */
export const LENGTH_DETAIL_KEY = 'Te lang';

/** Keys under which the structuur agent reports on the word count itself; the count in code replaces them. */
const AI_WORD_LIMIT_KEY = /^woord(?:en)?(?:limiet|aantal)$/i;

/**
 * @typedef {{ titel?: string, instructie?: string, agent_structuur?: string }} Guideline - one hoofdstuk of the configuration
 * @typedef {{ words: number, limit: number, over: number, message: string }} LengthSignal
 */

/**
 * The guideline: the lowest whole-text word limit in the Structuur instruction, or null when it has none.
 * @param {string|null|undefined} instruction - the onderdeel's `agent_structuur`
 * @returns {number|null}
 */
export function wordLimitOf(instruction) {
    const limits = findLengthRules(instruction || '')
        .filter((r) => r.unit === 'woorden' && !r.per)
        .map((r) => r.limit);
    return limits.length ? Math.min(...limits) : null;
}

const normalised = (s) => String(s || '').replace(/\s+/g, ' ').trim();

/**
 * `text` without the lines that are an untouched instruction of the template (the italic placeholder of a new nota).
 * @param {string} text
 * @param {string} [placeholder] - the onderdeel's `instructie`
 */
export function withoutPlaceholder(text, placeholder = '') {
    const own = normalised(placeholder);
    return String(text || '')
        .split('\n')
        .filter((line) => {
            const n = normalised(line);
            return n && n !== own && !isTemplatePlaceholderText(n);
        })
        .join('\n');
}

/**
 * The signal for `text`, or null when the onderdeel has no word guideline or the text keeps to it.
 * @param {string} text - plain text of the onderdeel, paragraphs on their own lines
 * @param {Guideline|null|undefined} guideline
 * @returns {LengthSignal|null}
 */
export function lengthSignal(text, guideline) {
    const limit = wordLimitOf(guideline?.agent_structuur);
    if (limit == null) return null;
    const words = countWords(withoutPlaceholder(text, guideline?.instructie));
    if (words <= limit) return null;
    const over = words - limit;
    const name = normalised(guideline?.titel);
    const target = name ? `voor ${name}` : 'voor dit onderdeel';
    const message =
        `De tekst is te lang: ${words} woorden. De richtlijn ${target} is maximaal ${limit} woorden. ` +
        `Kort de tekst met ${over} ${over === 1 ? 'woord' : 'woorden'} in.`;
    return { words, limit, over, message };
}

/**
 * Structuur suggestion rows with the AI's word-limit remark replaced by the signal from the count.
 *
 * Only when the onderdeel has a word guideline (otherwise the rows are returned as they are). A row that keeps nothing
 * of the AI to show (no other remark and no rewrite to accept) is left out; the notice in the sidebar stands alone.
 * With a rewrite on offer the signal goes along as the first `ruleDetails` entry (`fromCount: true`), so the
 * suggestion window names it as a reason next to the rewrite.
 * @template {{ source?: string, ruleDetails?: Array<{ key: string, text: string, fromCount?: boolean }>, canAccept?: boolean, explanation?: string }} Row
 * @param {Row[]} rows
 * @param {Guideline|null|undefined} guideline
 * @param {LengthSignal|null} signal - `lengthSignal(...)` for the same onderdeel
 * @returns {Row[]}
 */
export function withLengthSignal(rows, guideline, signal) {
    if (wordLimitOf(guideline?.agent_structuur) == null) return rows;
    const out = [];
    for (const row of rows) {
        if (row.source !== 'structuur') {
            out.push(row);
            continue;
        }
        const before = row.ruleDetails || [];
        const details = before.filter((d) => !AI_WORD_LIMIT_KEY.test(String(d?.key ?? '').trim()));
        if (!details.length && !row.canAccept) continue;
        if (signal) details.unshift({ key: LENGTH_DETAIL_KEY, text: signal.message, fromCount: true });
        const explanation = details.length
            ? details.map((d) => d.text).join('\n\n')
            : before.length
              ? ''
              : row.explanation;
        out.push({ ...row, ruleDetails: details, explanation });
    }
    return out;
}
