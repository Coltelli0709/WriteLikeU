import io,json,base64,zipfile
import fitz
import numpy as np
from app import app

def test_mixed():
    glyphs=[]
    for i in range(2):
        pixels=np.zeros((128,128),np.uint8)
        pixels[10:115,18+i*15:70+i*24]=1
        glyphs.append(dict(char="字",kind="sample",bits=base64.b64encode(np.packbits(pixels)).decode()))
    with app.test_client() as client:
        def render(order):
            return client.post('/render',base_url="http://127.0.0.1:8765",headers={"X-Studio":"1"},
                data=dict(library=(io.BytesIO(json.dumps(glyphs).encode()),'glyphs.json'),
                          sequence=json.dumps({'字':order}),body="字字字字 $x^2$")).json
        assert "error" in render([0,2,1,1])
        r=render([0,0,1,1])
        assert not r.get("error"),r.get("error")
        assert r['variants']=={'字':2} and r['generated']==0
        with fitz.open(stream=base64.b64decode(r["pdf"]),filetype="pdf") as doc:
            ids=[g[1] for span in doc[0].get_texttrace() for g in span["chars"]][:4]
            assert ids[0]==ids[1]!=ids[2]==ids[3],ids
            assert base64.b64decode(r['pages'][0])==doc[0].get_pixmap(dpi=144,colorspace=fitz.csGRAY).tobytes('png')
        assert set(zipfile.ZipFile(io.BytesIO(base64.b64decode(r['zip']))).namelist())=={'paper.tex','Hand.ttf','paper.pdf'}
        print('PDF and PNG use identical glyph choices')

if __name__=='__main__':test_mixed()
