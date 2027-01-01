"""Draws every SVG in assets/. Text becomes outlines, so it looks the same everywhere.

pip install fonttools brotli uharfbuzz
npm pack @fontsource/red-hat-display   (unpack it in FONTS)
FONTS=/path python3 scripts/build-assets.py
"""
import glob, io, os, pathlib
import uharfbuzz as hb
from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).parent.parent / 'assets'
FONTS = os.environ['FONTS']
THEMES = {
    'dark': dict(ink='#eaf6fb', off='#1b3549', wave='#1fdcf0', red='#ff6b5e'),
    'light': dict(ink='#06202f', off='#c6dbe2', wave='#0a8299', red='#d6382b'),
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


BLACK = 'red-hat-display-latin-900'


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


def demo(w=1200, h=310, size=266):
    """Two clicks on Pay, as one poster cut in half. The second click doubles only the left side."""
    css = ('.a{opacity:0;animation:a 6s steps(1) infinite}.b{animation:b 6s steps(1) infinite}'
           '.s{transform-box:fill-box;transform-origin:50% 100%;animation:s 6s linear infinite}'
           '@keyframes a{0%{opacity:1}25%,100%{opacity:0}}@keyframes b{0%{opacity:0}25%,100%{opacity:1}}'
           '@keyframes s{0%,25%,37%,100%{transform:none}26%,29%,32%,35%{transform:translateX(-7px) rotate(-.8deg)}27.5%,30.5%,33.5%{transform:translateX(7px) rotate(.8deg)}}')
    big = lambda s, x, cls='': text(s, x, h + size * .1, size, '#071826', BLACK, track=-size * .035, attrs=f'class="{cls}"' if cls else '')[0]
    o = f'<rect width="{w // 2}" height="{h}" fill="#ff6b5e"/><rect x="{w // 2}" width="{w // 2}" height="{h}" fill="#1fdcf0"/>'
    o += text('Two clicks before /3am', 36, 72, 42, '#071826', BLACK, track=-.8)[0] + text('Two clicks after /3am', 636, 72, 42, '#071826', BLACK, track=-.8)[0]
    o += f'<g class="s">{big("€42", 24, "a")}{big("€84", 24, "b")}</g>' + big('€42', 624)
    return svg(w, h, 'A customer clicks Pay twice on a 42 euro order. Before /3am they pay 84 euros. After /3am they pay 42.', css, o)


ROOT.mkdir(exist_ok=True)


def save(name, content):
    (ROOT / name).write_bytes(content.encode('utf-8'))


SECTIONS = [('drill', 'The drill', .8), ('install', 'Install', .62), ('questions', 'Eight questions', .35), ('benchmark', 'Benchmark', .5), ('incidents', 'Your worst night', .7)]
for name, t in THEMES.items():
    for slug, title, broken in SECTIONS:
        save(f'section-{slug}-{name}.svg', section(title, t, broken))
save('banner.svg', banner())
save('demo.svg', demo())
save('social.svg', banner(1200, 600, 582, 92))
