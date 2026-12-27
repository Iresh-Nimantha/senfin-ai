from pathlib import Path
import pymupdf as f
d=Path(__file__).parent
pdf=f.open()
imgs=[Path('docs/phase28')/(j+i+'.png') for i in ['home','documents','camera-back','conflict','scan','inbox','address','form','m-docs'] for j in ['before-','']]+[Path('docs/phase28/corrections.png')]
for i,p in enumerate(imgs):
 if not i%24: page=pdf.new_page(width=1024,height=1110)
 x=i%4*256;y=i%24//4*185
 page.insert_text((x+4,y+12),p.stem,fontsize=11)
 page.insert_image(f.Rect(x+4,y+15,x+251,y+182),filename=str(p))
for i,page in enumerate(pdf):page.get_pixmap().save(str(d/('proof%d.png'%i)))
