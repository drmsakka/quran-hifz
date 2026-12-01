# يحسب المتشابهات اللفظية من نص المجمع الموثّق (data/quran.json) دون أي مصدر خارجي:
# آيتان متشابهتان إذا اشتركتا في مقطع متصل من الكلمات (بعد إزالة التشكيل وعلامات الوقف).
import json, re, os, collections
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
Q = json.load(open(os.path.join(ROOT, 'data/quran.json'), encoding='utf-8'))
toks = Q['w'].split('|'); As = Q['as']; S = Q['s']; N = len(toks); A = len(As)
ayEnd = lambda k: (As[k + 1] if k + 1 < A else N)
MARKS = re.compile('[ؐ-ًؚ-ٰٟۖ-ۭ࣓-ࣿـ]')
def norm(t):
    t = MARKS.sub('', t)
    t = re.sub('[ٱأإآ]', 'ا', t).replace('ى', 'ي').replace('ة', 'ه').replace('ؤ', 'و').replace('ئ', 'ي')
    return re.sub('[^ء-ي]', '', t)
W = [[norm(t) for t in toks[As[k]:ayEnd(k)]] for k in range(A)]
W = [[w for w in ws if w] for ws in W]
sk = []  # surah index of each ayah
for si, s in enumerate(S): sk += [si] * s[1]
# البسملة (الفاتحة ١) وآية النمل ٣٠ تُستثنيان من مطابقة البسملة نفسها
BASM = W[0]
idx = collections.defaultdict(set)
for k, ws in enumerate(W):
    for i in range(len(ws) - 1): idx[tuple(ws[i:i + 2])].add(k)
# الكلمات الشائعة جداً (حروف وضمائر) لا تُحسب في التشابه بالمفردات
freq = collections.Counter(w for ws in W for w in set(ws))
COMMON = {w for w, c in freq.most_common(60)}
def lcseq(a, b):
    prev = [0] * (len(b) + 1)
    for i in range(1, len(a) + 1):
        cur = [0] * (len(b) + 1)
        for j in range(1, len(b) + 1):
            cur[j] = prev[j - 1] + 1 if a[i - 1] == b[j - 1] else max(prev[j], cur[j - 1])
        prev = cur
    return prev[-1]
def lcsub(a, b):
    best, end = 0, 0
    prev = [0] * (len(b) + 1)
    for i in range(1, len(a) + 1):
        cur = [0] * (len(b) + 1)
        for j in range(1, len(b) + 1):
            if a[i - 1] == b[j - 1]:
                cur[j] = prev[j - 1] + 1
                if cur[j] > best: best, end = cur[j], i
        prev = cur
    return best, end - best
out = {}
for k, ws in enumerate(W):
    if len(ws) < 3: continue
    cand = set()
    for i in range(len(ws) - 1):
        g = idx[tuple(ws[i:i + 2])]
        if len(g) <= 300: cand |= g
    cand.discard(k)
    res = []
    for o in cand:
        L, st = lcsub(ws, W[o])
        run = ws[st:st + L]
        if run == BASM or (L <= 4 and all(w in BASM for w in run)): L = 0
        cov = L / len(ws)
        # (١) مقطع متصل طويل أو يغطي معظم الآية القصيرة
        ok = L >= 5 or (L >= 3 and cov >= 0.6 and L / len(W[o]) >= 0.4)
        # (٢) نفس المفردات بترتيب أو صيغة مختلفة قليلاً (مثل البقرة ٥٨ والأعراف ١٦١)
        a = [w for w in ws if w not in COMMON]; b = [w for w in W[o] if w not in COMMON]
        if a and b:
            m = lcseq(a, b); ma = len(set(a) & set(b))
            if ma >= 5 and ma / len(set(a)) >= 0.5 and ma / len(set(b)) >= 0.4:
                ok = True; cov = max(cov, ma / len(set(a)))
        if ok:
            res.append((round(cov * 100), L, o))
    res.sort(key=lambda r: (-r[0], -r[1], r[2]))
    if res: out[k] = [[o, c] for c, L, o in res[:8]]
json.dump(out, open(os.path.join(ROOT, 'data/similar.json'), 'w'), separators=(',', ':'))
print('ayahs with similars', len(out), 'pairs', sum(len(v) for v in out.values()))
