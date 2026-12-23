// Corre en el hilo de audio: junta el sonido del micrófono en bloques de un cuarto de segundo.
class Mic extends AudioWorkletProcessor {
  constructor() {
    super();
    this.block = new Float32Array(4096);
    this.used = 0;
  }

  process([input]) {
    const samples = input[0];
    if (samples) {
      for (const s of samples) {
        this.block[this.used++] = s;
        if (this.used === this.block.length) {
          this.port.postMessage(this.block, [this.block.buffer]);
          this.block = new Float32Array(4096);
          this.used = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('mic', Mic);
