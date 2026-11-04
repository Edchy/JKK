"""Build the circular vector lockup and app/icon exports from the supplied SVG.
Run with a Python environment containing fontTools, cairosvg and Pillow.
"""
from pathlib import Path
from html import escape
import math, shutil, io
from xml.etree import ElementTree as ET
import cairosvg
from PIL import Image
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen

HERE=Path(__file__).resolve().parent
ROOT=HERE.parent.parent
INK='#2a2926'; PAPER='#f3efe6'
source=HERE/'source.svg'
if not source.exists():
 shutil.copy2(Path.home()/'Downloads/noun_Tiger_6119221_FFFFFF.svg',source)
root=ET.parse(source).getroot()
ns='{http://www.w3.org/2000/svg}'
paths=''.join(f'<path d="{p.attrib["d"]}"/>' for p in root.findall(ns+'path'))
# the ring's letters are DM Sans 700, part of the approved logo; fonts/ keeps it
# here since the app moved to Alegreya
font=TTFont(HERE/'fonts/dm-sans-latin-wght-normal.woff2')
if 'fvar' in font:font=instantiateVariableFont(font,{'wght':700},inplace=False)
glyphs=font.getGlyphSet();cmap=font.getBestCmap();upem=font['head'].unitsPerEm

# at: where the word is centred, degrees clockwise from 3 o'clock (-90 = top).
# Outward words read clockwise with letter tops pointing out; inward words
# (the bottom one) read the other way with tops pointing in, so they stay upright.
def curved(text,radius,at=-90,inward=False):
 size=51; tracking=7; scale=size/upem
 widths=[glyphs[cmap[ord(c)]].width*scale for c in text]
 total=sum(widths)+tracking*(len(text)-1);cursor=-total/2;parts=[]
 for c,width in zip(text,widths):
  offset=(cursor+width/2)/radius
  theta=math.radians(at)+(-offset if inward else offset)
  x=400+radius*math.cos(theta);y=400+radius*math.sin(theta)
  rotation=math.degrees(theta)+(-90 if inward else 90)
  pen=SVGPathPen(glyphs);glyphs[cmap[ord(c)]].draw(pen)
  if pen.getCommands():
   parts.append(f'<path transform="translate({x:.5f} {y:.5f}) rotate({rotation:.5f}) scale({scale:.7f} {-scale:.7f}) translate({-glyphs[cmap[ord(c)]].width/2:.3f} 0)" d="{pen.getCommands()}"/>')
  cursor+=width+tracking
 return ''.join(parts)

def svg(body,view='0 0 800 800',label='Järna Kung Fu & Kultur'):
 label=escape(label,quote=True)
 return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{view}" role="img" aria-label="{label}"><title>{label}</title>{body}</svg>'

# KUNG FU on top, JÄRNA and HÖLÖ down the sides, KULTUR below; a dot on each diagonal between them.
dots=''.join(f'<circle cx="{400+327*math.cos(math.radians(a)):.3f}" cy="{400+327*math.sin(math.radians(a)):.3f}" r="5"/>' for a in (45,135,225,315))
ring=f'<g fill="{INK}"><circle cx="400" cy="400" r="377" fill="none" stroke="{INK}" stroke-width="3"/>{curved("KUNG FU",303)}{curved("JÄRNA",303,180)}{curved("HÖLÖ",303,0)}{curved("KULTUR",341,90,True)}{dots}<g transform="translate(144 137)">{paths}</g></g>'
logo=svg(ring)
(HERE/'logo.svg').write_text(logo)

# Straight text as outlines, for the social card, in the app's own fonts and
# settings: headings Alegreya 600 (-0.01em), text Alegreya Sans 400 – 9% larger,
# like its size-adjust in style.css. No kerning: fine at these sizes, checked by eye.
def face(path,axes={}):
 f=TTFont(path)
 if 'fvar' in f:f=instantiateVariableFont(f,axes,inplace=False)
 return f.getGlyphSet(),f.getBestCmap(),f['head'].unitsPerEm
def line(text,fnt,size,x,y,fill,tracking=0):
 gs,cm,em=fnt;scale=size/em;parts=[]
 for c in text:
  g=gs[cm[ord(c)]];pen=SVGPathPen(gs);g.draw(pen)
  if pen.getCommands():parts.append(f'<path transform="translate({x:.2f} {y:.2f}) scale({scale:.6f} {-scale:.6f})" d="{pen.getCommands()}"/>')
  x+=g.width*scale+tracking*size
 return f'<g fill="{fill}">{"".join(parts)}</g>'
TITLE=face(ROOT/'app/fonts/alegreya-latin-wght-normal.woff2',{'wght':600})
BODY=face(ROOT/'app/fonts/alegreya-sans-latin-400-normal.woff2')
MUTED='#5c5850'
# og:image, 1200×630: the round logo on the app's paper, the app's name beside it.
og=svg(f'<rect width="1200" height="630" fill="{PAPER}"/><g transform="translate(155 85) scale(.575)">{ring}</g>'
 f'{line("Järna",TITLE,104,685,230,INK,-.01)}{line("Kung Fu",TITLE,104,685,340,INK,-.01)}'
 f'{line("Hemmaträning från",BODY,37,687,420,MUTED)}{line("Järna Kung Fu & Kultur",BODY,37,687,466,MUTED)}',
 view='0 0 1200 630',label='Järna Kung Fu – Järna Kung Fu & Kultur')
mark=svg(f'<g fill="{INK}">{paths}</g>',view='36 16 440 480',label='Tiger')
(HERE/'tiger.svg').write_text(mark)
# Original head, generous safe padding; no name around the small icons.
icon=svg(f'<rect width="512" height="512" fill="{PAPER}"/><g fill="{INK}" transform="translate(15 5) scale(.94)">{paths}</g>',view='0 0 512 512',label='Tiger')
maskable=svg(f'<rect width="512" height="512" fill="{PAPER}"/><g fill="{INK}" transform="translate(64 64) scale(.75)">{paths}</g>',view='0 0 512 512',label='Tiger')
# Favicon: just the head on transparent, cropped square. Ink on a dark tab bar
# would vanish, so the SVG turns paper-coloured in dark mode. The ICO (for
# browsers without SVG favicons) can't switch and stays ink.
FAV='16 16 480 480'
favicon=svg(f'<style>path{{fill:{INK}}}@media (prefers-color-scheme:dark){{path{{fill:{PAPER}}}}}</style>{paths}',view=FAV,label='Tiger')
favicon_ink=svg(f'<g fill="{INK}">{paths}</g>',view=FAV,label='Tiger')
(HERE/'favicon.svg').write_text(favicon)
(HERE/'app-icon.svg').write_text(icon)

def png(s,size,dest,height=None):
 cairosvg.svg2png(bytestring=s.encode(),output_width=size,output_height=height or size,write_to=str(dest))

png(logo,800,HERE/'logo.png')
png(og,1200,HERE/'og-image.png',630)
for size in (16,32,48):png(favicon_ink,size,HERE/f'favicon-{size}.png')
# Compose ICO from separately rendered sizes rather than downsampling one master.
frames=[Image.open(HERE/f'favicon-{n}.png').convert('RGBA') for n in (16,32,48)]
frames[-1].save(HERE/'favicon.ico',sizes=[(16,16),(32,32),(48,48)],append_images=frames[:-1])
for name,size in [('apple-touch-icon.png',180),('icon-192.png',192),('icon-512.png',512)]:png(icon,size,HERE/name)
png(maskable,512,HERE/'icon-maskable-512.png')
# only what the app references
shutil.copy2(HERE/'logo.svg',ROOT/'app/img/jarna-round-logo.svg')
shutil.copy2(HERE/'og-image.png',ROOT/'app/img/og-image.png')
for name in ['favicon.svg','favicon.ico','apple-touch-icon.png','icon-192.png','icon-512.png','icon-maskable-512.png']:
 shutil.copy2(HERE/name,ROOT/'app/icons'/('noun-tiger-'+name))
print('Built circular logo, outlined text, text-free favicon and app icons.')
