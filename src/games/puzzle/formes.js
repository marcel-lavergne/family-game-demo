// Les formes des pièces du puzzle, sans dessin : chaque côté d'une pièce est plat, à tenon ou à creux.
// Le hasard vient d'ailleurs (Math.random, ou un hasard rejouable, comme hasardDepuis des tests, pour retirer les mêmes formes).
// Rien n'est stocké ni envoyé : les données du duel ne changent pas.

export const PLAT  = 'plat';
export const TENON = 'tenon';
export const CREUX = 'creux';

const OPPOSE = { [TENON]: CREUX, [CREUX]: TENON };

// Les côtés de chaque pièce d'un puzzle de colonnes × lignes, [{ haut, droite, bas, gauche }], rangés
// comme les id de PuzzleGame : la pièce de la colonne c, ligne l est à l'indice l * colonnes + c.
// - hasard : () => nombre dans [0, 1[ ; un tirage par côté intérieur, dans l'ordre des pièces (droite puis bas).
// Le bord du puzzle est plat ; à l'intérieur, chaque côté est un tenon face au creux de sa voisine.
export function tirerFormes(colonnes, lignes, hasard = Math.random) {
  const pieces = Array.from({ length: colonnes * lignes }, () => ({ haut: PLAT, droite: PLAT, bas: PLAT, gauche: PLAT }));
  const tirer = () => (hasard() < 0.5 ? TENON : CREUX);
  for (let l = 0; l < lignes; l++) {
    for (let c = 0; c < colonnes; c++) {
      const piece = pieces[l * colonnes + c];
      if (c + 1 < colonnes) {
        piece.droite = tirer();
        pieces[l * colonnes + c + 1].gauche = OPPOSE[piece.droite];
      }
      if (l + 1 < lignes) {
        piece.bas = tirer();
        pieces[(l + 1) * colonnes + c].haut = OPPOSE[piece.bas];
      }
    }
  }
  return pieces;
}
