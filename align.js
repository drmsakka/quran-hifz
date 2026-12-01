// محرّك المقارنة بين ما سُمع والنص الموثّق — كلمة بكلمة بعد إزالة التشكيل.
// لا يصحح التجويد؛ يقارن رسم الكلمات فقط.
(function (G) {
  'use strict';
  const DROP = /[ؐ-ًؚ-ٰٟۖ-ۭ࣓-ࣿـ​-‏]/g;
  const MAP = { 'ٱ': 'ا', 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ى': 'ي', 'ئ': 'ي', 'ؤ': 'و', 'ة': 'ه', 'ی': 'ي', 'ک': 'ك', 'ء': '' };

  function fold(s) {
    s = String(s || '').normalize('NFC').replace(DROP, '');
    let o = '';
    for (const c of s) {
      const m = MAP[c] !== undefined ? MAP[c] : c;
      if (m === '') continue;
      if (m >= 'ء' && m <= 'ي') o += m;
      else if (/\s/.test(m)) o += ' ';
    }
    return o.replace(/\s+/g, ' ').trim();
  }
  const words = (s) => { const f = fold(s); return f ? f.split(' ') : []; };
  const skel = (w) => w.length < 2 ? w : w[0] + w.slice(1).replace(/[اوي]/g, '');

  function lev(a, b) {
    if (a === b) return 0;
    const n = a.length, m = b.length;
    if (!n) return m; if (!m) return n;
    let prev = new Array(m + 1), cur = new Array(m + 1);
    for (let j = 0; j <= m; j++) prev[j] = j;
    for (let i = 1; i <= n; i++) {
      cur[0] = i;
      for (let j = 1; j <= m; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      [prev, cur] = [cur, prev];
    }
    return prev[m];
  }
  function sim1(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    const s = 1 - lev(a, b) / Math.max(a.length, b.length);
    const sa = skel(a), sb = skel(b);
    const s2 = sa === sb ? 0.9 : (1 - lev(sa, sb) / Math.max(sa.length, sb.length, 1)) * 0.88;
    return Math.max(s, s2);
  }
  // الكلمة المتوقعة لها صورتان: الرسم العثماني والإملائي — نأخذ الأقرب
  const simW = (h, e) => Math.max(sim1(h, e.u), e.i ? sim1(h, e.i) : 0);
  const OK = 0.78, DOUBT = 0.58;
  const subCost = (s) => s >= OK ? 0 : s >= DOUBT ? 0.35 : s >= 0.4 ? 0.85 : 1.25;
  const INS = 0.9, DEL = 1, INS_LEAD = 0.9;

  /**
   * محاذاة شبه شاملة: كل ما سُمع يُحاذى مع بداية من النص المتوقع (قد لا يكتمل).
   * H: كلمات مسموعة (مطوية)، X: [{u, i}] كلمات متوقعة.
   * يعيد end: عدد الكلمات المتوقعة التي بلغها القارئ، وops لكل كلمة متوقعة حتى end،
   * وmap: لكل كلمة مسموعة رقم الكلمة المتوقعة المحاذاة لها (أو -1).
   */
  function align(H, X) {
    const n = H.length, m = X.length;
    const D = [], B = [];
    for (let i = 0; i <= n; i++) { D.push(new Float64Array(m + 1).fill(Infinity)); B.push(new Array(m + 1)); }
    D[0][0] = 0;
    for (let j = 1; j <= m; j++) { D[0][j] = j * DEL; B[0][j] = ['d']; }
    for (let i = 1; i <= n; i++) { D[i][0] = i * INS_LEAD; B[i][0] = ['i']; }
    const S = [];
    for (let i = 0; i < n; i++) { S.push(new Float64Array(m)); for (let j = 0; j < m; j++) S[i][j] = simW(H[i], X[j]); }
    for (let i = 1; i <= n; i++) {
      for (let j = 1; j <= m; j++) {
        let best = D[i - 1][j - 1] + subCost(S[i - 1][j - 1]), bk = ['s'];
        let c = D[i - 1][j] + INS; if (c < best) { best = c; bk = ['i']; }
        c = D[i][j - 1] + DEL; if (c < best) { best = c; bk = ['d']; }
        if (j >= 2) {
          const s = Math.max(sim1(H[i - 1], X[j - 2].u + X[j - 1].u), sim1(H[i - 1], (X[j - 2].i || X[j - 2].u) + (X[j - 1].i || X[j - 1].u)));
          if (s >= DOUBT) { c = D[i - 1][j - 2] + subCost(s) + 0.1; if (c < best) { best = c; bk = ['m2e', s]; } }
        }
        if (i >= 2) {
          const s = simW(H[i - 2] + H[i - 1], X[j - 1]);
          if (s >= DOUBT) { c = D[i - 2][j - 1] + subCost(s) + 0.1; if (c < best) { best = c; bk = ['m2h', s]; } }
        }
        D[i][j] = best; B[i][j] = bk;
      }
    }
    // أفضل نقطة نهاية في النص المتوقع (القارئ قد يكون في منتصفه)
    let end = 0, bc = D[n][0];
    for (let j = 1; j <= m; j++) if (D[n][j] <= bc + 1e-9) { bc = D[n][j]; end = j; }
    const ops = new Array(end).fill(null), map = new Array(n).fill(-1);
    let i = n, j = end;
    while (i > 0 || j > 0) {
      const b = B[i][j];
      if (!b) break;
      if (b[0] === 's') { const s = S[i - 1][j - 1]; ops[j - 1] = { st: s >= OK ? 'ok' : s >= DOUBT ? 'doubt' : 'wrong', s, h: H[i - 1] }; map[i - 1] = j - 1; i--; j--; }
      else if (b[0] === 'i') { i--; }
      else if (b[0] === 'd') { ops[j - 1] = { st: 'missing', s: 0, h: '' }; j--; }
      else if (b[0] === 'm2e') { const st = b[1] >= OK ? 'ok' : b[1] >= DOUBT ? 'doubt' : 'wrong'; ops[j - 1] = { st, s: b[1], h: H[i - 1] }; ops[j - 2] = { st, s: b[1], h: H[i - 1] }; map[i - 1] = j - 1; i--; j -= 2; }
      else if (b[0] === 'm2h') { const st = b[1] >= OK ? 'ok' : b[1] >= DOUBT ? 'doubt' : 'wrong'; ops[j - 1] = { st, s: b[1], h: H[i - 2] + ' ' + H[i - 1] }; map[i - 1] = map[i - 2] = j - 1; i -= 2; j--; }
    }
    return { end, ops, map, cost: bc };
  }

  /** يحذف الاستعاذة والبسملة إن سبقتا التلاوة. */
  function stripPrefix(H, prefixes) {
    let k = 0, changed = true;
    while (changed) {
      changed = false;
      for (const p of prefixes) {
        if (H.length - k < Math.min(2, p.length)) continue;
        let i = 0, good = 0;
        for (; i < p.length && k + i < H.length; i++) { if (sim1(H[k + i], p[i]) >= 0.7) good++; else break; }
        if (good >= Math.min(p.length, Math.max(2, p.length - 1))) { k += good; changed = true; }
      }
    }
    return k ? H.slice(k) : H;
  }

  /**
   * تقييم آية مكتملة. E: كلمات الآية، L: كلمات الآية التالية (لكشف القفز).
   * يعيد: {kind: 'ok'|'err'|'skip'|'unclear', bad:[مواقع], carry:[كلمات تخص الآية التالية], ops}
   */
  function evaluate(H, E, L) {
    const r = align(H, E.concat(L));
    const nE = E.length;
    const ops = [];
    for (let j = 0; j < nE; j++) ops.push(r.ops[j] || { st: 'missing', s: 0, h: '' });
    let okE = 0, bad = [];
    ops.forEach((o, j) => { if (o.st === 'ok' || o.st === 'doubt') okE++; else bad.push(j); });
    let okL = 0;
    for (let j = nE; j < r.end; j++) if (r.ops[j] && (r.ops[j].st === 'ok' || r.ops[j].st === 'doubt')) okL++;
    let cut = H.length;
    for (let i = 0; i < H.length; i++) if (r.map[i] >= nE) { cut = i; break; }
    const carry = H.slice(cut);
    const heardE = cut;
    let kind = 'ok';
    let skip = false;
    if (L.length && okE <= Math.floor(nE * 0.25)) {
      const rl = align(H, L);
      let okl = 0; rl.ops.forEach((o) => { if (o && (o.st === 'ok' || o.st === 'doubt')) okl++; });
      skip = okl >= Math.min(3, L.length) && okl >= rl.end * 0.6;
    }
    if (skip) kind = 'skip';
    else if (bad.length && (okE / nE < 0.35 || heardE === 0)) kind = 'unclear';
    else if (bad.length) kind = 'err';
    return { kind, bad, carry, ops, end: r.end, okE };
  }

  G.Align = { fold, words, sim1, simW, align, evaluate, stripPrefix, OK, DOUBT };
})(typeof self !== 'undefined' ? self : globalThis);
