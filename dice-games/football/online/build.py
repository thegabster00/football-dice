"""Make online.html from the local app (index.html) plus online/online.js and online/online.css.
Run from the repository root:  python3 online/build.py
The local app's rules engine is reused as-is; only saving, rendering and the start-up code change."""
import re
src = open('index.html').read()
js = open('online/online.js').read()
# Leagues go in before the start-up code at the end of online.js.
js = js.replace('/* ---------- start ---------- */', open('online/leagues.js').read() + '\n' + open('online/shell.js').read() + '\n/* ---------- start ---------- */', 1)
css = open('online/online.css').read() + open('online/theme.css').read()
def one(a, b):
    global src
    assert src.count(a) == 1, a[:60]
    src = src.replace(a, b)
# Online games must never write to the local game or records.
one("const save=()=>{ls.set('fd.game',S);ls.set('fd.chart',C)};", "let save=()=>{};")
# Drop the local start-up (and the Local / Multiplayer chooser) and start the online app instead.
start = src.index('/* START-CHOOSER */'); end = src.index('/* END-CHOOSER */') + len('/* END-CHOOSER */')
src = src[:start] + src[end:]
b0 = src.index('function boot(d){'); b1 = src.index('window.claude?.hot?.ready?')
b1 = src.index('\n', b1) + 1
src = src[:b0] + js + '\n' + src[b1:]
src = re.sub(r'/\* FROM-HOME \*/.*?/\* END-FROM-HOME \*/', '', src)
one('</style>', css + '</style>')
# Weather details avoid the online screen's panels too.
one("document.querySelectorAll('header,.g3>*')", "document.querySelectorAll('header,#app>*')")
src = re.sub(r'<title>[^<]*</title>', '<title>Football Dice Online</title>', src)
open('online.html', 'w').write(src)
print('online.html written,', len(src), 'bytes')
