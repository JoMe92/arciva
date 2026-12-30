"""First screen of the Windows app, before the local server can serve any files."""

from __future__ import annotations

# WebView2 has no access to the app's translations or chosen language on about:blank.
# No image, script or style on this screen may have to wait for the local server.
OPENING = """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Arciva</title>
<style>
body { margin:0; display:grid; place-items:center; min-height:100vh;
       font:16px/1.5 system-ui; color:#1f1e1b; background:#fbf7ef }
main { text-align:center; padding:24px; max-width:32em }
h1 { margin:8px 0 4px; font-size:24px }
p { margin:0 }
small { display:block; min-height:1.5em; margin-top:8px; font-variant-numeric:tabular-nums }
#progress { margin:16px auto 0; width:min(16em,100%); height:6px; border-radius:6px;
            overflow:hidden; background:#8c6a4a33; color:#8c573a }
#progress::before { content:""; display:block; height:100%; width:30%; background:currentColor;
                    border-radius:inherit; animation:loading 1.6s ease-in-out infinite }
@keyframes loading { from { transform:translateX(-100%) } to { transform:translateX(334%) } }
@media(prefers-reduced-motion:reduce) {
  #progress::before { width:100%; animation:none;
    background:repeating-linear-gradient(-45deg,currentColor 0 6px,transparent 6px 12px) }
}
@media(prefers-color-scheme:dark) {
  body { background:#211f1c; color:#fbf7ef }
  #progress { color:#d7ad8a }
}
</style></head>
<body><main>
<svg aria-hidden="true" width="48" height="48" viewBox="0 0 24 24">
<circle cx="12" cy="12" r="11" fill="#f8f0e3" stroke="#8c6a4a" stroke-width="1.2"/>
<ellipse cx="7.5" cy="16.2" rx="4.5" ry="3.4" fill="#a56a4a"/>
<ellipse cx="13" cy="11.4" rx="3.6" ry="2.8" fill="#d7c5a6"/>
<ellipse cx="17.8" cy="7.2" rx="3" ry="2.3" fill="#4a463f"/>
</svg>
<h1>Arciva</h1>
<div hidden aria-hidden="true" id="warning">
<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
     stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
<path d="M12 2 1 21h22Z M12 9v5 M12 17v.1"/>
</svg>
</div>
<p role="status" id="status">Opening your local archive…</p>
<div id="progress" role="progressbar" aria-labelledby="status"></div>
<small aria-hidden="true" id="elapsed"></small>
<script>
const de = navigator.language.toLowerCase().startsWith('de');
document.documentElement.lang = de ? 'de' : 'en';
const message = document.getElementById('status');
if (de) message.textContent = 'Lokales Archiv wird geöffnet…';
const started = performance.now();
const timer = setInterval(() => {
  const seconds = Math.floor((performance.now() - started) / 1000);
  if (seconds >= 2) document.getElementById('elapsed').textContent = seconds + ' s';
}, 1000);
function failed() {
  clearInterval(timer);
  document.getElementById('progress').hidden = true;
  document.getElementById('warning').hidden = false;
  document.getElementById('elapsed').textContent = '';
  message.textContent = de
    ? 'Das Archiv konnte nicht geöffnet werden. Schließe das Fenster und starte Arciva erneut.'
    : 'Could not open the archive. Close the window and restart Arciva.';
}
</script></main></body></html>"""
