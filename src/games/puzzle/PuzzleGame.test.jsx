import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import PuzzleGame, { cheminPiece } from './PuzzleGame';
import { ECART, MARGE_TENON, casesLibres, caseLibreLaPlusProche, calculerDisposition } from './disposition';
import { PLAT, TENON, CREUX } from './formes';
import { hasardDepuis } from './hasard.testutil';

jest.mock('../../firebase', () => ({ db: {}, demoExpiresAt: () => 0, logFirestoreError: () => () => {} }));
jest.mock('firebase/firestore', () => ({}));
jest.mock('../../chatMessages', () => ({}));
jest.mock('../useDuelForfeit', () => () => {});

beforeAll(() => { global.ResizeObserver = class { observe() {} disconnect() {} }; });
afterAll(() => { delete global.ResizeObserver; });

const open = (pendingDuel) => render(
  <PuzzleGame player={{ uid: 'a', pseudo: 'Alice' }} pendingDuel={pendingDuel} onNavigate={() => {}} />
);
const duel = (level) => ({ id: 'd1', challenger: 'a', opponent: 'b', game: 'puzzle', level });
const CHOICE = /Reconstitue la photo/;

// Les points d'un chemin SVG (extrémités et points de contrôle), [[x, y], …].
const pointsDe = (d) => {
  const n = d.match(/-?\d+(\.\d+)?/g).map(Number);
  return Array.from({ length: n.length / 2 }, (_, i) => [n[2 * i], n[2 * i + 1]]);
};
// Le type de chaque côté, lu dans le contour d'une pièce de boîte w × h (pièce agrandie de m de chaque côté) :
// un tenon sort de la pièce, un creux y entre près du milieu du côté (de m au plus), un plat reste droit.
const formeDuChemin = (d, w, h, m) => {
  const pts = pointsDe(d), e = 0.01;
  const cote = (sort, entre) => {
    if (pts.some(sort)) return TENON;
    return pts.some(entre) ? CREUX : PLAT;
  };
  const presDuMilieu = (v, long) => Math.abs(v - long / 2) <= 0.7 * m;
  return {
    haut:   cote(([, y]) => y < m - e,     ([x, y]) => presDuMilieu(x, w) && y > m + e && y <= 2 * m + e),
    bas:    cote(([, y]) => y > h - m + e, ([x, y]) => presDuMilieu(x, w) && y < h - m - e && y >= h - 2 * m - e),
    gauche: cote(([x]) => x < m - e,       ([x, y]) => presDuMilieu(y, h) && x > m + e && x <= 2 * m + e),
    droite: cote(([x]) => x > w - m + e,   ([x, y]) => presDuMilieu(y, h) && x < w - m - e && x >= w - 2 * m - e),
  };
};
const OPPOSE = { [TENON]: CREUX, [CREUX]: TENON };

describe('cheminPiece (PZ2b) : le contour suit la forme', () => {
  const pw = 60, ph = 80, m = 12, W = pw + 2 * m, H = ph + 2 * m;
  const plat = { haut: PLAT, droite: PLAT, bas: PLAT, gauche: PLAT };
  const avec = (cote, type) => ({ ...plat, [cote]: type });
  const xs = (d) => pointsDe(d).map(([x]) => x), ys = (d) => pointsDe(d).map(([, y]) => y);

  it('quatre côtés plats : le rectangle de la pièce, décalé de la marge', () => {
    expect(pointsDe(cheminPiece(plat, pw, ph, m))).toEqual([[12, 12], [72, 12], [72, 92], [12, 92], [12, 12]]);
  });

  it('un tenon, un creux et un plat donnent des chemins différents', () => {
    for (const cote of ['haut', 'droite', 'bas', 'gauche']) {
      const chemins = [PLAT, TENON, CREUX].map((type) => cheminPiece(avec(cote, type), pw, ph, m));
      expect(new Set(chemins).size).toBe(3);
    }
  });

  it('un tenon sort de la marge entière, un creux entre d’autant dans la pièce, un plat reste droit', () => {
    expect(Math.max(...xs(cheminPiece(avec('droite', TENON), pw, ph, m)))).toBe(W);
    expect(Math.min(...xs(cheminPiece(avec('gauche', TENON), pw, ph, m)))).toBe(0);
    expect(Math.min(...ys(cheminPiece(avec('haut', TENON), pw, ph, m)))).toBe(0);
    expect(Math.max(...ys(cheminPiece(avec('bas', TENON), pw, ph, m)))).toBe(H);
    const creux = pointsDe(cheminPiece(avec('droite', CREUX), pw, ph, m)).filter(([x, y]) => y > m && y < m + ph);
    expect(Math.min(...creux.map(([x]) => x))).toBe(m + pw - m);
    expect(Math.max(...xs(cheminPiece(avec('droite', CREUX), pw, ph, m)))).toBe(m + pw);
    expect(Math.max(...xs(cheminPiece(plat, pw, ph, m)))).toBe(m + pw);
  });

  it('quelle que soit la forme, le contour reste dans la boîte agrandie', () => {
    for (const haut of [TENON, CREUX]) for (const droite of [TENON, CREUX]) for (const bas of [TENON, CREUX]) for (const gauche of [TENON, CREUX]) {
      for (const [x, y] of pointsDe(cheminPiece({ haut, droite, bas, gauche }, pw, ph, m))) {
        expect(x >= 0 && x <= W && y >= 0 && y <= H).toBe(true);
      }
    }
  });

  it('le tenon d’une pièce et le creux de sa voisine sont la même courbe (emboîtement sans trou ni chevauchement)', () => {
    // Points du contour hors des coins de la pièce, ramenés dans le repère de la voisine, triés.
    const courbe = (forme, decalage, horizontal) => pointsDe(cheminPiece(forme, pw, ph, m))
      .filter(([x, y]) => (horizontal ? y > m && y < m + ph : x > m && x < m + pw))
      .map(([x, y]) => (horizontal ? [x - decalage, y] : [x, y - decalage]))
      .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const comparer = (a, b) => {
      expect(a.length).toBeGreaterThan(4);
      expect(a).toHaveLength(b.length);
      a.forEach(([x, y], i) => { expect(x).toBeCloseTo(b[i][0], 1); expect(y).toBeCloseTo(b[i][1], 1); });
    };
    for (const type of [TENON, CREUX]) {
      // à droite de la pièce, sa voisine de droite est décalée de pw
      comparer(courbe(avec('droite', type), pw, true), courbe(avec('gauche', OPPOSE[type]), 0, true));
      // en bas, la voisine du dessous est décalée de ph
      comparer(courbe(avec('bas', type), ph, false), courbe(avec('haut', OPPOSE[type]), 0, false));
    }
  });

  it('la forme se relit dans le contour (outil des tests du jeu)', () => {
    const forme = { haut: TENON, droite: CREUX, bas: PLAT, gauche: TENON };
    expect(formeDuChemin(cheminPiece(forme, pw, ph, m), W, H, m)).toEqual(forme);
    expect(formeDuChemin(cheminPiece(plat, pw, ph, m), W, H, m)).toEqual(plat);
  });
});

it('propose le choix en solo', () => {
  open(null);
  expect(screen.getByText(CHOICE)).toBeTruthy();
});

it('en duel aussi, la démo propose le choix du niveau', () => {
  open(duel('Normal'));
  expect(screen.getByText(CHOICE)).toBeTruthy();
});

describe('chrono', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('le chrono part dès le choix du niveau', () => {
    open(null);
    fireEvent.click(screen.getByText('Facile'));
    act(() => { jest.advanceTimersByTime(2000); });
    expect(screen.getByText('00:02')).toBeTruthy();
  });
});

// Branchement de disposition.js dans le jeu (contrôles de PZ1 et PZ1e ; bugs B1, B3, B4 et B5).
// jsdom ne mesure rien : le canevas a une taille fixe, la photo une taille choisie, et jsdom n'a pas de PointerEvent.
describe('disposition dans le jeu', () => {
  let canevas, photo;
  const vraiRect = Element.prototype.getBoundingClientRect;
  const vraieImage = global.Image;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(Math, 'random').mockImplementation(hasardDepuis('pz1e')); // même tirage à chaque essai
    canevas = { w: 340, h: 526 }; // le canevas à 360 × 640, mesuré dans Chrome
    photo = { w: 600, h: 800 };   // portrait 3:4
    Element.prototype.getBoundingClientRect = function rect() {
      if (!this.classList?.contains('puzzle-canvas')) return vraiRect.call(this);
      return { left: 0, top: 0, x: 0, y: 0, width: canevas.w, height: canevas.h, right: canevas.w, bottom: canevas.h };
    };
    Element.prototype.setPointerCapture = () => {};
    window.PointerEvent = class extends MouseEvent {
      constructor(type, init = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 1;
        this.pointerType = init.pointerType ?? 'mouse';
      }
    };
    global.Image = class {
      set src(adresse) {
        setTimeout(() => { this.naturalWidth = photo.w; this.naturalHeight = photo.h; this.onload?.(); }, 0);
      }
    };
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    Element.prototype.getBoundingClientRect = vraiRect;
    delete Element.prototype.setPointerCapture;
    delete window.PointerEvent;
    global.Image = vraieImage;
  });

  let casesDepart = new Set(); // les places des pièces du bac au départ (coins « x,y »)
  const lancer = (niveau) => {
    const view = open(null);
    fireEvent.click(screen.getByText(niveau));
    act(() => { jest.advanceTimersByTime(100); }); // photo chargée
    act(() => { jest.advanceTimersByTime(100); }); // puis disposition recalculée à son format
    casesDepart = new Set(screen.queryAllByTestId('piece-bac').map((el) => `${parseFloat(el.style.left)},${parseFloat(el.style.top)}`));
    return view;
  };
  // La pièce elle-même (le div), et m : ce que son dessin déborde de chaque côté (les tenons, PZ2b).
  const margeDe = (el) => (el.dataset.piece === undefined ? 0 : -parseFloat(within(el).getByTestId('dessin-piece').style.left));
  const boite = (el) => ({
    x: parseFloat(el.style.left), y: parseFloat(el.style.top),
    w: parseFloat(el.style.width), h: parseFloat(el.style.height), m: margeDe(el),
  });
  const dessinDe = (el) => within(el).getByTestId('dessin-piece');
  // La forme d'une pièce, relue dans le contour de son dessin.
  const formeDe = (el) => {
    const svg = dessinDe(el);
    const d = within(el).getByTestId('chemin-decoupe').getAttribute('d');
    return formeDuChemin(d, Number(svg.getAttribute('width')), Number(svg.getAttribute('height')), margeDe(el));
  };
  const bac = () => screen.queryAllByTestId('piece-bac');
  const plateauEl = () => screen.getByTestId('plateau');
  const plateau = () => boite(plateauEl());
  const fantome = () => screen.queryByTestId('fantome');
  const enTete = () => screen.getByText('Rejouer'); // hors du canevas
  // Part de a couverte par b.
  const recouvrement = (a, b) => {
    const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
    const h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    return (w * h) / (a.w * a.h);
  };
  const pireRecouvrement = () => {
    const b = bac().map(boite);
    let pire = 0;
    for (let i = 0; i < b.length; i++) for (let j = 0; j < b.length; j++) if (i !== j) pire = Math.max(pire, recouvrement(b[i], b[j]));
    return pire;
  };
  const touche = (a, b) => a.x + a.w > b.x && a.x < b.x + b.w && a.y + a.h > b.y && a.y < b.y + b.h;
  const dansLeCanevas = (a) => a.x >= 0 && a.y >= 0 && a.x + a.w <= canevas.w && a.y + a.h <= canevas.h;
  // Les cases réservent la pièce et ses tenons : grille de pas pièce + 2 marges + ECART.
  // Quand la place manque, les pièces sont rangées en bandes, chacune ne réservant la marge que du côté de
  // ses tenons : les cases sont alors celles des pièces au départ, une par pièce.
  const surUneCase = (p) => ((p.x - p.m - ECART) % (p.w + 2 * p.m + ECART) === 0
    && (p.y - p.m - ECART) % (p.h + 2 * p.m + ECART) === 0) || casesDepart.has(`${p.x},${p.y}`);
  // La pièce est retrouvée par son numéro (sa place dans la photo), unique.
  const fondDe = (el) => el.dataset.piece;
  const pieceDe = (fond) => bac().find((el) => fondDe(el) === fond);
  // jsdom arrondit clientX et clientY à l'entier : une demi-largeur impaire décale d'un demi-pixel.
  const aDemiPixelPres = (a, b) => Math.abs(a.x - b.x) <= 0.5 && Math.abs(a.y - b.y) <= 0.5;
  const centreDe = (el) => { const b = boite(el); return { x: b.x + b.w / 2, y: b.y + b.h / 2 }; };
  const saisir = (el, pointerType = 'mouse', pointerId = 1) => {
    const { x, y } = centreDe(el);
    fireEvent.pointerDown(el, { pointerId, pointerType, clientX: x, clientY: y });
  };
  const glisser = (el, vers, cible = window, pointerType = 'mouse') => {
    const opts = { pointerId: 1, pointerType, clientX: vers.x, clientY: vers.y };
    saisir(el, pointerType);
    fireEvent.pointerMove(window, opts);
    fireEvent.pointerUp(cible, opts);
  };
  // Le centre de la case du plateau où la pièce est juste.
  // La place, dans le plateau, de la case où la pièce est juste (coin haut gauche).
  const caseDuPlateau = (el) => {
    const { w, h } = boite(el);
    const cols = Math.round(plateau().w / w), id = Number(fondDe(el));
    return { x: (id % cols) * w, y: Math.floor(id / cols) * h };
  };
  const saCase = (el) => {
    const { w, h } = boite(el);
    const pl = plateau();
    const cols = Math.round(pl.w / w), id = Number(fondDe(el)); // place de la pièce dans la photo
    return { x: pl.x + (id % cols) * w + w / 2, y: pl.y + Math.floor(id / cols) * h + h / 2 };
  };

  it('photo portrait, canevas 340 × 526 : chaque pièce du bac a sa place, sans recouvrement', () => {
    for (const [niveau, n] of [['Facile', 9], ['Difficile', 25], ['Expert', 36]]) {
      lancer(niveau);
      const pieces = bac().map(boite);
      expect(pieces).toHaveLength(n);
      expect(new Set(pieces.map((p) => `${p.x},${p.y}`)).size).toBe(n);
      expect(pireRecouvrement()).toBe(0);
      const pl = plateau();
      for (const p of pieces) {
        expect(dansLeCanevas(p)).toBe(true);
        expect(touche(p, pl)).toBe(false);
      }
      cleanup();
    }
  });

  it('le format de la photo chargée donne la forme des pièces', () => {
    const forme = (w, h) => {
      photo = { w, h };
      lancer('Normal');
      const [p] = bac().map(boite);
      cleanup();
      return p.h / p.w;
    };
    expect(forme(800, 600)).toBeCloseTo(0.75, 1);
    expect(forme(600, 800)).toBeCloseTo(4 / 3, 1);
  });

  it('la pose au centre de sa case marche toujours', () => {
    lancer('Facile');
    const el = bac()[0];
    glisser(el, saCase(el), plateauEl());
    expect(screen.getByText('1/9')).toBeTruthy();
    expect(screen.getAllByTestId('piece-posee')).toHaveLength(1);
    expect(bac()).toHaveLength(8);
  });

  it('lâchée sur le plateau hors aimantation : la pièce finit hors du plateau', () => {
    photo = { w: 600, h: 1067 }; // portrait 9:16 : le coin d'une case est loin de son centre
    lancer('Facile');
    const el = bac()[0];
    const fond = fondDe(el);
    const pl = plateau();
    const { w, h } = boite(el);
    // Le coin commun aux quatre premières cases, au milieu du plateau, loin des pièces du bac.
    glisser(el, { x: pl.x + w, y: pl.y + h }, plateauEl());
    expect(screen.getByText('0/9')).toBeTruthy(); // pas aimantée
    const p = boite(pieceDe(fond));
    expect(touche(p, pl)).toBe(false);
    expect(dansLeCanevas(p)).toBe(true);
    expect(pireRecouvrement()).toBeLessThanOrEqual(0.1);
  });

  // Contrôle de PZ1d, « Tests à ajouter » 5 : au doigt (et à la souris), poser une pièce, puis la lâcher hors case
  // en haut d'un plateau « haut » (à ECART du haut du canevas, sans place au-dessus), où l'ancien code la
  // remettait sur le plateau. Photo 9:16 : le coin commun à deux cases du haut est hors de portée d'aimantation.
  it.each(['touch', 'mouse'])('plateau en haut (%s) : posée au centre de sa case, puis lâchée entre deux cases du haut, elle finit hors du plateau', (pointerType) => {
    photo = { w: 600, h: 1067 };
    lancer('Facile');
    const pl = plateau();
    expect(pl.y).toBe(ECART);
    const [el, autre] = bac();
    glisser(el, saCase(el), plateauEl(), pointerType);
    expect(screen.getByText('1/9')).toBeTruthy();
    const fond = fondDe(autre);
    const { w } = boite(autre);
    for (const [x, y] of [[pl.x + w, pl.y + 1], [pl.x + 2 * w, pl.y + 1], [pl.x + w, 2], [pl.x + 2 * w, 2]]) {
      glisser(pieceDe(fond), { x, y }, plateauEl(), pointerType);
      expect(screen.getByText('1/9')).toBeTruthy(); // pas aimantée
      expect(fantome()).toBeNull();
      const p = boite(pieceDe(fond));
      expect(touche(p, pl)).toBe(false);
      expect(dansLeCanevas(p)).toBe(true);
      expect(pireRecouvrement()).toBeLessThanOrEqual(0.1);
    }
  });

  it.each(['mouse', 'touch'])('B1 (%s) : lâchée sur une autre pièce du bac, elle va sur une case libre', (pointerType) => {
    lancer('Difficile');
    const [el, autre] = bac();
    const fond = fondDe(el);
    const b = boite(autre);
    glisser(el, centreDe(autre), autre, pointerType);
    expect(bac()).toHaveLength(25);
    const p = boite(pieceDe(fond));
    expect(recouvrement(p, b)).toBe(0);
    expect(surUneCase(p)).toBe(true);
    expect(pireRecouvrement()).toBe(0);
    expect(touche(p, plateau())).toBe(false);
    expect(dansLeCanevas(p)).toBe(true);
  });

  it.each([
    ['Difficile', 25, 'mouse'], ['Difficile', 25, 'touch'], ['Facile', 9, 'mouse'], ['Facile', 9, 'touch'],
  ])('B3 (%s, %i pièces, %s) : lâchée hors du canevas, elle revient sur une case du bac et le fantôme disparaît', (niveau, n, pointerType) => {
    lancer(niveau);
    // au-dessus du canevas (sur les compteurs), à gauche, au milieu, à droite, puis sous le canevas
    for (const vers of [{ x: 20, y: -30 }, { x: 170, y: -30 }, { x: 320, y: -30 }, { x: 170, y: canevas.h + 40 }]) {
      const el = bac()[0];
      const fond = fondDe(el);
      glisser(el, vers, enTete(), pointerType);
      expect(fantome()).toBeNull();
      expect(bac()).toHaveLength(n);
      const p = boite(pieceDe(fond));
      expect(dansLeCanevas(p)).toBe(true);
      expect(touche(p, plateau())).toBe(false);
      expect(pireRecouvrement()).toBe(0);
      // sur une case de départ : les cases sont alignées sur une grille de pas pièce + ECART
      expect(surUneCase(p)).toBe(true);
    }
  });

  describe('écouteurs posés sur window pendant un glisser', () => {
    const TYPES = ['pointermove', 'pointerup', 'pointercancel', 'blur', 'visibilitychange'];
    // Les écouteurs du glisser encore posés (« window:pointerup »…) : chaque ajout doit avoir son retrait.
    const espionner = () => {
      const poses = [];
      const encore = [];
      for (const [nom, cible] of [['window', window], ['document', document]]) {
        const ajouter = cible.addEventListener.bind(cible), retirer = cible.removeEventListener.bind(cible);
        jest.spyOn(cible, 'addEventListener').mockImplementation((type, fn, opts) => {
          if (TYPES.includes(type)) { poses.push({ cible, type, fn }); encore.push(`${nom}:${type}`); }
          return ajouter(type, fn, opts);
        });
        jest.spyOn(cible, 'removeEventListener').mockImplementation((type, fn, opts) => {
          const i = poses.findIndex((p) => p.cible === cible && p.type === type && p.fn === fn);
          if (i >= 0) { poses.splice(i, 1); encore.splice(i, 1); }
          return retirer(type, fn, opts);
        });
      }
      return encore; // des noms, pas window lui-même : jest ne saurait pas l'afficher en cas d'échec
    };

    it('glisser complet : tout est posé pendant, rien ne reste après', () => {
      lancer('Facile');
      const poses = espionner();
      saisir(bac()[0]);
      expect(poses.map((p) => p.split(':')[1]).sort()).toEqual([...TYPES].sort());
      fireEvent.pointerUp(window, { pointerId: 1, clientX: 20, clientY: -30 });
      expect(poses).toEqual([]);
    });

    it('jeu démonté en plein glisser : rien ne reste', () => {
      const { unmount } = lancer('Facile');
      const poses = espionner();
      saisir(bac()[0]);
      expect(poses).toHaveLength(TYPES.length);
      unmount();
      expect(poses).toEqual([]);
    });

    it('« Rejouer » en plein glisser : rien ne reste, plus de fantôme', () => {
      lancer('Facile');
      const poses = espionner();
      saisir(bac()[0]);
      fireEvent.click(enTete());
      expect(poses).toEqual([]);
      expect(fantome()).toBeNull();
    });

    it('deux saisies de suite : les écouteurs de la première sont retirés', () => {
      lancer('Facile');
      const poses = espionner();
      const [a, b] = bac();
      saisir(a);
      saisir(b, 'touch', 2);
      expect(poses).toHaveLength(TYPES.length);
      fireEvent.pointerUp(window, { pointerId: 2, clientX: 20, clientY: -30 });
      expect(poses).toEqual([]);
      expect(bac()).toHaveLength(9);
    });

    it('pointercancel sur window hors du canevas : la pièce revient sur une case du bac, plus de fantôme', () => {
      lancer('Facile');
      const el = bac()[0];
      const fond = fondDe(el);
      saisir(el, 'touch');
      fireEvent.pointerCancel(window, { pointerId: 1, pointerType: 'touch', clientX: 170, clientY: -30 });
      expect(fantome()).toBeNull();
      expect(bac()).toHaveLength(9);
      expect(surUneCase(boite(pieceDe(fond)))).toBe(true);
      expect(pireRecouvrement()).toBe(0);
    });

    it('pointermove sur window : le fantôme suit le pointeur, même hors du canevas', () => {
      lancer('Facile');
      const el = bac()[0];
      const { w, h } = boite(el);
      saisir(el);
      fireEvent.pointerMove(window, { pointerId: 1, clientX: 200, clientY: 300 });
      expect(boite(fantome())).toMatchObject({ x: 200 - w / 2, y: 300 - h / 2 });
      fireEvent.pointerMove(window, { pointerId: 1, clientX: 50, clientY: -40 });
      expect(boite(fantome())).toMatchObject({ x: 50 - w / 2, y: -40 - h / 2 });
    });

    it('un autre pointeur levé ne lâche pas la pièce', () => {
      lancer('Facile');
      const el = bac()[0];
      saisir(el, 'touch', 1);
      fireEvent.pointerMove(window, { pointerId: 2, clientX: 20, clientY: -30 });
      fireEvent.pointerUp(window, { pointerId: 2, clientX: 20, clientY: -30 });
      expect(fantome()).not.toBeNull();
      expect(bac()).toHaveLength(8);
      fireEvent.pointerUp(window, { pointerId: 1, clientX: 20, clientY: -30 });
      expect(fantome()).toBeNull();
      expect(bac()).toHaveLength(9);
    });
  });

  it('lâchée à 3 px de sa propre place : elle reste là (sa place d’avant ne la gêne pas)', () => {
    lancer('Difficile');
    const el = bac()[0];
    const fond = fondDe(el);
    const avant = boite(el);
    const { x, y } = centreDe(el);
    glisser(el, { x: x + 3, y });
    expect(aDemiPixelPres(boite(pieceDe(fond)), { x: avant.x + 3, y: avant.y })).toBe(true);
  });

  it('lâchée sur l’ancienne place du bac d’une pièce posée : elle y reste', () => {
    lancer('Difficile');
    const [posee] = bac();
    // Une pièce dont les tenons tiennent dans la place de la pièce posée (pas de tenon là où elle n'en a pas) :
    // sinon un tenon pourrait sortir du canevas ou mordre une voisine, et elle serait décalée à raison.
    const fp = formeDe(posee);
    const autre = bac().find((el) => el !== posee
      && ['haut', 'droite', 'bas', 'gauche'].every((c) => formeDe(el)[c] !== TENON || fp[c] === TENON));
    expect(autre).toBeTruthy();
    const fond = fondDe(autre);
    const place = boite(posee);
    glisser(posee, saCase(posee), plateauEl());
    expect(screen.getByText('1/25')).toBeTruthy();
    glisser(pieceDe(fond), { x: place.x + place.w / 2, y: place.y + place.h / 2 });
    expect(aDemiPixelPres(boite(pieceDe(fond)), place)).toBe(true);
  });

  describe('B4 : bac sans case libre (canevas 160 × 200, expert : 10 cases pour 36 pièces, tenons compris)', () => {
    // Une pièce qui partage sa case avec une autre, et une pièce d'une autre case.
    const choisir = () => {
      const pieces = bac();
      const a = pieces.find((p) => pieces.some((q) => q !== p && boite(q).x === boite(p).x && boite(q).y === boite(p).y));
      const b = pieces.find((p) => boite(p).x !== boite(a).x || boite(p).y !== boite(a).y);
      return [a, b];
    };
    beforeEach(() => { canevas = { w: 160, h: 200 }; photo = { w: 600, h: 600 }; });

    it('lâchée sur une autre pièce, elle reste à sa place au lieu de s’empiler', () => {
      lancer('Expert');
      const [a, b] = choisir();
      const fondA = fondDe(a), avant = boite(a), cibleB = boite(b);
      glisser(a, centreDe(b));
      const apres = boite(pieceDe(fondA));
      expect(apres).toEqual(avant);
      expect(recouvrement(apres, cibleB)).toBe(0);
    });

    it('lâchée hors du canevas, elle reste à sa place', () => {
      lancer('Expert');
      const [a] = choisir();
      const fondA = fondDe(a), avant = boite(a);
      glisser(a, { x: 80, y: -30 }, enTete());
      expect(boite(pieceDe(fondA))).toEqual(avant);
      expect(fantome()).toBeNull();
    });

    it('K5 : une pièce posée sur une mauvaise case, lâchée sur une pièce du bac, retourne sur cette mauvaise case', () => {
      lancer('Expert');
      const [a, b] = choisir();
      const fondA = fondDe(a), fondB = fondDe(b);
      glisser(a, saCase(b), plateauEl()); // a sur la case de b
      expect(screen.getByText('1/36')).toBeTruthy();
      const caseB = caseDuPlateau(b);
      const [posee] = screen.getAllByTestId('piece-posee');
      expect(posee.dataset.piece).toBe(fondA);
      saisir(posee);
      const vers = centreDe(pieceDe(fondB));
      fireEvent.pointerUp(window, { pointerId: 1, clientX: vers.x, clientY: vers.y });
      const apres = screen.getAllByTestId('piece-posee');
      expect(apres).toHaveLength(1); // la bonne case de a reste vide
      expect(apres[0].dataset.piece).toBe(fondA);
      expect(boite(apres[0])).toMatchObject(caseB);
      expect(pieceDe(fondA)).toBeUndefined();
      expect(fantome()).toBeNull();
    });

    it('une pièce posée, lâchée sur une pièce du bac, retourne sur sa case du plateau', () => {
      lancer('Expert');
      const [a, b] = choisir();
      const fondA = fondDe(a), fondB = fondDe(b);
      glisser(a, saCase(a), plateauEl());
      expect(screen.getByText('1/36')).toBeTruthy();
      const [posee] = screen.getAllByTestId('piece-posee');
      const { x, y } = centreDe(posee);
      fireEvent.pointerDown(posee, { pointerId: 1, clientX: plateau().x + x, clientY: plateau().y + y });
      const vers = centreDe(pieceDe(fondB));
      fireEvent.pointerUp(window, { pointerId: 1, clientX: vers.x, clientY: vers.y });
      expect(screen.getByText('1/36')).toBeTruthy();
      expect(pieceDe(fondA)).toBeUndefined();
    });
  });

  describe('B5 : onglet ou fenêtre quittés en plein glisser', () => {
    const cacherDocument = () => {
      jest.spyOn(document, 'hidden', 'get').mockReturnValue(true);
      fireEvent(document, new Event('visibilitychange'));
    };

    it.each([['blur', () => fireEvent.blur(window)], ['document caché', cacherDocument]])(
      'K5 (%s) : une pièce posée sur une mauvaise case, ressaisie, retourne sur cette mauvaise case',
      (_, quitter) => {
        lancer('Facile');
        const [a, b] = bac();
        const fondA = fondDe(a);
        const caseB = caseDuPlateau(b);
        glisser(a, saCase(b), plateauEl()); // a sur la case de b
        expect(screen.getByText('1/9')).toBeTruthy();
        saisir(screen.getAllByTestId('piece-posee')[0]);
        expect(screen.getByText('0/9')).toBeTruthy();
        quitter();
        expect(fantome()).toBeNull();
        expect(screen.getByText('1/9')).toBeTruthy();
        const posees = screen.getAllByTestId('piece-posee');
        expect(posees).toHaveLength(1); // la bonne case de a reste vide
        expect(posees[0].dataset.piece).toBe(fondA);
        expect(boite(posees[0])).toMatchObject(caseB);
        expect(bac()).toHaveLength(8);
      }
    );

    it('document caché : plus de fantôme, la pièce du bac revient à sa place', () => {
      lancer('Facile');
      const el = bac()[0];
      const fond = fondDe(el), avant = boite(el);
      saisir(el);
      fireEvent.pointerMove(window, { pointerId: 1, clientX: 200, clientY: 300 });
      cacherDocument();
      expect(fantome()).toBeNull();
      expect(bac()).toHaveLength(9);
      expect(boite(pieceDe(fond))).toEqual(avant);
      // le bouton relâché plus tard, ailleurs, ne fait plus rien
      fireEvent.pointerUp(window, { pointerId: 1, clientX: 20, clientY: -30 });
      expect(boite(pieceDe(fond))).toEqual(avant);
    });

    it('fenêtre quittée (blur) : une pièce posée retourne sur sa case', () => {
      lancer('Facile');
      const el = bac()[0];
      glisser(el, saCase(el), plateauEl());
      const [posee] = screen.getAllByTestId('piece-posee');
      fireEvent.pointerDown(posee, { pointerId: 1, clientX: 0, clientY: 0 });
      expect(screen.getByText('0/9')).toBeTruthy();
      fireEvent.blur(window);
      expect(fantome()).toBeNull();
      expect(screen.getByText('1/9')).toBeTruthy();
    });

    it('document qui reste visible : rien ne change, le glisser en cours continue', () => {
      lancer('Facile');
      const avant = bac().map(boite);
      fireEvent(document, new Event('visibilitychange'));
      expect(bac().map(boite)).toEqual(avant);
      saisir(bac()[0]);
      fireEvent(document, new Event('visibilitychange'));
      expect(fantome()).not.toBeNull();
      expect(bac()).toHaveLength(8);
    });
  });

  describe('formes des pièces (PZ2b)', () => {
    const toutes = () => [...bac(), ...screen.queryAllByTestId('piece-posee')];
    const formesDu = () => Object.fromEntries(toutes().map((el) => [fondDe(el), formeDe(el)]));
    // La boîte de chaque pièce du bac : la marge du côté de ses tenons seulement.
    const boitesDuBac = () => bac().map((el) => {
      const b = boite(el), f = formeDe(el), t = (cote) => (f[cote] === TENON ? b.m : 0);
      return { x: b.x - t('gauche'), y: b.y - t('haut'), w: b.w + t('gauche') + t('droite'), h: b.h + t('haut') + t('bas') };
    });
    const pireDesBoites = () => {
      const bs = boitesDuBac();
      let p = 0;
      for (const a of bs) for (const b of bs) if (a !== b) p = Math.max(p, recouvrement(a, b));
      return p;
    };

    it('boîte agrandie d’un tenon de chaque côté, image décalée d’autant et découpée par le contour', () => {
      lancer('Normal');
      for (const el of bac()) {
        const { w, h, m } = boite(el);
        const id = Number(fondDe(el)), col = id % 4, row = Math.floor(id / 4);
        expect(m).toBe(Math.ceil(Math.min(w, h) * MARGE_TENON));
        expect(m).toBeGreaterThan(0);
        const svg = dessinDe(el);
        expect(Number(svg.getAttribute('width'))).toBe(w + 2 * m);
        expect(Number(svg.getAttribute('height'))).toBe(h + 2 * m);
        expect(svg.style.top).toBe(`${-m}px`);
        const image = within(el).getByTestId('image-piece');
        expect(image.getAttribute('href')).toMatch(/^\/demo-photos\//);
        expect(Number(image.getAttribute('x'))).toBe(m - col * w);
        expect(Number(image.getAttribute('y'))).toBe(m - row * h);
        expect(Number(image.getAttribute('width'))).toBe(4 * w);
        expect(Number(image.getAttribute('height'))).toBe(4 * h);
        // découpée par son clipPath, dont le chemin est celui de sa forme
        const clip = within(el).getByTestId('decoupe');
        expect(clip.tagName.toLowerCase()).toBe('clippath');
        expect(image.getAttribute('clip-path')).toBe(`url(#${clip.id})`);
        expect(within(el).getByTestId('chemin-decoupe').getAttribute('d'))
          .toBe(within(el).getByTestId('contour-piece').getAttribute('d'));
        expect(el.style.backgroundImage).toBe(''); // plus de rectangle d'image sous le dessin
      }
      expect(new Set(bac().map((el) => within(el).getByTestId('decoupe').id)).size).toBe(16);
    });

    it('bords plats, coins à deux côtés plats, aucun côté plat à l’intérieur, voisines emboîtées', () => {
      lancer('Difficile');
      const formes = formesDu();
      expect(Object.keys(formes)).toHaveLength(25);
      const voisines = [];
      for (let l = 0; l < 5; l++) for (let c = 0; c < 5; c++) {
        const f = formes[l * 5 + c];
        expect(f.haut === PLAT).toBe(l === 0);
        expect(f.bas === PLAT).toBe(l === 4);
        expect(f.gauche === PLAT).toBe(c === 0);
        expect(f.droite === PLAT).toBe(c === 4);
        if (c < 4) voisines.push([f.droite, formes[l * 5 + c + 1].gauche]);
        if (l < 4) voisines.push([f.bas, formes[(l + 1) * 5 + c].haut]);
      }
      expect(voisines).toHaveLength(40);
      expect(voisines.map(([, b]) => b)).toEqual(voisines.map(([a]) => OPPOSE[a]));
      expect(Object.values(formes).filter((f) => Object.values(f).filter((t) => t === PLAT).length === 2)).toHaveLength(4);
    });

    it('formes tirées une fois par partie : ni le glisser ni le redimensionnement ne les changent', () => {
      lancer('Normal');
      const avant = formesDu();
      const [el] = bac();
      glisser(el, saCase(el), plateauEl());
      glisser(bac()[0], { x: 20, y: -30 }, enTete());
      saisir(screen.getAllByTestId('piece-posee')[0]);
      fireEvent.blur(window);
      expect(formesDu()).toEqual(avant);
      const largeurAvant = boite(bac()[0]).w;
      canevas = { w: 1408, h: 752 };
      fireEvent(window, new Event('resize'));
      act(() => { jest.advanceTimersByTime(100); });
      expect(boite(bac()[0]).w).not.toBe(largeurAvant); // la disposition a bien changé
      expect(formesDu()).toEqual(avant);
    });

    it('B3 avec tenons : lâchée hors du canevas, elle ne va pas sur une case libre que couvre le tenon d’une voisine', () => {
      canevas = { w: 1408, h: 752 }; // la place ne manque pas : la grille de cases réserve les quatre marges
      lancer('Facile'); // photo portrait : 12 cases pour 9 pièces
      const pl = plateau();
      const { w, h, m } = boite(bac()[0]);
      const pas = w + 2 * m + ECART;
      const cases = casesLibres({
        largeur: canevas.w, hauteur: canevas.h, plateau: { boardL: pl.x, boardT: pl.y, boardW: pl.w, boardH: pl.h },
        pieceW: w, pieceH: h, margeX: m, margeY: m,
      });
      const occupee = (c) => bac().find((el) => boite(el).x === c.x && boite(el).y === c.y);
      const vides = cases.filter((c) => !occupee(c));
      expect(vides.length).toBeGreaterThan(0);
      // Une case vide dont la voisine de gauche ou de droite porte une pièce X, avec un tenon tourné vers elle.
      let vide, x, sens;
      for (const c of vides) for (const decalage of [-pas, pas]) {
        const el = !x && occupee({ x: c.x + decalage, y: c.y });
        const cote = decalage < 0 ? 'droite' : 'gauche';
        if (el && formeDe(el)[cote] === TENON) { vide = c; x = el; sens = -Math.sign(decalage); }
      }
      expect(x).toBeTruthy();
      // X glissée vers la case vide jusqu'à toucher sa pièce : son corps n'y entre pas, son tenon y entre de m.
      const dx = 2 * m + ECART;
      const fondX = fondDe(x), depart = centreDe(x);
      glisser(x, { x: depart.x + sens * dx, y: depart.y });
      const xApres = boite(pieceDe(fondX));
      expect(aDemiPixelPres(xApres, { x: vide.x - sens * pas + sens * dx, y: vide.y })).toBe(true);
      // Y, la pièce la plus loin de la case vide (sa propre case, libérée, ne doit pas être plus proche),
      // lâchée juste hors du canevas, en un point d'où la case vide serait choisie si l'on oubliait les tenons.
      const loin = (el) => Math.hypot(boite(el).x - vide.x, boite(el).y - vide.y);
      const y = bac().filter((el) => fondDe(el) !== fondX).reduce((a, b) => (loin(b) > loin(a) ? b : a));
      const fondY = fondDe(y);
      const autres = bac().filter((el) => fondDe(el) !== fondY).map(boite);
      const bord = [];
      for (let t = 0; t <= canevas.w; t += 8) bord.push({ x: t, y: -2 }, { x: t, y: canevas.h + 2 });
      for (let t = 0; t <= canevas.h; t += 8) bord.push({ x: -2, y: t }, { x: canevas.w + 2, y: t });
      // Sans compter les tenons, la case vide serait choisie (le défaut que ce test garde).
      const sansTenons = (p) => caseLibreLaPlusProche(p.x - w / 2, p.y - h / 2, cases, autres, w, h);
      const vers = bord.find((p) => { const c = sansTenons(p); return c && c.x === vide.x && c.y === vide.y; });
      expect(vers).toBeTruthy();
      glisser(y, vers, enTete());
      const py = boite(pieceDe(fondY));
      expect({ x: py.x, y: py.y }).not.toEqual({ x: vide.x, y: vide.y });
      expect(surUneCase(py)).toBe(true);
      const boiteDe = (b) => ({ x: b.x - b.m, y: b.y - b.m, w: b.w + 2 * b.m, h: b.h + 2 * b.m });
      for (const o of bac().filter((el) => fondDe(el) !== fondY).map(boite)) {
        expect(recouvrement(boiteDe(py), boiteDe(o))).toBeLessThanOrEqual(0.1);
      }
    });

    it.each([['Facile', 9], ['Difficile', 25]])('%s, téléphone : chaque pièce ne réserve la marge que du côté de ses tenons ; plus grandes, sans recouvrement', (niveau, n) => {
      lancer(niveau);
      const { w, h, m } = boite(bac()[0]);
      expect(m).toBe(Math.ceil(Math.min(w, h) * 0.2)); // un tenon : 0,2 du plus petit côté
      const cotes = Math.round(Math.sqrt(n));
      const quatreMarges = calculerDisposition({
        largeur: canevas.w, hauteur: canevas.h, cols: cotes, rows: cotes, ratioImage: photo.h / photo.w, margeTenon: MARGE_TENON,
      });
      expect(w).toBeGreaterThan(quatreMarges.pieceW);
      const boites = boitesDuBac, pire = pireDesBoites;
      expect(boites()).toHaveLength(n);
      expect(pire()).toBe(0);
      const pl = plateau();
      for (const b of boites()) {
        expect(dansLeCanevas(b)).toBe(true);
        expect(touche(b, pl)).toBe(false);
      }
      // lâchées sur une autre pièce du bac, à la souris puis au doigt : toujours rien qui se recouvre
      for (const pointerType of ['mouse', 'touch']) {
        const [el, autre] = bac();
        glisser(el, centreDe(autre), autre, pointerType);
        expect(pire()).toBe(0);
      }
    });

    it('lâchée dans le bac contre une pièce, son tenon compte : elle n’y reste pas si sa boîte la couvre', () => {
      lancer('Facile'); // téléphone : pièces rangées en bandes
      // Deux voisines C puis B d'une même bande ; C part sur le plateau, sa place se libère.
      const places = bac().map((el) => ({ el, b: boite(el) })).sort((p, q) => p.b.y - q.b.y || p.b.x - q.b.x);
      let c, b;
      // C juste à gauche de B, sans le plateau entre elles ni tout près : A, lâchée à gauche de B, ne doit pas
      // s'aimanter à une case du plateau.
      const loinDuPlateau = (q) => !touche({ x: q.x - 2 * q.w, y: q.y - q.h, w: 2 * q.w, h: 3 * q.h }, plateau());
      for (let k = 0; k + 1 < places.length && !b; k++) {
        if (places[k].b.y === places[k + 1].b.y && loinDuPlateau(places[k + 1].b)) [c, b] = [places[k].el, places[k + 1].el];
      }
      expect(b).toBeTruthy();
      const fondB = fondDe(b), fondC = fondDe(c);
      glisser(c, saCase(c), plateauEl());
      expect(screen.getAllByTestId('piece-posee')).toHaveLength(1);
      // A, une pièce avec un tenon à droite, lâchée corps contre corps à gauche de B.
      const a = bac().find((el) => ![fondB, fondC].includes(fondDe(el)) && formeDe(el).droite === TENON);
      expect(a).toBeTruthy();
      const fondA = fondDe(a);
      const pb = boite(pieceDe(fondB));
      const cible = { x: pb.x - pb.w, y: pb.y };
      glisser(a, { x: cible.x + pb.w / 2, y: cible.y + pb.h / 2 });
      const pa = boite(pieceDe(fondA));
      expect({ x: pa.x, y: pa.y }).not.toEqual(cible);
      expect(pireDesBoites()).toBeLessThanOrEqual(0.1);
    });

    it('bug 1 : lâchée hors du canevas au-dessus de la case libérée d’une pièce de bord, une pièce à tenon de ce côté ne déborde pas', () => {
      lancer('Facile'); // téléphone : pièces rangées en bandes, chaque case taillée pour sa pièce
      const pl = plateau();
      // A : une pièce du bac collée au bord gauche (sans tenon à gauche) ; Q : une pièce avec un tenon à gauche.
      const a = bac().find((el) => boite(el).x === ECART && formeDe(el).gauche !== TENON);
      expect(a).toBeTruthy();
      const q = bac().find((el) => el !== a && formeDe(el).gauche === TENON);
      expect(q).toBeTruthy();
      const fondA = fondDe(a), fondQ = fondDe(q);
      const caseA = boite(a);
      glisser(a, saCase(a), plateauEl()); // la case de A se libère
      expect(pieceDe(fondA)).toBeUndefined();
      // Q lâchée sur l'en-tête, juste au-dessus de la case de A
      glisser(pieceDe(fondQ), { x: caseA.x + caseA.w / 2, y: -30 }, enTete());
      const pq = boite(pieceDe(fondQ)), f = formeDe(pieceDe(fondQ)), t = (cote) => (f[cote] === TENON ? pq.m : 0);
      const serree = { x: pq.x - t('gauche'), y: pq.y - t('haut'), w: pq.w + t('gauche') + t('droite'), h: pq.h + t('haut') + t('bas') };
      expect(dansLeCanevas(serree)).toBe(true);
      expect(touche(serree, { x: pl.x - ECART, y: pl.y - ECART, w: pl.w + 2 * ECART, h: pl.h + 2 * ECART })).toBe(false);
      expect(pireDesBoites()).toBe(0);
    });

    it('en duel, les formes sont tirées avec Math.random, comme la photo de chaque joueur', () => {
      Math.random.mockImplementation(() => 0.25); // < 0,5 : chaque côté intérieur tiré est un tenon
      open({ ...duel('Normal'), opponentPseudo: 'Bob' });
      fireEvent.click(screen.getByText('Normal')); // la démo fait choisir le niveau, même en duel
      act(() => { jest.advanceTimersByTime(100); });
      act(() => { jest.advanceTimersByTime(100); });
      const formes = formesDu();
      expect(Object.keys(formes)).toHaveLength(16);
      const ids = Array.from({ length: 16 }, (_, id) => id);
      expect(ids.filter((id) => id % 4 < 3).map((id) => formes[id].droite)).toEqual(Array(12).fill(TENON));
      expect(ids.filter((id) => id < 12).map((id) => formes[id].bas)).toEqual(Array(12).fill(TENON));
    });

    it.each(['mouse', 'touch'])('la pose ne change pas (%s) : même seuil, au centre de la case, pièce à la place de sa case', (pointerType) => {
      lancer('Facile');
      const aGauche = bac().filter((el) => Number(fondDe(el)) % 3 === 0); // pièces de la première colonne
      const [a, b] = aGauche;
      const { w, h } = boite(a);
      const seuil = Math.min(w, h) * 0.85;
      // 3 px en deçà du seuil, vers l'extérieur du plateau : posée sur sa case
      const ca = saCase(a);
      glisser(a, { x: ca.x - seuil + 3, y: ca.y }, plateauEl(), pointerType);
      expect(screen.getByText('1/9')).toBeTruthy();
      const [posee] = screen.getAllByTestId('piece-posee');
      expect(boite(posee)).toMatchObject({ ...caseDuPlateau(a), w, h });
      expect(dessinDe(posee).style.left).toBe(`${-boite(posee).m}px`);
      // juste au-delà du seuil : pas posée
      const cb = saCase(b);
      glisser(b, { x: cb.x - seuil - 3, y: cb.y }, window, pointerType);
      expect(screen.getByText('1/9')).toBeTruthy();
      // la voisine de droite de a, posée à sa case : décalée d'une pièce, son dessin emboîté dans celui de a
      const voisine = bac().find((el) => Number(fondDe(el)) === Number(fondDe(a)) + 1);
      glisser(voisine, saCase(voisine), plateauEl(), pointerType);
      expect(screen.getByText('2/9')).toBeTruthy();
      const [pa, pv] = ['' + fondDe(a), '' + (Number(fondDe(a)) + 1)]
        .map((f) => screen.getAllByTestId('piece-posee').find((el) => fondDe(el) === f));
      expect(boite(pv).x - boite(pa).x).toBe(w);
      expect(formeDe(pv).gauche).toBe(OPPOSE[formeDe(pa).droite]);
    });
  });
});
