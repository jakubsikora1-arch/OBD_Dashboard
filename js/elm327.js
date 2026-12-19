// ELM327 text protocol over a BLE UART-like GATT characteristic.
export class Elm327 {
  constructor(writeCharacteristic, notifyCharacteristic) {
    this.writeChar = writeCharacteristic;
    this.notifyChar = notifyCharacteristic;
    this.decoder = new TextDecoder();
    this.pending = "";
    this.waiter = null;
    this.onUnsolicited = null;
    this.handleNotify = this.handleNotify.bind(this);
  }
  async start() {
    await this.notifyChar.startNotifications();
    this.notifyChar.addEventListener("characteristicvaluechanged", this.handleNotify);
  }
  handleNotify(event) {
    const chunk = this.decoder.decode(event.target.value);
    this.pending += chunk;
    if (this.waiter && (this.pending.includes(">") || this.pending.includes("\r"))) {
      const result = this.pending;
      this.pending = "";
      const resolve = this.waiter;
      this.waiter = null;
      resolve(result);
    }
    if (this.onUnsolicited) this.onUnsolicited(chunk);
  }
  async command(command, timeoutMs = 2500) {
    if (this.waiter) throw new Error("Předchozí ELM příkaz ještě nebyl dokončen.");
    this.pending = "";
    const responsePromise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.waiter) this.waiter = null;
        reject(new Error(`Timeout při příkazu ${command}`));
      }, timeoutMs);
      this.waiter = value => { clearTimeout(timer); resolve(value); };
    });
    const bytes = new TextEncoder().encode(command + "\r");
    if (this.writeChar.properties.writeWithoutResponse && !this.writeChar.properties.write) {
      await this.writeChar.writeValueWithoutResponse(bytes);
    } else if (this.writeChar.properties.writeWithoutResponse && this.writeChar.properties.write) {
      await this.writeChar.writeValueWithResponse(bytes).catch(() => this.writeChar.writeValueWithoutResponse(bytes));
    } else {
      await this.writeChar.writeValueWithResponse(bytes);
    }
    return (await responsePromise).replace(/>/g, "").trim();
  }
  async initialize() {
    const sequence = ["ATZ", "ATE0", "ATL0", "ATS0", "ATH0", "ATSP0"];
    const results = [];
    for (const cmd of sequence) results.push([cmd, await this.command(cmd, 4000)]);
    return results;
  }
  async close() {
    try { this.notifyChar.removeEventListener("characteristicvaluechanged", this.handleNotify); } catch {}
  }
}
