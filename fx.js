/* Re-Rep-Rythm — small UI effects: click ripples, value "bump" pops, page transitions */
(function () {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Ripple on anything button-like
    const rippleSel = '.btn-primary, .btn-secondary, .play-btn, #btn, .maker-lane, .song-item, .upload-label, .mini-track-item';
    document.addEventListener('pointerdown', function (e) {
        if (reduce) return;
        const el = e.target.closest(rippleSel);
        if (!el || el.disabled) return;
        const r = el.getBoundingClientRect();
        const size = Math.max(r.width, r.height) * 2;
        const dot = document.createElement('span');
        dot.className = 'ripple';
        dot.style.width = dot.style.height = size + 'px';
        dot.style.left = (e.clientX - r.left - size / 2) + 'px';
        dot.style.top = (e.clientY - r.top - size / 2) + 'px';
        el.appendChild(dot);
        dot.addEventListener('animationend', function () { dot.remove(); });
    });

    // Pop score / combo / rating numbers whenever their text changes
    function watchBumps() {
        if (reduce) return;
        const targets = document.querySelectorAll('.score-item .value, .player-score');
        const obs = new MutationObserver(function (muts) {
            muts.forEach(function (m) {
                const el = m.target.nodeType === 1 ? m.target : m.target.parentElement;
                if (!el) return;
                el.classList.remove('bump');
                void el.offsetWidth;
                el.classList.add('bump');
            });
        });
        targets.forEach(function (t) { obs.observe(t, { childList: true, characterData: true, subtree: true }); });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchBumps);
    else watchBumps();

    // Fade between pages
    document.addEventListener('click', function (e) {
        if (reduce || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        const a = e.target.closest('a[href]');
        if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
        let url;
        try { url = new URL(a.href, location.href); } catch (_) { return; }
        if (url.origin !== location.origin || (url.pathname === location.pathname && url.hash)) return;
        e.preventDefault();
        document.body.classList.add('leaving');
        setTimeout(function () { location.href = a.href; }, 200);
    });
    window.addEventListener('pageshow', function () { document.body.classList.remove('leaving'); });
})();
