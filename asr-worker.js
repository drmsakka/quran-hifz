// عامل التعرف على الصوت: Whisper المدرَّب على القرآن عبر transformers.js، يعمل على الجهاز.
import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';

env.allowLocalModels = false;
env.useBrowserCache = true;
env.backends.onnx.wasm.wasmPaths = new URL('./vendor/ort/', self.location.href).href;
env.backends.onnx.wasm.numThreads = 1;

let asr = null;
let useLang = true;

self.onmessage = async (e) => {
  const m = e.data;
  if (m.type === 'load') {
    try {
      asr = await pipeline('automatic-speech-recognition', m.model, {
        dtype: m.dtype,
        device: 'wasm',
        progress_callback: (p) => {
          if (p.status === 'progress_total') self.postMessage({ type: 'progress', loaded: p.loaded, total: p.total });
        }
      });
      // تسخين قصير حتى يكون أول تقييم سريعاً
      try { await asr(new Float32Array(16000), { language: 'arabic', task: 'transcribe' }); } catch (err) { useLang = false; }
      self.postMessage({ type: 'ready' });
    } catch (err) {
      self.postMessage({ type: 'error', stage: 'load', msg: String((err && err.message) || err) });
    }
  } else if (m.type === 'run') {
    if (!asr) { self.postMessage({ type: 'error', stage: 'run', id: m.id, msg: 'not loaded' }); return; }
    try {
      const t0 = performance.now();
      const opts = useLang ? { language: 'arabic', task: 'transcribe' } : {};
      const out = await asr(m.audio, opts);
      self.postMessage({ type: 'result', id: m.id, text: (out && out.text) || '', ms: Math.round(performance.now() - t0) });
    } catch (err) {
      self.postMessage({ type: 'error', stage: 'run', id: m.id, msg: String((err && err.message) || err) });
    }
  }
};
