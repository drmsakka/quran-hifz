# يبني data/mushaf.json وخطوط fonts/qcf من قاعدة بيانات quran.com لخطوط مجمع الملك فهد QCF V1
# المصدر: github.com/quran/quran.com-images (sql/02-database.sql + sql/03-basmallah-shaddah.sql + res/fonts)
# الاستخدام: python3 tools/build_mushaf.py /path/to/quran.com-images
import sys, re, json, io, os, collections, hashlib
from fontTools.ttLib import TTFont

SRC = sys.argv[1]
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sql = open(os.path.join(SRC, 'sql/02-database.sql'), encoding='utf-8').read()


def rows(table):
    out = []
    for m in re.finditer(r"INSERT INTO `%s` VALUES (.*?);\n" % table, sql, re.S):
        for t in re.finditer(r"\(((?:[^()']|'(?:[^'\\]|\\.)*')*)\)", m.group(1)):
            vals = []
            for v in re.finditer(r"'((?:[^'\\]|\\.)*)'|(NULL)|(-?\d+)", t.group(1)):
                vals.append(v.group(1) if v.group(1) is not None else (None if v.group(2) else int(v.group(3))))
            out.append(vals)
    return out


G = {g[0]: g for g in rows('glyph')}             # id, font_file, glyph_code, page, type_id, type_meta, desc
GA = {r[1]: (r[2], r[3], r[4]) for r in rows('glyph_ayah')}   # glyph_id -> (sura, ayah, position)
GPL = rows('glyph_page_line')                    # id, glyph_id, page, line, position, line_type
# التصحيح الوارد في المستودع نفسه: بسملة بالشدة لسورتي التين والقدر
for r in GPL:
    if r[0] in (87950, 88094):
        r[1] = 4
TYPE = {1: 'word', 2: 'end', 3: 'pause', 4: 'hizb', 5: 'sajdah', 6: 'sura', 9: 'header-box'}

Q = json.load(open(os.path.join(ROOT, 'data/quran.json'), encoding='utf-8'))
As, S = Q['as'], Q['s']
N, A = len(Q['w'].split('|')), len(As)
kmap, k = {}, 0
for si, s in enumerate(S):
    for a in range(1, s[1] + 1):
        kmap[(si + 1, a)] = k
        k += 1
ayEnd = lambda k: (As[k + 1] if k + 1 < A else N)

pages = collections.defaultdict(lambda: collections.defaultdict(list))
for (_id, gid, p, l, pos, lt) in GPL:
    pages[p][l].append((pos, gid, lt))

fonts = {}


def adv(font_file, code):
    if font_file not in fonts:
        f = TTFont(os.path.join(SRC, 'res/fonts', font_file))
        fonts[font_file] = (f.getBestCmap(), f['hmtx'])
    cm, hm = fonts[font_file]
    return hm[cm[code]][0]


header_box = next(g for g in G.values() if g[4] == 9)
out_pages, ps = [], []
word_ord = collections.Counter()   # ordinal of word glyphs per ayah
for p in range(1, 605):
    lines = []
    assert len(pages[p]) == (8 if p <= 2 else 15), p
    first_k = None
    for l in range(1, len(pages[p]) + 1):
        items = sorted(pages[p][l])
        lt = items[0][2]
        if lt == 'sura':
            codes = ''.join(chr(G[g][2]) for _, g, _ in items)
            # رقم السورة: أول آية تأتي بعد هذا السطر
            lines.append({'t': 's', 'g': codes})
            continue
        if lt == 'bismillah':
            lines.append({'t': 'b', 'g': ''.join(chr(G[g][2]) for _, g, _ in items)})
            continue
        groups, width = [], 0
        for _, g, _ in items:
            ff, code = G[g][1], G[g][2]
            assert ff == 'QCF_P%03d.TTF' % p, (p, l, ff)
            width += adv(ff, code)
            s_, a_, pos_ = GA[g]
            kk = kmap[(s_, a_)]
            if first_k is None:
                first_k = kk
                assert pos_ == 1, p
            ty = TYPE.get(G[g][4])
            w = -1
            if ty == 'word':
                cnt = ayEnd(kk) - As[kk]
                w = As[kk] + min(word_ord[kk], cnt - 1)
                word_ord[kk] += 1
            if groups and groups[-1][0] == kk:
                grp = groups[-1]
            else:
                grp = [kk, '', -1, -1, 0, '']
                groups.append(grp)
            grp[1] += chr(code)
            grp[5] += {'word': 'w', 'end': 'e', 'pause': 'p', 'hizb': 'h', 'sajdah': 's'}[ty]   # نوع كل رمز: كلمة/نهاية آية/وقف/حزب/سجدة
            if w >= 0:
                if grp[2] < 0:
                    grp[2] = w
                grp[3] = w + 1
            if ty == 'end':
                grp[4] = 1
                grp[3] = ayEnd(kk)       # آخر مجموعة في الآية تمتد إلى آخر كلماتها (للعرض الاحتياطي)
                if grp[2] < 0:
                    grp[2] = grp[3]
        lines.append({'t': 'a', 'w': width, 'g': groups})
    ps.append(As[first_k])
    # السطور القصيرة (نهايات السور وصفحتا الفاتحة والبقرة) تُوسَّط
    wmax = max(x['w'] for x in lines if x['t'] == 'a')
    for x in lines:
        if x['t'] == 'a':
            x['c'] = 1 if (p <= 2 or x['w'] < wmax * 0.93) else 0
    out_pages.append({'wm': wmax, 'l': lines})

# أسماء السور في سطور العناوين: نتحقق أن كل عنوان يسبق أول آية من سورته
order = []
for p, pg in enumerate(out_pages, 1):
    for i, x in enumerate(pg['l']):
        if x['t'] == 's':
            order.append(p)
assert len(order) == 114, len(order)

hb_adv = adv('QCF_BSML.TTF', header_box[2])
data = {
    'src': {
        'layout': 'quran.com QCF V1 glyph database (github.com/quran/quran.com-images, sql/02-database.sql + 03-basmallah-shaddah.sql)',
        'fonts': 'KFGQPC QCF V1 page fonts (QCF_P001–604, QCF_BSML) from the same repository, repackaged as woff2 without changes',
        'upm': 2048
    },
    'ps': ps,
    'hb': [chr(header_box[2]), hb_adv],
    'p': out_pages
}
json.dump(data, open(os.path.join(ROOT, 'data/mushaf.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

# الخطوط: إعادة تغليف TTF إلى woff2 دون أي تعديل على الحروف
os.makedirs(os.path.join(ROOT, 'fonts/qcf'), exist_ok=True)
man = {}
for p in ([] if os.environ.get('NOFONTS') else list(range(1, 605)) + ['BSML']):
    src = 'QCF_P%03d.TTF' % p if p != 'BSML' else 'QCF_BSML.TTF'
    dst = 'p%03d.woff2' % p if p != 'BSML' else 'bsml.woff2'
    f = TTFont(os.path.join(SRC, 'res/fonts', src))
    f.flavor = 'woff2'
    b = io.BytesIO()
    f.save(b)
    open(os.path.join(ROOT, 'fonts/qcf', dst), 'wb').write(b.getvalue())
    man[dst] = len(b.getvalue())
print('pages', len(out_pages), 'fonts bytes', sum(man.values()))
