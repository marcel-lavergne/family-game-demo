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
// Ce qui dépasse d'une pièce de chaque côté (un tenon, PZ2b), en part du plus petit côté de la pièce.
export const MARGE_TENON = 0.2;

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

// Ce qu'une pièce réserve autour d'elle, en px : marge du côté d'un tenon, rien du côté d'un creux ou d'un
// plat (ils ne dépassent pas de la pièce). tenons : { haut, droite, bas, gauche }, vrai pour un tenon.
export function margesDe(tenons, marge) {
  return {
    haut: tenons.haut ? marge : 0, droite: tenons.droite ? marge : 0,
    bas: tenons.bas ? marge : 0, gauche: tenons.gauche ? marge : 0,
  };
}

// Les cases des pièces rangées en bandes, dans l'ordre de tenons (une case par pièce, cases[i] pour la
// pièce i), hors du plateau élargi de ECART. Chaque pièce ne réserve sa marge que du côté de ses tenons :
// deux voisines d'une bande sont à ECART l'une de l'autre, plus la marge de chaque tenon qui leur fait face ;
// une bande est haute de la pièce, plus la marge si l'une de ses pièces a un tenon en haut (en bas). Pour que
// des bandes s'en passent, les pièces sont rangées par tenon en haut et en bas (sans, en haut, en bas, les deux),
// dans leur ordre à l'intérieur de chaque groupe. null si toutes les pièces ne tiennent pas dans le canevas.
function rangerEnBandes({ largeur, hauteur, plateau, pieceW, pieceH, marge, tenons }) {
  const { boardL, boardT, boardW, boardH } = plateau;
  const toutes = tenons.map((t) => margesDe(t, marge));
  const groupe = (k) => (toutes[k].haut ? 1 : 0) + (toutes[k].bas ? 2 : 0);
  const ordre = toutes.map((_m, k) => k).sort((p, q) => groupe(p) - groupe(q)); // sort est stable
  const marges = ordre.map((k) => toutes[k]);
  const cases = [];
  let i = 0;
  for (let y = ECART; i < marges.length;) {
    // Le plateau est évité en prenant la bande la plus haute possible : la vraie n'est jamais plus haute.
    const pleine = y + pieceH + 2 * marge;
    if (y + pieceH > hauteur - ECART) return null;
    const coupee = pleine > boardT - ECART && y < boardT + boardH + ECART;
    const segments = coupee
      ? [[ECART, boardL - ECART], [boardL + boardW + ECART, largeur - ECART]]
      : [[ECART, largeur - ECART]];
    const bande = [];
    for (const [debut, fin] of segments) {
      for (let x = debut; i < marges.length;) {
        const m = marges[i];
        const largeurCase = m.gauche + pieceW + m.droite;
        if (x + largeurCase > fin) break;
        bande.push({ i, x: x + m.gauche });
        x += largeurCase + ECART;
        i += 1;
      }
    }
    const haut = Math.max(0, ...bande.map((b) => marges[b.i].haut));
    const bas = Math.max(0, ...bande.map((b) => marges[b.i].bas));
    if (bande.length && y + haut + pieceH + bas > hauteur - ECART) return null;
    for (const b of bande) cases[ordre[b.i]] = { x: b.x, y: y + haut };
    y += bande.length ? haut + pieceH + bas + ECART : pieceH + ECART;
  }
  return cases;
}

// Une disposition pour une largeur de pièce et une place du plateau :
// « centre » (comme avant PZ1) ou « haut » (les pièces en bande dessous).
// Avec tenons (un par pièce, dans l'ordre des pièces), si la grille de cases qui réservent une marge des
// quatre côtés ne suffit pas, les pièces sont rangées en bandes (rangerEnBandes) : cases rend alors une case
// par pièce, dans le même ordre, et parPiece vaut vrai.
function essayer({ largeur, hauteur, cols, rows, ratioImage, margeTenon, tenons, nbPieces }, pieceW, position) {
  const pieceH = Math.max(Math.round(pieceW * ratioImage), 8);
  const boardW = pieceW * cols, boardH = pieceH * rows;
  const boardL = Math.round((largeur - boardW) / 2);
  const boardT = position === 'haut' ? ECART : Math.round((hauteur - boardH) / 2);
  const plateau = { boardL, boardT, boardW, boardH };
  // Une seule marge, prise sur le plus petit côté : un tenon a la même taille sur les quatre côtés.
  const marge = Math.ceil(Math.min(pieceW, pieceH) * margeTenon);
  const cases = casesLibres({ largeur, hauteur, plateau, pieceW, pieceH, margeX: marge, margeY: marge });
  if (cases.length >= nbPieces || !tenons) return { ...plateau, pieceW, pieceH, marge, position, cases, parPiece: false };
  const enBandes = rangerEnBandes({ largeur, hauteur, plateau, pieceW, pieceH, marge, tenons });
  return { ...plateau, pieceW, pieceH, marge, position, cases: enBandes ?? cases, parPiece: !!enBandes };
}

// La disposition de départ : la plus grande taille de pièce pour laquelle chaque pièce a sa case.
// On part de la taille d'avant PZ1 (plateau à 72 %) et on rapetisse le plateau et les pièces, plateau
// centré ou en haut ; à taille égale, le plateau reste centré. Si même TAILLE_MIN ne suffit pas
// (canevas minuscule), on rend la disposition centrée à TAILLE_MIN, et des pièces partageront une case.
// margeTenon : part du plus petit côté de la pièce qui dépasse de chaque côté (0 par défaut ; le jeu passe
// MARGE_TENON). La marge est rendue en px (marge) ; chaque case réserve la pièce et ses tenons.
// tenons (facultatif) : pour chaque pièce, dans l'ordre où le jeu les range, { haut, droite, bas, gauche },
// vrai pour un tenon. Sans tenons, chaque case réserve la marge des quatre côtés ; avec, une pièce ne la
// réserve que du côté de ses tenons quand la place manque (voir essayer), et les pièces restent plus grandes.
export function calculerDisposition({
  largeur, hauteur, cols, rows,
  ratioImage = 1, nbPieces = cols * rows, margeTenon = 0, tenons = null,
}) {
  const entree = { largeur, hauteur, cols, rows, ratioImage, margeTenon, tenons, nbPieces: tenons ? tenons.length : nbPieces };
  nbPieces = entree.nbPieces;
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
// Avec des tenons (layout.marge), c'est la boîte de la pièce, tenons compris, qui reste dans le canevas
// et hors du plateau ; le résultat reste le coin haut gauche de la pièce elle-même.
// marges (facultatif) : celles de la pièce, du côté de ses tenons, au lieu de la marge des quatre côtés.
export function repousserHorsDuPlateau(x, y, layout, marges = null) {
  const { boardL, boardT, boardW, boardH, canvasW, canvasH } = layout;
  const marge = layout.marge ?? 0;
  const m = marges ?? { haut: marge, droite: marge, bas: marge, gauche: marge };
  const pieceW = layout.pieceW + m.gauche + m.droite, pieceH = layout.pieceH + m.haut + m.bas;
  let nx = x - m.gauche, ny = y - m.haut;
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
  return { x: nx + m.gauche, y: ny + m.haut };
}

// Au plus 10 % de la surface d'une pièce peut être couverte par une autre pièce du bac.
export const RECOUVREMENT_MAX = 0.1;

// Part de la pièce a couverte par la pièce b (a et b : coins haut gauche { x, y }, même taille).
// Avec des tenons, on passe la taille de la boîte (pièce + 2 marges) : les deux boîtes étant décalées
// d'autant, la part couverte d'une boîte par l'autre se calcule sur les coins des pièces.
export function recouvrement(a, b, pieceW, pieceH) {
  const w = Math.max(0, Math.min(a.x, b.x) + pieceW - Math.max(a.x, b.x));
  const h = Math.max(0, Math.min(a.y, b.y) + pieceH - Math.max(a.y, b.y));
  return (w * h) / (pieceW * pieceH);
}

// La boîte d'une pièce (coin { x, y } de la pièce, marges facultatives { haut, droite, bas, gauche }).
const boite = (p, pieceW, pieceH) => {
  const m = p.marges;
  if (!m) return { x: p.x, y: p.y, w: pieceW, h: pieceH };
  return { x: p.x - m.gauche, y: p.y - m.haut, w: pieceW + m.gauche + m.droite, h: pieceH + m.haut + m.bas };
};
// Part de la boîte a couverte par la boîte b.
const partCouverte = (a, b) => {
  const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return (w * h) / (a.w * a.h);
};

// La pire part couverte entre p et une autre pièce, dans un sens ou dans l'autre. Sans marges, toutes
// les boîtes ont la même taille et c'est recouvrement() ; avec marges (une par pièce), chacune a la sienne.
const pireRecouvrement = (p, autres, pieceW, pieceH) => {
  const bp = boite(p, pieceW, pieceH);
  return autres.reduce((pire, o) => {
    const bo = boite(o, pieceW, pieceH);
    return Math.max(pire, partCouverte(bp, bo), partCouverte(bo, bp));
  }, 0);
};

// La case de départ la moins couverte par les autres pièces du bac (aucune, si possible),
// et à égalité la plus proche de (x, y). null si aucune case ne l'est à RECOUVREMENT_MAX au plus.
// marges (facultatif) : celles de la pièce à placer, les autres pièces portant les leurs (autres[k].marges) ;
// pieceW et pieceH sont alors la taille de la pièce elle-même.
// zone (facultatif, avec marges) : la disposition ({ canvasW, canvasH, boardL, boardT, boardW, boardH }). En bandes,
// chaque case est taillée pour les tenons de sa pièce ; une autre pièce n'y va que si sa boîte, tenons compris,
// reste entière dans le canevas et hors du plateau élargi de ECART.
export function boiteTient(c, pieceW, pieceH, marges, zone) {
  const b = boite({ x: c.x, y: c.y, marges }, pieceW, pieceH);
  const { canvasW, canvasH, boardL, boardT, boardW, boardH } = zone;
  const dedans = b.x >= 0 && b.y >= 0 && b.x + b.w <= canvasW && b.y + b.h <= canvasH;
  const surPlateau = b.x + b.w > boardL - ECART && b.x < boardL + boardW + ECART
    && b.y + b.h > boardT - ECART && b.y < boardT + boardH + ECART;
  return dedans && !surPlateau;
}

export function caseLibreLaPlusProche(x, y, cases, autres, pieceW, pieceH, marges = null, zone = null) {
  let meilleure = null, pireMin = Infinity, distMin = Infinity;
  for (const c of cases) {
    if (marges && zone && !boiteTient(c, pieceW, pieceH, marges, zone)) continue;
    const pire = pireRecouvrement(marges ? { x: c.x, y: c.y, marges } : c, autres, pieceW, pieceH);
    const dist = Math.hypot(c.x - x, c.y - y);
    if (pire < pireMin || (pire === pireMin && dist < distMin)) {
      meilleure = c; pireMin = pire; distMin = dist;
    }
  }
  return meilleure && pireMin <= RECOUVREMENT_MAX ? { x: meilleure.x, y: meilleure.y } : null;
}

// Une pièce lâchée dans le bac en (x, y) : elle y reste si elle ne couvre pas une autre pièce
// de plus de RECOUVREMENT_MAX (ni n'en est couverte), sinon elle va sur la case libre la plus proche.
// null si aucune case ne convient : le jeu remet alors la pièce à sa place d'avant le glisser.
// autres : coins haut gauche des autres pièces du bac ; layout.cases : cases de calculerDisposition.
// Avec des tenons (layout.marge), le recouvrement se mesure sur les boîtes, tenons compris : la marge des
// quatre côtés, ou, avec marges (celles de la pièce lâchée, chaque autre portant les siennes), du côté des tenons.
export function placerSansEmpiler(x, y, autres, layout, marges = null) {
  const { cases = [] } = layout;
  if (marges) {
    const { pieceW, pieceH } = layout;
    if (pireRecouvrement({ x, y, marges }, autres, pieceW, pieceH) <= RECOUVREMENT_MAX) return { x, y };
    // Les cases ne valent que si la boîte de cette pièce-ci y tient (layout complet : canevas et plateau).
    const zone = layout.canvasW === undefined ? null : layout;
    return caseLibreLaPlusProche(x, y, cases, autres, pieceW, pieceH, marges, zone);
  }
  const marge = layout.marge ?? 0;
  const pieceW = layout.pieceW + 2 * marge, pieceH = layout.pieceH + 2 * marge;
  if (pireRecouvrement({ x, y }, autres, pieceW, pieceH) <= RECOUVREMENT_MAX) return { x, y };
  return caseLibreLaPlusProche(x, y, cases, autres, pieceW, pieceH);
}
