// Disposition du puzzle : taille des pièces, place du plateau et cases de départ des pièces.
// Fonctions pures (aucun DOM, aucun état React) pour être testées à toutes les tailles d'écran.

// Une copie de la liste, mélangée (Fisher-Yates) avec ce hasard. La démo n'a pas le hasard.js de v2 :
// c'est la même fonction, gardée ici.
export function melanger(liste, hasard) {
  const copie = [...liste];
  for (let i = copie.length - 1; i > 0; i--) {
    const j = Math.floor(hasard() * (i + 1));
    [copie[i], copie[j]] = [copie[j], copie[i]];
  }
  return copie;
}

export const ECART = 6;          // px entre deux pièces, et entre une pièce et le plateau ou le bord
export const TAILLE_MIN = 16;    // largeur minimale d'une pièce, en px
export const PART_PLATEAU = 0.72; // le plateau occupe au plus 72 % de la largeur et de la hauteur

// Les cases libres d'une grille qui couvre le canevas, hors du plateau (élargi de ECART).
// margeX et margeY : ce qui dépasse d'une pièce de chaque côté (les tenons de PZ2b) ; une case
// réserve la pièce et ses marges, mais rend le coin haut gauche de la pièce elle-même.
export function casesLibres({ largeur, hauteur, plateau, pieceW, pieceH, margeX = 0, margeY = 0 }) {
  const { boardL, boardT, boardW, boardH } = plateau;
  const boiteW = pieceW + 2 * margeX, boiteH = pieceH + 2 * margeY;
  const cases = [];
  for (let y = ECART; y + boiteH <= hauteur - ECART; y += boiteH + ECART) {
    for (let x = ECART; x + boiteW <= largeur - ECART; x += boiteW + ECART) {
      const surPlateau =
        x + boiteW > boardL - ECART &&
        x          < boardL + boardW + ECART &&
        y + boiteH > boardT - ECART &&
        y          < boardT + boardH + ECART;
      if (!surPlateau) cases.push({ x: x + margeX, y: y + margeY });
    }
  }
  return cases;
}

// Une disposition pour une largeur de pièce et une place du plateau :
// « centre » (comme avant PZ1) ou « haut » (les pièces en bande dessous).
function essayer({ largeur, hauteur, cols, rows, ratioImage, margeTenon }, pieceW, position) {
  const pieceH = Math.max(Math.round(pieceW * ratioImage), 8);
  const boardW = pieceW * cols, boardH = pieceH * rows;
  const boardL = Math.round((largeur - boardW) / 2);
  const boardT = position === 'haut' ? ECART : Math.round((hauteur - boardH) / 2);
  const plateau = { boardL, boardT, boardW, boardH };
  const margeX = Math.ceil(pieceW * margeTenon), margeY = Math.ceil(pieceH * margeTenon);
  const cases = casesLibres({ largeur, hauteur, plateau, pieceW, pieceH, margeX, margeY });
  return { ...plateau, pieceW, pieceH, position, cases };
}

// La disposition de départ : la plus grande taille de pièce pour laquelle chaque pièce a sa case.
// On part de la taille d'avant PZ1 (plateau à 72 %) et on rapetisse le plateau et les pièces, plateau
// centré ou en haut ; à taille égale, le plateau reste centré. Si même TAILLE_MIN ne suffit pas
// (canevas minuscule), on rend la disposition centrée à TAILLE_MIN, et des pièces partageront une case.
// margeTenon : part de la pièce qui dépasse de chaque côté (0 aujourd'hui ; PZ2b la fixera).
export function calculerDisposition({
  largeur, hauteur, cols, rows,
  ratioImage = 1, nbPieces = cols * rows, margeTenon = 0,
}) {
  const entree = { largeur, hauteur, cols, rows, ratioImage, margeTenon };
  const parLargeur = Math.floor(largeur * PART_PLATEAU / cols);
  const parHauteur = Math.floor((hauteur * PART_PLATEAU / rows) / ratioImage);
  const depart = Math.max(Math.min(parLargeur, parHauteur), TAILLE_MIN);

  let meilleure = null;
  for (const position of ['centre', 'haut']) {
    for (let pieceW = depart; pieceW >= TAILLE_MIN; pieceW--) {
      if (meilleure && pieceW <= meilleure.pieceW) break;
      const d = essayer(entree, pieceW, position);
      if (d.cases.length >= nbPieces) { meilleure = d; break; }
    }
  }
  const d = meilleure ?? essayer(entree, TAILLE_MIN, 'centre');

  const slotCenters = {};
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      slotCenters[r * cols + c] = {
        cx: d.boardL + c * d.pieceW + d.pieceW / 2,
        cy: d.boardT + r * d.pieceH + d.pieceH / 2,
      };
  return { canvasW: largeur, canvasH: hauteur, ...d, slotCenters };
}

// Chaque pièce reçoit une case différente, tirée au hasard (poolX, poolY : coin haut gauche).
// S'il y a moins de cases que de pièces (repli de calculerDisposition), on recommence la liste.
export function disperserPieces(pieces, cases, hasard = Math.random) {
  const melangees = melanger(cases, hasard);
  return pieces.map((p, i) => {
    const c = melangees[i % Math.max(melangees.length, 1)];
    return { ...p, poolX: c?.x ?? ECART, poolY: c?.y ?? ECART };
  });
}

// Une pièce lâchée hors d'une case, en (nx, ny) (coin haut gauche) : gardée dans le canevas et, si elle
// touche le plateau, poussée vers le bord le plus proche. Comme avant PZ1, sauf qu'un côté sans place
// (plateau en haut, par exemple) est sauté : la pièce y serait revenue sur le plateau.
export function repousserHorsDuPlateau(nx, ny, layout) {
  const { pieceW, pieceH, boardL, boardT, boardW, boardH, canvasW, canvasH } = layout;
  const borner = (x, y) => [Math.max(0, Math.min(x, canvasW - pieceW)), Math.max(0, Math.min(y, canvasH - pieceH))];
  [nx, ny] = borner(nx, ny);
  const mg = 2;
  if (nx + pieceW > boardL - mg && nx < boardL + boardW + mg &&
      ny + pieceH > boardT - mg && ny < boardT + boardH + mg) {
    const cotes = [
      { d: Math.abs(nx + pieceW - boardL),    place: boardL - pieceW - 3 >= 0,                   x: boardL - pieceW - 3, y: ny },
      { d: Math.abs(nx - (boardL + boardW)),  place: boardL + boardW + 3 + pieceW <= canvasW,    x: boardL + boardW + 3, y: ny },
      { d: Math.abs(ny + pieceH - boardT),    place: boardT - pieceH - 3 >= 0,                   x: nx, y: boardT - pieceH - 3 },
      { d: Math.abs(ny - (boardT + boardH)),  place: boardT + boardH + 3 + pieceH <= canvasH,    x: nx, y: boardT + boardH + 3 },
    ];
    const possibles = cotes.filter((c) => c.place);
    // Aucun côté n'a de place (canevas minuscule) : on garde l'ordre d'avant.
    const choisi = (possibles.length ? possibles : cotes).reduce((a, b) => (b.d < a.d ? b : a));
    [nx, ny] = borner(choisi.x, choisi.y);
  }
  return { x: nx, y: ny };
}
