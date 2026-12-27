import pymupdf as fitz
from pathlib import Path
import os
os.chdir(Path(__file__).parent)
doc=fitz.open()
p=doc.new_page(width=1360,height=996)
p.draw_rect(p.rect,fill=(.94,.965,.96),color=None)
for i,(key,title) in enumerate([('home','Applicant home'),('documents','Document collection'),('extracted','Application preparation'),('staff','Staff review desk')]):
 x=22+i%2*670;y=14+i//2*492
 p.insert_text((x,y+24),title,fontsize=22,fontname='sb',fontfile='C:/Windows/Fonts/segoeuib.ttf',color=(.04,.22,.21))
 p.insert_image(fitz.Rect(x,y+40,x+646,y+471),filename='screens/'+key+'.png')
p.get_pixmap().save('Senfin-UI-preview.png')
