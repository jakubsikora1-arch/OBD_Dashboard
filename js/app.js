import { BleTransport } from "./bluetooth.js";
import { PID, hexPid, parsePidResponse, parseSupportedPids, decodeDtc, decodeFuelSystem } from "./obd-parser.js";

const $=id=>document.getElementById(id);
const ble=new BleTransport(log);
let elm=null, pollTimer=null, supported=new Set(), values={}, samples=[], busy=false;
const keys=Object.keys(PID);
let tripHistory=[];try{tripHistory=JSON.parse(localStorage.getItem("obdTripsV1")||"[]");if(!Array.isArray(tripHistory))tripHistory=[];}catch{}
let currentTrip=null,actionBusy=false,demoTimer=null;
function updateBluetoothSupport(){const supported=!!(isSecureContext&&navigator.bluetooth?.requestDevice);const node=$("bluetoothSupport");if(node){node.textContent=supported?"Web Bluetooth dostupné · BLE připraveno":"Web Bluetooth nedostupné · otevři HTTPS v Bluefy nebo Safari s beacio";node.classList.toggle("support-ok",supported);}if(!elm)$("connectBtn").disabled=!supported||!!ble.connecting;}
function persistTrip(){try{localStorage.setItem("obdTripsV1",JSON.stringify(tripHistory));}catch{log("Lokální úložiště je plné; exportuj historii jízd.");}}
function updateTripPanel(){const active=!!currentTrip;$("tripStart").disabled=!elm||active;$("tripStop").disabled=!active;$("tripStatus").textContent=active?"Záznam od "+new Date(currentTrip.start).toLocaleTimeString()+" · "+currentTrip.samples.length+" vzorků":"Uloženo jízd: "+tripHistory.length;}
function tripSample(sample){if(!currentTrip)return;currentTrip.samples.push(sample);persistTrip();updateTripPanel();}

function log(message){const line=document.createElement("div");line.textContent=`${new Date().toLocaleTimeString()}  ${message}`;$("logLines").prepend(line);while($("logLines").children.length>12)$("logLines").lastChild.remove();}
function status(online,name){$("connectionPill").className=`pill ${online?"online":"offline"}`;$("connectionPill").querySelector("span").textContent=online?"Připojeno":"Odpojeno";$("adapterName").textContent=name||"ELM327 BLE";$("connectBtn").disabled=online;$("disconnectBtn").disabled=!online;$("readDtc").disabled=!online;$("clearDtc").disabled=!online;}
function setValue(key,value){values[key]=value;const el=$(key);if(el)el.textContent=Number.isFinite(value)?(key==="rpm"?Math.round(value).toLocaleString("cs-CZ"):value.toFixed(1).replace(".",",")):"—";const cfg=PID[key];if(cfg&&cfg.max){const bar=$(key+"Bar");if(bar)bar.style.width=Math.max(0,Math.min(100,value/cfg.max*100))+"%";}}
function renderFuelConsumption(){
 let flow=Number.isFinite(values.fuelRate)?values.fuelRate:null,source="OBD PID 015E";
 if(flow===null&&Number.isFinite(values.maf)&&values.maf>=0){flow=values.maf*3600/(14.7*745);source="odhad z MAF";}
 const valueNode=$("fuelConsumption"),unitNode=$("fuelConsumptionUnit"),sourceNode=$("fuelConsumptionSource");
 if(!Number.isFinite(flow)||flow<0||flow>100){valueNode.textContent="—";unitNode.textContent="";sourceNode.textContent="Čekám na data průtoku paliva";return;}
 const speed=values.speed;
 if(Number.isFinite(speed)&&speed>1){valueNode.textContent=(flow/speed*100).toFixed(1).replace(".",",");unitNode.textContent="L/100 km";}
 else{valueNode.textContent=flow.toFixed(2).replace(".",",");unitNode.textContent="L/h";}
 sourceNode.textContent=source+(source==="odhad z MAF"?" · orientační hodnota":" · údaj ECU");
}
function addSample(){const sample={t:Date.now(),speed:values.speed??null,rpm:values.rpm??null,coolant:values.coolant??null,load:values.load??null,maf:values.maf??null};samples.push(sample);if(samples.length>60)samples.shift();tripSample(sample);drawChart();}
function drawChart(){const c=$("trendChart"),ctx=c.getContext("2d"),w=c.clientWidth,h=150,dpr=window.devicePixelRatio||1;c.width=w*dpr;c.height=h*dpr;ctx.scale(dpr,dpr);ctx.clearRect(0,0,w,h);ctx.strokeStyle="#26374d";ctx.lineWidth=1;for(let i=1;i<4;i++){ctx.beginPath();ctx.moveTo(0,h*i/4);ctx.lineTo(w,h*i/4);ctx.stroke();}if(samples.length<2)return;const draw=(key,color,scale)=>{ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=2; samples.forEach((s,i)=>{const x=i/(59)*w,y=h-8-(Math.min(s[key]/scale,1)*(h-20));i?ctx.lineTo(x,y):ctx.moveTo(x,y);});ctx.stroke();};draw("speed","#43a5ff",240);draw("rpm","#ffad55",8000);}
function renderPidRows(){const body=$("pidRows");body.innerHTML="";for(const key of keys){const p=PID[key],tr=document.createElement("tr");tr.innerHTML=`<td>${p.name}</td><td>01 ${p.id.toString(16).padStart(2,"0").toUpperCase()}</td><td id="row-${key}">— ${p.unit}</td><td id="state-${key}">Neověřeno</td>`;body.append(tr);}}
async function queryPid(key){
 const p=PID[key],raw=await elm.command(hexPid(p.id));
 const bytes=parsePidResponse(raw,p.id);
 if(!bytes||bytes.length<(p.id===0x0C||p.id===0x10||p.id===0x42||p.id===0x5E?2:1))return null;
 const value=p.decode(bytes);
 return Number.isFinite(value)?value:null;
}
let optionalCursor=0,pollCycles=0;
const fastKeys=["rpm","speed","fuelRate"];
const optionalKeys=["coolant","load","throttle","intake","maf","stft","ltft","map","timing","o2b1s1","o2b1s2","voltageEcu"];
async function poll(){
 if(!elm||busy||actionBusy)return;
 busy=true;const activeElm=elm;
 try{
  const keysThisCycle=[...fastKeys];
  if(pollCycles%2===0)keysThisCycle.push(optionalKeys[optionalCursor%optionalKeys.length]);
  optionalCursor=(optionalCursor+1)%optionalKeys.length;pollCycles++;
  for(const key of keysThisCycle){
   if(!elm||elm!==activeElm)break;
   const pid=PID[key].id;if(supported.size&&!supported.has(pid))continue;
   if(!supported.size&&!["rpm","speed","coolant"].includes(key))continue;
   try{
    const value=await queryPid(key);
    if(value===null){const state=$("state-"+key);if(state)state.textContent="Bez platné odpovědi";continue;}
    setValue(key,value);
    if(key==="fuelRate"||key==="maf"||key==="speed")renderFuelConsumption();
    const row=$("row-"+key),state=$("state-"+key);
    if(row)row.textContent=`${value.toFixed(1)} ${PID[key].unit}`;
    if(state)state.textContent="Dostupné";
   }catch(e){const state=$("state-"+key);if(state)state.textContent="Timeout / chyba";log(`${PID[key].name}: ${e.message}`);if(elm?.desynchronized)break;}
  }
  if(elm===activeElm&&!elm.desynchronized&&pollCycles%5===1){
   try{
    const raw=await elm.command("ATRV",2500);
    const clean=raw.replace(/ATRV/gi,"").replace(/[\r\n]+/g," ").trim();
    const match=clean.match(/(?:^|\s)([0-9]{1,2}(?:\.[0-9]{1,2})?)\s*V(?:\s|$)/i);
    const voltage=match?Number(match[1]):NaN;
    if(Number.isFinite(voltage)&&voltage>=6&&voltage<=18)setValue("voltage",voltage);
    else{setValue("voltage",NaN);log("ATRV: neplatná odpověď adaptéru: "+clean.slice(0,60));}
   }catch(e){setValue("voltage",NaN);log("Napětí adaptéru: "+e.message);}
  }
  if(elm===activeElm){$("lastUpdate").textContent="Aktualizováno "+new Date().toLocaleTimeString();addSample();}
 }finally{
  busy=false;
  if(elm===activeElm&&!elm.desynchronized)pollTimer=setTimeout(poll,Math.max(500,Number($("pollRate").value)||1000));
  else if(elm===activeElm&&elm.desynchronized){log("Měření zastaveno kvůli ztrátě synchronizace ELM327. Ukončuji BLE relaci; potom lze bezpečně znovu připojit.");void disconnect();}
 }
}
async function loadSupported(){
  actionBusy=true;clearTimeout(pollTimer);pollTimer=null;while(busy)await new Promise(r=>setTimeout(r,40));
  const ranges=[0x00,0x20,0x40], ids=[];
  for(const base of ranges){try{const result=await elm.command("01"+base.toString(16).padStart(2,"0").toUpperCase());ids.push(...parseSupportedPids(result,base));}catch(e){log(`PID bitmap ${base.toString(16)}: ${e.message}`);}}
  supported=new Set(ids);
  log(`Podporované PID: ${ids.map(x=>x.toString(16).padStart(2,"0")).join(", ")||"nepodařilo se zjistit"}`);
  renderPidRows();
  for(const key of keys){const state=$("state-"+key);if(state)state.textContent=supported.has(PID[key].id)?"Podporováno":"Nepodporováno / nepotvrzeno";}
  try{const raw=await elm.command("0103");const fs=decodeFuelSystem(raw);const target=$("fuelSystemStatus");if(target)target.textContent=fs?`Banka 1: ${fs.bank1} · Banka 2: ${fs.bank2}`:"ECU nevrátila stav palivové regulace.";}catch{} actionBusy=false;
}
function startPolling(){clearTimeout(pollTimer);pollTimer=null;optionalCursor=0;pollCycles=0;poll();}
async function connect(){if(ble.connecting||elm)return;try{$("connectBtn").disabled=true;log("Vyhledávám BLE adaptér…");const name=await ble.connect();$("gattInfo").textContent=ble.discoverInfo||"GATT nalezeno.";populateGatt();const pair=ble.characteristicPairs?.[0];if(!pair)throw new Error("Nenašel jsem zapisovací a notifikační charakteristiku ve stejné BLE službě. Zkontroluj GATT rozhraní v Nastavení.");await ble.useCharacteristics(pair.write.uuid,pair.notify.uuid);elm=ble.elm;log("Inicializuji ELM327…");const init=await elm.initialize();init.forEach(([c,r])=>log(`${c}: ${r||"(bez odpovědi)"}`));status(true,name);updateTripPanel();await loadSupported();startPolling();}catch(e){await ble.disconnect();elm=null;log(e.message);$("connectionHint").textContent=e.message;status(false);updateTripPanel();$("connectBtn").disabled=false;}}
function populateGatt(){const fill=(id,list)=>{const s=$(id);s.innerHTML="";list.forEach(x=>{const c=x.characteristic;const o=document.createElement("option");o.value=c.uuid;o.textContent=c.uuid+" · "+x.serviceUuid.slice(0,8);s.append(o);});};fill("writeChar",ble.writeCandidates);fill("notifyChar",ble.notifyCandidates);$("gattInfo").textContent="Vyber charakteristiky podle GATT vlastností. Automatický výběr je pouze odhad."; }
async function disconnect(){clearInterval(pollTimer);clearInterval(demoTimer);await ble.disconnect();elm=null;status(false);updateBluetoothSupport();updateTripPanel();log("Odpojeno.");}
async function readDtc(){if(!elm)return;try{actionBusy=true;clearInterval(pollTimer);while(busy)await new Promise(r=>setTimeout(r,40));const r=await elm.command("03",5000),codes=decodeDtc(r);$("dtcResult").textContent=codes.length?codes.join(" · "):"Řídicí jednotka nevrátila žádné uložené DTC (nebo adaptér neposkytl platnou odpověď).";log("Načteny DTC: "+codes.length);}catch(e){$("dtcResult").textContent=e.message;}finally{actionBusy=false;if(elm&&!elm.desynchronized)startPolling();else if(elm?.desynchronized)void disconnect();}}
async function clearDtc(){if(!elm||!confirm("Opravdu vymazat diagnostické kódy? Nejprve si je ulož."))return;try{actionBusy=true;clearInterval(pollTimer);while(busy)await new Promise(r=>setTimeout(r,40));const r=await elm.command("04",5000);$("dtcResult").textContent="Odpověď ECU: "+r;log("Odeslán požadavek na vymazání DTC.");}catch(e){$("dtcResult").textContent=e.message;}finally{actionBusy=false;if(elm)startPolling();}}
function demo(){const t=Date.now()/1000;setValue("speed",Math.max(0,Math.round(75+18*Math.sin(t/5))));setValue("fuelRate",1.8);renderFuelConsumption();setValue("rpm",Math.round(1900+500*Math.sin(t/4)));setValue("voltage",14.1);setValue("coolant",89);setValue("load",32);setValue("throttle",18);setValue("intake",27);setValue("maf",12.4);setValue("stft",1.6);setValue("ltft",-2.3);setValue("map",32);setValue("voltageEcu",14.0);setValue("o2b1s1",0.72);setValue("o2b1s2",0.68);setValue("timing",12);$("lastUpdate").textContent="Demonstrační data";addSample();}
function exportCsv(){const rows=[["čas","rychlost_kmh","rpm","napětí_adapter_V","napětí_ECU_V","chladicí_kapalina_C","zatížení_pct","škrticí_klapka_pct","STFT_B1_pct","LTFT_B1_pct","MAP_kPa","MAF_g_s","lambda_B1S1_V","lambda_B1S2_V"],...samples.map(s=>[new Date(s.t).toISOString(),s.speed,s.rpm,values.voltage??"",values.voltageEcu??"",values.coolant??"",values.load??"",values.throttle??"",values.stft??"",values.ltft??"",values.map??"",values.maf??"",values.o2b1s1??"",values.o2b1s2??""])];const csv="\uFEFF"+rows.map(r=>r.join(";")).join("\n");const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));a.download="obd-data.csv";a.click();URL.revokeObjectURL(a.href);}
ble.onDisconnected=()=>{clearTimeout(pollTimer);pollTimer=null;elm=null;status(false);updateTripPanel();log("BLE spojení ztraceno; měření zastaveno.");};
$("tripStart").addEventListener("click",()=>{if(!elm||currentTrip)return;currentTrip={id:Date.now(),start:Date.now(),samples:[]};updateTripPanel();log("Záznam jízdy spuštěn.");});$("tripStop").addEventListener("click",()=>{if(!currentTrip)return;currentTrip.end=Date.now();tripHistory.push(currentTrip);currentTrip=null;persistTrip();updateTripPanel();log("Záznam jízdy uložen.");});$("tripExport").addEventListener("click",()=>{const rows=[["trip_id","time","speed_kmh","rpm","coolant_C","load_pct","maf_g_s"]];for(const trip of tripHistory)for(const s of trip.samples)rows.push([trip.id,new Date(s.t).toISOString(),s.speed??"",s.rpm??"",s.coolant??"",s.load??"",s.maf??""]);const csv="\\uFEFF"+rows.map(r=>r.join(";")).join("\\n"),a=document.createElement("a"),url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));a.href=url;a.download="obd-jizdy.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});$("connectBtn").addEventListener("click",connect);$("disconnectBtn").addEventListener("click",disconnect);$("readDtc").addEventListener("click",readDtc);$("clearDtc").addEventListener("click",clearDtc);$("refreshPid").addEventListener("click",()=>elm&&loadSupported());$("applyGatt").addEventListener("click",async()=>{try{clearTimeout(pollTimer);pollTimer=null;await ble.useCharacteristics($("writeChar").value,$("notifyChar").value);elm=ble.elm;log("GATT charakteristiky změněny; znovu inicializuji ELM.");await elm.initialize();await loadSupported();startPolling();}catch(e){log(e.message);}});$("pollRate").addEventListener("change",()=>elm&&startPolling());$("exportCsv").addEventListener("click",exportCsv);$("demoMode").addEventListener("change",e=>{if(e.target.checked){clearInterval(pollTimer);demo();pollTimer=setInterval(demo,700);}else{clearInterval(pollTimer);if(elm)startPolling();}});
document.querySelectorAll(".tab").forEach(b=>b.addEventListener("click",()=>{document.querySelectorAll(".tab").forEach(x=>x.classList.toggle("active",x===b));document.querySelectorAll(".page").forEach(p=>p.classList.toggle("active",p.id===b.dataset.tab));}));
renderPidRows();status(false);renderFuelConsumption();updateBluetoothSupport();updateTripPanel();window.addEventListener("pageshow",updateBluetoothSupport);window.addEventListener("pagehide",()=>{clearInterval(pollTimer);void ble.disconnect();});document.addEventListener("visibilitychange",()=>{if(document.hidden&&elm)log("Safari může pozastavit stránku na pozadí; nepřetržité měření není garantováno.");});if("serviceWorker"in navigator)navigator.serviceWorker.register("./sw.js").catch(e=>log("Service Worker: "+e.message));window.addEventListener("resize",drawChart);log("Kontrola Web Bluetooth: "+(navigator.bluetooth?"API dostupné":"API nedostupné – použij Bluefy nebo povol beacio v Safari."));
