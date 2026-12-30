// Библиотека ручной расстановки. X — длина, Y — вверх, фасад на +Z.
import * as THREE from 'three';

const half = Math.PI / 2, sides = [-1, 1];
// Мел, охра, сурик, выцветшая эмаль и дымчатое стекло.
const ink = 0x353737, steel = 0x96968b, ice = 0xd5d0be, gold = 0xc6a364, red = 0xb3654e;
const cyan = 0x8cc1b6, pink = 0xb66a67, mint = 0x67958a, plum = 0x676570, glass = 0x344a50;

export function registerYard({ def, B, C, part, M }) {
  const prop = (id, w, h, d, build, thumbView = [.57, .41, 1]) => def(id, { w, h, d, mat: 'metal', hp: 0, thumbView }, build);
  // Износ на всю грань, без повторов. Длинные балки и кузова оставляем однотонными:
  // по ним уже идут отдельные панели, а карта на основе вызвала бы лишнюю тесселяцию.
  const box = (w, h, d, x, y, z, col, rz = 0) => {
    const paint = w <= 2.7 && col !== ink && col !== glass;
    part(new THREE.BoxGeometry(w, h, d), x, y, z, M(paint ? 'yard_paint' : null, col), { rz });
  };
  // Плоские нормали сохраняют угловатый силуэт и грани даже на маленькой иконке.
  function taper(rt, rb, h, x, y, z, col, o = {}) {
    const geo = new THREE.CylinderGeometry(rt, rb, h, o.seg || 8, 1, !!o.open).toNonIndexed();
    geo.computeVertexNormals();
    const m = M(col === ink ? null : 'yard_paint', col, { emissive: o.em, side: o.side });
    part(geo, x, y, z, m, o);
  }
  const drum = (r, h, x, y, z, col, rx = 0, seg = 8) => taper(r, r, h, x, y, z, col, { rx, seg });
  const glow = (w, h, d, x, y, z, col, rz = 0) => B(w, h, d, x, y, z, null, col, { basic: true, rz });
  const panel = (key, w, h, x, y, z, ry = 0) => part(new THREE.PlaneGeometry(w, h), x, y, z, M(key), { ry });
  const ring = (r, tube, x, y, z, col, rx = 0) => part(new THREE.TorusGeometry(r, tube, 4, 12), x, y, z, M(null, col), { rx });
  const warning = (w, h, d, x, y, z) => B(w, h, d, x, y, z, 'hazard', 0xd3c5ae, { tile: 1.25 });

  prop('yard_lift', 2.2, 2.8, 1.2, () => {
    box(2.1, .4, 1, 0, .4, 0, 0x536f79);
    panel('yard_service', .43, .23, 0, .4, .51);
    for (const s of sides) {
      for (const a of sides) {
        drum(.22, .16, .78 * a, .22, s * .52, ink, half);
        box(2.24, .13, .08, 0, 1.2, s * .42 + a * .05, ice, a * .58);
        box(.06, .85, .06, a, 2.34, .5 * s, gold);
      }
      drum(.12, .22, 0, 1.2, s * .44, red, half);
      for (const y of [2.4, 2.76]) {
        box(2.06, .08, .08, 0, y, s * .5, gold);
        box(.06, .08, .94, s, y, 0, gold);
      }
    }
    warning(2.2, .2, 1.2, 0, 1.85, 0);
  });
  prop('yard_compressor', 1.46, 1.1264, .76, () => {
    taper(.32, .32, 1.12, 0, .45, 0, red, { rz: half, seg: 12 });
    for (const s of sides) {
      taper(.17, .32, .17, s * .645, .45, 0, red, { rz: -s * half, seg: 12 });
      drum(.18, .14, -.4, .18, s * .31, ink, half);
      box(.21, .36, .29, .11 + s * .21, .92, 0, steel, -s * .39);
    }
    box(.12, .22, .38, .42, .11, 0, ink);
    box(.33, .26, .4, -.36, .89, 0, ink);
    drum(.13, .13, -.35, .94, .22, ice, half);
    panel('yard_dial', .25, .25, -.35, .94, .29);
    panel('yard_service', .34, .17, .16, .45, .328);
  });
  prop('yard_fan', 1.8, 1.94, .86, () => {
    for (const s of sides) {
      box(.14, 1.1, .19, s * .79, .55, 0, gold);
      box(.22, .12, .86, s * .79, .06, 0, ink);
    }
    drum(.84, .46, 0, 1.1, 0, 0xae613f, half, 12);
    drum(.77, .48, 0, 1.1, 0, ink, half, 12);
    for (const s of sides) {
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3;
        box(.55, .21, .07, .42 * Math.cos(a), 1.1 + .42 * Math.sin(a), .28 * s, ice, a + .32);
      }
      drum(.21, .12, 0, 1.1, s * .29, gold, half);
    }
  }, [.34, .18, 1]);
  prop('yard_conveyor', 3.6, 1.48, 1.05, () => {
    for (const s of sides) {
      for (const a of sides) box(.14, .85, .14, a * 1.44, .425, s * .41, steel);
      box(3.6, .19, .1, 0, .81, .47 * s, 0x657f87);
      warning(.6, .16, .11, 1.48, .81, s * .47);
    }
    for (let i = -7; i <= 7; i++) drum(.11, .84, .235 * i, .81, 0, i % 2 ? steel : ice, half, 8);
    for (const x of [-.96, .48]) B(.73, .56, .65, x, 1.2, 0, 'crate', 0xcfc2ab, { tile: .7 });
  });
  prop('yard_jack', 1.65, 1.22, .7, () => {
    for (const s of sides) {
      box(1.37, .085, .18, .14, .12, .24 * s, gold);
      drum(.07, .15, .69, .07, .24 * s, ink, half);
      drum(.14, .11, -.54, .14, .2 * s, ink, half);
      box(.07, .22, .05, -.77, 1.09, .2 * s, ink);
    }
    box(.36, .43, .7, -.49, .345, 0, gold);
    box(.08, .75, .08, -.684, .72, 0, ink, .25);
    for (const y of [1, 1.18]) box(.11, .08, .45, -.77, y, 0, ink);
  }, [.55, .8, 1]);
  prop('yard_ducts', 2.6, 1.48, 1.68, () => {
    for (const s of sides) box(.2, .14, 1.68, .86 * s, .07, 0, 0x917355);
    for (const [y, z] of [[.5, -.36], [.5, .36], [1.12, 0]]) {
      for (const r of [.35, .306]) taper(r, r, 2.6, 0, y, z, r > .31 ? 0xaeb3ac : ink, { rz: half, open: true, seg: 12, side: 'double' });
      for (const s of sides) {
        part(new THREE.RingGeometry(.306, .35, 16), s * 1.3, y, z, M(null, ice), { ry: s * half });
        taper(.36, .36, .13, s * .86, y, z, red, { rz: half, seg: 12, open: true });
      }
    }
  }, [1.1, .54, 1]);
  prop('yard_survey', .8832, 1.67, 1.0198, () => {
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI * 2 / 3;
      B(.072, 1.34, .072, -.1264 + .28 * Math.cos(a), .6334, -.28 * Math.sin(a), 'yard_paint', gold, { rz: .39, ry: a });
    }
    drum(.23, .12, -.1264, 1.3, 0, ink);
    box(.44, .32, .29, -.1264, 1.51, 0, mint);
    drum(.135, .49, -.1264, 1.53, 0, ink, half);
    C(.1, .1, .04, -.1264, 1.53, .25, null, cyan, { rx: half });
  });
  prop('yard_dozer', 3.5, 2.28, 2.26, () => {
    for (const s of sides) {
      box(2, .76, .47, -.37, .38, s * .74, ink);
      for (let i = -1; i <= 1; i++) {
        drum(.38, .49, i - .37, .38, s * .74, ink, half);
        drum(.265, .51, i - .37, .38, s * .74, gold, half);
      }
      box(1.66, .18, .13, .74, .55, s * 1.05, gold, .16);
    }
    box(2.67, .7, 1.37, -.22, 1, 0, gold);
    panel('yard_service', .48, .26, .68, 1.17, .697);
    box(1.18, .85, 1.21, -.81, 1.75, 0, glass);
    box(1.38, .12, 1.44, -.81, 2.22, 0, gold);
    drum(.08, .63, .58, 1.65, -.32, ink);
    box(.21, 1.05, 2.26, 1.54, .55, 0, gold, .2);
    box(.14, .2, 2.26, 1.68, .1, 0, steel);
  });
  prop('yard_press', 1.55, 2.3, .94, () => {
    for (const s of sides) {
      box(.2, 2, .29, .6 * s, 1, 0, 0x578178);
      box(.35, .13, .94, .6 * s, .065, 0, ink);
    }
    box(1.5, .25, .6, 0, .79, 0, steel);
    box(1.55, .41, .7, 0, 2.095, 0, 0x578178);
    drum(.28, .32, 0, 1.75, 0, ink);
    drum(.14, .36, 0, 1.47, 0, ice);
    warning(.94, .16, .6, 0, 1.26, 0);
    panel('yard_dial', .36, .36, .42, 2.1, .36);
  });
  prop('yard_silo', 1.84, 4.3, 1.84, () => {
    for (const x of sides) for (const z of sides) box(.13, 1.96, .13, x * .58, .98, z * .58, 0x934f40);
    taper(.9, .16, .93, 0, 1.31, 0, steel, { seg: 12 });
    drum(.9, 2.08, 0, 2.815, 0, ice, 0, 12);
    panel('yard_cement', .88, .48, 0, 2.82, .91);
    for (const y of [1.84, 3.76]) drum(.92, .19, 0, y, 0, red, 0, 12);
    taper(.17, .91, .45, 0, 4.075, 0, red, { seg: 12 });
  });

  prop('metro_drone', 1.562, .665, 1.442, () => {
    B(.58, .38, .49, 0, .19, 0, 'crate', 0xcfc2ab, { tile: .54 });
    panel('yard_parcel', .39, .23, 0, .19, .255);
    box(.76, .22, .58, 0, .49, 0, ice);
    glow(.38, .07, .04, 0, .49, .3, cyan);
    for (const s of sides) {
      B(1.36, .07, .11, 0, .51, 0, null, ink, { ry: s * .71 });
      for (const a of sides) {
        const x = .53 * s, z = .47 * a;
        ring(.226, .025, x, .59, z, pink, half);
        drum(.074, .21, x, .56, z, plum);
        B(.41, .035, .075, x, .61, z, null, steel, { ry: a * s });
      }
    }
  }, [.37, .93, 1]);
  prop('metro_ramen', 2.16, 2.22, 1.18, () => {
    box(1.68, .72, .85, 0, .64, 0, 0x915747);
    box(1.96, .11, 1.08, 0, 1.04, 0, 0xb49267);
    for (const s of sides) {
      for (const a of sides) {
        drum(.32, .12, s * .59, .32, .49 * a, ink, half);
        drum(.17, .13, s * .59, .32, .49 * a, gold, half);
      }
      box(.08, 1, .08, s * .81, 1.56, -.24, ink);
      taper(.09, .15, .38, s * .79, 1.8, .32, red, { em: 0x471c0d });
    }
    box(2.16, .22, 1.18, 0, 2.11, 0, red);
    panel('yard_ramen', 1.16, .38, 0, 1.82, .4);
    drum(.26, .32, -.46, 1.25, .08, steel);
    taper(.23, .1, .18, .28, 1.18, .16, ice);
  });
  prop('metro_signal', .68, 3.6, .779, () => {
    drum(.32, .3, 0, .15, -.0695, steel);
    drum(.105, 2.3, 0, 1.38, -.2195, steel);
    box(.68, 1.77, .35, 0, 2.715, -.2095, 0x494f51);
    panel('yard_signal', .48, .18, 0, 1.65, -.09);
    for (const [y, col] of [[2.16, 0x8ec6ac], [2.71, 0x916c3a], [3.26, 0x733f3b]]) {
      drum(.226, .13, 0, y, .0205, col, half);
      box(.54, .055, .43, 0, y + .25, .1745, steel);
    }
  }, [.35, .15, 1]);
  prop('metro_scoot', 1.33, 1.2075, .58, () => {
    for (const s of sides) {
      drum(.155, .1, s * .51, .155, 0, ink, half);
      drum(.088, .11, s * .51, .155, 0, mint, half);
    }
    box(.85, .095, .22, -.02, .155, 0, ink);
    glow(.79, .038, .23, -.01, .14, 0, cyan);
    box(.084, 1.06, .084, .439, .662, 0, mint, .14);
    box(.12, .095, .58, .37, 1.16, 0, ink);
    box(.15, .23, .34, .46, .87, 0, gold);
    panel('yard_charge', .26, .16, .545, .87, 0, half);
  });
  prop('metro_palm', 2.1485, 2.9025, 2.1485, () => {
    taper(.49, .33, .55, 0, .275, 0, plum);
    drum(.5, .09, 0, .49, 0, pink);
    panel('yard_bath', .29, .28, 0, .28, .46);
    taper(.088, .18, 2.05, 0, 1.54, 0, 0x95675a);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, up = i % 2;
      taper(.025, .2, 1.14, .54 * Math.cos(a), up ? 2.69 : 2.31, -.54 * Math.sin(a), up ? mint : cyan,
        { ry: a, rz: -half + (up ? .34 : -.4), seg: 5, em: 0x102d28 });
    }
  });
  prop('metro_photo', 1.68, 2.36, 1.28, () => {
    box(1.55, 2.23, 1.15, 0, 1.115, 0, plum);
    box(1.68, .38, 1.27, 0, 2.17, -.005, pink);
    panel('yard_photo', 1.43, .33, 0, 2.16, .64);
    panel('yard_curtain', .99, 1.86, -.21, .99, .59);
    panel('yard_portrait', .74, 1.18, .79, 1.22, 0, half);
    glow(.32, .15, .06, .52, 1.48, .58, cyan);
  });
  prop('metro_fish', 1.86, 1.23, .94, () => {
    box(1.86, .1, .29, 0, 1.18, 0, ink);
    panel('yard_fish', .47, .17, 0, 1.14, .16);
    for (const s of sides) box(.04, .67, .04, .42 * s, .81, 0, steel);
    // Ромбовидная хвостовая лопасть и гранёный корпус вывески.
    taper(.36, .02, .49, -.68, .49, 0, pink, { rz: half, seg: 4, em: 0x401819 });
    for (const s of sides) taper(.01, .47, .68, .23 + .34 * s, .47, 0, cyan, { rz: -s * half, seg: 8, em: 0x12322f });
    for (const s of sides) drum(.09, .08, .55, .55, .24 * s, ink, half);
  }, [.24, .18, 1]);
  prop('metro_papers', .88, 1.29, .77, () => {
    box(.77, .1, .7, 0, .05, 0, ink);
    box(.34, .53, .34, 0, .34, 0, 0x516f7c);
    box(.84, .68, .68, 0, .89, 0, 0x516f7c);
    box(.88, .15, .77, 0, 1.215, 0, gold);
    panel('yard_news', .56, .45, -.085, .855, .35);
    box(.12, .39, .09, .29, .91, .34, ink);
  });
  prop('metro_cleaner', 1.2, 1.13, 1.12, () => {
    for (const s of sides) {
      drum(.255, .16, -.12, .255, s * .4, ink, half);
      drum(.26, .14, .34, .07, .3 * s, plum);
      drum(.21, .13, .34, .19, .3 * s, mint);
    }
    box(.92, .45, .74, -.14, .54, 0, mint);
    panel('yard_sweep', .53, .28, -.14, .55, .381);
    drum(.357, .26, -.12, .887, 0, ink);
    drum(.37, .12, -.12, 1.07, 0, ice);
    for (const s of sides) glow(.072, .13, .055, -.12 + .122 * s, .9, .335, cyan);
  });
  prop('metro_gate', 3.7, 1.39, .86, () => {
    box(.55, 1.3, .77, -1.575, .65, -.045, plum);
    panel('yard_reader', .4, .42, -1.575, .62, .353);
    glow(.55, .09, .77, -1.575, 1.345, -.045, pink);
    box(.14, .95, .19, 1.78, .475, .32, steel);
    box(3.37, .18, .13, .165, 1.04, .32, ice);
    warning(3.09, .16, .14, .296, 1.04, .32);
    drum(.17, .17, -1.56, 1.04, .34, ink, half);
    drum(.1, .18, -1.56, 1.04, .34, pink, half);
  }, [.36, .55, 1]);

  // Перед машин на +X. Колёса у фуры проще из-за двух дополнительных осей.
  function chassis(length, axles) {
    const long = axles.length > 3;
    box(length - .24, .42, 1.84, 0, .7, 0, ink);
    for (const x of axles) for (const s of sides) {
      drum(.48, .37, x, .48, s * 1.077, ink, half, long ? 8 : 12);
      drum(.29, .05, x, .48, s * 1.27, steel, half);
      panel('yard_hub', .405, .405, x, .48, s * 1.3, s > 0 ? 0 : Math.PI);
    }
    for (const s of sides) box(.2, .3, 2.39, (length / 2 - .11) * s, .61, 0, steel);
    panel('yard_lights', 2.22, .39, length / 2, .96, 0, half);
    panel('yard_tail', 2.19, .24, -length / 2, .61, 0, -half);
  }
  function cab(front, paint) {
    box(2.04, .84, 2.36, front - 1.04, 1.15, 0, paint);
    box(1.92, 1.05, 2.23, front - 1.09, 2.07, 0, glass);
    box(2.06, .18, 2.38, front - 1.04, 2.67, 0, paint);
    box(.59, 1.08, 2.35, front - 1.78, 2.07, 0, paint);
    for (const s of sides) {
      box(.16, 1.11, .11, front - .17, 2.07, s * 1.117, paint, .085);
      box(.18, .44, .24, front - .17, 1.97, s * 1.22, ink);
    }
  }
  prop('fleet_bus', 9.8, 3.23, 2.6, () => {
    chassis(9.8, [-2.97, 3.06]);
    box(9.72, .83, 2.41, 0, 1.07, 0, 0x56877e);
    box(9.69, 1.36, 2.35, 0, 2.124, 0, glass);
    box(9.64, .22, 2.44, 0, 2.86, 0, ice);
    B(3.6, .27, 1.63, -.85, 3.095, 0, 'yard_paint', steel, { tile: 1.8 });
    box(9.74, .16, 2.43, 0, 1.35, 0, gold);
    panel('yard_route', 2.18, .38, 4.86, 2.58, 0, half);
    for (const s of sides) {
      for (let i = -3; i <= 3; i++) panel('yard_window', 1.37, 1.31, i * 1.37, 2.1, s * 1.198, s > 0 ? 0 : Math.PI);
      box(.16, 1.34, 2.38, s * 4.72, 2.11, 0, ice);
      panel('yard_transit', 2.36, .47, .87, .99, s * 1.216, s > 0 ? 0 : Math.PI);
    }
    // В Японии посадка с левого борта (при движении вдоль +X это −Z).
    for (const x of [-1.37, 4.11]) panel('yard_doors', 1.34, 2.27, x, 1.61, -1.23, Math.PI);
  }, [.66, .37, -1]);
  prop('fleet_tipper', 6.84, 2.98, 2.68, () => {
    chassis(6.84, [-2.47, -1.37, 2.45]);
    cab(3.42, red);
    panel('yard_service', .56, .29, 2.04, 1.27, 1.19);
    box(4.52, .26, 2.28, -1.13, 1.14, 0, steel);
    for (const s of sides) {
      B(4.35, 1.14, .17, -1.1, 1.82, s * 1.11, 'yard_paint', gold, { tile: 1.14 });
      box(4.41, .14, .24, -1.1, 2.41, s * 1.11, 0xd0b77c);
      for (let i = -1; i <= 1; i++) box(.12, 1.17, .14, -1.15 + 1.23 * i, 1.8, s * 1.22, 0x9e683a, -.23);
    }
    box(.17, 1.2, 2.29, -3.25, 1.83, 0, gold, .115);
    box(.17, 1.7, 2.33, 1.03, 2.08, 0, gold);
    box(1.03, .14, 2.43, 1.44, 2.91, 0, gold);
  });
  prop('fleet_semi', 14.4, 3.96, 2.68, () => {
    chassis(14.4, [-6.15, -5.07, -3.99, 3.95, 6.12]);
    cab(7.2, 0x515f71);
    box(1.2, .8, 2.31, 5.69, 3.14, 0, 0x515f71);
    box(1, .45, 2.28, 6.58, 2.94, 0, 0x515f71, -.37);
    box(11.64, 2.89, 2.42, -1.32, 2.515, 0, ice);
    box(11.68, .17, 2.44, -1.32, 1.07, 0, plum);
    for (const s of sides) {
      panel('yard_freight', 11.59, 2.76, -1.32, 2.55, 1.225 * s, s > 0 ? 0 : Math.PI);
      box(4.34, .46, .16, -.12, .65, 1.03 * s, steel);
    }
  });
}
