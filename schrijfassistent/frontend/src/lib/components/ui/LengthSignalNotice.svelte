<script>
    /**
     * "Te lang" notice for one onderdeel: the word count against the guideline (see utils/lengthSignal.js).
     * Shown apart from the AI's suggestions, so a rewrite suggestion never takes its place.
     */
    /** @type {{ words: number, limit: number, over: number, message: string }} */
    export let signal;
</script>

<div
    class="length-signal-notice"
    role="status"
    data-length-signal
    style="padding: 10px; background: var(--sa-color-yellow-bg); border-radius: 6px; border-left: 3px solid var(--sa-color-yellow);"
>
    <div style="font-size: 0.7rem; font-weight: 700; color: var(--sa-warn-text); margin-bottom: 2px; display: flex; align-items: center; gap: 4px;">
        <i class="ph-bold ph-warning-circle" aria-hidden="true"></i> Te lang
    </div>
    <div style="font-size: 0.82rem; line-height: 1.5; color: var(--sa-text-main);">
        {signal.message}
    </div>
</div>
