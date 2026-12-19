import { Elm327 } from "./elm327.js";
const OPTIONAL_SERVICES=[
 "0000fff0-0000-1000-8000-00805f9b34fb","0000ffe0-0000-1000-8000-00805f9b34fb",
 "6e400001-b5a3-f393-e0a9-e50e24dcca9e","0000180f-0000-1000-8000-00805f9b34fb",
 "00001800-0000-1000-8000-00805f9b34fb","00001801-0000-1000-8000-00805f9b34fb"
];
export class BleTransport {
 constructor(log){this.log=log;this.device=null;this.server=null;this.elm=null;this.services=[];this.connecting=false;this.generation=0;this.onDisconnect=this.onDisconnect.bind(this);}
 onDisconnect(){
  this.log("BLE zařízení odpojeno.");this.generation++;
  if(this.elm)void this.elm.close();this.elm=null;this.server=null;this.device=null;this.connecting=false;if(typeof this.onDisconnected==="function")this.onDisconnected();
 }
 async connect(){
  if(!isSecureContext)throw new Error("Bluetooth vyžaduje HTTPS.");
  if(!navigator.bluetooth?.requestDevice)throw new Error("Web Bluetooth není dostupné. Povol beacio pro tento web v Safari.");
  if(this.connecting)throw new Error("Připojování už probíhá.");
  this.connecting=true;const generation=++this.generation;
  try {
   const device=await navigator.bluetooth.requestDevice({acceptAllDevices:true,optionalServices:OPTIONAL_SERVICES});
   if(generation!==this.generation){device.gatt?.disconnect();throw new Error("Připojování bylo zrušeno.");}
   this.device=device;device.addEventListener("gattserverdisconnected",this.onDisconnect);
   if(!device.gatt)throw new Error("Adaptér neposkytuje GATT server.");
   const server=await device.gatt.connect();
   if(generation!==this.generation){if(device.gatt.connected)device.gatt.disconnect();throw new Error("Relace byla ukončena.");}
   this.server=server;this.log("Připojeno: "+(device.name||"Neznámý adaptér"));
   await this.discover();return device.name||"ELM327 BLE";
  } catch(error) {
   if(generation===this.generation){this.device?.removeEventListener("gattserverdisconnected",this.onDisconnect);this.device?.gatt?.disconnect();this.device=null;this.server=null;}
   throw error;
  } finally {if(generation===this.generation)this.connecting=false;}
 }
 async discover(){
  if(!this.server?.connected)throw new Error("GATT server není připojen.");
  this.services=await this.server.getPrimaryServices();const write=[],notify=[],lines=[];
  for(const service of this.services){lines.push("SERVICE "+service.uuid);for(const ch of await service.getCharacteristics()){
   const p=ch.properties;lines.push("  "+ch.uuid+" ["+Object.keys(p).filter(k=>p[k]).join(", ")+"]");
   if(p.write||p.writeWithoutResponse)write.push(ch);if(p.notify||p.indicate)notify.push(ch);
  }}
  this.writeCandidates=write;this.notifyCandidates=notify;this.discoverInfo=lines.join("\n");
  this.log("GATT: "+this.services.length+" služeb, "+write.length+" write, "+notify.length+" notify.");return this.discoverInfo;
 }
 async useCharacteristics(writeUuid,notifyUuid){
  if(!this.server?.connected)throw new Error("Adaptér není připojen.");
  const write=this.writeCandidates.find(c=>c.uuid===writeUuid)||this.writeCandidates[0];
  const notify=this.notifyCandidates.find(c=>c.uuid===notifyUuid)||this.notifyCandidates[0];
  if(!write||!notify)throw new Error("Chybí zapisovací nebo notifikační charakteristika.");
  if(this.elm)await this.elm.close();this.elm=new Elm327(write,notify);await this.elm.start();return this.elm;
 }
 async disconnect(){
  this.generation++;this.connecting=false;
  const device=this.device,elm=this.elm;this.elm=null;this.server=null;this.device=null;
  try{if(elm)await elm.close();}catch{}
  try{device?.removeEventListener("gattserverdisconnected",this.onDisconnect);}catch{}
  try{device?.gatt?.disconnect();}catch{}
 }
}