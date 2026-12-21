from pathlib import Path
import fitz
import re

def sheet_pdf(chars, title):
    if not re.fullmatch(r"[\u4e00-\u9fff]{1,3000}",chars):
        raise ValueError("请选择 1 至 3000 个汉字")
    pages=(len(chars)+99)//100
    with fitz.open() as pdf:
        for i in range(pages):
            p=pdf.new_page(width=595,height=842)
            p.insert_text((47,56),"WriteLikeU",fontsize=18)
            p.insert_text((184,55),title,fontname="china-s",fontsize=15)
            p.insert_text((471,55),f"{i+1:02}  /  {pages:02}",fontsize=14)
            block=chars[100*i:100*i+100]
            p.insert_text((47,90),f"本页 {len(block)} 格。按行抄写，漏字请留空，末尾无提示的格子不用写。",fontname="china-s",fontsize=12)
            p.insert_text((47,111),"拍照后裁到整个方格的外沿，保留全部十行十列。",fontname="china-s",fontsize=11)
            for j,ch in enumerate(block):
                x,y=47+50*(j%10),140+50*(j//10)
                p.insert_text((x+2,y+9),ch,fontname="china-s",fontsize=8,color=(.79,.8,.82))
            for n in range(11):
                p.draw_line((47,140+50*n),(547,140+50*n),width=.5,color=(.55,)*3)
                p.draw_line((47+50*n,140),(47+50*n,640),width=.5,color=(.55,)*3)
            for j in range(10):
                row=block[j*10:j*10+10]
                if not row:break
                x,y=47+(j//5)*260,680+j%5*22
                p.insert_text((x,y),f"{j+1:02}",fontsize=10,color=(.4,)*3)
                p.insert_text((x+25,y)," ".join(row),fontname="china-s",fontsize=13)
        return pdf.tobytes(deflate=True)

def generate():
    for key,name,title in [('common','sheets','常用字顺序表'),('classic','classic','千字文（简体）')]:
        chars="".join(Path(f"static/{key}.txt").read_text(encoding="utf8").split())
        assert len(chars)==1000
        Path(f"static/{name}.pdf").write_bytes(sheet_pdf(chars,title))

if __name__=="__main__":generate()
