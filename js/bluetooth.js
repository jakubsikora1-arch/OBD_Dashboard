import { Elm327 } from "./elm327.js";
const OPTIONAL_SERVICES = [
  "0000fff0-0000-1000-8000-00805f9b34fb","0000ffe0-0000-1000-8000-00805f9b34fb",
  "6e400001-b5a3-f393-e0a9-e50e24dcca9e","0000180f-0000-1000-8000-00805f9b34fb",
  "00001800-0000-1000-8000-00805f9b34fb","00001801-0000-1000-8000-00805f9b34fb"
];
export class BleTransport {
  constructor(log) { this.log=log; this.device=null; this.server=null; this.elm=null; this.services=[]; }
  async connect() {
    if (!("bluetooth" in navigator)) throw new Error("Web Bluetooth není dostupné. Otevři HTTPS web v Safari a povol rozšíření beacio.");
    this.device = await navigator.bluetooth.requestDevice({acceptAllDevices:true, optionalServices:OPTIONAL_SERVICES});
    this.device.addEventListener("gattserverdisconnected",()=>this.log("BLE zařízení odpojeno."));
    this.server=await this.device.gatt.connect();
    this.log(`Připojeno: ${this.device.name || "Neznámý adaptér"}`);
    await this.discover();
    return this.device.name || "ELM327 BLE";
  }
  async discover() {
    this.services=await this.server.getPrimaryServices();
    const write=[], notify=[];
    const lines=[];
    for(const service of this.services){
      lines.push(`SERVICE ${service.uuid}`);
      const chars=await service.getCharacteristics();
      for(const ch of chars){
        const p=ch.properties;
        lines.push(`  ${ch.uuid} [${Object.keys(p).filter(k=>p[k]).join(", ")}]`);
        if(p.write || p.writeWithoutResponse) write.push(ch);
        if(p.notify || p.indicate) notify.push(ch);
      }
    }
    this.writeCandidates=write; this.notifyCandidates=notify;
    this.log(`GATT: ${this.services.length} služeb, ${write.length} zapisovacích, ${notify.length} notifikačních.`);
    return lines.join("\\n");
  }
  useCharacteristics(writeUuid, notifyUuid) {
    const w=this.writeCandidates.find(c=>c.uuid===writeUuid) || this.writeCandidates[0];
    const n=this.notifyCandidates.find(c=>c.uuid===notifyUuid) || this.notifyCandidates[0];
    if(!w || !n) throw new Error("Nenašel jsem zapisovací i notifikační charakteristiku. Adaptér může používat jiný BLE profil.");
    this.elm=new Elm327(w,n);
    return this.elm.start();
  }
  async disconnect() {
    if(this.elm) await this.elm.close();
    if(this.device?.gatt?.connected) this.device.gatt.disconnect();
    this.elm=null; this.device=null; this.server=null;
  }
}