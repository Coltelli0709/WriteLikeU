"""Fit a shared, monotone deformation to paired ink distributions."""
from functools import lru_cache
import subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from fontTools.ttLib import TTFont
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString

@lru_cache
def base():
    path=subprocess.check_output(["kpsewhich","FandolKai-Regular.otf"]).decode().strip()
    face=TTFont(path)
    return face.getBestCmap(),face.getGlyphSet(),ImageFont.truetype(path,96)

def profile(mask):
    y,x=np.where(mask)
    # Normalized design coordinates in the same frame as the captured glyph.
    xy=np.stack([x,-y],axis=1)*935/max(mask.shape)
    xy-=(xy.min(axis=0)+xy.max(axis=0))/2
    if np.min(np.ptp(xy,axis=0))<230: return None
    cuts=np.percentile(xy,[0,15,30,50,70,85,100],axis=0)
    lean=(xy[xy[:,1]>=cuts[4,1],0].mean()-xy[xy[:,1]<=cuts[2,1],0].mean())/np.ptp(xy[:,1])
    return cuts,lean

def fit(samples):
    cmap,_,font=base()
    pairs=[]
    for ch,measured in samples:
        if measured is None or ord(ch) not in cmap: continue
        im=Image.new("L",(96,96))
        ImageDraw.Draw(im).text((0,84),ch,255,font=font,anchor="ls")
        reference=profile(np.asarray(im)>110)
        if reference is None: continue
        a,b=measured
        c,d=reference
        pairs.append((c,a,b-d))
    if not pairs: return None
    origin,target,lean=zip(*pairs)
    p=np.median(origin,axis=0)
    delta=np.clip(np.median(np.array(target)-origin,axis=0),-90,90)
    # Smooth and bound local compression so adjacent strokes cannot swap.
    steps=np.diff(p,axis=0)
    gap=np.clip(np.diff(p+delta,axis=0),.72*steps,1.24*steps)
    q=np.vstack([np.zeros(2),gap.cumsum(axis=0)])
    q-=(q[-1]+q[0])/2
    return p,q,np.clip(np.median(lean),-.18,.18)

def synthesize(ch,style):
    cmap,source,_=base()
    pen=TTGlyphPen(None)
    source[cmap[ord(ch)]].draw(Cu2QuPen(pen,1.5,reverse_direction=True))
    glyph=pen.glyph()
    coords=np.asarray(glyph.coordinates,dtype=float)
    center=(coords.max(axis=0)+coords.min(axis=0))/2
    local=coords-center
    p,q,lean=style
    for axis in (0,1):
        u=local[:,axis]
        local[:,axis]+=np.interp(u,p[:,axis],q[:,axis]-p[:,axis])
    local[:,0]+=lean*local[:,1]
    scale=min(1,964/max(np.ptp(local,axis=0)))
    glyph.coordinates[:]=list(map(tuple,np.rint(local*scale+center).astype(int).tolist()))
    glyph.recalcBounds(None)
    return glyph,(1000,glyph.xMin)

def alternates(font,variants):
    features=[]
    for n in range(1,min(20,max(map(len,variants.values())))):
        tag=f"ss{n:02}"
        rules=" ".join(f"sub {names[0]} by {names[n]};" for names in variants.values() if n<len(names))
        features.append(f"feature {tag} {{ {rules} }} {tag};")
    if features:
        addOpenTypeFeaturesFromString(font,"languagesystem DFLT dflt; languagesystem hani dflt;\n"+"\n".join(features))

def gbhan():
    for a in range(176,248):
        for b in range(161,255):
            ch=bytes([a,b]).decode("gb2312","ignore")
            if ch: yield ch

