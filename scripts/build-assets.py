"""Draws every SVG in assets/. Text becomes outlines, so it looks the same everywhere.

pip install fonttools brotli uharfbuzz
npm pack @fontsource/red-hat-display @fontsource/red-hat-mono   (unpack both in FONTS)
FONTS=/path python3 scripts/build-assets.py
"""
import glob, io, os, pathlib
import uharfbuzz as hb
from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).parent.parent / 'assets'
FONTS = os.environ['FONTS']
THEMES = {
    'dark': dict(on='#071826', bg='#071826', dot='#12293b', ink='#eaf6fb', soft='#8aa6b8', off='#1b3549', accent='#1fdcf0', wave='#1fdcf0', red='#ff6b5e'),
    'light': dict(on='#071826', bg='#e9f6f9', dot='#cfe4ea', ink='#06202f', soft='#4a6676', off='#c6dbe2', accent='#1fdcf0', wave='#0aa5bf', red='#d6382b'),
}
CALM = '@media (prefers-reduced-motion:reduce){*{animation:none!important}}'
_cache = {}


def font(name):
    if name not in _cache:
        path = glob.glob(f'{FONTS}/**/{name}-normal.woff2', recursive=True)[0]
        f = TTFont(path); f.flavor = None
        buf = io.BytesIO(); f.save(buf)
        face = hb.Face(buf.getvalue()); _cache[name] = (hb.Font(face), face.upem)
    return _cache[name]


def text(s, x, y, size, fill, name='red-hat-display-latin-800', track=0, anchor='start', attrs=''):
    f, upem = font(name); k = size / upem
    buf = hb.Buffer(); buf.add_str(s); buf.guess_segment_properties(); hb.shape(f, buf)
    assert all(i.codepoint for i in buf.glyph_infos), f'missing glyph in {s!r}'
    width = sum(p.x_advance * k + track for p in buf.glyph_positions) - track
    x -= {'start': 0, 'middle': width / 2, 'end': width}[anchor]
    d, cx = [], x
    for i, p in zip(buf.glyph_infos, buf.glyph_positions):
        ox, oy = cx + p.x_offset * k, y - p.y_offset * k
        pt = lambda a, b: f'{ox + a * k:.1f} {oy - b * k:.1f}'
        fn = hb.DrawFuncs()
        fn.set_move_to_func(lambda a, b, _: d.append('M' + pt(a, b)))
        fn.set_line_to_func(lambda a, b, _: d.append('L' + pt(a, b)))
        fn.set_quadratic_to_func(lambda a, b, c, e, _: d.append('Q' + pt(a, b) + ' ' + pt(c, e)))
        fn.set_cubic_to_func(lambda a, b, c, e, g, h, _: d.append('C' + pt(a, b) + ' ' + pt(c, e) + ' ' + pt(g, h)))
        fn.set_close_path_func(lambda _: d.append('Z'))
        f.draw_glyph(i.codepoint, fn, None)
        cx += p.x_advance * k + track
    return f'<path fill="{fill}" {attrs} d="{"".join(d)}"/>', width


MONO, BODY, BLACK = 'red-hat-mono-latin-500', 'red-hat-display-latin-500', 'red-hat-display-latin-900'


def svg(w, h, label, css, body, size=False):
    dim = f'width="{w}" height="{h}" ' if size else ''
    return f'<svg xmlns="http://www.w3.org/2000/svg" {dim}viewBox="0 0 {w} {h}" role="img" aria-label="{label}"><style>{css}{CALM}</style>{body}</svg>\n'


def stage(w, h, t, key, glow=True):
    o = .28 if t['bg'] == '#071826' else .5
    defs = (f'<defs><pattern id="p" width="28" height="28" patternUnits="userSpaceOnUse"><circle cx="14" cy="14" r="1.4" fill="{t["dot"]}"/></pattern>'
            f'<radialGradient id="g" cx="1" cy="0" r=".7"><stop stop-color="{t["accent"]}" stop-opacity="{o}"/><stop offset="1" stop-color="{t["accent"]}" stop-opacity="0"/></radialGradient></defs>')
    r = lambda f: f'<rect width="{w}" height="{h}" rx="28" fill="{f}"/>'
    return defs + r(t['bg']) + r('url(#p)') + (r('url(#g)') if glow else '')


def banner(t, w=1200, h=440, dy=0):
    css = ('.a{animation:a 2.2s steps(1) backwards}.z{opacity:0;animation:z 2.2s steps(1) backwards}'
           '.b{animation:b .7s cubic-bezier(.22,1,.36,1) 1.5s backwards;transform-origin:42px 0}.m{animation:m .4s ease-out 1.9s backwards}'
           '.c{animation:c 1s steps(1) infinite}'
           '@keyframes a{from{opacity:0}60%{opacity:1}}@keyframes z{from{opacity:1}60%{opacity:0}}'
           '@keyframes b{from{transform:scaleX(0)}}@keyframes m{from{opacity:0}}@keyframes c{50%{opacity:.25}}')
    b = stage(w, h, t, 'banner')
    b += text('3am', 44, 84 + dy, 40, t['ink'], track=-.6)[0]
    clock = lambda s, cls: f'<g class="{cls}">{text(s[:2], 1066, 84 + dy, 40, t["ink"], anchor="end")[0]}{text(s[2:], 1084, 84 + dy, 40, t["ink"])[0]}</g>'
    b += clock('0259', 'z') + clock('0300', 'a') + text(':', 1075, 81 + dy, 40, t['ink'], anchor='middle', attrs='class="c"')[0]
    b += text("Your AI isn’t on call.", 40, 210 + dy, 112, t['ink'], BLACK, track=-3)[0]
    p, pw = text('You are.', 64, 328 + dy, 112, '#071826', BLACK, track=-3)
    b += f'<rect class="b" x="42" y="{228 + dy}" width="{pw + 46:.0f}" height="122" rx="14" fill="{t["accent"]}"/><g class="m">{p}</g>'
    b += text('A skill that makes your agent write code as if it had to answer the phone.', 44, 404 + dy, 29, t['soft'], BODY)[0]
    return svg(w, h, "3am. Your AI isn’t on call. You are. A skill that makes your agent write code as if it had to answer the phone.", css, b)


def section(title, t, broken):
    """An uptime bar: one day goes down, then the wave repairs it."""
    head, hw = text(title, 0, 62, 44, t['ink'], BLACK, track=-1)
    xs = []
    x = hw + 34
    while x <= 1192: xs.append(x); x += 14
    bad = int(len(xs) * broken)
    css = (f'rect{{fill:{t["off"]};transform-box:fill-box;transform-origin:center;animation:o 7s ease-in-out infinite backwards}}'
           f'@keyframes o{{0%,12%,100%{{fill:{t["off"]};transform:none}}5%{{fill:{t["wave"]};transform:scaleY(1.28)}}}}'
           f'.x{{animation-name:x}}@keyframes x{{0%,12%,48%{{fill:{t["off"]};transform:none}}52%,94%{{fill:{t["red"]};transform:scaleY(.42)}}98%,100%{{fill:{t["off"]};transform:none}}5%{{fill:{t["wave"]};transform:scaleY(1.28)}}}}')
    # The red bar stays down until the next wave reaches it.
    css = css.replace('98%,100%{fill:' + t['off'] + ';transform:none}', '100%{fill:' + t['red'] + ';transform:scaleY(.42)}').replace('@keyframes x{0%,12%,48%{', '@keyframes x{0%{fill:' + t['red'] + ';transform:scaleY(.42)}12%,48%{')
    bars = ''.join(f'<rect {"class=x " if i == bad else ""}x="{x:.0f}" y="28" width="7" height="38" rx="3.5" style="animation-delay:{i * .028:.2f}s"/>' for i, x in enumerate(xs)).replace('class=x ', 'class="x" ')
    return svg(1200, 92, title, css, head + bars)


def demo(t):
    """Two clicks, the double charge, and the line that crosses it out."""
    T = 8
    show = lambda n, at: f'.{n}{{animation:{n} {T}s steps(1) infinite}}@keyframes {n}{{0%{{opacity:0}}{at}%,97%{{opacity:1}}98%,100%{{opacity:0}}}}'
    css = show('k1', 6) + show('k2', 11) + show('w1', 20) + show('w2', 25)
    css += (f'.s{{transform-box:fill-box;transform-origin:0 50%;animation:s {T}s cubic-bezier(.22,1,.36,1) infinite}}@keyframes s{{0%,40%{{transform:scaleX(0)}}45%,97%{{transform:none;opacity:1}}98%,100%{{transform:none;opacity:0}}}}'
            f'.b{{transform-box:fill-box;transform-origin:0 50%;animation:b {T}s cubic-bezier(.22,1,.36,1) infinite}}@keyframes b{{0%,47%{{transform:scaleX(0)}}54%,97%{{transform:none;opacity:1}}98%,100%{{transform:none;opacity:0}}}}') + show('m', 51)
    o = stage(1200, 400, t, 'demo', glow=False)
    p, w = text('Click.', 40, 150, 112, t['ink'], BLACK, track=-3, attrs='class="k1"')
    o += p + text('Click.', 40 + w + 34, 150, 112, t['ink'], BLACK, track=-3, attrs='class="k2"')[0]
    # 42, and then another 42.
    p, w1 = text('€42', 40, 296, 112, t['red'], BLACK, track=-3, attrs='class="w1"')
    q, w2 = text('+ €42', 40 + w1 + 26, 296, 112, t['red'], BLACK, track=-3, attrs='class="w2"')
    end = 40 + w1 + 26 + w2
    o += p + q + f'<rect class="s" x="30" y="250" width="{end - 20:.0f}" height="13" rx="2" fill="{t["ink"]}"/>'
    bx = end + 60
    p, w3 = text('€42', bx + 22, 296, 112, t['on'], BLACK, track=-3)
    o += f'<rect class="b" x="{bx:.0f}" y="195" width="{w3 + 46:.0f}" height="122" rx="14" fill="{t["accent"]}"/><g class="m">{p}</g>'
    o += text('Same order, charged twice', 44, 362, 27, t['soft'], BODY, attrs='class="w2"')[0]
    o += text('Same order, same key', bx, 362, 27, t['soft'], BODY, attrs='class="m"')[0]
    return svg(1200, 400, 'Click, click. Without 3am the same order is charged twice, 42 plus 42 euros. With 3am it is charged once.', css, o)


def drill(t):
    T = 11
    rows = [('PAGED', 'The customer double-clicks Pay', 'charged 2 times'),
            ('PAGED', 'Two clicks land on two servers', 'charged 2 times'),
            ('PAGED', 'The charge works but the reply is lost', 'charged 2 times'),
            ('ASLEEP', 'The card is declined', 'order stays unpaid')]
    css = ''.join(f'.l{i}{{animation:l{i} {T}s linear infinite}}@keyframes l{i}{{0%,{16 + i * 7}%{{opacity:0}}{17 + i * 7}%,97%{{opacity:1}}100%{{opacity:0}}}}' for i in range(5))
    css += f'.t{{animation:t {T}s steps(1) infinite}}' + '@keyframes t{0%{clip-path:inset(0 100% 0 0)}3%{clip-path:inset(0 75% 0 0)}5%{clip-path:inset(0 50% 0 0)}7%{clip-path:inset(0 25% 0 0)}9%,100%{clip-path:inset(0)}}'
    b = stage(1200, 400, t, 'drill', glow=False)
    b += text('>', 44, 76, 34, t['wave'], 'red-hat-mono-latin-700')[0] + text('/3am', 80, 76, 34, t['ink'], 'red-hat-mono-latin-700', attrs='class="t"')[0]
    for i, (k, what, why) in enumerate(rows):
        y = 138 + i * 52
        bad = k == 'PAGED'
        b += f'<g class="l{i}">' + text(k.capitalize(), 44, y, 27, t['red'] if bad else t['wave'], BLACK)[0]
        b += text(what, 170, y, 27, t['ink'], BODY)[0] + text(why, 1156, y, 24, t['soft'], MONO, anchor='end')[0] + '</g>'
    b += f'<g class="l4">{text("3 of 4 would have woken you up.", 44, 362, 34, t["ink"], BLACK, track=-.6)[0]}</g>'
    return svg(1200, 400, 'Running /3am on a fragile checkout: three failures would have paged you, one would not.', css, b)


def button(label, primary):
    p, w = text(label, 24, 28.6, 17, '#071826' if primary else '#eaf6fb', 'red-hat-display-latin-700')
    W = round(w + 48)
    return svg(W, 44, label, '', f'<rect width="{W}" height="44" rx="22" fill="{"#1fdcf0" if primary else "#16344a"}"/>{p}', size=True)


ROOT.mkdir(exist_ok=True)


def save(name, content):
    (ROOT / name).write_bytes(content.encode('utf-8'))


SECTIONS = [('install', 'Install', .62), ('questions', 'Eight questions', .35), ('drill', 'The drill', .8), ('benchmark', 'Benchmark', .5), ('incidents', 'Your worst night', .7)]
for name, t in THEMES.items():
    save(f'banner-{name}.svg', banner(t))
    save(f'demo-{name}.svg', demo(t))
    save(f'drill-{name}.svg', drill(t))
    for slug, title, broken in SECTIONS:
        save(f'section-{slug}-{name}.svg', section(title, t, broken))
for slug, label, primary in (('install', 'Install', True), ('benchmark', 'Benchmark', False), ('incident', 'Send your incident', False)):
    save(f'button-{slug}.svg', button(label, primary))
save('social.svg', banner(THEMES['dark'], 1200, 600, 80).replace('rx="28"', 'rx="0"'))
