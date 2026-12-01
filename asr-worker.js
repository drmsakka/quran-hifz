// عامل التعرف على الصوت: Whisper المدرَّب على القرآن عبر transformers.js، يعمل على الجهاز.
// يعمل على معالج الرسوميات (WebGPU) إن توفّر، وإلا على المعالج بعدة خيوط.
import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';

env.allowLocalModels = false;
env.useBrowserCache = true;
env.backends.onnx.wasm.wasmPaths = new URL('./vendor/ort/', self.location.href).href;
// الخيوط المتعددة تحتاج عزل المصدر (تضيفه خدمة العمل)؛ وإلا خيط واحد
const cores = (self.navigator && navigator.hardwareConcurrency) || 4;
env.backends.onnx.wasm.numThreads = self.crossOriginIsolated ? Math.max(2, Math.min(4, cores - 2)) : 1;

let asr = null, device = 'wasm';
let useLang = true;
const opts = (maxTok) => Object.assign(useLang ? { language: 'arabic', task: 'transcribe' } : {}, { max_new_tokens: maxTok });

self.onmessage = async (e) => {
  const m = e.data;
  if (m.type === 'load') {
    try {
      device = m.device || 'wasm';
      asr = await pipeline('automatic-speech-recognition', m.model, {
        dtype: m.dtype,
        device,
        progress_callback: (p) => {
          if (p.status === 'progress_total') self.postMessage({ type: 'progress', loaded: p.loaded, total: p.total });
        }
      });
      // تسخين قصير حتى يكون أول تقييم سريعاً
      const t0 = performance.now();
      try { await asr(new Float32Array(16000), opts(4)); } catch (err) { useLang = false; await asr(new Float32Array(16000), opts(4)); }
      self.postMessage({ type: 'ready', device, threads: env.backends.onnx.wasm.numThreads, warm: Math.round(performance.now() - t0) });
    } catch (err) {
      self.postMessage({ type: 'error', stage: 'load', msg: String((err && err.message) || err) });
    }
  } else if (m.type === 'run') {
    if (!asr) { self.postMessage({ type: 'error', stage: 'run', id: m.id, msg: 'not loaded' }); return; }
    try {
      const t0 = performance.now();
      const out = await asr(m.audio, opts(m.maxTok || 160));
      self.postMessage({ type: 'result', id: m.id, text: (out && out.text) || '', ms: Math.round(performance.now() - t0) });
    } catch (err) {
      self.postMessage({ type: 'error', stage: 'run', id: m.id, msg: String((err && err.message) || err) });
    }
  }
};
