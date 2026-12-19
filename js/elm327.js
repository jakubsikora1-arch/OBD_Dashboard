// Serial ELM327 text protocol. Commands are queued to prevent response cross-talk.
export class Elm327 {
  constructor(writeCharacteristic, notifyCharacteristic) {
    this.writeChar=writeCharacteristic; this.notifyChar=notifyCharacteristic;
    this.decoder=new TextDecoder(); this.pending=""; this.waiter=null;
    this.queue=Promise.resolve(); this.closed=false; this.handleNotify=this.handleNotify.bind(this);
  }
  async start() {
    await this.notifyChar.startNotifications();
    this.notifyChar.addEventListener("characteristicvaluechanged",this.handleNotify);
  }
  handleNotify(event) {
    if(this.closed)return;
    this.pending+=this.decoder.decode(event.target.value);
    if(this.waiter&&(this.pending.includes(">")||this.pending.includes("\r"))) {
      const result=this.pending,resolve=this.waiter; this.pending=""; this.waiter=null; resolve(result);
    }
  }
  command(command,timeoutMs=2500) {
    const task=()=>this._command(command,timeoutMs);
    const result=this.queue.then(task,task); this.queue=result.catch(()=>{}); return result;
  }
  async _command(command,timeoutMs) {
    if(this.closed)throw new Error("ELM relace je uzavřena.");
    this.pending="";
    const response=new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{if(this.waiter){this.waiter=null;this.pending="";}reject(new Error("Timeout při příkazu "+command));},timeoutMs);
      this.waiter=value=>{clearTimeout(timer);resolve(value);};
    });
    const bytes=new TextEncoder().encode(command+"\r");
    try {
      if(this.writeChar.properties.writeWithoutResponse&&!this.writeChar.properties.write) await this.writeChar.writeValueWithoutResponse(bytes);
      else if(this.writeChar.properties.write) await this.writeChar.writeValueWithResponse(bytes);
      else await this.writeChar.writeValueWithoutResponse(bytes);
    } catch(error) { this.waiter=null; throw error; }
    return (await response).replace(/>/g,"").trim();
  }
  async initialize() {
    const result=[];
    for(const cmd of ["ATZ","ATE0","ATL0","ATS0","ATH0","ATSP0"]) result.push([cmd,await this.command(cmd,4500)]);
    return result;
  }
  async close() {
    this.closed=true;
    try{this.notifyChar.removeEventListener("characteristicvaluechanged",this.handleNotify);}catch{}
    this.waiter=null;
  }
}