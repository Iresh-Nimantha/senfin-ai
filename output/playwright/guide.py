import pymupdf as fitz, base64, json, zipfile, os
from pathlib import Path
os.chdir(Path(__file__).parent)
items=[]
sections=[]
for line in Path('catalog.txt').read_text(encoding='utf8').splitlines():
 if line.startswith('#'):
  sections.append(line[1:])
 elif line:
  id,title,desc=line.split('|')
  file='screens/'+id+'.png'
  items.append(dict(id=id,title=title,desc=desc,sec=len(sections)-1,n=len(items)+1,file=file))
assert len(set(x['id'] for x in items))==len(items)
name='Senfin-UI'
with zipfile.ZipFile(name+'-screenshots.zip','w',compression=zipfile.ZIP_DEFLATED) as z:
 for i in items:z.write(i['file'],f"{i['sec']+1:02} {sections[i['sec']]}/{i['n']:02} {i['title']}.png")
 z.write('catalog.txt','Screen descriptions.txt')
def data(i):return 'data:image/png;base64,'+base64.b64encode(Path(i['file']).read_bytes()).decode()
html=Path('template.html').read_text(encoding='utf8').replace('DATA_HERE',json.dumps([dict(i,img=data(i)) for i in items])).replace('SECTIONS_HERE',json.dumps(sections))
Path(name+'-gallery.html').write_text(html,encoding='utf8')
pdf=fitz.open()
W,H=1380,820
def c(hex):return tuple(bytes.fromhex(hex)[i]/255 for i in range(3))
ink='132D32';muted='485E64';green='006E60';purple='5743B0';line='CADAD9'
font={'r':'C:/Windows/Fonts/segoeui.ttf','b':'C:/Windows/Fonts/segoeuib.ttf'}
fonts={k:fitz.Font(fontfile=v) for k,v in font.items()}
def rect(x,y,w,h,color):
 p.draw_rect((x,y,x+w,y+h),color=None,fill=c(color))
def text(x,y,s,size=16,color=ink,f='r',width=1200,step=1.32):
 lines=['']
 for word in s.split(' '):
  tmp=(lines[-1]+' '+word).strip()
  if fonts[f].text_length(tmp,fontsize=size)>width and lines[-1]:lines.append(word)
  else:lines[-1]=tmp
 for l in lines:
  p.insert_text((x,y),l,fontname='sen'+f,fontfile=font[f],fontsize=size,color=c(color))
  y+=size*step
 return y
def shot(id,x,y,w,h):
 file='screens/'+id+'.png'
 img=fitz.Pixmap(file)
 scale=min(w/img.width,h/img.height)
 a=img.width*scale;b=img.height*scale
 x+=(w-a)/2
 rect(x-1,y-1,a+2,b+2,line)
 p.insert_image((x,y,x+a,y+b),filename=file)
def new():
 global p
 p=pdf.new_page(width=W,height=H)
 rect(0,0,W,H,'F1F6F5')
def header(title,color):
 rect(0,0,W,5,color)
 text(36,40,'senfin.',24,color,'b');text(150,39,title.upper(),14,ink,'b')
 text(1172,38,'SCREEN INDEX     /     02',14,color,'b')
 links.append((len(pdf)-1,(1160,12,1360,50),1))
def footer():
 rect(36,770,1306,1,line)
 text(36,799,'LOCAL BUILD     /     SYNTHETIC DATA',13,muted,'b')
 text(650,799,'27 DEC 2026',13,muted,'b')
 text(1286,799,f'{len(pdf):02}   /   74',13,muted,'b')
def group(items):
 out=[]
 for i in items:
  if i['id'].startswith('m-') and out and out[-1][0]['id'].startswith('m-') and len(out[-1])<3:out[-1].append(i)
  else:out.append([i])
 return out
pages=group(items)
assert len(pages)+2==74
links=[];toc=[[1,'Overview',1],[1,'Screen index',2]]
new()
rect(0,0,W,820,'0C3133')
text(56,72,'senfin.',37,'94E6CB','b')
text(57,151,'APPLICANT APP    /    STAFF REVIEW DESK',15,'94E6CB','b')
text(51,242,'Interface guide',65,'FFFFFF','b')
text(56,306,'78 screenshots across two workspaces',23,'FFFFFF','b')
text(56,375,'Applicants prepare a CDS application in chat, check document evidence and send it for review. Staff use a separate dashboard to check cases and request corrections.',21,'D3E9E5',width=460,step=1.45)
text(56,597,'Select a chapter on the next page or use the PDF bookmarks. Each screen links back to the index.',17,'C5E0DC',width=432)
rect(56,671,236,51,'A5ECD4');text(76,704,'Open the screen index   >',16,ink,'b')
links.append((0,(56,671,292,722),1))
shot('home',550,59,758,490);shot('staff',729,381,593,396)
text(55,786,'27 DEC 2026     /     LOCAL BUILD     /     SYNTHETIC DATA',13,'94E6CB','b')
new()
rect(0,0,W,5,green)
text(42,72,'Screen index',43,ink,'b')
text(44,112,'Select any chapter. The examples use different fictional applicants and drafts to show distinct stages.',19,muted)
for j,section in enumerate(sections):
 first=next(k for k,g in enumerate(pages) if g[0]['sec']==j)+2
 count=sum(i['sec']==j for i in items)
 x=42+665*(j//4);y=157+108*(j%4);accent=purple if j>=6 else green
 rect(x,y,630,92,'FFFFFF');rect(x,y,5,92,accent)
 text(x+22,y+54,f'{j+1:02}',22,accent,'b')
 text(x+83,y+40,section,23,ink,'b')
 text(x+84,y+68,str(count)+' screenshots',15,muted)
 text(x+530,y+53,f'PAGE {first+1:02}',15,accent,'b')
 links.append((1,(x,y,x+630,y+92),first))
text(44,640,'What these screenshots show',22,ink,'b')
text(44,677,'The screens were captured in Edge from the local applicant and staff builds. The account, document, message and submission responses use test fixtures. The staff pages use demo records. Some features appear disabled or unconfigured. These images do not establish live service availability or approval.',18,muted,width=1252,step=1.42)
footer()
prev=-1
for g in pages:
 new()
 sec=g[0]['sec']
 color=purple if sec>=6 else green
 header(f'{sec+1:02}    /    '+sections[sec],color)
 if prev!=sec:toc.append([1,sections[sec],len(pdf)]);prev=sec
 for j,i in enumerate(g):
  toc.append([2,f"{i['n']:02}  {i['title']}",len(pdf)])
  if len(g)==1:
   shot(i['id'],295,68,1049,691)
   text(36,115,f"SCREEN   {i['n']:02}",15,color,'b')
   y=text(35,174,i['title'],29,ink,'b',236,1.17)
   bottom=text(36,y+26,i['desc'],18,muted,'r',227,1.48)
   assert bottom<686,(bottom,i)
   text(36,713,'STAFF' if sec>=6 else 'APPLICANT',14,color,'b')
   text(36,742,'DESKTOP    /    1440 PX',14,muted,'b')
  else:
   x=38+j*446
   shot(i['id'],x,68,413,525)
   text(x+6,632,f"{i['n']:02}    {i['title']}",20,ink,'b',410)
   text(x+6,669,i['desc'],17,muted,'r',400)
 footer()
for idx,box,target in links:pdf[idx].insert_link(dict(kind=fitz.LINK_GOTO,page=target,to=fitz.Point(0,0),**{"from":fitz.Rect(box)}))
pdf.set_toc(toc)
pdf.set_metadata({'title':'Senfin | Interface guide','subject':'Applicant and staff screenshots, 27 December 2026'})
pdf.subset_fonts()
pdf.save(name+'-guide.pdf',garbage=4,deflate=True)
doc=fitz.open(name+'-guide.pdf')
assert len(doc)==74 and len(doc.get_toc())==88
assert sum(len(p.get_links()) for p in doc)==81
for i,p in enumerate(doc):
 assert len(p.get_images())==(2 if i==0 else 0 if i==1 else len(pages[i-2]))
print(len(doc),'pages',len(items),'screens',len(toc),'bookmarks')
