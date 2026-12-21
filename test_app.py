from app import app,io,Image,fitz,zipfile
from PIL import ImageDraw
from base64 import b64decode
from fontTools.ttLib import TTFont
def test_render():
    im=Image.new("L",(400,200),255)
    d=ImageDraw.Draw(im)
    d.rectangle((30,30,160,165),outline=0,width=12)
    d.line((222,100,375,100),0,14)
    stream=io.BytesIO()
    im.save(stream,"PNG")
    stream.seek(0)
    with app.test_client() as c:
        def render(**data):
            return c.post("/render",base_url="http://127.0.0.1:8765",headers={"X-Studio":"1"},data=data).json
        assert "error" in render(body=r"$\input{bad}$")
        assert render(body="示例")["count"]==0
        result=render(body=r"口一测试 $x^2$ $$\frac{1}{2}$$",sample=(stream,"test.png"),chars="口一",cols=2,rows=1,threshold=150,margin=4)
        assert "error" not in result,result.get("error")
        assert result["missing"]=="测试"
        assert not result["warnings"],result["warnings"]
        assert TTFont(io.BytesIO(b64decode(result["font"]))).getBestCmap()[ord("口")]=="uni53E3"
        with fitz.open(stream=b64decode(result["pdf"]),filetype="pdf") as doc:
            print(doc[0].get_fonts())
            assert any("WriteLikeU" in f[3] for f in doc[0].get_fonts())
        assert len(zipfile.ZipFile(io.BytesIO(b64decode(result["zip"]))).namelist())==3
if __name__=="__main__": test_render()
