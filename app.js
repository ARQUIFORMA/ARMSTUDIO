/* Web de interiorismo: lee el contenido de Google Sheets (ver js/config.js).
   Si no hay hoja configurada o no se puede leer, muestra el contenido de ejemplo. */
(()=>{
"use strict";
const CATS=["Viviendas","Hoteles","Corporativo","Visualización 3D"];
const DEF={
 name:"Estudio Alma",footer:"Interiorismo y arquitectura de interiores",
 heroTitle:"Espacios serenos, pensados para vivirse",heroText:"Diseñamos viviendas, hoteles y oficinas donde la luz, la materia y el detalle trabajan juntos.",heroImg:"",
 introLbl:"El estudio",intro:"Creemos en interiores que envejecen bien: materiales nobles, proporciones tranquilas y un hilo conductor que acompaña a quien los habita, desde el primer boceto hasta la última pieza.",
 projTitle:"Proyectos",cats:CATS.join(", "),
 aboutTitle:"Un estudio pequeño, una mirada completa",aboutText:"Trabajamos con pocos proyectos a la vez para poder acompañar cada uno de principio a fin: concepto, planos, selección de materiales, mobiliario a medida y dirección de obra.\n\nCada encargo empieza escuchando. El resultado son espacios que se sienten propios desde el primer día.",aboutImg:"",
 team:[{name:"Lucía Ferrer",role:"Fundadora · Interiorista",img:""},{name:"Marcos Vidal",role:"Arquitecto técnico",img:""},{name:"Inés Roca",role:"Visualización 3D",img:""}],
 svcTitle:"Servicios",
 services:[{title:"Interiorismo integral",text:"Del concepto a la entrega llave en mano, con dirección de obra incluida."},{title:"Reformas de vivienda",text:"Redistribución, materiales, iluminación y mobiliario a medida."},{title:"Hoteles y hostelería",text:"Espacios con identidad propia que funcionan para el huésped y para la operación."},{title:"Visualización 3D",text:"Imágenes fotorrealistas para decidir antes de construir."}],
 ctTitle:"Hablemos de tu proyecto",email:"hola@estudioalma.es",phone:"+34 600 000 000",address:"Calle Mayor 12\n28013 Madrid",instagram:"@estudioalma",
 projects:[
  {id:"casa-olivo",name:"Casa Olivo",cat:"Viviendas",place:"Valencia",year:"2025",desc:"Reforma integral de una vivienda de los años sesenta. Abrimos la cocina al salón, recuperamos el suelo hidráulico original y lo combinamos con madera de roble y cal.\n\nLa luz de poniente guía toda la distribución.",cover:"",gallery:[],sc:0},
  {id:"atico-ribera",name:"Ático Ribera",cat:"Viviendas",place:"Bilbao",year:"2024",desc:"Un ático con terraza donde la carpintería a medida ordena el espacio y esconde el almacenaje. Paleta de piedra, lino y nogal.",cover:"",gallery:[],sc:1},
  {id:"hotel-marea",name:"Hotel Marea",cat:"Hoteles",place:"Cádiz",year:"2025",desc:"Catorce habitaciones frente al mar. Cada estancia combina textiles naturales, cerámica local y una iluminación cálida pensada para el descanso.",cover:"",gallery:[],sc:2},
  {id:"oficinas-norte",name:"Oficinas Norte",cat:"Corporativo",place:"Madrid",year:"2024",desc:"Sede de una consultora: zonas de trabajo abiertas, salas de reunión acústicas y una gran mesa común como corazón de la oficina.",cover:"",gallery:[],sc:3},
  {id:"bar-sal",name:"Bar Sal",cat:"Visualización 3D",place:"Sevilla",year:"2025",desc:"Propuesta visual para un bar de tapas: barra de terrazo, taburetes de madera y una gran lámpara de fibra natural.",cover:"",gallery:[],sc:4},
  {id:"casa-pinar",name:"Casa Pinar",cat:"Visualización 3D",place:"Girona",year:"2023",desc:"Estudio de materiales y luz para una casa de campo, presentado en imágenes 3D antes de iniciar la obra.",cover:"",gallery:[],sc:5}
 ]};
/* Correspondencia entre la web y la pestaña General de la hoja: [campo, clave en la hoja, descripción] */
const GEN=[["name","nombre_estudio","Nombre del estudio (cabecera y pie)"],["footer","pie","Texto del pie de página"],
 ["heroTitle","portada_titulo","Título grande de la portada"],["heroText","portada_texto","Subtítulo de la portada"],["heroImg","portada_foto","Foto de portada (enlace de Drive o ruta)"],
 ["introLbl","intro_etiqueta","Etiqueta pequeña de la introducción"],["intro","intro_texto","Texto de introducción"],
 ["projTitle","proyectos_titulo","Título de la sección de proyectos"],["cats","categorias","Categorías de proyecto, separadas por comas (orden de los filtros)"],
 ["aboutTitle","estudio_titulo","Título de la sección Estudio"],["aboutText","estudio_texto","Texto de la sección Estudio"],["aboutImg","estudio_foto","Foto de la sección Estudio"],
 ["svcTitle","servicios_titulo","Título de la sección Servicios"],["ctTitle","contacto_titulo","Título de la sección Contacto"],
 ["email","email","Email de contacto"],["phone","telefono","Teléfono"],["address","direccion","Dirección (puede tener varias líneas)"],["instagram","instagram","Usuario de Instagram, con @"]];
const HEAD={proyectos:["nombre","categoria","ubicacion","año","descripcion","foto_principal","galeria","visible"],equipo:["nombre","cargo","foto","visible"],servicios:["titulo","texto","visible"]};

const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const clone=o=>JSON.parse(JSON.stringify(o));
const slug=s=>String(s||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||"proyecto";
const CFG=window.CONFIG||{},API=String(CFG.API_URL||"").trim();
let data=clone(DEF),saved=null,filter="Todos",source="ejemplo",edit=false,dirty=false,busy=false;

/* Fotos: admite enlaces de Google Drive, cualquier https:// o una ruta del repositorio (fotos/salon.jpg) */
function imgUrl(v){
  v=String(v||"").trim();if(!v)return "";
  const m=v.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=|thumbnail\?id=)([\w-]{20,})/)||v.match(/lh3\.googleusercontent\.com\/d\/([\w-]{20,})/);
  if(m)return "https://drive.google.com/thumbnail?id="+m[1]+"&sz=w2000";
  if(/^https:\/\/[^\s"'<>]+$/.test(v))return v;
  if(/^[\w\-./ ]+\.(jpe?g|png|webp|gif|avif)$/i.test(v)&&!v.includes(".."))return v;
  return "";
}
/* Escenas ilustradas que sustituyen a las fotos mientras no se suban */
const PAL=[["#e8e1d6","#b89a7a","#d9cfc1","#7d6a58","#9aa58a"],["#dfe1dc","#8f7a66","#c9c3b8","#4a4540","#7f9478"],["#efe4d6","#c29a78","#f2ece2","#a5684a","#86a08a"],["#d9d6d0","#6f6358","#bfb6aa","#2f2c29","#8a9a86"],["#e6d3c0","#7a5a43","#c9a88a","#3d2f26","#9aa36f"],["#e4e6e1","#a89880","#d6d0c4","#5b6359","#7c9a7a"]];
function scene(n,kind){
 const p=PAL[((n%PAL.length)+PAL.length)%PAL.length],[w,f,soft,dk,leaf]=p,k=kind??n%4,u="g"+Math.random().toString(36).slice(2,7);
 let s=`<svg viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs>
 <linearGradient id="${u}w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${w}"/><stop offset="1" stop-color="${dk}" stop-opacity=".18"/></linearGradient>
 <linearGradient id="${u}f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${f}"/><stop offset="1" stop-color="${dk}"/></linearGradient>
 <linearGradient id="${u}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fdfbf6"/><stop offset="1" stop-color="${soft}"/></linearGradient>
 <linearGradient id="${u}b" x1="0" y1="0" x2="-.4" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
 <rect width="1200" height="800" fill="${w}"/><rect width="1200" height="800" fill="url(#${u}w)"/>
 <rect y="590" width="1200" height="210" fill="url(#${u}f)"/><rect y="586" width="1200" height="6" fill="${dk}" opacity=".25"/>
 <path d="M800 590V250a110 110 0 0 1 220 0v340z" fill="url(#${u}s)" stroke="${dk}" stroke-opacity=".25" stroke-width="6"/>
 <path d="M800 590h220l-300 210H330z" fill="url(#${u}b)"/>
 <g transform="translate(1080 470)"><rect x="-30" y="60" width="60" height="62" rx="8" fill="${dk}"/>
 ${[-60,-30,0,25,55].map((a,i)=>`<ellipse cx="0" cy="-40" rx="20" ry="${90-i*6}" fill="${leaf}" opacity="${.75+i*.05}" transform="rotate(${a} 0 60)"/>`).join("")}</g>`;
 if(k===0)s+=`<circle cx="470" cy="300" r="78" fill="${soft}" stroke="${dk}" stroke-opacity=".3" stroke-width="5"/>
 <ellipse cx="470" cy="650" rx="380" ry="40" fill="${dk}" opacity=".16"/><rect x="190" y="420" width="560" height="120" rx="40" fill="${soft}"/>
 <rect x="170" y="480" width="600" height="110" rx="36" fill="${soft}"/><rect x="170" y="480" width="600" height="110" rx="36" fill="${dk}" opacity=".08"/>
 <rect x="230" y="455" width="230" height="60" rx="24" fill="#fff" opacity=".35"/><rect x="480" y="455" width="230" height="60" rx="24" fill="#fff" opacity=".35"/>
 <rect x="215" y="588" width="14" height="24" fill="${dk}"/><rect x="710" y="588" width="14" height="24" fill="${dk}"/>
 <line x1="470" y1="0" x2="470" y2="150" stroke="${dk}" stroke-width="3"/><path d="M420 190a50 50 0 0 1 100 0z" fill="${dk}"/>`;
 if(k===1)s+=`<rect x="180" y="300" width="520" height="210" rx="16" fill="${dk}" opacity=".85"/>
 <ellipse cx="440" cy="672" rx="360" ry="36" fill="${dk}" opacity=".18"/><rect x="150" y="490" width="580" height="150" rx="18" fill="#f8f5ef"/>
 <rect x="150" y="560" width="580" height="80" rx="16" fill="${soft}"/><rect x="200" y="440" width="200" height="80" rx="30" fill="#fff"/><rect x="430" y="440" width="200" height="80" rx="30" fill="#fff"/>
 <rect x="80" y="520" width="60" height="100" fill="${f}"/><path d="M90 450h40l15 60H75z" fill="${soft}"/><rect x="740" y="520" width="50" height="100" fill="${f}"/>`;
 if(k===2)s+=`<ellipse cx="440" cy="690" rx="420" ry="30" fill="${dk}" opacity=".2"/><rect x="100" y="500" width="680" height="24" rx="6" fill="${f}"/>
 <rect x="130" y="524" width="14" height="140" fill="${dk}"/><rect x="736" y="524" width="14" height="140" fill="${dk}"/>
 ${[170,330,490,650].map(x=>`<path d="M${x} 640v-150h70v150M${x} 560h70" fill="none" stroke="${dk}" stroke-width="9"/><line x1="${x+35}" y1="0" x2="${x+35}" y2="230" stroke="${dk}" stroke-width="2"/><path d="M${x+10} 270a25 25 0 0 1 50 0z" fill="${dk}"/><ellipse cx="${x+35}" cy="272" rx="20" ry="5" fill="#fff6dc"/>`).join("")}`;
 if(k===3)s+=`<rect x="120" y="430" width="620" height="210" rx="10" fill="${soft}"/><rect x="100" y="410" width="660" height="34" rx="8" fill="${dk}"/>
 <rect x="120" y="470" width="620" height="170" fill="${dk}" opacity=".08"/>${[0,1,2,3,4,5,6,7].map(i=>`<rect x="${140+i*76}" y="460" width="2" height="180" fill="${dk}" opacity=".18"/>`).join("")}
 ${[220,440,640].map(x=>`<path d="M${x} 640v-110M${x-30} 530h60l-10-60h-40z" stroke="${dk}" stroke-width="8" fill="${f}"/>`).join("")}
 <circle cx="430" cy="160" r="120" fill="#fff" opacity=".18"/><path d="M330 200a100 100 0 0 1 200 0" fill="${f}" opacity=".9"/><line x1="430" y1="0" x2="430" y2="100" stroke="${dk}" stroke-width="2"/>`;
 return s+"</svg>";
}
const pic=(src,n,kind)=>{const u=imgUrl(src);return u?`<img src="${esc(u)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">`:scene(n||0,kind)};
const kindOf=c=>({"Viviendas":0,"Hoteles":1,"Corporativo":3,"Visualización 3D":2})[c];
const cats=()=>String(data.cats||"").split(",").map(s=>s.trim()).filter(Boolean);
const txt=(id,v)=>{const e=$(id);if(e)e.textContent=v??""};
const get=path=>path.split(".").reduce((o,k)=>o==null?o:o[k],data);
function put(path,v){const ks=path.split("."),last=ks.pop(),o=ks.reduce((o,k)=>o[k],data);if(o)o[last]=v}
const shown=a=>a.map((x,i)=>[x,i]).filter(([x])=>edit||!x.hidden);

function render(){
 const d=data;document.title=d.name||"Estudio";txt("logo",d.name);txt("footName",d.name);txt("year",new Date().getFullYear());
 $("heroPic").innerHTML=pic(d.heroImg,0,0);txt("heroTitle",d.heroTitle);txt("heroText",d.heroText);
 txt("introLbl",d.introLbl);txt("intro",d.intro);txt("projTitle",d.projTitle);
 const vis=shown(d.projects);
 const cs=["Todos",...cats().filter(c=>vis.some(([p])=>p.cat===c))];if(!cs.includes(filter))filter="Todos";
 $("chips").innerHTML=cs.length>2?cs.map(c=>`<button class="chip" type="button" data-c="${esc(c)}" aria-pressed="${c===filter}">${esc(c)}</button>`).join(""):"";
 const ps=vis.filter(([p])=>filter==="Todos"||p.cat===filter);
 $("grid").innerHTML=(ps.length?ps.map(([p])=>`<a class="card${p.hidden?" off":""}" href="#proyecto-${esc(p.id)}"><div class="pic">${pic(p.cover,p.sc,kindOf(p.cat))}</div><h3>${esc(p.name)}</h3><div class="lbl">${esc([p.cat,p.place,p.year].filter(Boolean).join(" · "))}${p.hidden?" · oculto":""}</div></a>`).join(""):`<p class="empty">Todavía no hay proyectos en esta categoría.</p>`)
  +(edit?`<button class="card addcard" type="button" data-add="projects"><span>+ Añadir proyecto</span></button>`:"");
 $("aboutPic").innerHTML=pic(d.aboutImg,1,1);txt("aboutTitle",d.aboutTitle);txt("aboutText",d.aboutText);
 $("team").innerHTML=shown(d.team).map(([t,i])=>`<div class="tm"><div class="pic" data-img="team.${i}.img">${pic(t.img,i+2,i%4)}</div><h3 data-k="team.${i}.name">${esc(t.name)}</h3><div class="lbl" data-k="team.${i}.role">${esc(t.role)}</div>${edit?`<button class="btn sm danger" type="button" data-del="team.${i}">Eliminar</button>`:""}</div>`).join("")
  +(edit?`<button class="addcard" type="button" data-add="team"><span>+ Añadir persona</span></button>`:"");
 txt("svcTitle",d.svcTitle);
 $("svcs").innerHTML=shown(d.services).map(([s,i])=>`<div><h3 data-k="services.${i}.title">${esc(s.title)}</h3><p data-k="services.${i}.text">${esc(s.text)}</p>${edit?`<button class="btn sm danger" type="button" data-del="services.${i}">Eliminar</button>`:""}</div>`).join("")
  +(edit?`<div><button class="addcard" type="button" data-add="services"><span>+ Añadir servicio</span></button></div>`:"");
 txt("ctTitle",d.ctTitle);txt("ctMail",d.email);$("ctMail").href=!edit&&/^[^\s@<>"]+@[^\s@<>"]+$/.test(d.email||"")?"mailto:"+d.email:"#contacto";
 txt("ctPhone",d.phone);txt("ctAddr",d.address);txt("ctIg",d.instagram);
 const ig=String(d.instagram||"").replace(/^@/,"").trim();
 if(!edit&&/^[\w.]+$/.test(ig))$("ctIg").innerHTML=`<a href="https://www.instagram.com/${esc(ig)}/" target="_blank" rel="noopener">${esc(d.instagram)}</a>`;
 txt("foot",d.footer);
 txt("sampleNote",source==="hoja"?"":"Contenido de ejemplo.");
 route();decorate();
}
function showProject(id){
 const ps=data.projects,i=ps.findIndex(p=>p.id===id),p=ps[i];if(!p)return false;
 const nav=shown(ps).map(([x])=>x),k=Math.max(0,nav.indexOf(p));
 txt("pCat",p.cat);
 $("pName").textContent=p.name;$("pName").dataset.k=`projects.${i}.name`;
 $("pCover").innerHTML=pic(p.cover,p.sc,kindOf(p.cat));$("pCover").dataset.img=`projects.${i}.cover`;
 $("pDl").innerHTML=[["Categoría","cat"],["Ubicación","place"],["Año","year"]].filter(r=>edit||p[r[1]]).map(r=>`<dt>${r[0]}</dt><dd data-k="projects.${i}.${r[1]}">${esc(p[r[1]])}</dd>`).join("")
  +(edit?`<dt>Visible</dt><dd><button class="btn sm" type="button" data-hide="${i}">${p.hidden?"No · mostrar":"Sí · ocultar"}</button></dd>`:"");
 $("pDesc").textContent=p.desc||"";$("pDesc").dataset.k=`projects.${i}.desc`;
 const g=(p.gallery||[]).map((s,j)=>[s,j]).filter(([s])=>imgUrl(s));
 $("pGal").innerHTML=g.length?g.map(([s,j])=>`<div class="pic">${pic(s)}${edit?`<button class="gx" type="button" data-gdel="${i}.${j}" aria-label="Quitar foto">×</button>`:""}</div>`).join("")
  :edit?`<p class="note">Esta galería aún no tiene fotos.</p>`:[1,2,3].map(k=>`<div class="pic">${scene(p.sc+k,(kindOf(p.cat)+k)%4)}</div>`).join("");
 $("galAdd").dataset.i=i;$("pDel").dataset.del=`projects.${i}`;
 $("pPrev").href="#proyecto-"+(nav[(k-1+nav.length)%nav.length]||p).id;$("pNext").href="#proyecto-"+(nav[(k+1)%nav.length]||p).id;
 return true;
}
function route(){
 const h=decodeURIComponent(location.hash.slice(1)),ov=$("ov");
 if(h.startsWith("proyecto-")&&showProject(h.slice(9))){const was=ov.classList.contains("on");ov.classList.add("on");if(!was)ov.scrollTop=0;document.body.style.overflow="hidden";decorate();return}
 ov.classList.remove("on");document.body.style.overflow="";
}
$("chips").addEventListener("click",e=>{const b=e.target.closest(".chip");if(b){filter=b.dataset.c;render()}});
addEventListener("hashchange",route);
addEventListener("keydown",e=>{if(!$("ov").classList.contains("on")||e.target.isContentEditable)return;if(e.key==="Escape")location.hash="proyectos";if(e.key==="ArrowRight")location.hash=$("pNext").getAttribute("href").slice(1);if(e.key==="ArrowLeft")location.hash=$("pPrev").getAttribute("href").slice(1)});

/* ---------- Modo edición ---------- */
let toastT;function toast(m){const t=$("toast");t.textContent=m;t.classList.add("on");clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove("on"),3200)}
const session=()=>{try{return JSON.parse(sessionStorage.getItem("web-admin")||"null")}catch{return null}};
const ceMode=(()=>{const d=document.createElement("div");d.contentEditable="plaintext-only";return d.contentEditable==="plaintext-only"?"plaintext-only":"true"})();
function decorate(){
 document.body.classList.toggle("editing",edit);
 document.querySelectorAll("[data-k]").forEach(el=>{if(edit){el.contentEditable=ceMode;el.spellcheck=true}else el.removeAttribute("contenteditable")});
 document.querySelectorAll(".imged").forEach(x=>x.remove());
 if(edit)document.querySelectorAll("[data-img]").forEach(el=>{const has=!!get(el.dataset.img);
  el.insertAdjacentHTML("beforeend",`<div class="imged"><button class="btn sm" type="button" data-pick="${esc(el.dataset.img)}">${has?"Cambiar foto":"Subir foto"}</button>${has?`<button class="btn sm" type="button" data-clear="${esc(el.dataset.img)}">Quitar</button>`:""}</div>`)});
 setStatus();
}
function setStatus(m){if(!edit)return;$("est").textContent=m||(dirty?"Hay cambios sin guardar.":"Modo edición: haz clic en un texto o una foto para cambiarlo.");$("eSave").disabled=busy||!dirty;$("eUndo").disabled=busy||!dirty}
function change(){dirty=true;setStatus()}
function startEdit(){edit=true;saved=clone(data);$("ebar").hidden=false;render();if(!API)toast("Falta la dirección del script en js/config.js: podrás probar, pero no guardar.")}
document.addEventListener("input",e=>{const el=e.target.closest&&e.target.closest("[data-k]");if(!edit||!el)return;
 let v=el.innerText.replace(/ /g," ").replace(/\n$/,"");put(el.dataset.k,v);change();
 if(/^projects\.\d+\.(name|cat|place|year)$/.test(el.dataset.k))dirtyGrid=true;});
let dirtyGrid=false;
document.addEventListener("focusout",e=>{if(edit&&dirtyGrid&&!$("ov").contains(e.target)){dirtyGrid=false;render()}});
document.addEventListener("paste",e=>{if(!edit||!e.target.closest||!e.target.closest("[data-k]")||ceMode==="plaintext-only")return;e.preventDefault();document.execCommand("insertText",false,e.clipboardData.getData("text/plain"))});
document.addEventListener("keydown",e=>{const el=e.target.closest&&e.target.closest("[data-k]");if(!edit||!el)return;
 if(e.key==="Enter"&&/^(H1|H2|H3|A|DD|SPAN)$/.test(el.tagName)){e.preventDefault();el.blur()}
 if(e.key==="Escape")el.blur()});
let pickPath="";
document.addEventListener("click",e=>{
 if(!edit)return;const t=e.target;
 const ed=t.closest("[data-k]");if(ed&&ed.closest("a")){e.preventDefault();return}
 const b=t.closest("button");if(!b)return;const ds=b.dataset;
 if(ds.pick){pickPath=ds.pick;$("imgPick").click()}
 else if(ds.clear){put(ds.clear,"");change();refresh()}
 else if(ds.gdel){const[i,j]=ds.gdel.split(".").map(Number);data.projects[i].gallery.splice(j,1);change();refresh()}
 else if(ds.hide!=null){const p=data.projects[+ds.hide];p.hidden=!p.hidden;change();refresh()}
 else if(ds.del){const[l,i]=ds.del.split(".");const it=data[l][+i];if(!it)return;
  if(b.dataset.sure!=="1"){b.dataset.sure="1";const o=b.textContent;b.textContent="¿Seguro? Pulsa otra vez";setTimeout(()=>{if(b.isConnected){b.dataset.sure="";b.textContent=o}},3500);return}
  b.dataset.sure="";data[l].splice(+i,1);change();if(l==="projects")location.hash="proyectos";render();toast("Eliminado. Pulsa «Guardar cambios» para que sea definitivo.")}
 else if(ds.add){const l=ds.add;
  if(l==="projects"){let id="nuevo-proyecto",n=2;while(data.projects.some(p=>p.id===id))id="nuevo-proyecto-"+n++;data.projects.push({id,name:"Nuevo proyecto",cat:filter!=="Todos"?filter:(cats()[0]||""),place:"",year:String(new Date().getFullYear()),desc:"Describe aquí el proyecto.",cover:"",gallery:[],sc:data.projects.length});change();render();location.hash="proyecto-"+id}
  if(l==="team"){data.team.push({name:"Nombre",role:"Cargo",img:""});change();render()}
  if(l==="services"){data.services.push({title:"Nuevo servicio",text:"Descripción del servicio."});change();render()}}
});
function refresh(){render()}
async function resize(file){
 if(file.size>25e6)throw new Error("la foto pesa más de 25 MB");
 let bmp;try{bmp=await createImageBitmap(file)}catch{throw new Error("ese archivo no es una imagen que el navegador pueda leer")}
 const max=2400,s=Math.min(1,max/Math.max(bmp.width,bmp.height)),c=document.createElement("canvas");
 c.width=Math.round(bmp.width*s);c.height=Math.round(bmp.height*s);c.getContext("2d").drawImage(bmp,0,0,c.width,c.height);
 const blob=await new Promise(r=>c.toBlob(r,"image/jpeg",.86));
 const b64=await new Promise((r,j)=>{const fr=new FileReader();fr.onload=()=>r(String(fr.result).split(",")[1]);fr.onerror=j;fr.readAsDataURL(blob)});
 return{b64,name:(file.name||"foto").replace(/\.[^.]+$/,"")+".jpg"};
}
async function upload(file){
 if(!API)throw new Error("conecta primero el script de Google (js/config.js)");
 const {b64,name}=await resize(file);
 const r=await api({accion:"subir",nombre:name,tipo:"image/jpeg",base64:b64});
 return r.url;
}
async function uploadMany(files,onEach){
 busy=true;let ok=0;
 for(const[n,f]of files.entries()){setStatus(`Subiendo foto ${n+1} de ${files.length}…`);
  try{onEach(await upload(f));ok++}catch(err){toast("No se pudo subir "+f.name+": "+err.message)}}
 busy=false;if(ok){change();refresh();toast(ok>1?`${ok} fotos subidas. Pulsa «Guardar cambios».`:"Foto subida. Pulsa «Guardar cambios».")}else setStatus();
}
$("imgPick").addEventListener("change",e=>{const f=[...e.target.files];e.target.value="";const p=pickPath;if(f.length)uploadMany(f.slice(0,1),u=>put(p,u))});
$("galAdd").addEventListener("change",e=>{const f=[...e.target.files].slice(0,20);e.target.value="";const p=data.projects[+e.target.dataset.i];if(p&&f.length)uploadMany(f,u=>p.gallery.push(u))});
$("eUndo").addEventListener("click",()=>{data=clone(saved);dirty=false;render();toast("Cambios descartados")});
$("eSave").addEventListener("click",async()=>{
 if(!API){toast("Falta la dirección del script en js/config.js");return}
 busy=true;setStatus("Guardando en la hoja…");
 try{await api({accion:"guardar",hojas:toSheet(data)});saved=clone(data);dirty=false;source="hoja";cache(data);toast("Guardado. La web ya muestra los cambios.")}
 catch(err){toast("No se pudo guardar: "+err.message)}
 finally{busy=false;setStatus()}
});
addEventListener("beforeunload",e=>{if(dirty)e.preventDefault()});

/* ---------- Conexión con Google (Apps Script) ---------- */
async function api(body){
 const s=session();if(!s||!s.clave)throw new Error("vuelve a entrar en el panel");
 const r=await fetch(API,{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify({...body,clave:s.clave})});
 let j;try{j=await r.json()}catch{throw new Error("el script no respondió bien (¿está implementado como aplicación web?)")}
 if(!j.ok)throw new Error(j.error||"error desconocido");return j;
}
const key=s=>String(s||"").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/[^a-z0-9]+/g,"_").replace(/^_|_$/g,"");
function objects(rows){
 rows=(rows||[]).slice();const head=(rows.shift()||[]).map(key);
 return rows.map(r=>Object.fromEntries(head.map((h,i)=>[h,String(r[i]??"").trim()]))).filter(o=>Object.values(o).some(Boolean));
}
const list=v=>String(v||"").split(/[\n|]+/).map(s=>s.trim()).filter(Boolean);
const no=v=>/^(no|false|falso|0|oculto|ocultar)$/i.test(String(v||"").trim());
function fromSheet(h){
 const g=objects(h.general),G={};g.forEach(r=>{if(r.clave)G[key(r.clave)]=r.valor});
 const d={};GEN.forEach(([f,k])=>{d[f]=G[k]!==undefined?G[k]:DEF[f]});
 const used=new Set();
 d.projects=objects(h.proyectos).filter(p=>p.nombre).map((p,i)=>{let id=slug(p.nombre),b=id,n=2;while(used.has(id))id=b+"-"+n++;used.add(id);
  return{id,name:p.nombre,cat:p.categoria,place:p.ubicacion,year:p.ano||p.anio,desc:p.descripcion,cover:p.foto_principal,gallery:list(p.galeria),sc:i,hidden:no(p.visible)}});
 d.team=objects(h.equipo).filter(t=>t.nombre).map(t=>({name:t.nombre,role:t.cargo,img:t.foto,hidden:no(t.visible)}));
 d.services=objects(h.servicios).filter(s=>s.titulo).map(s=>({title:s.titulo,text:s.texto,hidden:no(s.visible)}));
 return d;
}
function toSheet(d){
 const vis=x=>x.hidden?"no":"sí";
 return{general:[["clave","valor","descripcion"],...GEN.map(([f,k,desc])=>[k,String(d[f]??""),desc])],
  proyectos:[HEAD.proyectos,...d.projects.map(p=>[p.name,p.cat,p.place,p.year,p.desc,p.cover,(p.gallery||[]).join("\n"),vis(p)])],
  equipo:[HEAD.equipo,...d.team.map(t=>[t.name,t.role,t.img,vis(t)])],
  servicios:[HEAD.servicios,...d.services.map(s=>[s.title,s.text,vis(s)])]};
}
const cache=d=>{try{localStorage.setItem("web-datos",JSON.stringify(d))}catch{}};
async function load(){
 if(!API)return;
 try{const c=JSON.parse(localStorage.getItem("web-datos")||"null");if(c&&c.projects){data=c;source="hoja";render()}}catch{}
 try{
  const ctl=new AbortController(),tm=setTimeout(()=>ctl.abort(),15000);
  const r=await fetch(API,{signal:ctl.signal});clearTimeout(tm);
  const j=await r.json();if(!j.ok)throw new Error(j.error||"respuesta no válida");
  const fresh=fromSheet(j.hojas||{});
  if(edit&&dirty)return;
  data=fresh;source="hoja";cache(data);if(edit)saved=clone(data);render();
 }catch(err){console.warn("[web] No se pudo leer la hoja:",err)}
}
window.__web={get data(){return data},toSheet,fromSheet,imgUrl};
render();
const s=session();if(s&&s.edit)startEdit();
load();
})();
