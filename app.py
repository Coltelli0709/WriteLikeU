import io, os, re, subprocess, tempfile, zipfile, threading, webbrowser, sys
from pathlib import Path
from base64 import b64encode
import numpy as np
import fitz
from PIL import Image, ImageOps
from skimage.measure import find_contours, approximate_polygon
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from flask import Flask, request, abort
from sheets import sheet_pdf
from handwriting import base, fit, profile, synthesize, alternates, gbhan
import random
import hashlib, json
from collections import deque
from base64 import b64decode

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 96 * 1024 * 1024
lock = threading.Lock()
PORT = 8765

@app.get("/")
def index():
    return app.send_static_file("index.html")

@app.post("/sheets")
def custom_sheet():
    if request.host!=f"127.0.0.1:{PORT}" or request.headers.get("X-Studio")!="1": abort(403)
    try:
        return sheet_pdf(request.form["chars"],"文章选段"),200,{"Content-Type":"application/pdf","Cache-Control":"no-store"}
    except ValueError as error:
        return str(error),400

def encode(data):
    return b64encode(data).decode()

def glyph(mask, char):
    y,x = np.where(mask)
    if len(x)<5:
        raise ValueError(f"“{char}”所在格没有识别到笔画，请检查顺序、裁剪和阈值")
    h,w = mask.shape
    scale = 935/max(h,w)
    width = 1000 if ord(char)>127 else int((x.max()-x.min()+1)*scale+108)
    cx,cy = (x.max()+x.min())/2+1,(y.max()+y.min())/2+1
    mid = 380
    if char in "aceimnorsuvwxz": mid=265
    if char in "gjpqy": mid=190
    if char in "。，、.,": mid=65
    pen = TTGlyphPen(None)
    for path in find_contours(np.pad(mask,1),.5):
        pts = approximate_polygon(path,.68)[:-1]
        if len(pts)<3: continue
        for i,(py,px) in enumerate(pts):
            (pen.lineTo if i else pen.moveTo)((round(width/2+(px-cx)*scale),round(mid-(py-cy)*scale)))
        pen.closePath()
    g=pen.glyph()
    if not g.numberOfContours: raise ValueError(f"“{char}”笔画太小")
    g.recalcBounds(None)
    return g,(width,g.xMin)

# Only keep the last compiled font in RAM. The render lock serializes access.
last_font=None
def cached_font():
    global last_font
    mode=request.form.get("mode","off")
    target=set(request.form["body"])
    if mode=="full": target.difference_update(gbhan())
    key=[mode,"".join(sorted(c for c in target if '一'<=c<='\u9fff')) if mode!="off" else ""]
    if 'library' in request.files:
        data=request.files['library'].stream
        key.append(hashlib.sha256(data.read()).digest())
        data.seek(0)
    for k in ("chars","cols","rows","threshold","margin"):
        key.append(request.form.getlist(k))
    for file in request.files.getlist("sample"):
        key.append(hashlib.sha256(file.stream.read()).digest())
        file.stream.seek(0)
    if last_font is None or key!=last_font[0]:
        last_font=(key,makefont())
    return last_font[1]

def input_masks():
    if "library" in request.files:
        entries=json.load(request.files["library"].stream)
        if not isinstance(entries,list) or not 1<=len(entries)<=20000:
            raise ValueError("字体库为空或超过限制")
        for item in entries:
            if not isinstance(item,dict): raise ValueError("无效字形")
            ch,bits=item.get("char"),item.get("bits")
            if not isinstance(ch,str) or not re.fullmatch(r"[^\s\x00-\x1f\ud800-\udfff□]",ch) or ord(ch)>65535:
                raise ValueError("字体库字符不支持")
            if not isinstance(bits,str) or len(bits)!=2732: raise ValueError("字形长度错误")
            raw=b64decode(bits,validate=True)
            if len(raw)!=2048: raise ValueError("字形需要 128 × 128 像素")
            yield ch,np.unpackbits(np.frombuffer(raw,dtype=np.uint8)).reshape(128,128),"字体库"
        return
    for i,file in enumerate(request.files.getlist("sample")):
        chars="".join(request.form.getlist("chars")[i].split())
        cols,rows,cutoff,margin=[int(request.form.getlist(k)[i]) for k in ("cols","rows","threshold","margin")]
        margin/=100
        if not 1<=len(chars)<=cols*rows<=500 or min(cols,rows)<1 or not 0<=margin<=.25:
            raise ValueError("请核对字样和行列数，每张最多 500 格")
        im=Image.open(file.stream)
        if im.width*im.height>32000000: raise ValueError("请使用 3200 万像素以内的图片")
        im=ImageOps.exif_transpose(im).convert("RGBA")
        gray=Image.new("L",im.size,255)
        gray.paste(im,mask=im.getchannel("A"))
        w,h=im.width/cols,im.height/rows
        if min(w,h)<24: raise ValueError("每格至少需要 24 像素")
        for j,ch in enumerate(chars):
            if ch=="□": continue
            if ord(ch)>65535: raise ValueError("暂不支持扩展区生僻字和表情")
            r,c=divmod(j,cols)
            cell=gray.crop(((c+margin)*w,(r+margin)*h,(c+1-margin)*w,(r+1-margin)*h))
            if max(cell.size)>600: cell.thumbnail((600,600))
            yield ch,np.asarray(cell)<cutoff,f"图片 {i+1} 第 {r+1} 行第 {c+1} 列"

def makefont():
    glyphs={".notdef":TTGlyphPen(None).glyph(),"space":TTGlyphPen(None).glyph()}
    metrics={".notdef":(1000,0),"space":(300,0)}
    cmap={32:"space"}
    variants={}
    samples=[]
    for ch,mask,source in input_masks():
        names=variants.setdefault(ch,[])
        name=f"uni{ord(ch):04X}"+(f".alt{len(names)}" if names else "")
        try:
            glyphs[name],metrics[name]=glyph(mask,ch)
        except ValueError as error:
            raise ValueError(f"{source}，{error}。漏写可把对应字替换成 □。") from error
        if '一'<=ch<='\u9fff' and "library" not in request.files: samples.append((ch,profile(mask)))
        names.append(name)
        cmap.setdefault(ord(ch),name)
    if len(cmap)==1: return b"",{},set(),{}
    generated=set()
    mode=request.form.get("mode","off")
    style=fit(samples) if mode!="off" and samples else None
    if style is not None:
        target=set(request.form["body"])
        if mode=="full": target.update(gbhan())
        for ch in sorted(target-variants.keys()):
            if '一'<=ch<='\u9fff' and ord(ch) in base()[0]:
                name=f"uni{ord(ch):04X}"
                glyphs[name],metrics[name]=synthesize(ch,style)
                cmap[ord(ch)]=name
                generated.add(ch)
    if len(glyphs)>65535: raise ValueError("字形数超过 TTF 容量，请分批生成")
    f=FontBuilder(1000,isTTF=True)
    f.setupGlyphOrder(list(glyphs))
    f.setupCharacterMap(cmap)
    f.setupGlyf(glyphs)
    f.setupHorizontalMetrics(metrics)
    f.setupHorizontalHeader(ascent=880,descent=-220)
    f.setupNameTable(dict(familyName="WriteLikeU",styleName="Regular",psName="WriteLikeU-Regular",fullName="WriteLikeU Regular"))
    f.setupOS2(sTypoAscender=880,sTypoDescender=-220,usWinAscent=900,usWinDescent=250)
    f.setupPost()
    alternates(f.font,variants)
    out=io.BytesIO()
    f.save(out)
    extra={(ch,n):f.font.getGlyphID(name) for ch,names in variants.items()
           for n,name in enumerate(names) if n>=20}
    return out.getvalue(),{ch:len(v) for ch,v in variants.items()},generated,extra

commands=set("""frac dfrac tfrac sqrt sum int iint oint prod lim sin cos tan log ln exp min max infty pi alpha beta gamma delta epsilon theta lambda mu sigma phi omega Delta Sigma Omega Gamma Phi left right cdot times div pm mp le ge leq geq neq ne approx equiv to rightarrow Rightarrow implies in notin subset subseteq cup cap forall exists partial nabla vec overline hat bar dot ddot mathbb mathrm mathbf mathcal quad qquad dots ldots cdots binom big Big langle rangle vert mid circ""".split())

def mathsafe(s):
    for token in re.findall(r"\\[a-zA-Z]+|\\.|.",s,re.S):
        if token.startswith("\\") and token[1:] not in commands and token[1:] not in {",","!",";"," ","{","}"}:
            raise ValueError("不支持的公式命令 "+token)
        if not token.startswith("\\") and not re.fullmatch(r"[a-zA-Z0-9 +*/=<>.,:;!()|'_^{}\[\]\-?\n]",token):
            raise ValueError("公式中不支持 "+repr(token))
    if "^^" in s: raise ValueError("请检查公式")
    return s

def document(body,chars,generated,extra):
    if len(body)>12000: raise ValueError("正文最多 12000 字")
    header=r"""\documentclass[UTF8,fontset=fandol,a4paper]{ctexart}
\usepackage[margin=24mm]{geometry}
\usepackage{amsmath,amssymb,graphicx}
\setCJKmainfont{FandolKai-Regular.otf}
\pagestyle{empty}
\setlength{\parindent}{0pt}
"""
    if chars:
        header+=r"""\newCJKfontfamily\myhan{Hand.ttf}
\newfontfamily\myroman{Hand.ttf}
"""
    rng=random.Random(request.form.get("seed","0"))
    jitter=max(0,min(1,float(request.form.get("jitter",0))/100))
    vary=request.form.get("vary","1")=="1"
    last={}
    pools={}
    plan={}
    if "library" in request.files:
        sequence=json.loads(request.form.get("sequence","{}"))
        if not isinstance(sequence,dict): raise ValueError("混排序列错误")
        for char,indices in sequence.items():
            if char not in chars or not isinstance(indices,list) or any(
                type(n) is not int or not 0<=n<chars[char] for n in indices
            ): raise ValueError("混排字形编号错误")
            plan[char]=deque(indices)
    for n in range(1,min(20,max(chars.values(),default=1))):
        for family,prefix in [('newCJKfontfamily','myhan'),('newfontfamily','myroman')]:
            header+=f"\\{family}\\{prefix}{chr(64+n)}[RawFeature=+ss{n:02}]{{Hand.ttf}}\n"
    size=max(10,min(32,int(request.form.get("size",17))))
    leading=max(1.2,min(3,float(request.form.get("leading",1.9))))
    header+=f"\\begin{{document}}\n\\fontsize{{{size}pt}}{{{size*leading:.1f}pt}}\\selectfont\n"
    pieces=re.split(r"(\$\$[\s\S]*?\$\$|\$[^$\n]*?\$)",body)
    missing={}
    lines=[]
    for i,p in enumerate(pieces):
        if i%2:
            display=p.startswith("$$") and len(p)>=4
            lines.append(r"\["+mathsafe(p[2:-2])+r"\]" if display else "$"+mathsafe(p[1:-1])+"$")
            continue
        if "$" in p: raise ValueError("请检查公式两端的 $ 是否配对")
        for ch in p:
            if ch=="\n": lines.append("\\par\n")
            elif ch in "\\~^": lines.append({"\\":r"\textbackslash{}","~":r"\textasciitilde{}","^":r"\textasciicircum{}"}[ch])
            elif ch in "#%&_{}": lines.append("\\"+ch)
            elif ch in chars or ch in generated:
                choices=chars.get(ch,1)
                index=0
                if "library" in request.files:
                    if not plan.get(ch): raise ValueError("混排序列缺少对应字形")
                    index=plan[ch].popleft()
                elif vary and choices>1:
                    if not pools.get(ch):
                        pool=pools[ch]=list(range(choices))
                        rng.shuffle(pool)
                        if pool[-1]==last.get(ch):
                            pool[-1],pool[0]=pool[0],pool[-1]
                    index=pools[ch].pop()
                    last[ch]=index
                cmd="\\myhan" if ord(ch)>127 else "\\myroman"
                if index>=20:
                    item="{\\myroman\\XeTeXglyph "+str(extra[ch,index])+"\\relax}"
                    if not jitter and ord(ch)>127:item+=r"\allowbreak{}"
                else:
                    item="{"+cmd+(chr(64+index) if index else "")+" "+ch+"}"
                if jitter and ch.isalnum():
                    def offset(limit): return rng.uniform(-limit,limit)*jitter
                    item=(f"\\raisebox{{{offset(.065):.4f}em}}{{\\rotatebox[origin=c]{{{offset(4):.2f}}}"
                          f"{{\\scalebox{{{1+offset(.07):.4f}}}{{{item}}}}}}}")
                    if ord(ch)>127: item+=r"\allowbreak{}"
                lines.append(item)
            else:
                if ch.isalnum(): missing[ch]=None
                lines.append(ch)
    return header+"".join(lines)+"\n\\end{document}\n","".join(missing)

@app.post("/render")
def render():
    if request.host!=f"127.0.0.1:{PORT}" or request.headers.get("X-Studio")!="1": abort(403)
    try:
        with lock,tempfile.TemporaryDirectory() as tmp:
            font,chars,generated,extra=cached_font()
            body=request.form["body"].strip()
            tex,missing=document(body,chars,generated,extra)
            root=Path(tmp)
            if font: (root/"Hand.ttf").write_bytes(font)
            (root/"paper.tex").write_text(tex,encoding="utf8")
            proc=subprocess.run(["xelatex","-no-shell-escape","-halt-on-error","-interaction=nonstopmode","paper.tex"],cwd=tmp,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=45,env={**os.environ,"openin_any":"p","openout_any":"p"})
            output=proc.stdout.decode("utf8","replace")
            if proc.returncode or not (root/"paper.pdf").exists():
                raise ValueError("排版失败，请检查正文和公式。"+output[-550:])
            pdf=(root/"paper.pdf").read_bytes()
            with fitz.open(stream=pdf,filetype="pdf") as doc:
                if len(doc)>12: raise ValueError("超过 12 页，请分批排版")
                pages=[encode(page.get_pixmap(dpi=144,colorspace=fitz.csGRAY).tobytes("png")) for page in doc]
            archive=io.BytesIO()
            with zipfile.ZipFile(archive,"w",zipfile.ZIP_DEFLATED) as z:
                for name in ["paper.tex","Hand.ttf","paper.pdf"]:
                    if (root/name).exists(): z.write(root/name,name)
            return dict(font=encode(font),pdf=encode(pdf),zip=encode(archive.getvalue()),pages=pages,
                        missing=missing,count=len(chars),variants={k:v for k,v in chars.items() if v>1},
                        generated=len(generated),estimated="".join(dict.fromkeys(c for c in body if c in generated)),
                        warnings=[s[:110] for s in output.splitlines() if "Missing character" in s or "Overfull" in s][:4])
    except (ValueError,OSError,subprocess.TimeoutExpired,Image.DecompressionBombError) as error:
        return dict(error=str(error)),400

if __name__=="__main__":
    if "--quiet" not in sys.argv:
        threading.Timer(1,lambda:webbrowser.open(f"http://127.0.0.1:{PORT}")).start()
    app.run(host="127.0.0.1",port=PORT)
