// ELM327 transport: one command at a time; a response ends at the ELM prompt (>).
export class Elm327 {
  constructor(writeCharacteristic, notifyCharacteristic) {
    this.writeChar=writeCharacteristic; this.notifyChar=notifyCharacteristic;
    this.decoder=new TextDecoder(); this.pending=""; this.waiter=null;
    this.queue=Promise.resolve(); this.closed=false;
    this.handleNotify=this.handleNotify.bind(this);
  }
  async start() {
    await this.notifyChar.startNotifications();
    this.notifyChar.addEventListener("characteristicvaluechanged",this.handleNotify);
  }
  handleNotify(event) {
    if(this.closed)return;
    const chunk=this.decoder.decode(event.target.value,{stream:true});
    this.pending+=chunk;
    if(this.pending.length>8192)this.pending=this.pending.slice(-4096);
    if(this.waiter&&this.pending.includes(">")) {
      const result=this.pending.slice(0,this.pending.indexOf(">"));
      this.pending=this.pending.slice(this.pending.indexOf(">")+1);
      const resolve=this.waiter;this.waiter=null;resolve(result);
    }
  }
  command(command,timeoutMs=1800) {
    const task=()=>this._command(command,timeoutMs);
    const result=this.queue.then(task,task);this.queue=result.catch(()=>{});return result;
  }
  async _command(command,timeoutMs) {
    if(this.closed)throw new Error("ELM relace je uzavřena.");
    if(this.waiter)throw new Error("Předchozí ELM příkaz ještě nebyl dokončen.");
    this.pending="";
    let cancelWait=()=>{};
    const response=new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{
        this.waiter=null;this.pending="";
        reject(new Error("Timeout ELM příkazu "+command));
      },timeoutMs);
      cancelWait=()=>clearTimeout(timer);
      this.waiter=value=>{clearTimeout(timer);resolve(value);};
    });
    try {
      const bytes=new TextEncoder().encode(command+"\r");
      if(this.writeChar.properties.writeWithoutResponse&&!this.writeChar.properties.write)
        await this.writeChar.writeValueWithoutResponse(bytes);
      else if(this.writeChar.properties.write)
        await this.writeChar.writeValueWithResponse(bytes);
      else
        throw new Error("GATT charakteristika nepodporuje zápis.");
    } catch(error) {
      cancelWait();this.waiter=null;this.pending="";throw error;
    }
    return (await response).replace(/\0/g,"").trim();
  }
  async initialize() {
    const result=[];
    for(const cmd of ["ATZ","ATE0","ATL0","ATS0","ATH0","ATAT1","ATST32","ATSP0"])
      result.push([cmd,await this.command(cmd,cmd==="ATZ"?5000:2500)]);
    return result;
  }
  async close() {
    this.closed=true;
    try{this.notifyChar.removeEventListener("characteristicvaluechanged",this.handleNotify);}catch{}
    this.waiter=null;this.pending="";
  }
}