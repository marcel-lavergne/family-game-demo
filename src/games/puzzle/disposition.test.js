import {
  calculerDisposition, casesLibres, disperserPieces, repousserHorsDuPlateau, ECART, TAILLE_MIN,
  recouvrement as partCouverte, caseLibreLaPlusProche, placerSansEmpiler, MARGE_TENON, margesDe, melanger, boiteTient,
} from './disposition';
import { hasardDepuis } from './hasard.testutil';
import { tirerFormes, TENON } from './formes';

const NIVEAUX = [['facile', 3], ['normal', 4], ['difficile', 5], ['expert', 6]];
// Les écrans de PZ1 et le canevas qu'y laisse le jeu (mesuré dans Chrome, sous l'en-tête et les compteurs),
// plus un écran d'ordinateur mesuré et un plus grand, estimé.
const ECRANS = [
  ['360 × 640', 360, 640], ['canevas à 360 × 640', 340, 526],
  ['390 × 844', 390, 844], ['canevas à 390 × 844', 370, 730],
  ['canevas à 1440 × 900', 1408, 752], ['canevas 1888 × 902 (grand écran)', 1888, 902],
];
// Hauteur / largeur de la photo : 16:9 et 4:3 en paysage, carrée, 4:3 et 16:9 en portrait.
const PHOTOS = [0.5625, 0.75, 1, 4 / 3, 16 / 9];

const piecesDe = (n) => Array.from({ length: n * n }, (_, id) => ({ id, placed: false }));

const recouvrement = (a, b, w, h) => {
  const x = Math.max(0, Math.min(a.poolX, b.poolX) + w - Math.max(a.poolX, b.poolX));
  const y = Math.max(0, Math.min(a.poolY, b.poolY) + h - Math.max(a.poolY, b.poolY));
  return (x * y) / (w * h);
};

describe.each(ECRANS)('%s', (_, largeur, hauteur) => {
  describe.each(NIVEAUX)('%s', (__, n) => {
    it.each(PHOTOS)('photo %f : chaque pièce a sa case, visible, hors du plateau, sans recouvrement', (ratioImage) => {
      const d = calculerDisposition({ largeur, hauteur, cols: n, rows: n, ratioImage });
      const pieces = disperserPieces(piecesDe(n), d.cases, hasardDepuis(`${largeur}-${n}-${ratioImage}`));
      const { pieceW: w, pieceH: h } = d;

      expect(d.cases.length).toBeGreaterThanOrEqual(n * n);
      expect(w).toBeGreaterThanOrEqual(24); // assez grande pour un doigt
      expect(d.boardL).toBeGreaterThanOrEqual(0);
      expect(d.boardT).toBeGreaterThanOrEqual(0);
      expect(d.boardL + d.boardW).toBeLessThanOrEqual(largeur);
      expect(d.boardT + d.boardH).toBeLessThanOrEqual(hauteur);

      let pire = 0;
      for (let i = 0; i < pieces.length; i++)
        for (let j = i + 1; j < pieces.length; j++) pire = Math.max(pire, recouvrement(pieces[i], pieces[j], w, h));
      expect(pire).toBeLessThanOrEqual(0.1);
      expect(pire).toBe(0);

      for (const p of pieces) {
        // dans le canevas
        expect(p.poolX).toBeGreaterThanOrEqual(0);
        expect(p.poolY).toBeGreaterThanOrEqual(0);
        expect(p.poolX + w).toBeLessThanOrEqual(largeur);
        expect(p.poolY + h).toBeLessThanOrEqual(hauteur);
        // pas sur le plateau : rien ne la cache et elle ne cache aucune case
        const surPlateau = p.poolX + w > d.boardL && p.poolX < d.boardL + d.boardW
          && p.poolY + h > d.boardT && p.poolY < d.boardT + d.boardH;
        expect(surPlateau).toBe(false);
      }
    });
  });
});

describe('sans régression', () => {
  // La taille d'avant PZ1 : plateau à 72 % du canevas, centré.
  const avant = (largeur, hauteur, n, ratio) =>
    Math.max(Math.min(Math.floor(largeur * 0.72 / n), Math.floor((hauteur * 0.72 / n) / ratio)), TAILLE_MIN);

  it.each([
    [1408, 752, 1], [1408, 752, 4 / 3], [1888, 902, 1], [370, 730, 0.75], [340, 526, 0.75],
  ])('canevas %i × %i, photo %f : quand tout tenait déjà, plateau et pièces restent ceux d’avant', (largeur, hauteur, ratio) => {
    for (const [, n] of NIVEAUX) {
      const d = calculerDisposition({ largeur, hauteur, cols: n, rows: n, ratioImage: ratio });
      expect(d.position).toBe('centre');
      expect(d.pieceW).toBe(avant(largeur, hauteur, n, ratio));
      expect(d.boardL).toBe(Math.round((largeur - d.boardW) / 2));
      expect(d.boardT).toBe(Math.round((hauteur - d.boardH) / 2));
    }
  });

  it('les centres des cases du plateau suivent le plateau (la pose au centre de la case ne change pas)', () => {
    const d = calculerDisposition({ largeur: 340, hauteur: 526, cols: 5, rows: 5, ratioImage: 4 / 3 });
    expect(Object.keys(d.slotCenters)).toHaveLength(25);
    expect(d.slotCenters[0]).toEqual({ cx: d.boardL + d.pieceW / 2, cy: d.boardT + d.pieceH / 2 });
    expect(d.slotCenters[24]).toEqual({ cx: d.boardL + 4.5 * d.pieceW, cy: d.boardT + 4.5 * d.pieceH });
  });

  it('à 360 × 640, une photo portrait en 5 × 5 rapetisse le plateau au lieu d’empiler les pièces', () => {
    const d = calculerDisposition({ largeur: 340, hauteur: 526, cols: 5, rows: 5, ratioImage: 4 / 3 });
    expect(d.pieceW).toBeLessThan(avant(340, 526, 5, 4 / 3));
  });
});

describe('marge des tenons (PZ2b)', () => {
  it.each([[340, 526], [370, 730], [1408, 752]])('canevas %i × %i : les boîtes agrandies ne se touchent pas', (largeur, hauteur) => {
    const margeTenon = 0.2;
    for (const [, n] of NIVEAUX) {
      const d = calculerDisposition({ largeur, hauteur, cols: n, rows: n, ratioImage: 1, margeTenon });
      expect(d.cases.length).toBeGreaterThanOrEqual(n * n);
      const mx = Math.ceil(d.pieceW * margeTenon), my = Math.ceil(d.pieceH * margeTenon);
      const boites = d.cases.map(({ x, y }) => ({ poolX: x - mx, poolY: y - my }));
      const bw = d.pieceW + 2 * mx, bh = d.pieceH + 2 * my;
      for (const b of boites) {
        expect(b.poolX).toBeGreaterThanOrEqual(0);
        expect(b.poolY).toBeGreaterThanOrEqual(0);
        expect(b.poolX + bw).toBeLessThanOrEqual(largeur);
        expect(b.poolY + bh).toBeLessThanOrEqual(hauteur);
      }
      for (let i = 0; i < boites.length; i++)
        for (let j = i + 1; j < boites.length; j++) expect(recouvrement(boites[i], boites[j], bw, bh)).toBe(0);
    }
  });

  it('une marge rend les pièces plus petites ou égales, jamais plus grandes', () => {
    const sans = calculerDisposition({ largeur: 340, hauteur: 526, cols: 5, rows: 5 });
    const avec = calculerDisposition({ largeur: 340, hauteur: 526, cols: 5, rows: 5, margeTenon: 0.2 });
    expect(avec.pieceW).toBeLessThanOrEqual(sans.pieceW);
  });

  it('marge 0 par défaut', () => {
    expect(calculerDisposition({ largeur: 340, hauteur: 526, cols: 5, rows: 5 }))
      .toEqual(calculerDisposition({ largeur: 340, hauteur: 526, cols: 5, rows: 5, margeTenon: 0 }));
  });
});

describe('casesLibres', () => {
  it('aucune case ne touche le plateau élargi de ECART', () => {
    const plateau = { boardL: 100, boardT: 100, boardW: 200, boardH: 200 };
    const cases = casesLibres({ largeur: 400, hauteur: 400, plateau, pieceW: 40, pieceH: 40 });
    expect(cases.length).toBeGreaterThan(0);
    for (const { x, y } of cases) {
      const touche = x + 40 > 100 - ECART && x < 300 + ECART && y + 40 > 100 - ECART && y < 300 + ECART;
      expect(touche).toBe(false);
    }
  });
});

describe('disperserPieces', () => {
  const cases = Array.from({ length: 30 }, (_, i) => ({ x: i * 10, y: i * 20 }));

  it('une case différente par pièce, garde les autres champs', () => {
    const pieces = disperserPieces(piecesDe(5), cases, hasardDepuis('a'));
    expect(new Set(pieces.map((p) => `${p.poolX},${p.poolY}`)).size).toBe(25);
    expect(pieces.map((p) => p.id)).toEqual(piecesDe(5).map((p) => p.id));
    expect(pieces.every((p) => p.placed === false)).toBe(true);
  });

  it('même hasard, même tirage ; autre hasard, autre tirage', () => {
    const a = disperserPieces(piecesDe(5), cases, hasardDepuis('a'));
    expect(disperserPieces(piecesDe(5), cases, hasardDepuis('a'))).toEqual(a);
    expect(disperserPieces(piecesDe(5), cases, hasardDepuis('b'))).not.toEqual(a);
  });

  it('ne modifie pas la liste des cases', () => {
    const copie = cases.map((c) => ({ ...c }));
    disperserPieces(piecesDe(5), cases, hasardDepuis('a'));
    expect(cases).toEqual(copie);
  });

  it('repli : moins de cases que de pièces, la liste recommence ; aucune case, coin haut gauche', () => {
    const peu = disperserPieces(piecesDe(3), cases.slice(0, 4), hasardDepuis('a'));
    expect(new Set(peu.map((p) => `${p.poolX},${p.poolY}`)).size).toBe(4);
    expect(disperserPieces(piecesDe(2), [], hasardDepuis('a')).every((p) => p.poolX === ECART && p.poolY === ECART))
      .toBe(true);
  });
});

it('canevas minuscule : repli à TAILLE_MIN, plateau centré, sans erreur', () => {
  const d = calculerDisposition({ largeur: 120, hauteur: 120, cols: 6, rows: 6 });
  expect(d.pieceW).toBe(TAILLE_MIN);
  expect(d.position).toBe('centre');
});

describe('repousserHorsDuPlateau (pièce lâchée hors d’une case)', () => {
  // Le code d'avant PZ1 (onPointerUp de PuzzleGame.jsx, v2 29aa407, le même dans la démo cc2688f).
  const avant = (nx, ny, { pieceW, pieceH, boardL, boardT, boardW, boardH, canvasW, canvasH }) => {
    nx = Math.max(0, Math.min(nx, canvasW - pieceW));
    ny = Math.max(0, Math.min(ny, canvasH - pieceH));
    const mg = 2;
    if (nx + pieceW > boardL - mg && nx < boardL + boardW + mg &&
        ny + pieceH > boardT - mg && ny < boardT + boardH + mg) {
      const dL = Math.abs(nx + pieceW - boardL), dR = Math.abs(nx - (boardL + boardW));
      const dT = Math.abs(ny + pieceH - boardT), dB = Math.abs(ny - (boardT + boardH));
      const mn = Math.min(dL, dR, dT, dB);
      if (mn === dL)      nx = boardL - pieceW - 3;
      else if (mn === dR) nx = boardL + boardW + 3;
      else if (mn === dT) ny = boardT - pieceH - 3;
      else                ny = boardT + boardH + 3;
      nx = Math.max(0, Math.min(nx, canvasW - pieceW));
      ny = Math.max(0, Math.min(ny, canvasH - pieceH));
    }
    return { x: nx, y: ny };
  };
  const touche = ({ x, y }, l) => x + l.pieceW > l.boardL && x < l.boardL + l.boardW
    && y + l.pieceH > l.boardT && y < l.boardT + l.boardH;

  it('plateau centré avec de la place tout autour : même résultat qu’avant, partout', () => {
    const l = { pieceW: 100, pieceH: 80, boardL: 300, boardT: 250, boardW: 400, boardH: 320, canvasW: 1000, canvasH: 820 };
    for (let x = -50; x < l.canvasW; x += 7)
      for (let y = -50; y < l.canvasH; y += 7) expect(repousserHorsDuPlateau(x, y, l)).toEqual(avant(x, y, l));
  });

  it('plateau en haut : une pièce lâchée au-dessus ne revient pas sur le plateau', () => {
    const l = calculerDisposition({ largeur: 340, hauteur: 526, cols: 3, rows: 3, ratioImage: 1 });
    expect(l.position).toBe('haut');
    const auDessus = { x: l.boardL + l.boardW / 2 - l.pieceW / 2, y: l.boardT - l.pieceH + 4 };
    expect(touche(avant(auDessus.x, auDessus.y, l), l)).toBe(true); // le défaut que corrige PZ1
    expect(touche(repousserHorsDuPlateau(auDessus.x, auDessus.y, l), l)).toBe(false);
  });

  it('à 1408 × 752 en 5 × 5, pas de place au-dessus : la pièce ne mord plus sur le plateau', () => {
    const l = calculerDisposition({ largeur: 1408, hauteur: 752, cols: 5, rows: 5, ratioImage: 1 });
    const x = l.boardL + l.boardW / 2, y = l.boardT - l.pieceH + 2;
    expect(touche(avant(x, y, l), l)).toBe(true);
    expect(touche(repousserHorsDuPlateau(x, y, l), l)).toBe(false);
  });

  it.each(ECRANS)('%s : où qu’on lâche une pièce, elle reste dans le canevas, hors du plateau', (_, largeur, hauteur) => {
    for (const [, n] of NIVEAUX) for (const ratioImage of PHOTOS) {
      const l = calculerDisposition({ largeur, hauteur, cols: n, rows: n, ratioImage });
      for (let x = -20; x < largeur; x += 13) for (let y = -20; y < hauteur; y += 13) {
        const p = repousserHorsDuPlateau(x, y, l);
        expect(touche(p, l)).toBe(false);
        expect(p.x >= 0 && p.y >= 0 && p.x + l.pieceW <= largeur && p.y + l.pieceH <= hauteur).toBe(true);
      }
    }
  });
});

describe('écarts (contrôle de PZ1, « Tests à ajouter » 4)', () => {
  it.each(ECRANS)('%s : deux cases voisines sont séparées d’au moins ECART', (_, largeur, hauteur) => {
    for (const [, n] of NIVEAUX) for (const ratioImage of PHOTOS) {
      const d = calculerDisposition({ largeur, hauteur, cols: n, rows: n, ratioImage });
      const parLigne = {};
      for (const c of d.cases) (parLigne[c.y] ??= []).push(c.x);
      const lignes = Object.keys(parLigne).map(Number).sort((a, b) => a - b);
      for (const y of lignes) {
        const xs = parLigne[y].sort((a, b) => a - b);
        for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(d.pieceW + ECART);
        expect(xs[0]).toBeGreaterThanOrEqual(ECART);
      }
      for (let i = 1; i < lignes.length; i++) expect(lignes[i] - lignes[i - 1]).toBeGreaterThanOrEqual(d.pieceH + ECART);
    }
  });

  it('plateau en haut : à ECART du bord, pas collé', () => {
    const d = calculerDisposition({ largeur: 340, hauteur: 526, cols: 3, rows: 3, ratioImage: 1 });
    expect(d.position).toBe('haut');
    expect(d.boardT).toBe(ECART);
  });

  it('repousserHorsDuPlateau : une pièce qui frôle le plateau (moins de 2 px) en est écartée d’au moins 2 px', () => {
    const l = { pieceW: 100, pieceH: 80, boardL: 300, boardT: 250, boardW: 400, boardH: 320, canvasW: 1000, canvasH: 820 };
    for (const ecart of [0, 0.5, 1, 1.5]) {
      const gauche = repousserHorsDuPlateau(l.boardL - l.pieceW - ecart, 300, l);
      expect(l.boardL - (gauche.x + l.pieceW)).toBeGreaterThanOrEqual(2);
      const dessous = repousserHorsDuPlateau(400, l.boardT + l.boardH + ecart, l);
      expect(dessous.y - (l.boardT + l.boardH)).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('pièce lâchée sur une autre (B1)', () => {
  const W = 40, H = 50;
  const cases = [{ x: 0, y: 0 }, { x: 46, y: 0 }, { x: 92, y: 0 }, { x: 0, y: 56 }, { x: 46, y: 56 }];
  const layout = { pieceW: W, pieceH: H, cases };

  it('recouvrement : part de la pièce couverte', () => {
    expect(partCouverte({ x: 0, y: 0 }, { x: 0, y: 0 }, W, H)).toBe(1);
    expect(partCouverte({ x: 0, y: 0 }, { x: 20, y: 25 }, W, H)).toBe(0.25);
    expect(partCouverte({ x: 0, y: 0 }, { x: 40, y: 0 }, W, H)).toBe(0);
    expect(partCouverte({ x: 0, y: 0 }, { x: 4, y: 0 }, W, H)).toBeCloseTo(0.9);
  });

  it('caseLibreLaPlusProche : la plus proche parmi celles qu’aucune pièce ne couvre', () => {
    const autres = [{ x: 46, y: 0 }, { x: 0, y: 56 }];
    expect(caseLibreLaPlusProche(50, 5, cases, autres, W, H)).toEqual({ x: 92, y: 0 });
    expect(caseLibreLaPlusProche(40, 50, cases, autres, W, H)).toEqual({ x: 46, y: 56 });
    expect(caseLibreLaPlusProche(0, 0, cases, autres, W, H)).toEqual({ x: 0, y: 0 });
  });

  it('caseLibreLaPlusProche : une pièce posée de travers rend aussi ses cases indisponibles', () => {
    const autres = [{ x: 23, y: 0 }]; // à cheval sur les deux premières cases
    expect(caseLibreLaPlusProche(10, 0, cases, autres, W, H)).toEqual({ x: 0, y: 56 });
  });

  it('caseLibreLaPlusProche : toutes les cases couvertes à plus de 10 %, null (B4) ; aucune case, null', () => {
    const autres = cases.map((c, i) => (i === 2 ? { x: c.x + 30, y: c.y } : c)); // case 2 couverte à 25 %
    expect(caseLibreLaPlusProche(0, 0, cases, autres, W, H)).toBeNull();
    expect(caseLibreLaPlusProche(0, 0, [], autres, W, H)).toBeNull();
  });

  it('caseLibreLaPlusProche : une case couverte à 10 % au plus convient, s’il n’y a pas mieux', () => {
    const autres = cases.map((c, i) => (i === 2 ? { x: c.x + 36, y: c.y } : c)); // case 2 couverte à 10 %
    expect(caseLibreLaPlusProche(0, 0, cases, autres, W, H)).toEqual({ x: 92, y: 0 });
  });

  it('B4 : toutes les cases couvertes à plus de 10 %, le résultat ne recouvre aucune pièce à plus de 10 %', () => {
    // Les pièces à cheval sur deux cases voisines : chaque case est couverte à 40 % au moins.
    const bac = [{ x: 23, y: 0 }, { x: 69, y: 0 }, { x: 115, y: 0 }, { x: 23, y: 56 }, { x: 69, y: 56 }];
    const cinq = [...cases, { x: 92, y: 56 }];
    for (const c of cinq) expect(bac.some((o) => partCouverte(c, o, W, H) > 0.1)).toBe(true);
    for (const [x, y] of [[23, 0], [60, 10], [30, 56], [110, 5]]) { // lâchée sur une pièce du bac
      expect(caseLibreLaPlusProche(x, y, cinq, bac, W, H)).toBeNull();
      const r = placerSansEmpiler(x, y, bac, { pieceW: W, pieceH: H, cases: cinq });
      expect(r).toBeNull(); // sur une pièce, sans case : le jeu la remet à sa place d'avant
    }
  });

  it('placerSansEmpiler : sur une autre pièce, va sur la case libre la plus proche', () => {
    const autres = [{ x: 46, y: 0 }];
    expect(placerSansEmpiler(50, 0, autres, layout)).toEqual({ x: 92, y: 0 });
    expect(placerSansEmpiler(40, 3, autres, layout)).toEqual({ x: 0, y: 0 });
  });

  it('placerSansEmpiler : à côté d’une pièce, ou à peine dessus (10 % au plus), elle reste où on l’a lâchée', () => {
    const autres = [{ x: 46, y: 0 }];
    expect(placerSansEmpiler(200, 200, autres, layout)).toEqual({ x: 200, y: 200 });
    expect(placerSansEmpiler(10, 0, autres, layout)).toEqual({ x: 10, y: 0 }); // 4 px sur 40 : 10 %
    expect(placerSansEmpiler(11, 0, autres, layout)).toEqual({ x: 0, y: 0 });  // 5 px : 12,5 %
  });

  it('placerSansEmpiler : sur une pièce et sans case (layout incomplet), null ; à côté, garde la position', () => {
    expect(placerSansEmpiler(46, 0, [{ x: 46, y: 0 }], { pieceW: W, pieceH: H })).toBeNull();
    expect(placerSansEmpiler(146, 0, [{ x: 46, y: 0 }], { pieceW: W, pieceH: H })).toEqual({ x: 146, y: 0 });
  });

  it.each(ECRANS)('%s : quoi qu’on lâche sur quoi, aucune pièce n’en couvre une autre de plus de 10 %', (_, largeur, hauteur) => {
    for (const [, n] of NIVEAUX) {
      const d = calculerDisposition({ largeur, hauteur, cols: n, rows: n, ratioImage: 4 / 3 });
      const pieces = disperserPieces(piecesDe(n), d.cases, hasardDepuis(`b1-${largeur}-${n}`))
        .map((p) => ({ x: p.poolX, y: p.poolY }));
      const hasard = hasardDepuis(`lacher-${largeur}-${n}`);
      for (let essai = 0; essai < 30; essai++) {
        const i = Math.floor(hasard() * pieces.length), j = Math.floor(hasard() * pieces.length);
        if (i === j) continue;
        const autres = pieces.filter((_p, k) => k !== i);
        // lâchée sur la pièce j, un peu décalée
        // null : aucune place ne convient, la pièce garde sa place (comme dans le jeu)
        pieces[i] = placerSansEmpiler(pieces[j].x + (hasard() - 0.5) * d.pieceW, pieces[j].y, autres, d) ?? pieces[i];
        for (const o of autres) expect(partCouverte(pieces[i], o, d.pieceW, d.pieceH)).toBeLessThanOrEqual(0.1);
      }
    }
  });
});

// PZ2b : les tenons débordent de la pièce de marge px de chaque côté. Les critères de PZ1 valent pour la
// boîte de la pièce, tenons compris (pièce + 2 marges), avec la marge que passe le jeu (MARGE_TENON).
describe('PZ1 avec les tenons de PZ2b (MARGE_TENON)', () => {
  const boiteDe = (p, d) => ({ x: p.x - d.marge, y: p.y - d.marge, w: d.pieceW + 2 * d.marge, h: d.pieceH + 2 * d.marge });
  const dansLeCanevas = (b, largeur, hauteur) => b.x >= 0 && b.y >= 0 && b.x + b.w <= largeur && b.y + b.h <= hauteur;
  const surLePlateau = (b, d) => b.x + b.w > d.boardL && b.x < d.boardL + d.boardW
    && b.y + b.h > d.boardT && b.y < d.boardT + d.boardH;

  it('la marge est en px, la même sur les quatre côtés, prise sur le plus petit côté de la pièce', () => {
    expect(MARGE_TENON).toBeGreaterThan(0);
    for (const ratioImage of PHOTOS) {
      const d = calculerDisposition({ largeur: 370, hauteur: 730, cols: 4, rows: 4, ratioImage, margeTenon: MARGE_TENON });
      expect(d.marge).toBe(Math.ceil(Math.min(d.pieceW, d.pieceH) * MARGE_TENON));
      expect(d.marge).toBeGreaterThan(0);
    }
    expect(calculerDisposition({ largeur: 370, hauteur: 730, cols: 4, rows: 4 }).marge).toBe(0);
  });

  describe.each(ECRANS)('%s', (_, largeur, hauteur) => {
    it.each(NIVEAUX)('%s : au départ, chaque boîte a sa case, dans le canevas, hors du plateau, sans recouvrement', (__, n) => {
      for (const ratioImage of PHOTOS) {
        const d = calculerDisposition({ largeur, hauteur, cols: n, rows: n, ratioImage, margeTenon: MARGE_TENON });
        expect(d.cases.length).toBeGreaterThanOrEqual(n * n);
        expect(d.pieceW).toBeGreaterThanOrEqual(24); // toujours assez grande pour un doigt
        const boites = disperserPieces(piecesDe(n), d.cases, hasardDepuis(`pz2b-${largeur}-${n}-${ratioImage}`))
          .map((p) => boiteDe({ x: p.poolX, y: p.poolY }, d));
        for (const b of boites) {
          expect(dansLeCanevas(b, largeur, hauteur)).toBe(true);
          expect(surLePlateau(b, d)).toBe(false);
        }
        for (let i = 0; i < boites.length; i++)
          for (let j = i + 1; j < boites.length; j++) expect(partCouverte(boites[i], boites[j], boites[i].w, boites[i].h)).toBe(0);
      }
    });

    it('quoi qu’on lâche sur quoi, aucune boîte n’en couvre une autre de plus de 10 %', () => {
      for (const [, n] of NIVEAUX) {
        const d = calculerDisposition({ largeur, hauteur, cols: n, rows: n, ratioImage: 4 / 3, margeTenon: MARGE_TENON });
        const bw = d.pieceW + 2 * d.marge, bh = d.pieceH + 2 * d.marge;
        const pieces = disperserPieces(piecesDe(n), d.cases, hasardDepuis(`pz2b-b1-${largeur}-${n}`))
          .map((p) => ({ x: p.poolX, y: p.poolY }));
        const hasard = hasardDepuis(`pz2b-lacher-${largeur}-${n}`);
        for (let essai = 0; essai < 30; essai++) {
          const i = Math.floor(hasard() * pieces.length), j = Math.floor(hasard() * pieces.length);
          if (i === j) continue;
          const autres = pieces.filter((_p, k) => k !== i);
          pieces[i] = placerSansEmpiler(pieces[j].x + (hasard() - 0.5) * bw, pieces[j].y, autres, d) ?? pieces[i];
          for (const o of autres) expect(partCouverte(pieces[i], o, bw, bh)).toBeLessThanOrEqual(0.1);
        }
      }
    });

    it('repousserHorsDuPlateau : où qu’on lâche une pièce, sa boîte reste dans le canevas, hors du plateau', () => {
      for (const [, n] of NIVEAUX) for (const ratioImage of PHOTOS) {
        const d = calculerDisposition({ largeur, hauteur, cols: n, rows: n, ratioImage, margeTenon: MARGE_TENON });
        for (let x = -20; x < largeur; x += 17) for (let y = -20; y < hauteur; y += 17) {
          const b = boiteDe(repousserHorsDuPlateau(x, y, d), d);
          expect(surLePlateau(b, d)).toBe(false);
          expect(dansLeCanevas(b, largeur, hauteur)).toBe(true);
        }
      }
    });
  });

  it('placerSansEmpiler : un tenon sur une voisine compte (10 % de la pièce, mais 36 % de la boîte)', () => {
    const W = 40, H = 50, marge = 8;
    const cases = [{ x: 0, y: 0 }, { x: 46, y: 0 }, { x: 200, y: 0 }];
    const autres = [{ x: 46, y: 0 }];
    // Sans marge, 4 px sur 40 : la pièce reste où on l'a lâchée.
    expect(placerSansEmpiler(10, 0, autres, { pieceW: W, pieceH: H, cases })).toEqual({ x: 10, y: 0 });
    // Avec marge, les boîtes se couvrent de 20 px sur 56 : elle va sur une case libre.
    expect(placerSansEmpiler(10, 0, autres, { pieceW: W, pieceH: H, marge, cases })).toEqual({ x: 200, y: 0 });
    // Loin de toute pièce, elle reste.
    expect(placerSansEmpiler(120, 0, autres, { pieceW: W, pieceH: H, marge, cases })).toEqual({ x: 120, y: 0 });
  });

  it('repousserHorsDuPlateau : les tenons d’une pièce lâchée au bord du canevas ne dépassent pas', () => {
    const l = { pieceW: 100, pieceH: 80, marge: 20, boardL: 300, boardT: 250, boardW: 400, boardH: 320, canvasW: 1000, canvasH: 820 };
    expect(repousserHorsDuPlateau(0, 0, l)).toEqual({ x: 20, y: 20 });
    expect(repousserHorsDuPlateau(990, 810, l)).toEqual({ x: 1000 - 100 - 20, y: 820 - 80 - 20 });
    // Juste à gauche du plateau : la boîte (tenon compris) en est écartée de 3 px.
    expect(repousserHorsDuPlateau(300 - 100 - 5, 300, l)).toEqual({ x: 300 - 3 - 20 - 100, y: 300 });
  });
});

// Correction de PZ2b (contrôle de bernardo) : une pièce ne réserve la marge que du côté de ses tenons.
describe('tenons : marge du côté des tenons seulement', () => {
  it('la hauteur d’un tenon vaut 0,2 du plus petit côté de la pièce', () => {
    expect(MARGE_TENON).toBe(0.2);
    const d = calculerDisposition({ largeur: 370, hauteur: 730, cols: 4, rows: 4, ratioImage: 4 / 3, margeTenon: MARGE_TENON });
    expect(d.marge).toBe(Math.ceil(Math.min(d.pieceW, d.pieceH) * 0.2));
  });

  it('margesDe : la marge du côté d’un tenon, rien ailleurs', () => {
    expect(margesDe({ haut: true, droite: false, bas: false, gauche: true }, 9)).toEqual({ haut: 9, droite: 0, bas: 0, gauche: 9 });
    expect(margesDe({ haut: false, droite: false, bas: false, gauche: false }, 9)).toEqual({ haut: 0, droite: 0, bas: 0, gauche: 0 });
  });

  // Les tenons d'une partie, dans un ordre mélangé comme celui des pièces du jeu.
  const tenonsDe = (n, graine) => melanger(tirerFormes(n, n, hasardDepuis(graine)), hasardDepuis(`ordre-${graine}`))
    .map((f) => ({ haut: f.haut === TENON, droite: f.droite === TENON, bas: f.bas === TENON, gauche: f.gauche === TENON }));
  const boiteDe = (c, d, t) => {
    const m = margesDe(t, d.marge);
    return { x: c.x - m.gauche, y: c.y - m.haut, w: d.pieceW + m.gauche + m.droite, h: d.pieceH + m.haut + m.bas };
  };
  const part = (a, b) => {
    const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
    const h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    return (w * h) / (a.w * a.h);
  };
  const ECRANS_TENONS = [...ECRANS, ['canevas à 320 × 568', 300, 454]];

  describe.each(ECRANS_TENONS)('%s', (_, largeur, hauteur) => {
    it.each(NIVEAUX)('%s : pièces au moins aussi grandes, boîtes dans le canevas, hors du plateau, sans recouvrement', (__, n) => {
      for (const ratioImage of PHOTOS) {
        const tenons = tenonsDe(n, `${largeur}-${n}-${ratioImage}`);
        const entree = { largeur, hauteur, cols: n, rows: n, ratioImage, margeTenon: MARGE_TENON };
        const quatre = calculerDisposition(entree);
        const d = calculerDisposition({ ...entree, tenons });
        expect(d.pieceW).toBeGreaterThanOrEqual(quatre.pieceW);
        expect(d.cases.length).toBeGreaterThanOrEqual(n * n);
        // en bandes, cases[i] est la case de la pièce i ; sinon, chaque case réserve les quatre marges
        const boites = d.parPiece
          ? d.cases.map((c, i) => boiteDe(c, d, tenons[i]))
          : d.cases.map((c) => boiteDe(c, d, { haut: true, droite: true, bas: true, gauche: true }));
        for (const b of boites) {
          expect(b.x >= 0 && b.y >= 0 && b.x + b.w <= largeur && b.y + b.h <= hauteur).toBe(true);
          expect(b.x + b.w > d.boardL && b.x < d.boardL + d.boardW && b.y + b.h > d.boardT && b.y < d.boardT + d.boardH).toBe(false);
        }
        let pire = 0;
        for (let i = 0; i < boites.length; i++)
          for (let j = 0; j < boites.length; j++) if (i !== j) pire = Math.max(pire, part(boites[i], boites[j]));
        expect(pire).toBe(0);
      }
    });
  });

  it('téléphone 360 × 640, photo carrée : les pièces grandissent nettement (Facile, Difficile)', () => {
    for (const [n, avant] of [[3, 56], [5, 35]]) {
      const entree = { largeur: 340, hauteur: 526, cols: n, rows: n, ratioImage: 1, margeTenon: MARGE_TENON };
      expect(calculerDisposition(entree).pieceW).toBe(avant); // les quatre marges, comme en PZ2b
      const d = calculerDisposition({ ...entree, tenons: tenonsDe(n, `gain-${n}`) });
      expect(d.parPiece).toBe(true);
      expect(d.pieceW).toBeGreaterThan(avant);
    }
  });

  it('en bandes, deux voisines sont à ECART plus la marge des seuls tenons qui se font face ; une bande ne réserve en haut et en bas que pour ses tenons', () => {
    let vus = 0, sansTenon = 0, serrees = 0;
    for (const [largeur, hauteur] of [[340, 526], [370, 730], [300, 454]]) for (const n of [3, 4, 5, 6]) {
      const tenons = tenonsDe(n, `ecarts-${largeur}-${n}`);
      const d = calculerDisposition({ largeur, hauteur, cols: n, rows: n, ratioImage: 1, margeTenon: MARGE_TENON, tenons });
      if (!d.parPiece) continue;
      const m = d.marge;
      // Voisines d'une même bande, du même côté du plateau (cases[i] est la case de la pièce i).
      const parPlace = d.cases.map((c, i) => ({ ...c, t: tenons[i] })).sort((p, q) => p.y - q.y || p.x - q.x);
      for (let k = 0; k + 1 < parPlace.length; k++) {
        const [a, b] = [parPlace[k], parPlace[k + 1]];
        if (a.y !== b.y || (a.x < d.boardL && b.x > d.boardL)) continue;
        const attendu = ECART + (a.t.droite ? m : 0) + (b.t.gauche ? m : 0);
        expect(b.x - (a.x + d.pieceW)).toBe(attendu);
        vus += 1;
        if (!a.t.droite && !b.t.gauche) sansTenon += 1;
      }
      // Bandes : de l'une à l'autre, au moins ECART entre les boîtes ; ECART tout juste entre deux bandes qui
      // se suivent, même quand leurs pièces n'ont pas toutes un tenon en bas (en haut).
      const bandes = [...new Set(d.cases.map((c) => c.y))].sort((p, q) => p - q);
      const de = (y) => d.cases.map((c, i) => ({ c, t: tenons[i] })).filter(({ c }) => c.y === y);
      for (let k = 1; k < bandes.length; k++) {
        const bas = Math.max(0, ...de(bandes[k - 1]).map(({ t }) => (t.bas ? m : 0)));
        const haut = Math.max(0, ...de(bandes[k]).map(({ t }) => (t.haut ? m : 0)));
        const ecart = bandes[k] - haut - (bandes[k - 1] + d.pieceH + bas);
        expect(ecart).toBeGreaterThanOrEqual(ECART);
        if (ecart === ECART && haut + bas < 2 * m) serrees += 1;
      }
    }
    expect(vus).toBeGreaterThan(20);
    expect(sansTenon).toBeGreaterThan(0); // des voisines sans tenon face à face : rien que ECART
    expect(serrees).toBeGreaterThan(0);   // des bandes sans marge réservée pour des tenons absents
  });

  it('en bandes, les pièces sans tenon en haut passent d’abord : la première bande ne réserve rien en haut', () => {
    let vues = 0;
    for (const [largeur, hauteur] of [[340, 526], [370, 730], [300, 454]]) for (const n of [3, 4, 5, 6]) for (const r of [1, 4 / 3]) {
      const tenons = tenonsDe(n, `groupes-${largeur}-${n}-${r}`);
      const d = calculerDisposition({ largeur, hauteur, cols: n, rows: n, ratioImage: r, margeTenon: MARGE_TENON, tenons });
      if (!d.parPiece) continue;
      const premiere = Math.min(...d.cases.map((c) => c.y));
      expect(d.cases.map((c, i) => ({ c, t: tenons[i] })).filter(({ c }) => c.y === premiere).some(({ t }) => t.haut)).toBe(false);
      vues += 1;
    }
    expect(vues).toBeGreaterThan(10);
  });

  it('en bandes, les pièces passent par groupe : sans tenon en haut ni en bas, puis en haut, puis en bas, puis les deux', () => {
    let vues = 0;
    for (const [largeur, hauteur] of [[340, 526], [370, 730], [300, 454]]) for (const n of [3, 4, 5, 6]) for (const r of [1, 4 / 3, 0.75]) {
      const tenons = tenonsDe(n, `ordre-groupes-${largeur}-${n}-${r}`);
      const d = calculerDisposition({ largeur, hauteur, cols: n, rows: n, ratioImage: r, margeTenon: MARGE_TENON, tenons });
      if (!d.parPiece) continue;
      // Dans l'ordre où les pièces sont rangées : bande par bande, de gauche à droite.
      const groupes = d.cases.map((c, i) => ({ c, g: (tenons[i].haut ? 1 : 0) + (tenons[i].bas ? 2 : 0) }))
        .sort((p, q) => p.c.y - q.c.y || p.c.x - q.c.x).map(({ g }) => g);
      expect(groupes).toEqual([...groupes].sort((p, q) => p - q));
      vues += 1;
    }
    expect(vues).toBeGreaterThan(10);
  });

  it('bug 1 : une pièce relogée ne va que sur une case où sa boîte tient, dans le canevas et hors du plateau élargi de ECART', () => {
    const W = 40, H = 50, m = 10;
    const zone = { pieceW: W, pieceH: H, marge: m, canvasW: 400, canvasH: 300, boardL: 200, boardT: 20, boardW: 150, boardH: 200 };
    const sans = { haut: 0, droite: 0, bas: 0, gauche: 0 };
    const aGauche = { ...sans, gauche: m }, aDroite = { ...sans, droite: m };
    const bord = { x: ECART, y: 100 }; // la case d'une pièce de bord sans tenon à gauche
    expect(caseLibreLaPlusProche(0, 100, [bord], [], W, H, sans, zone)).toEqual(bord);
    expect(caseLibreLaPlusProche(0, 100, [bord], [], W, H, aGauche, zone)).toBeNull(); // son tenon sortirait
    const loin = { x: 60, y: 240 };
    expect(caseLibreLaPlusProche(0, 100, [bord, loin], [], W, H, aGauche, zone)).toEqual(loin);
    // à ECART du plateau pour une pièce sans tenon à droite ; un tenon à droite y toucherait le plateau élargi
    const pres = { x: 200 - ECART - W, y: 100 };
    expect(caseLibreLaPlusProche(150, 100, [pres], [], W, H, sans, zone)).toEqual(pres);
    expect(caseLibreLaPlusProche(150, 100, [pres], [], W, H, aDroite, zone)).toBeNull();
    // un tenon qui n'entre que dans la bande de ECART autour du plateau (3 px avant le plateau) compte aussi
    const bande = { x: 200 - 3 - m - W, y: 100 };
    expect(caseLibreLaPlusProche(150, 100, [bande], [], W, H, sans, zone)).toEqual(bande);
    expect(caseLibreLaPlusProche(150, 100, [bande], [], W, H, aDroite, zone)).toBeNull();
    // placerSansEmpiler, lâchée sur une autre pièce : seulement une case où sa boîte tient, sinon null
    const autre = [{ x: 120, y: 240, marges: sans }];
    expect(placerSansEmpiler(120, 240, autre, { ...zone, cases: [bord, loin] }, aGauche)).toEqual(loin);
    expect(placerSansEmpiler(120, 240, autre, { ...zone, cases: [bord] }, aGauche)).toBeNull();
    expect(placerSansEmpiler(120, 240, autre, { ...zone, cases: [bord] }, sans)).toEqual(bord);
  });

  it('placerSansEmpiler et caseLibreLaPlusProche avec les marges de chaque pièce : un côté sans tenon ne compte pas', () => {
    const W = 40, H = 50, m = 10;
    const sans = { haut: 0, droite: 0, bas: 0, gauche: 0 };
    const aDroite = { ...sans, droite: m };
    const cases = [{ x: 0, y: 0 }, { x: 200, y: 0 }];
    // une voisine à 46 px, sans tenon : lâchée à 4 px d'elle, la pièce sans tenon reste où on la lâche
    const voisine = [{ x: 46, y: 0, marges: sans }];
    expect(placerSansEmpiler(2, 0, voisine, { pieceW: W, pieceH: H, marge: m, cases }, sans)).toEqual({ x: 2, y: 0 });
    // avec un tenon à droite, sa boîte couvre la voisine de 6 px sur 50 (12 %) : elle va sur la case la moins couverte
    expect(placerSansEmpiler(2, 0, voisine, { pieceW: W, pieceH: H, marge: m, cases }, aDroite)).toEqual({ x: 200, y: 0 });
    expect(caseLibreLaPlusProche(5, 0, cases, [{ x: 50, y: 0, marges: sans }], W, H, aDroite)).toEqual({ x: 0, y: 0 });
    expect(caseLibreLaPlusProche(5, 0, cases, [{ x: 44, y: 0, marges: sans }], W, H, aDroite)).toEqual({ x: 200, y: 0 });
    // dans les deux sens : une petite boîte couverte à 20 % par une grande, qui ne l'est qu'à 9,5 %, compte
    const toutes = { haut: m, droite: m, bas: m, gauche: m };
    expect(placerSansEmpiler(58, 0, [{ x: 100, y: 0, marges: sans }], { pieceW: W, pieceH: H, marge: m, cases }, toutes))
      .not.toEqual({ x: 58, y: 0 });
    // repousserHorsDuPlateau : seul le côté à tenon garde sa marge au bord du canevas
    const l = { pieceW: 100, pieceH: 80, marge: 20, boardL: 300, boardT: 250, boardW: 400, boardH: 320, canvasW: 1000, canvasH: 820 };
    expect(repousserHorsDuPlateau(0, 0, l, { haut: 0, droite: 0, bas: 0, gauche: 0 })).toEqual({ x: 0, y: 0 });
    expect(repousserHorsDuPlateau(0, 0, l, { haut: 20, droite: 0, bas: 0, gauche: 20 })).toEqual({ x: 20, y: 20 });
  });
});

// « Tests à ajouter » du contrôle de PZ1d (bernardo, 24 décembre) et bornes de boiteTient (réserve de PZ2b).
describe('contrôle de PZ1d : écarts, plateau en haut, repli, melanger', () => {
  it.each(ECRANS)('%s : chaque boîte de départ (tenons compris) est à ECART au moins des bords, du plateau et des autres', (_, largeur, hauteur) => {
    for (const [, n] of NIVEAUX) for (const ratioImage of PHOTOS) for (const margeTenon of [0, MARGE_TENON]) {
      const d = calculerDisposition({ largeur, hauteur, cols: n, rows: n, ratioImage, margeTenon });
      const boites = d.cases.map((c) => ({
        x: c.x - d.marge, y: c.y - d.marge, w: d.pieceW + 2 * d.marge, h: d.pieceH + 2 * d.marge,
      }));
      // écart entre deux rectangles : le plus grand des écarts en x et en y (négatif s'ils se chevauchent)
      const ecart = (a, b) => Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w), b.y - (a.y + a.h), a.y - (b.y + b.h));
      const plateau = { x: d.boardL, y: d.boardT, w: d.boardW, h: d.boardH };
      for (const b of boites) {
        expect(b.x).toBeGreaterThanOrEqual(ECART);
        expect(b.y).toBeGreaterThanOrEqual(ECART);
        expect(largeur - (b.x + b.w)).toBeGreaterThanOrEqual(ECART);
        expect(hauteur - (b.y + b.h)).toBeGreaterThanOrEqual(ECART);
        expect(ecart(b, plateau)).toBeGreaterThanOrEqual(ECART);
      }
      for (let i = 0; i < boites.length; i++)
        for (let j = i + 1; j < boites.length; j++) expect(ecart(boites[i], boites[j])).toBeGreaterThanOrEqual(ECART);
    }
  });

  it('plateau en haut : boardT vaut ECART dans chaque disposition « haut » des écrans testés', () => {
    let enHaut = 0;
    for (const [, largeur, hauteur] of ECRANS) for (const [, n] of NIVEAUX) for (const ratioImage of PHOTOS) {
      const d = calculerDisposition({ largeur, hauteur, cols: n, rows: n, ratioImage, margeTenon: MARGE_TENON });
      const attendu = d.position === 'haut' ? ECART : Math.round((hauteur - d.boardH) / 2);
      expect(d.boardT).toBe(attendu);
      enHaut += d.position === 'haut' ? 1 : 0;
    }
    expect(enHaut).toBeGreaterThan(0);
  });

  it.each([[120, 120], [160, 200]])('canevas minuscule (%i × %i, expert) : pièces à TAILLE_MIN, plateau centré, pièce gardée dans le canevas', (largeur, hauteur) => {
    const d = calculerDisposition({ largeur, hauteur, cols: 6, rows: 6, margeTenon: MARGE_TENON });
    expect(d.pieceW).toBe(TAILLE_MIN);
    expect(d.pieceH).toBe(TAILLE_MIN);
    expect(d.position).toBe('centre');
    expect(d.boardL).toBe(Math.round((largeur - d.boardW) / 2));
    expect(d.boardT).toBe(Math.round((hauteur - d.boardH) / 2));
    expect(d.cases.length).toBeLessThan(36);
    // aucun côté du plateau n'a la place d'une pièce : repousserHorsDuPlateau la garde quand même dans le canevas
    const l = { pieceW: 30, pieceH: 30, boardL: 10, boardT: 10, boardW: 100, boardH: 100, canvasW: 120, canvasH: 120 };
    for (let x = -40; x <= 160; x += 5) for (let y = -40; y <= 160; y += 5) {
      const p = repousserHorsDuPlateau(x, y, l);
      expect(p.x >= 0 && p.y >= 0 && p.x + l.pieceW <= l.canvasW && p.y + l.pieceH <= l.canvasH).toBe(true);
    }
  });

  it('canevas minuscule : 160 × 200 a 10 cases pour 36 pièces, chacune sert et la liste recommence ; 120 × 120 n’en a aucune, coin haut gauche', () => {
    const d = calculerDisposition({ largeur: 160, hauteur: 200, cols: 6, rows: 6, margeTenon: MARGE_TENON });
    expect(d.cases).toHaveLength(10);
    const pieces = disperserPieces(piecesDe(6), d.cases, hasardDepuis('minuscule'));
    expect(new Set(pieces.map((p) => `${p.poolX},${p.poolY}`)).size).toBe(10);
    expect(pieces.every((p) => d.cases.some((c) => c.x === p.poolX && c.y === p.poolY))).toBe(true);
    const rien = calculerDisposition({ largeur: 120, hauteur: 120, cols: 6, rows: 6, margeTenon: MARGE_TENON });
    expect(rien.cases).toHaveLength(0);
    expect(disperserPieces(piecesDe(6), rien.cases).every((p) => p.poolX === ECART && p.poolY === ECART)).toBe(true);
  });

  it('melanger : chacune des 6 permutations de 3 éléments sort d’un hasard scripté, la liste reçue ne change pas', () => {
    // melanger tire j dans [0, i] avec i = 2 puis 1 : hasard() = (j + 0,5) / (i + 1) donne ce j.
    const scripte = (...valeurs) => { let k = 0; return () => valeurs[k++]; };
    const sorties = new Set();
    for (const j2 of [0, 1, 2]) for (const j1 of [0, 1]) {
      const liste = ['a', 'b', 'c'];
      sorties.add(melanger(liste, scripte((j2 + 0.5) / 3, (j1 + 0.5) / 2)).join(''));
      expect(liste).toEqual(['a', 'b', 'c']);
    }
    expect([...sorties].sort()).toEqual(['abc', 'acb', 'bac', 'bca', 'cab', 'cba']);
    expect(melanger(['a', 'b', 'c'], () => 0.99)).toEqual(['a', 'b', 'c']); // le premier peut rester en place
  });
});

describe('boiteTient : bornes (canevas et plateau élargi de ECART)', () => {
  const W = 40, H = 50, m = 10;
  const zone = { canvasW: 400, canvasH: 300, boardL: 200, boardT: 20, boardW: 150, boardH: 200 };
  const sans = { haut: 0, droite: 0, bas: 0, gauche: 0 };
  const tenons = { haut: m, droite: m, bas: m, gauche: m };

  it('bord droit : la boîte peut toucher le bord, pas le dépasser d’un pixel', () => {
    const y = 240; // sous le plateau élargi
    expect(boiteTient({ x: 400 - W, y }, W, H, sans, zone)).toBe(true);
    expect(boiteTient({ x: 400 - W + 1, y }, W, H, sans, zone)).toBe(false);
    expect(boiteTient({ x: 400 - W - m, y }, W, H, tenons, zone)).toBe(true);
    expect(boiteTient({ x: 400 - W - m + 1, y }, W, H, tenons, zone)).toBe(false);
  });

  it('haut et bas : la boîte, tenons compris, reste entre 0 et la hauteur du canevas', () => {
    const x = 20; // à gauche du plateau élargi
    expect(boiteTient({ x, y: 0 }, W, H, sans, zone)).toBe(true);
    expect(boiteTient({ x, y: -1 }, W, H, sans, zone)).toBe(false);
    expect(boiteTient({ x, y: m }, W, H, tenons, zone)).toBe(true);
    expect(boiteTient({ x, y: m - 1 }, W, H, tenons, zone)).toBe(false);
    expect(boiteTient({ x, y: 300 - H }, W, H, sans, zone)).toBe(true);
    expect(boiteTient({ x, y: 300 - H + 1 }, W, H, sans, zone)).toBe(false);
    expect(boiteTient({ x, y: 300 - H - m }, W, H, tenons, zone)).toBe(true);
    expect(boiteTient({ x, y: 300 - H - m + 1 }, W, H, tenons, zone)).toBe(false);
  });

  it('plateau élargi de ECART à droite : la boîte commence à ECART du plateau au plus près', () => {
    const droite = 200 + 150 + ECART, y = 100, large = { ...zone, canvasW: 500 };
    expect(boiteTient({ x: droite, y }, W, H, sans, large)).toBe(true);
    expect(boiteTient({ x: droite - 1, y }, W, H, sans, large)).toBe(false);
    expect(boiteTient({ x: droite + m, y }, W, H, tenons, large)).toBe(true);
    expect(boiteTient({ x: droite + m - 1, y }, W, H, tenons, large)).toBe(false);
    // à gauche et au-dessous aussi
    expect(boiteTient({ x: 200 - ECART - W, y }, W, H, sans, large)).toBe(true);
    expect(boiteTient({ x: 200 - ECART - W + 1, y }, W, H, sans, large)).toBe(false);
    expect(boiteTient({ x: 250, y: 20 + 200 + ECART }, W, H, sans, large)).toBe(true);
    expect(boiteTient({ x: 250, y: 20 + 200 + ECART - 1 }, W, H, sans, large)).toBe(false);
  });
});
