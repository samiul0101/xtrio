// The XTRIO "three screens" logo: a phone inside a tablet inside a website.
// This file draws and animates it. The static files in public/brand/ use the same shapes.

// Screens share one bottom-left corner at 0,0 and grow up and to the right: [width, height, corner]
const PHONE = [34, 56, 11];
const TABLET = [72, 78, 21];
const WEBSITE = [128, 100, 27];
const AROUND_PHONE = [41, 63, 17];
const AROUND_TABLET = [79, 85, 27];

export const LIGHT = { phone: '#FF6A4D', tablet: '#1F5BFF', website: '#0A1A3C', ink: '#0A1A3C' };
export const DARK = { phone: '#FF6A4D', tablet: '#6F9BFF', website: '#FFFFFF', ink: '#FFFFFF' };

// x position and outline of each letter in "xtrio"
const LETTERS = [
  [0.00, 'M0 0 35.74 -50.56 0.74 -100H30.37L50.37 -70.37L70 -100H99.63L64.63 -50.56L100.56 0H70.93L50.37 -30.74L29.63 0Z'],
  [108.56, 'M71.11 0Q60.74 1.94 50.79 1.71Q40.83 1.48 33.01 -1.81Q25.19 -5.09 21.11 -12.41Q17.41 -19.26 17.22 -26.34Q17.04 -33.43 17.04 -42.41V-127.78H42.22V-43.89Q42.22 -38.06 42.36 -33.38Q42.5 -28.7 44.26 -25.93Q47.59 -20.65 54.91 -20.19Q62.22 -19.72 71.11 -20.93ZM0 -80.56V-100H71.11V-80.56Z'],
  [192.67, 'M0 0V-100H22.22V-75.56L19.81 -78.7Q21.76 -83.89 25 -88.15Q28.24 -92.41 32.96 -95.19Q36.57 -97.41 40.83 -98.66Q45.09 -99.91 49.63 -100.23Q54.17 -100.56 58.7 -100V-76.48Q54.54 -77.78 49.03 -77.36Q43.52 -76.94 39.07 -74.81Q34.63 -72.78 31.57 -69.4Q28.52 -66.02 26.94 -61.44Q25.37 -56.85 25.37 -51.11V0Z'],
  [260.37, 'M0 -113.89V-136.11H25.19V-113.89ZM0 0V-100H25.19V0Z'],
  [299.56, 'M50.56 2.78Q35.46 2.78 24.07 -3.98Q12.69 -10.74 6.34 -22.64Q0 -34.54 0 -50Q0 -65.65 6.48 -77.55Q12.96 -89.44 24.35 -96.11Q35.74 -102.78 50.56 -102.78Q65.65 -102.78 77.08 -96.02Q88.52 -89.26 94.91 -77.36Q101.3 -65.46 101.3 -50Q101.3 -34.44 94.86 -22.55Q88.43 -10.65 76.99 -3.94Q65.56 2.78 50.56 2.78ZM50.56 -20.74Q62.69 -20.74 68.66 -28.94Q74.63 -37.13 74.63 -50Q74.63 -63.33 68.56 -71.3Q62.5 -79.26 50.56 -79.26Q42.31 -79.26 37.04 -75.56Q31.76 -71.85 29.21 -65.28Q26.67 -58.7 26.67 -50Q26.67 -36.57 32.73 -28.66Q38.8 -20.74 50.56 -20.74Z'],
];
const WORD_X = 164;
const WORD_SCALE = 0.86;
export const VIEWBOX = [0, -118, 510, 120];

const n = (v) => Number(v.toFixed(2));
const between = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

function phone(color, scale = 1) {
  const [w, h, r] = PHONE;
  return `<rect x="0" y="${-h}" width="${w}" height="${h}" rx="${r}" fill="${color}" transform="translate(${w / 2} ${-h / 2}) scale(${n(scale)}) translate(${-w / 2} ${h / 2})"/>`;
}

// The visible part of a screen: an L-shaped band between the smaller screen and its own edge
function band([iw, ih, ir], [w, h, r], color) {
  if (w - iw < 0.6 || h - ih < 0.4) return '';
  const e = Math.max(0, Math.min(5, (h - ih) / 2.2, (w - iw) / 2.2)); // rounding of the band's ends
  const R = Math.min(r, h - e);
  const d = `M${n(e)} ${n(-h)}H${n(w - R)}a${n(R)} ${n(R)} 0 0 1 ${n(R)} ${n(R)}V${n(-e)}a${n(e)} ${n(e)} 0 0 1${n(-e)} ${n(e)}H${n(iw + e)}a${n(e)} ${n(e)} 0 0 1${n(-e)} ${n(-e)}V${n(ir - ih)}a${ir} ${ir} 0 0 0-${ir}-${ir}H${n(e)}a${n(e)} ${n(e)} 0 0 1${n(-e)} ${n(-e)}V${n(e - h)}a${n(e)} ${n(e)} 0 0 1 ${n(e)} ${n(-e)}z`;
  return `<path fill="${color}" d="${d.replace(/ 0 0 1(-?\d)/g, ' 0 0 1 $1')}"/>`;
}

// tablet and website go from 0 (folded away) to 1 (fully open)
export function mark(c, { tablet = 1, website = 1, phoneScale = 1 } = {}) {
  const inner = between(AROUND_PHONE, AROUND_TABLET, tablet);
  return phone(c.phone, phoneScale)
    + (tablet > 0 ? band(AROUND_PHONE, between(AROUND_PHONE, TABLET, tablet), c.tablet) : '')
    + (website > 0 && tablet > 0 ? band(inner, between(inner, WEBSITE, website), c.website) : '');
}

export function word(color) {
  return `<g fill="${color}" transform="translate(${WORD_X}) scale(${WORD_SCALE})">${LETTERS.map(([x, d]) => `<path transform="translate(${x})" d="${d}"/>`).join('')}</g>`;
}

/* ---------- Header animation ---------- */
const LENGTH = 4; // seconds
const REST = 10; // seconds between plays
const LETTER_TRAVEL = 150;

const seg = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const ease = (x) => (x < 0.5 ? 8 * x ** 4 : 1 - (2 - 2 * x) ** 4 / 2);
const pop = (x) => (x <= 0 ? 0 : 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2);

// Replaces the static logo image inside `link` with an animated copy. The image
// stays without JavaScript or when the visitor asks for reduced motion.
export function animateLogo(link) {
  const img = link?.querySelector('img');
  if (!img || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const box = document.createElement('span');
  box.className = 'brand__logo';
  const [x, y, w, h] = VIEWBOX;
  box.innerHTML = `<svg viewBox="${VIEWBOX.join(' ')}" aria-hidden="true">
    <clipPath id="logo-word"><rect x="${WORD_X - 4}" y="${y}" width="${w - WORD_X + 4}" height="${h}"/></clipPath>
    <g data-mark>${mark(LIGHT)}</g>
    <g data-word fill="${LIGHT.ink}"><g transform="translate(${WORD_X}) scale(${WORD_SCALE})">${LETTERS.map(([, d]) => `<path d="${d}"/><path d="${d}"/>`).join('')}</g></g>
  </svg>`;
  img.replaceWith(box);
  const screens = box.querySelector('[data-mark]');
  const letters = box.querySelectorAll('[data-word] path');
  const wordGroup = box.querySelector('[data-word]');

  function draw(t) {
    // The website folds into the tablet, the tablet into the phone, then all grow back
    const opening = t > 1.1;
    screens.innerHTML = mark(LIGHT, {
      website: opening ? pop(seg(t, 1.4, 2)) : 1 - ease(seg(t, 0.2, 0.7)),
      tablet: opening ? pop(seg(t, 1.1, 1.6)) : 1 - ease(seg(t, 0.45, 0.95)),
      phoneScale: 1 + 0.14 * Math.sin(Math.PI * seg(t, 0.85, 1.2)),
    });
    // Each letter leaves at the top while its copy follows in from below
    if (t > 2 && t < LENGTH) wordGroup.setAttribute('clip-path', 'url(#logo-word)');
    else wordGroup.removeAttribute('clip-path');
    LETTERS.forEach(([lx], i) => {
      const k = seg(t, 2.1 + i * 0.07, 3.3 + i * 0.07);
      const off = k < 1 ? ease(k) * LETTER_TRAVEL : 0;
      letters[i * 2].setAttribute('transform', `translate(${lx} ${-off})`);
      letters[i * 2 + 1].setAttribute('transform', `translate(${lx} ${LETTER_TRAVEL - off})`);
      letters[i * 2 + 1].setAttribute('visibility', off ? 'visible' : 'hidden');
    });
  }
  draw(LENGTH);

  let playing = false; let timer;
  function play() {
    if (playing) return;
    playing = true; clearTimeout(timer);
    let start;
    requestAnimationFrame(function frame(now) {
      start ??= now;
      const t = (now - start) / 1000;
      draw(Math.min(t, LENGTH));
      if (t < LENGTH) { requestAnimationFrame(frame); return; }
      playing = false; timer = setTimeout(play, REST * 1000);
    });
  }
  link.addEventListener('pointerenter', play);
  link.addEventListener('click', play);
  play();
}
