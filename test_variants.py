from test_app import *
import sys,time
def check(mode):
    im=Image.new("L",(400,200),255)
    d=ImageDraw.Draw(im)
    d.rectangle((35,24,155,170),outline=0,width=12)
    d.ellipse((230,35,370,169),outline=0,width=14)
    stream=io.BytesIO()
    im.save(stream,"PNG")
    stream.seek(0)
    with app.test_client() as c:
        r=c.post("/render",base_url="http://127.0.0.1:8765",headers={"X-Studio":"1"},
             data=dict(body="口口口数学口口",sample=(stream,"test.png"),chars="口口",cols=2,rows=1,
                       threshold=150,margin=4,mode=mode,jitter=30,seed="18")).json
        assert r and not r.get("error"),r and r.get("error")
        print(r["warnings"],r["generated"],len(r["font"]))
        assert r["estimated"]=="数学" and r["variants"]=={"口":2}
        font=TTFont(io.BytesIO(b64decode(r["font"])))
        assert "GSUB" in font and len(font.getBestCmap())>=4
        if mode=="full":assert r["generated"]>=6762
        tex=zipfile.ZipFile(io.BytesIO(b64decode(r["zip"]))).read("paper.tex").decode()
        assert r"\myhanA 口" in tex and r"\myhan 口" in tex
        with fitz.open(stream=b64decode(r["pdf"]),filetype="pdf") as doc:
            ids=[g[1] for span in doc[0].get_texttrace() for g in span["chars"]]
            print(ids)
            assert ids[0]!=ids[1] and ids[0]==ids[2]
if __name__=="__main__":
    t=time.time()
    check(sys.argv[1] if len(sys.argv)>1 else "used")
    print(time.time()-t)
