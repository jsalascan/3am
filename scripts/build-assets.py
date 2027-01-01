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
    'dark': dict(ink='#eaf6fb', soft='#8aa6b8', off='#1b3549', wave='#1fdcf0', red='#ff6b5e'),
    'light': dict(ink='#06202f', soft='#4a6676', off='#c6dbe2', wave='#0a8299', red='#d6382b'),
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


BODY, BLACK = 'red-hat-display-latin-500', 'red-hat-display-latin-900'


def svg(w, h, label, css, body):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" role="img" aria-label="{label}"><style>{css}{CALM}</style>{body}</svg>\n'


def banner(w=1200, h=450, size=582, top=78):
    """A flat poster. The name is too big for it, and it rings like a phone on a table."""
    css = ('.r{transform-origin:50% 100%;animation:r 6s linear infinite}'
           '@keyframes r{0%,12%,24%,100%{transform:none}1%,3%,5%,7%,9%,11%,14%,16%,18%,20%,22%{transform:translateX(-5px) rotate(-.5deg)}'
           '2%,4%,6%,8%,10%,13%,15%,17%,19%,21%,23%{transform:translateX(5px) rotate(.5deg)}}')
    o = f'<rect width="{w}" height="{h}" fill="#1fdcf0"/>'
    o += text('Your AI isn’t on call. You are.', 36, top, 52, '#071826', BLACK, track=-1)[0]
    o += f'<g class="r">{text("3am", w / 2 + 7, h + size * .13, size, "#071826", BLACK, track=-size * .035, anchor="middle")[0]}</g>'
    return svg(w, h, '3am. Your AI isn’t on call. You are.', css, o)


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
    """What the customer is charged, click by click. It plays once and stays."""
    LEFT, MID, RIGHT = 0, 830, 1200
    css = ''.join(f'.r{i}{{animation:f .01s {at}s backwards}}' for i, at in ((1, .8), (2, 1.3), (3, 2.4))) + '@keyframes f{from{opacity:0}}'
    line = lambda y, k=2: f'<rect y="{y}" width="1200" height="{k}" fill="{t['ink'] if k > 2 else t['off']}"/>'
    row = lambda y, cells, size, face: ''.join(text(s, x, y, size, c, face, anchor=a)[0] for s, x, c, a in cells)
    b = row(40, [('Without 3am', MID, t['soft'], 'end'), ('With 3am', RIGHT, t['soft'], 'end')], 30, BODY) + line(66)
    b += '<g class="r1">' + row(126, [('Click', LEFT, t['ink'], 'start'), ('€42.00', MID, t['ink'], 'end'), ('€42.00', RIGHT, t['ink'], 'end')], 42, BODY) + '</g>' + line(156)
    b += '<g class="r2">' + row(216, [('Click again', LEFT, t['ink'], 'start'), ('€42.00', MID, t['red'], 'end'), ('same charge', RIGHT, t['soft'], 'end')], 42, BODY) + '</g>' + line(244, 5)
    b += '<g class="r3">' + row(326, [('They pay', LEFT, t['ink'], 'start'), ('€84.00', MID, t['red'], 'end'), ('€42.00', RIGHT, t['ink'], 'end')], 64, BLACK) + '</g>'
    return svg(1200, 350, 'A customer clicks Pay twice on a 42 euro order. Without 3am they pay 84 euros. With 3am they pay 42.', css, b)


def drill(t):
    rows = [('PAGED', 'The customer double-clicks Pay', 'charged 2 times'),
            ('PAGED', 'Two clicks land on two servers', 'charged 2 times'),
            ('PAGED', 'The charge works but the reply is lost', 'charged 2 times'),
            ('ASLEEP', 'The card is declined', 'order stays unpaid')]
    css = ''.join(f'.l{i}{{animation:f .01s {.8 + i * .6:.1f}s backwards}}' for i in range(5)) + '@keyframes f{from{opacity:0}}'
    b = text('/3am', 0, 40, 38, t['ink'], 'red-hat-mono-latin-700')[0]
    for i, (k, what, why) in enumerate(rows):
        y = 112 + i * 60
        b += f'<rect y="{y - 41}" width="1200" height="2" fill="{t["off"]}"/>'
        b += f'<g class="l{i}">' + text(k.capitalize(), 0, y, 30, t['red'] if k == 'PAGED' else t['wave'], BLACK)[0]
        b += text(what, 140, y, 30, t['ink'], BODY)[0] + text(why, 1200, y, 30, t['soft'], BODY, anchor='end')[0] + '</g>'
    b += f'<rect y="311" width="1200" height="5" fill="{t["ink"]}"/><g class="l4">{text("3 of 4 would have woken you up.", 0, 380, 46, t["ink"], BLACK, track=-.8)[0]}</g>'
    return svg(1200, 400, 'Running /3am on a fragile checkout: three failures would have paged you, one would not.', css, b)


ROOT.mkdir(exist_ok=True)


def save(name, content):
    (ROOT / name).write_bytes(content.encode('utf-8'))


SECTIONS = [('install', 'Install', .62), ('questions', 'Eight questions', .35), ('drill', 'The drill', .8), ('benchmark', 'Benchmark', .5), ('incidents', 'Your worst night', .7)]
for name, t in THEMES.items():
    save(f'demo-{name}.svg', demo(t))
    save(f'drill-{name}.svg', drill(t))
    for slug, title, broken in SECTIONS:
        save(f'section-{slug}-{name}.svg', section(title, t, broken))
save('banner.svg', banner())
save('social.svg', banner(1200, 600, 582, 92))
