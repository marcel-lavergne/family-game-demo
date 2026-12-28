// Pour les tests : un hasard rejouable à partir d'une graine (FNV-1a puis mulberry32), le même que
// hasardDepuis de v2 (src/games/hasard.js), que la démo n'a pas.
export function hasardDepuis(graine) {
  let etat = 0x811c9dc5;
  for (const caractere of String(graine)) {
    etat ^= caractere.codePointAt(0);
    etat = Math.imul(etat, 0x01000193) >>> 0;
  }
  return () => {
    etat = (etat + 0x6d2b79f5) >>> 0;
    let t = etat;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
