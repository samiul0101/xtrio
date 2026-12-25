// Animated Bloom logo for the site header. The static SVG stays in place without
// JavaScript or when the visitor asks for reduced motion.
const PIECES = [
  // path, colour, direction the piece slides in
  ['M23.5 25.5q0-2 2-2h2a21 21 0 0 1 21 21v2q0 2-2 2h-2a21 21 0 0 1-21-21z', '#fff', 1, 1],
  ['M51.5 53.5q0-2 2-2h2a21 21 0 0 1 21 21v2q0 2-2 2h-2a21 21 0 0 1-21-21z', '#fff', 1, 1],
  ['M48.5 53.5q0-2-2-2h-2a21 21 0 0 0-21 21v2q0 2 2 2h2a21 21 0 0 0 21-21z', '#7FD3FF', 1, -1],
  ['M52.5 36a11.5 11.5 0 1 0 23 0a11.5 11.5 0 1 0-23 0z', '#FF7657', 1, -1],
];
const TRAVEL = 74; // far enough for every piece to clear the tile
const SLIDE = [0.3, 1.4];
const SPIN = [2.1, 3.3];
const REST = 10; // seconds between plays

const seg = (t, [a, b]) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const ease = (x) => (x < 0.5 ? 8 * x ** 4 : 1 - (2 - 2 * x) ** 4 / 2);

export function animateLogo(link) {
  const img = link?.querySelector('img');
  if (!img || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const box = document.createElement('span');
  box.className = 'brand__mark';
  box.innerHTML = `<svg viewBox="8 8 84 84" aria-hidden="true">
    <clipPath id="logo-clip"><rect x="8" y="8" width="84" height="84" rx="19"/></clipPath>
    <rect x="8" y="8" width="84" height="84" rx="19" fill="#1F5BFF"/>
    <g clip-path="url(#logo-clip)"><g data-spin>${PIECES.map(([d, c]) => `<path d="${d}" fill="${c}"/><path d="${d}" fill="${c}" visibility="hidden"/>`).join('')}</g></g>
  </svg>`;
  img.replaceWith(box);
  const tiles = box.querySelectorAll('rect');
  const spin = box.querySelector('[data-spin]');
  const paths = box.querySelectorAll('path');

  function draw(t) {
    const slide = seg(t, SLIDE); const turn = seg(t, SPIN);
    const round = 19 + 15 * Math.sin(Math.PI * slide) + 19 * Math.sin(Math.PI * turn);
    tiles.forEach((r) => r.setAttribute('rx', round));
    spin.setAttribute('transform', `rotate(${360 * ease(turn)} 50 50)`);
    // Each piece leaves on one side while its copy follows in from the other
    const off = slide < 1 ? ease(slide) * TRAVEL : 0;
    PIECES.forEach(([, , dx, dy], i) => {
      paths[i * 2].setAttribute('transform', `translate(${dx * off} ${dy * off})`);
      paths[i * 2 + 1].setAttribute('transform', `translate(${dx * (off - TRAVEL)} ${dy * (off - TRAVEL)})`);
      paths[i * 2 + 1].setAttribute('visibility', off ? 'visible' : 'hidden');
    });
  }

  let playing = false; let timer;
  function play() {
    if (playing) return;
    playing = true; clearTimeout(timer);
    let start;
    requestAnimationFrame(function frame(now) {
      start ??= now;
      const t = (now - start) / 1000;
      draw(t);
      if (t < SPIN[1]) { requestAnimationFrame(frame); return; }
      playing = false; timer = setTimeout(play, REST * 1000);
    });
  }
  link.addEventListener('pointerenter', play);
  link.addEventListener('click', play);
  play();
}
