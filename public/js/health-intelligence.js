import {auth,db,onAuthStateChanged,collection,addDoc,getDocs,query,orderBy,serverTimestamp} from './firebase.js';
const $=id=>document.getElementById(id); let user=null, events=[];
const today=new Date().toISOString().slice(0,10); $('eventDate').value=today;
function status(id,msg,ok=false){$(id).textContent=msg;$(id).style.color=ok?'#15803d':'#b45309'}
onAuthStateChanged(auth,async u=>{user=u;if(!u){$('timeline').innerHTML='<p class="muted">Please <a href="/login.html">sign in</a> to use your private health timeline.</p>';return;} await loadEvents();});
async function loadEvents(){if(!user)return;try{const q=query(collection(db,'users',user.uid,'healthEvents'),orderBy('eventDate','desc'));const snap=await getDocs(q);events=snap.docs.map(d=>({id:d.id,...d.data()}));render();}catch(e){$('timeline').textContent='Could not load timeline: '+e.message+' Check Firestore rules.';}}
function render(){const root=$('timeline');if(!events.length){root.innerHTML='<p class="muted">No events yet. Add your first timeline entry above.</p>';return;}root.innerHTML=events.map(e=>`<div class="event"><strong>${esc(e.title||'Health update')}</strong><small>${esc(e.eventDate||'')} · ${esc(e.type||'event')}</small><div>${esc(e.details||'')}</div></div>`).join('');}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
$('eventForm').addEventListener('submit',async e=>{e.preventDefault();if(!user){status('eventStatus','Please sign in first.');return;}try{await addDoc(collection(db,'users',user.uid,'healthEvents'),{type:$('eventType').value,eventDate:$('eventDate').value,title:$('eventTitle').value.trim(),details:$('eventDetails').value.trim(),createdAt:serverTimestamp()});e.target.reset();$('eventDate').value=today;status('eventStatus','Saved to your private timeline.',true);await loadEvents();}catch(err){status('eventStatus','Save failed: '+err.message);}});
$('refreshEvents').onclick=loadEvents;
$('prepareSummary').onclick=()=>{$('appointmentSummary').textContent=events.length?events.slice(0,12).map(e=>`${e.eventDate} | ${e.type}: ${e.title}\n${e.details||''}`).join('\n\n'):'No timeline entries are available yet.';};

async function extractReportText(file){
 const type=file.type;
 if(type==='application/pdf' || file.name.toLowerCase().endsWith('.pdf')){
  if(!window.pdfjsLib) throw new Error('PDF reader could not load. Check your internet connection.');
  pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  const pdf=await pdfjsLib.getDocument({data:await file.arrayBuffer()}).promise;
  let text='';
  for(let n=1;n<=pdf.numPages;n++){
   const page=await pdf.getPage(n); const content=await page.getTextContent();
   text+=content.items.map(x=>x.str).join(' ')+'\n';
  }
  return text;
 }
 if(type.startsWith('image/')){
  if(!window.Tesseract) throw new Error('Image text reader could not load. Check your internet connection.');
  const result=await Tesseract.recognize(file,'eng');
  return result.data.text||'';
 }
 throw new Error('Please upload a PDF, JPG or PNG file.');
}
$('reportForm').addEventListener('submit',async e=>{
 e.preventDefault(); const out=$('reportResult'),file=$('reportFile').files[0];
 if(!file){out.textContent='Choose a report file first.';return;}
 if(file.size>12*1024*1024){out.textContent='Please choose a file smaller than 12 MB.';return;}
 out.textContent='Reading report file…'; $('reportFileStatus').textContent='Extracting text in your browser…';
 try{
  const extracted=await extractReportText(file);
  if(!extracted.trim()) throw new Error('No readable text found. For scanned PDFs, upload a clear JPG/PNG image or a text-based PDF.');
  $('reportFileStatus').textContent=`Extracted ${extracted.trim().length} characters. Sending for explanation…`;
  const r=await fetch('http://127.0.0.1:8000/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:'Explain this medical report in plain language. Identify values outside the stated reference ranges only when units and ranges are provided. Explain uncertainty and provide questions to discuss with a qualified clinician. Do not diagnose or prescribe. Report text:\\n'+extracted.slice(0,12000),mode:'patient'})});
  const data=await r.json();if(!r.ok)throw new Error(data.detail||'AI service error');
  out.textContent=data.answer||data.response||JSON.stringify(data,null,2);
  $('reportFileStatus').textContent='Analysis complete. This is informational, not a diagnosis.';
 }catch(err){out.textContent='Could not analyse report: '+err.message;$('reportFileStatus').textContent='';}
});
