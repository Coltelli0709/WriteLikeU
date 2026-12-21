from test_app import *
from pathlib import Path

def test_guided():
    for name,source in (('classic','classic'),('sheets','common')):
        text=''.join(Path(f'static/{source}.txt').read_text(encoding='utf8').split())
        with fitz.open(f'static/{name}.pdf') as doc:
            assert len(doc)==10 and len(text)==1000
            for i,page in enumerate(doc):
                cells=''.join(page.get_text(clip=fitz.Rect(44,135,550,643)).split())
                assert cells==text[100*i:100*i+100],(i,cells)
    args=dict(base_url="http://127.0.0.1:8765",headers={"X-Studio":"1"})
    with app.test_client() as client:
        r=client.post('/sheets',data={'chars':'我'*100+'你我你'},**args)
        with fitz.open(stream=r.data,filetype='pdf') as doc:
            assert len(doc)==2 and '你我你' in ''.join(doc[1].get_text().split())
        im=Image.new('L',(500,500),255)
        d=ImageDraw.Draw(im)
        for j in range(25):
            if j==8:continue
            x,y=j%5*100,j//5*100
            d.rectangle((x+12,y+12,x+60+j,y+85),outline=0,width=6)
        st=io.BytesIO()
        im.save(st,'PNG');st.seek(0)
        data=dict(sample=(st,"test.png"),chars='口'*8+'□'+'口'*16,cols=5,rows=5,threshold=150,margin=3,body='口'*48,jitter=20)
        result=client.post('/render',data=data,**args).json
        assert result and result.get('variants')=={'口':24},result and result.get('error')
        with fitz.open(stream=b64decode(result["pdf"]),filetype="pdf") as doc:
            ids=[g[1] for span in doc[0].get_texttrace() for g in span["chars"]]
            print(ids,result['warnings'])
            assert len(ids)==48 and len(set(ids[:24]))==len(set(ids[24:]))==24
            assert ids[23]!=ids[24]
if __name__=='__main__': test_guided()
