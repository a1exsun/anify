"""Original sixteen-bar piano miniature, Under the Jetty. Two facing pages."""
import io,verovio,resvg_py
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
out=Path(__file__).resolve().parent
melody=['e5 g5 f5 e5 d5 c5','d5 e5 g4 b4 c5 d5','e5:4 a4 c5 e5 a5','g5:4 e5:4 c5:4','b4 d5 f5 e5 d5 b4','c5:4 e5:4 a4:4','a4 b4 c5 d5 e5 c5','b4:4 g4:2','e5 g5 f5 e5 d5 c5','a5:4 g5:4 e5:4','f5 a5 c6 a5 f5 d5','g5:4 b4:4 d5:4','e5:4 f5 e5 c5 a4','b4 d5 f5 d5 b4 g4','a4 c5 d5 f5 e5 d5','c5:2.']
bass=['c3 e3 g3','g2 d3 g3','a2 e3 a3','c3 g3 c4','g2 d3 b3','a2 e3 c4','f2 c3 a3','g2 d3 b3','c3 e3 g3','a2 e3 a3','d3 f3 a3','g2 d3 g3','a2 e3 c4','g2 d3 b3','f2 g2 b2','c3:2.']
def line(txt,rh):
    xml='';units=0
    for k in txt.split():
        n=k[0];octave=k[1];d=k[3:] if ':' in k else ('8' if rh else '4')
        units+=8/int(d[0])*(1.5 if '.' in d else 1)
        xml+=f'<note pname="{n}" oct="{octave}" dur="{d[0]}"'+(' dots="1"' if '.' in d else '')+'/>'
    assert units==6
    if rh and len(txt.split())==6:
        p=xml.split('/>')[:-1];xml=''.join('<beam>' + p[i]+'/>'+p[i+1]+'/></beam>' for i in range(0,6,2))
    return xml
data=['<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><meiHead><fileDesc><titleStmt><title>Under the Jetty</title></titleStmt><pubStmt/></fileDesc></meiHead><music><body><mdiv><score><scoreDef meter.count="3" meter.unit="4"><staffGrp symbol="brace" bar.thru="true"><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/><staffDef n="2" lines="5" clef.shape="F" clef.line="4"/></staffGrp></scoreDef><section>']
for i,(rh,lh) in enumerate(zip(melody,bass)):
    if i==8:data.append('<pb/>')
    elif i>0 and i%2==0:data.append('<sb/>')
    tag=' right="end"' if i==15 else ''
    data.append(f'<measure n="{i+1}"{tag}><staff n="1"><layer n="1">'+line(rh,True)+'</layer></staff><staff n="2"><layer n="1">'+line(lh,False)+'</layer></staff>')
    if i in (0,4,8,12):data.append('<dynam tstamp="1" staff="1" place="below">'+['p','mp','mf','pp'][i//4]+'</dynam>')
    data.append('</measure>')
data.append('</section></score></mdiv></body></music></mei>')
xml=''.join(data)
(out/'Jetty.mei').write_text(xml)
tk=verovio.toolkit()
tk.setOptions({'pageWidth':1320,'pageHeight':2400,'breaks':'encoded','spacingSystem':4,'spacingStaff':3,'adjustPageHeight':True,'footer':'none','header':'none','pageMarginLeft':12,'pageMarginRight':12,'pageMarginTop':12,'pageMarginBottom':12,'beamMaxSlope':10,'minLastJustification':0.0})
assert tk.loadData(xml)
assert tk.getPageCount()==2
im=Image.new('RGB',(2000,1460),'#fffaef');d=ImageDraw.Draw(im)
def label(x,y,t,s):
    d.text((x,y),t,font=ImageFont.truetype('/System/Library/Fonts/Supplemental/Georgia.ttf',s),anchor='mm',fill='#291c16')
for i in range(2):
    svg=tk.renderToSVG(i+1)
    water=Image.open(io.BytesIO(resvg_py.svg_to_bytes(svg_string=svg,width=1450))).convert('RGBA')
    water=water.crop(water.getbbox()).resize((909,1180),Image.Resampling.LANCZOS)
    print(water.size)
    im.paste(water,(45+i*1000,186),water)
    label(500+i*1000,92,('Under the Jetty','II    •    The tide returns')[i],(78,51)[i])
    label(500+i*1000,1415,'—    %d    —'%(i+1),31)
    label(160+i*1000,144,'Andante' if i==0 else 'dolce',31)
im.save(out/'Jetty.png')
tk.renderToMIDIFile(str(out/'Jetty.mid'))

