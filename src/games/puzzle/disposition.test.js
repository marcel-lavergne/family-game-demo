import { calculerDisposition, casesLibres, disperserPieces, repousserHorsDuPlateau, ECART, TAILLE_MIN } from './disposition';

// Un hasard rejouable à partir d'une graine (FNV-1a puis mulberry32), le même que hasardDepuis de v2,
// que la démo n'a pas.
function hasardDepuis(graine) {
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
