export function cleanHex(text) {
  return text.replace(/SEARCHING\.\.\./gi, "").replace(/NO DATA|STOPPED|UNABLE TO CONNECT|\\?/gi, "").replace(/[^0-9A-F]/gi, "").toUpperCase();
}
export function parsePidResponse(raw, pid) {
  const hex = cleanHex(raw);
  const marker = ("41" + pid.toString(16).padStart(2, "0")).toUpperCase();
  const index = hex.indexOf(marker);
  if (index < 0 || hex.length < index + 6) return null;
  const bytes = [];
  for (let i = index + 4; i + 1 < hex.length; i += 2) bytes.push(parseInt(hex.slice(i, i + 2), 16));
  return bytes.length ? bytes : null;
}
const trim = a => (a - 128) * 100 / 128;
export const PID = {
  rpm:{id:0x0C,name:"Otáčky motoru",unit:"RPM",decode:b=>((b[0]*256+b[1])/4),max:8000,group:"Motor"},
  speed:{id:0x0D,name:"Rychlost vozidla",unit:"km/h",decode:b=>b[0],max:240,group:"Jízda"},
  coolant:{id:0x05,name:"Teplota chladicí kapaliny",unit:"°C",decode:b=>b[0]-40,group:"Teploty"},
  intake:{id:0x0F,name:"Teplota nasávaného vzduchu",unit:"°C",decode:b=>b[0]-40,group:"Teploty"},
  load:{id:0x04,name:"Vypočtené zatížení motoru",unit:"%",decode:b=>b[0]*100/255,group:"Motor"},
  throttle:{id:0x11,name:"Poloha škrticí klapky",unit:"%",decode:b=>b[0]*100/255,group:"Motor"},
  maf:{id:0x10,name:"Průtok vzduchu MAF",unit:"g/s",decode:b=>(b[0]*256+b[1])/100,group:"Směs"},
  fuelRate:{id:0x5E,name:"Průtok paliva motorem",unit:"L/h",decode:b=>(b[0]*256+b[1])*0.05,group:"Spotřeba"},
  fuel:{id:0x2F,name:"Hladina paliva",unit:"%",decode:b=>b[0]*100/255,group:"Jízda"},
  stft:{id:0x06,name:"Krátkodobá korekce paliva B1 (STFT)",unit:"%",decode:b=>trim(b[0]),group:"Směs"},
  ltft:{id:0x07,name:"Dlouhodobá korekce paliva B1 (LTFT)",unit:"%",decode:b=>trim(b[0]),group:"Směs"},
  map:{id:0x0B,name:"Tlak v sacím potrubí (MAP)",unit:"kPa",decode:b=>b[0],group:"Směs"},
  timing:{id:0x0E,name:"Předstih zapalování",unit:"°",decode:b=>b[0]/2-64,group:"Motor"},
  o2b1s1:{id:0x14,name:"Lambda B1S1 – napětí",unit:"V",decode:b=>b[0]*0.005,group:"Lambda"},
  o2b1s2:{id:0x15,name:"Lambda B1S2 – napětí",unit:"V",decode:b=>b[0]*0.005,group:"Lambda"},
  voltageEcu:{id:0x42,name:"Napětí řídicí jednotky",unit:"V",decode:b=>(b[0]*256+b[1])/1000,group:"Elektrika"}
};
export function parseSupportedPids(raw, basePid=0x00) {
  const bytes = parsePidResponse(raw, basePid);
  if (!bytes || bytes.length < 4) return [];
  const found=[];
  for(let bit=0;bit<32;bit++) if(bytes[Math.floor(bit/8)] & (1 << (7-(bit%8)))) found.push(basePid+bit+1);
  return found;
}
export function decodeFuelSystem(raw) {
  const bytes = parsePidResponse(raw,0x03);
  if(!bytes || bytes.length<2) return null;
  const names=["Open loop – nedostatečná teplota","Closed loop – lambda regulace","Open loop – zatížení / decel","Open loop – závada"];
  const status = n => names[(n>>2)&3] || "Neznámý stav";
  return {bank1:status(bytes[0]),bank2:status(bytes[1])};
}
export function decodeDtc(raw) {
  const hex=cleanHex(raw), marker=hex.indexOf("43");
  if(marker<0) return [];
  const data=hex.slice(marker+2);
  const names=["P","C","B","U"], out=[];
  for(let i=0;i+3<data.length;i+=4){
    const a=parseInt(data.slice(i,i+2),16), b=parseInt(data.slice(i+2,i+4),16);
    if(a===0 && b===0) continue;
    const type=names[(a>>6)&3], digit=(a>>4)&3, code=type+digit+((a&15).toString(16))+b.toString(16).padStart(2,"0");
    out.push(code.toUpperCase());
  }
  return out;
}
export const hexPid = id => "01"+id.toString(16).padStart(2,"0").toUpperCase();
