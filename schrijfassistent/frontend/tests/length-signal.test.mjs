import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findLengthRules } from '../src/lib/utils/textCount.js';
import { LENGTH_DETAIL_KEY, lengthSignal, withLengthSignal, wordLimitOf } from '../src/lib/utils/lengthSignal.js';

// Same rule cases as backend/tests/test_text_count.py, so the notice and the prompt find the same guideline.
const { length_rules: ruleCases } = JSON.parse(
    readFileSync(new URL('../../dev/fixtures/text-count-cases.json', import.meta.url), 'utf8')
);
const gsNota = JSON.parse(
    readFileSync(new URL('../../dev/fixtures/config/GS-nota-v5.upload.json', import.meta.url), 'utf8')
);
const chapters = Object.values(gsNota)[0].mappen.hoofdstukken;
const chapter = (id) => chapters.find((c) => c.id === id);
const onderwerp = chapter('h1');
const kernvoorstel = chapter('h3');
const alternatieven = chapter('h7');

/** `n` words, in sentences of ten. */
function words(n) {
    const out = [];
    for (let i = 1; i <= n; i++) out.push(i % 10 === 0 ? 'woord.' : 'woord');
    return out.join(' ');
}

test('lengthSignal: shared length-rule cases with the backend', () => {
    for (const c of ruleCases) {
        const found = findLengthRules(c.instruction).map((r) => [r.limit, r.unit, r.per]);
        assert.deepEqual(found, c.rules, c.name);
    }
});

test('lengthSignal: the guideline comes from the Structuur instruction of the onderdeel', () => {
    assert.equal(wordLimitOf(onderwerp.agent_structuur), 5);
    assert.equal(wordLimitOf(kernvoorstel.agent_structuur), 100);
    assert.equal(wordLimitOf(alternatieven.agent_structuur), null);
    assert.equal(wordLimitOf('• Maximaal 120 woorden\n• Maximaal 100 woorden\n• Maximaal 15 woorden per zin'), 100);
});

test('lengthSignal: a text over the guideline gets the notice, with the guideline in it', () => {
    const signal = lengthSignal(words(132), kernvoorstel);
    assert.ok(signal);
    assert.equal(signal.words, 132);
    assert.equal(signal.limit, 100);
    assert.equal(signal.over, 32);
    assert.match(signal.message, /te lang: 132 woorden/);
    assert.match(signal.message, /richtlijn voor Kern voorstel \(aanleiding en doel\) is maximaal 100 woorden/);
    assert.match(signal.message, /met 32 woorden in/);

    const titel = lengthSignal('Toekennen subsidie 4-5 mei comité Flevoland 2024', onderwerp);
    assert.equal(titel?.words, 7);
    assert.match(titel.message, /richtlijn voor Onderwerp is maximaal 5 woorden/);
    assert.equal(lengthSignal(words(101), kernvoorstel)?.message.endsWith('met 1 woord in.'), true);
});

test('lengthSignal: no notice when the text keeps to the guideline', () => {
    assert.equal(lengthSignal(words(100), kernvoorstel), null);
    assert.equal(lengthSignal(words(40), kernvoorstel), null);
    assert.equal(lengthSignal('', kernvoorstel), null);
    assert.equal(lengthSignal('Aanbesteding bouw parkeergarage provinciehuis', onderwerp), null);
    // punctuation and list markers do not count (same count as the backend)
    assert.equal(lengthSignal('Subsidietoekenning – 4-5 mei comité, Flevoland!', onderwerp), null);
    assert.equal(lengthSignal(`1. ${words(50)}\n2. ${words(50)}`, kernvoorstel), null);
});

test('lengthSignal: no notice for an onderdeel without a word guideline', () => {
    assert.equal(lengthSignal(words(400), alternatieven), null);
    assert.equal(lengthSignal(words(400), null), null);
});

test('lengthSignal: an untouched instruction of the template does not count', () => {
    const titel = { ...onderwerp, instructie: 'Schrijf hier een korte, krachtige titel van het onderwerp' };
    assert.equal(lengthSignal(titel.instructie, titel), null);
    assert.equal(lengthSignal(`${titel.instructie}\nAanbesteding bouw parkeergarage`, titel), null);
    assert.equal(lengthSignal(`${titel.instructie}\nToekennen subsidie 4-5 mei comité Flevoland 2024`, titel)?.words, 7);
});

/** A structuur row as `feedbackToSuggestions` makes it. */
function row(ruleDetails, suggested = 'Korte tekst.', canAccept = true) {
    return {
        id: 'agent_structuur-h3-block-h3-0',
        original: words(132),
        suggested,
        explanation: ruleDetails.map((d) => d.text).join('\n\n'),
        source: 'structuur',
        ruleDetails,
        canAccept
    };
}

test('withLengthSignal: the AI word-limit remark is replaced by the count', () => {
    const signal = lengthSignal(words(132), kernvoorstel);
    const [out] = withLengthSignal(
        [row([
            { key: 'Woordenlimiet', text: 'De tekst overschrijdt de grens van 100 woorden.' },
            { key: 'VijfWs', text: "Niet alle 5 W's zijn beantwoord." }
        ])],
        kernvoorstel,
        signal
    );
    assert.deepEqual(out.ruleDetails.map((d) => d.key), [LENGTH_DETAIL_KEY, 'VijfWs']);
    assert.equal(out.ruleDetails[0].text, signal.message);
    assert.equal(out.ruleDetails[0].fromCount, true);
    // the rewrite stays on offer next to the signal
    assert.equal(out.suggested, 'Korte tekst.');
    assert.equal(out.canAccept, true);
    assert.match(out.explanation, /te lang/);
});

test('withLengthSignal: a rewrite without an AI word remark still carries the signal', () => {
    const signal = lengthSignal(words(132), kernvoorstel);
    const [out] = withLengthSignal([row([])], kernvoorstel, signal);
    assert.deepEqual(out.ruleDetails.map((d) => d.key), [LENGTH_DETAIL_KEY]);
});

test('withLengthSignal: no word remark when the count says the text keeps to the guideline', () => {
    const [out] = withLengthSignal(
        [row([
            { key: 'Woordenlimiet', text: 'De tekst overschrijdt de grens van 100 woorden.' },
            { key: 'VijfWs', text: "Niet alle 5 W's zijn beantwoord." }
        ])],
        kernvoorstel,
        null
    );
    assert.deepEqual(out.ruleDetails.map((d) => d.key), ['VijfWs']);
    assert.doesNotMatch(out.explanation, /100 woorden/);
    // a row with only the AI's word remark and no rewrite has nothing left
    assert.deepEqual(
        withLengthSignal([row([{ key: 'Woordenlimiet', text: 'Te veel woorden.' }], '', false)], kernvoorstel, null),
        []
    );
});

test('withLengthSignal: rows stay as they are without a word guideline, and other sources are untouched', () => {
    const rows = [row([{ key: 'Woordenlimiet', text: 'x' }])];
    assert.equal(withLengthSignal(rows, alternatieven, null), rows);
    const b1 = { ...row([]), source: 'b1' };
    assert.deepEqual(withLengthSignal([b1], kernvoorstel, lengthSignal(words(132), kernvoorstel)), [b1]);
});
