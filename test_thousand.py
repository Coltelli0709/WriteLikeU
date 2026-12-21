"""Run manually to exercise ten pages without needing private handwriting."""
from test_app import *
from handwriting import base,gbhan
from pathlib import Path
import time
from werkzeug.datastructures import MultiDict
def benchmark():
    t=time.time()
    chars=Path("static/common.txt").read_text(encoding="utf8")
    assert len(set(chars))==1000
    data=MultiDict(dict(mode="full",body="一千个样本，测试罕见字。",jitter=25))
    for n in range(10):
        im=Image.new("L",(1000,1000),255)
        d=ImageDraw.Draw(im)
        block=chars[n*100:n*100+100]
        for j,ch in enumerate(block):
            d.text((j%10*100+50,j//10*100+85),ch,font=base()[2],fill=0,anchor="ms")
        stream=io.BytesIO()
        im.save(stream,"PNG")
        stream.seek(0)
        for k,v in dict(sample=(stream,"sheet.png"),chars=block,cols=10,rows=10,margin=4,threshold=155).items():
            data.add(k,v)
    with app.test_client() as c:
        r=c.post("/render",base_url="http://127.0.0.1:8765",headers={"X-Studio":"1"},data=data).json
        assert r and not r.get("error"),r and r.get("error")
        print(r["count"],r["generated"],r["warnings"],time.time()-t)
        font=TTFont(io.BytesIO(b64decode(r["font"])))
        assert r["count"]==1000 and r["generated"]==5763
        assert set(map(ord,gbhan()))<=font.getBestCmap().keys()
if __name__=="__main__":benchmark()
