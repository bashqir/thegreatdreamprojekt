// Текстуры только для второго набора декораций. Кэш и nearest — в textures.js.
import { JP_FONT } from './jp.js';
import { hash2, vnoise } from './util.js';

const dark = '#252d30', light = '#dfd5b7', amber = '#d7a658', aqua = '#8fbfb2', red = '#a45242';
const steel = '#79817b', blue = '#475f65';

// Крупные пятна, сколы кромки и налёт вдоль низа. Фиксированный узор без игрового RNG.
function weather(g, w, paint) {
  const image = g.getImageData(0, 0, w, 64), p = image.data;
  for (let y = 0; y < 64; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, edge = Math.min(x, w - 1 - x, y, 63 - y);
    const grain = hash2(x, y), stain = vnoise(x / 8, y / 11), drip = vnoise(x / 2, y / 24);
    const dirt = Math.max(0, (y - 44) / 20 + stain - .62);
    const chip = edge < 3 && grain + drip > 1.22 + .16 * edge;
    let value = (grain - .5) * 18 + (stain - .5) * 38 - dirt * 34;
    if (paint) {
      value += (drip - .5) * 26;
      if (edge === 0) value -= 32;
      if (edge === 1 || y === 2) value += 18;
      if (chip || (grain > .975 && stain < .36)) value -= 86;
    }
    // Убираем сглаженные полутона шрифта, оставляем ступени яркости на краске.
    for (let k = 0; k < 3; k++) p[i + k] = Math.round((p[i + k] + value - k * dirt * 10) / 16) * 16;
  }
  g.putImageData(image, 0, 0);
}

export function yardPanel(key) {
  const c = document.createElement('canvas');
  c.width = key === 'yard_paint' ? 64 : key === 'yard_freight' ? 256 : 128;
  c.height = 64;
  const g = c.getContext('2d');
  const rect = (x, y, w, h, color) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
  const text = (msg, size, color, y = 32, x = c.width / 2, width = c.width - 9) => {
    g.fillStyle = color; g.textBaseline = 'middle'; g.textAlign = 'center';
    g.font = `bold ${size}px ${JP_FONT}`; g.fillText(msg, x, y, width);
  };
  const dot = (x, y, r, color) => { g.fillStyle = color; g.beginPath(); g.ellipse(x, y, r * 2, r, 0, 0, Math.PI * 2); g.fill(); };
  const scan = () => { for (let y = 2; y < 64; y += 4) rect(0, y, 128, 1, '#161f244f'); };
  rect(0, 0, c.width, 64, dark);
  switch (key) {
    case 'yard_paint':
      rect(0, 0, 64, 64, '#e7e6e2');
      for (let i = 0; i < 24; i++) {
        const x = hash2(i, 7) * 60 | 0, y = hash2(i, 9) * 64 | 0;
        rect(x, y, 1 + i % 5, 1, '#a89c8e'); rect(x, y + 1, 2, 1, '#fff9e8');
      }
      break;
    case 'yard_dial':
      rect(0, 0, 128, 64, light);
      for (let i = -4; i <= 4; i++) dot(64 + 50 * Math.sin(i * .5), 34 - 25 * Math.cos(i * .5), 2, i > 2 ? red : dark);
      dot(64, 34, 5, dark);
      for (let i = 0; i < 18; i++) rect(64 + i, 34 - i, 5, 3, red);
      text('MPa', 10, dark, 50); break;
    case 'yard_service':
      rect(3, 3, 122, 58, light); rect(6, 6, 26, 52, red);
      text('点検済', 26, dark, 21, 78, 81); text('2054 / 11', 15, dark, 47, 78, 81); break;
    case 'yard_cement':
      rect(0, 0, 128, 64, red); text('セメント', 30, light, 21); text('東京湾  04', 18, light, 49); break;
    case 'yard_parcel':
      rect(0, 0, 128, 64, light); text('〒', 44, red, 28, 25, 39);
      text('救援物資', 19, dark, 16, 85, 78);
      for (let i = 49; i < 121; i += 4) rect(i, 31, i % 3 + 1, 24, dark);
      break;
    case 'yard_ramen':
      rect(0, 0, 128, 64, light); rect(3, 4, 122, 56, red); text('ラーメン', 44, light); break;
    case 'yard_signal': text('時差式', 36, light); break;
    case 'yard_charge':
      rect(7, 7, 114, 30, steel); rect(10, 10, 108, 24, dark);
      for (let x = 13; x < 76; x += 15) rect(x, 13, 11, 18, aqua);
      text('残量  71%', 18, light, 50); scan(); break;
    case 'yard_bath':
      rect(0, 0, 128, 64, blue); text('ゆ', 56, light); break;
    case 'yard_photo': text('証明写真', 46, aqua); scan(); break;
    case 'yard_curtain':
      for (let x = 0; x < 128; x += 16) {
        rect(x, 0, 13, 59, '#653e40'); rect(x + 5, 0, 7, 58, '#915958'); rect(x + 9, 0, 2, 57, '#af7970');
      }
      rect(0, 0, 128, 3, dark); break;
    case 'yard_portrait':
      rect(0, 0, 128, 64, light);
      for (const y of [2, 33]) {
        rect(6, y, 116, 29, y === 2 ? red : blue);
        rect(28, y + 24, 72, 5, dark); rect(40, y + 4, 48, 22, dark); rect(32, y + 11, 64, 5, aqua);
      }
      break;
    case 'yard_fish': text('鮮 魚', 46, amber); scan(); break;
    case 'yard_news':
      rect(0, 0, 128, 64, light); text('東京湾日報', 22, dark, 13); rect(6, 27, 55, 32, red);
      text('給水', 24, light, 43, 33, 51); text('2050年代', 10, dark, 32, 93, 54);
      for (let y = 39; y < 59; y += 6) rect(66, y, 54, 3, dark);
      break;
    case 'yard_sweep':
      rect(0, 0, 128, 64, light); text('清掃中', 27, blue, 20);
      for (let x = 9; x < 120; x += 9) rect(x, 39, 5, 18, dark);
      break;
    case 'yard_reader':
      text('入庫', 23, amber, 16); rect(9, 33, 110, 24, steel); rect(16, 41, 96, 8, dark);
      rect(79, 35, 31, 4, aqua); scan(); break;
    case 'yard_hub':
      rect(0, 0, 128, 64, steel); dot(64, 32, 25, dark); dot(64, 32, 16, '#aaa897');
      for (let i = 0; i < 8; i++) dot(64 + 40 * Math.sin(i * .785), 32 + 20 * Math.cos(i * .785), 2, light);
      break;
    case 'yard_lights':
    case 'yard_tail':
      for (const x of [3, 100]) {
        rect(x, 11, 25, 42, amber); rect(x + 4, 11, 17, 42, key === 'yard_tail' ? red : light);
      }
      for (let y = 8; y < 64; y += 13) rect(35, y, 58, 4, steel);
      rect(44, 34, 40, 27, light); text('品川', 10, dark, 41); text('52-08', 12, dark, 53); break;
    case 'yard_transit':
      rect(0, 0, 128, 64, light); text('湾岸バス', 40, blue); break;
    case 'yard_route': text('27  港北駅', 46, amber); scan(); break;
    case 'yard_window':
    case 'yard_doors':
      for (const x of [4, 66]) {
        rect(x, 4, 58, 56, blue); rect(x, 4, 58, 10, '#687b79');
        for (let i = 0; i < 30; i++) rect(x + 41 - i, 4 + i, 10, 1, '#586e70');
      }
      if (key === 'yard_doors') { rect(0, 37, 128, 4, amber); rect(61, 0, 6, 64, dark); }
      else rect(0, 16, 128, 3, dark);
      break;
    case 'yard_freight':
      rect(0, 0, 256, 64, '#c2bfaf');
      for (let i = 0; i < 64; i++) {
        rect(37 - i / 2, i, 14, 1, red); rect(57 - i / 2, i, 163, 1, blue); rect(226 - i / 2, i, 14, 1, red);
      }
      text('北港運輸', 33, light, 23); text('冷蔵  /  生鮮食品', 13, aqua, 49);
      for (let x = 0; x < 256; x += 6) rect(x, 0, 2, 64, '#352e2726');
      break;
  }
  weather(g, c.width, key === 'yard_paint');
  return c;
}
