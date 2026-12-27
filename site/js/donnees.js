/* Ouverture des paquets de données (voir tools/emballe.py). */
(() => {
  "use strict";
  const R = (window.RETRO = window.RETRO || {});

  const octets = (b64) => {
    const s = atob(b64);
    const a = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
    return a;
  };

  R.degonfle = async (b64) => {
    const flux = new Blob([octets(b64)]).stream().pipeThrough(new DecompressionStream("gzip"));
    return new Response(flux).arrayBuffer();
  };

  /** Rend l'en-tête JSON, augmenté de `T` : les tableaux typés du paquet. */
  R.ouvre = async (nom) => {
    const buf = await R.degonfle(R[nom]);
    R[nom] = null;
    const n = new DataView(buf).getUint32(0, true);
    const tete = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
    const T = {};
    for (const [k, [type, debut, long]] of Object.entries(tete.$)) T[k] = new window[type](buf, 4 + n + debut, long);
    delete tete.$;
    tete.T = T;
    return tete;
  };
})();
