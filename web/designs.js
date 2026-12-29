const p = (k, x, y, r = 0, s = 0) => ({ k, x, y, r, s });

// 경사로 윗면을 따라 놓기: 중심에서 along만큼 떨어진 곳에 높이 h인 부품을 세운다.
function on(ramp, k, along, h, s = 0) {
  const a = ramp.r * Math.PI / 180, up = .061 + h / 2;
  return p(k, ramp.x + along * Math.cos(a) - up * Math.sin(a), ramp.y + along * Math.sin(a) + up * Math.cos(a), ramp.r, s);
}

const start = p('ramp', 1.6, 6.4, -12, 2.6), shelf = p('ramp', 4.05, 5.6, -7, 2.4), ledge = p('ramp', 8.45, 2.3, 0, 1.1);
const dominoes = [-.75, -.35, .05, .45].map(along => on(shelf, 'domino', along, .9, .9));
const chain = [
  start, shelf, ...dominoes, on(shelf, 'box', 1.1, .65 * .73, .65),
  p('lever', 5, 3.9, 14, 2.6), p('hammer', 7.9, 4.2, -65),
  ledge, on(ledge, 'block', .25, .5, .5), p('pulley', 10.1, 4.4, 0, 2.2)
];
const cabinet = p('cabinet', 12.6, 1.9);
const bench = p('ramp', 5.35, 4.2, 0, 1.2);

export const designs = [
  { v: 1, name: '도미노에서 서랍까지', ball: p('ball', .6, 6.95), cabinet, parts: chain },
  { v: 1, name: '공 하나로 곧장', ball: p('ball', 1, 7.2, 0, 1.4), cabinet, parts: [
    p('ramp', 2.6, 6.4, -12, 4), p('ramp', 5.9, 5.2, -12, 3), p('ramp', 8.1, 4.1, -14, 1.8), p('pulley', 10.3, 4.6, 0, 1.6)
  ] },
  { v: 1, name: '튕김과 망치', ball: p('ball', 1.2, 7.4), cabinet, parts: [
    p('pad', 1.2, 4.2, -14, 1.2), p('hammer', 4.6, 6.2, -80), bench, on(bench, 'block', -.05, .5, .5),
    p('ramp', 7.6, 3.1, -30, 3), p('pulley', 10.2, 4.4, 0, 2.4)
  ] },
  { v: 1, name: '고쳐 보세요: 사라진 망치', ball: p('ball', .6, 6.95), cabinet, parts: chain.filter(part => part.k !== 'hammer') },
  { v: 1, name: '빈 작업대', ball: p('ball', 1, 7), cabinet, parts: [p('pulley', 10.1, 4.4, 0, 1.8)] }
];
