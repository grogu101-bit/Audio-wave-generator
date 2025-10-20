import React, { useState } from 'react';
import { Play, Save } from 'lucide-react';

const AudioGenerator = () => {
  const [frequency, setFrequency] = useState(11000);
  const [width, setWidth] = useState(500);
  const [isPlaying, setIsPlaying] = useState(false);

  const SAMPLE_RATE = 44100;
  const DURATION_MS = 10;

  const generateFade = (durationMs, sampleRate, fadeIn = true) => {
    const fadeLength = Math.floor(sampleRate * (durationMs / 1000.0));
    const result = new Float32Array(fadeLength);
    for (let i = 0; i < fadeLength; i++) {
      const t = fadeIn ? i / fadeLength : 1 - i / fadeLength;
      result[i] = 1 - Math.exp(-5 * t);
    }
    return result;
  };

  const normalizeSignal = (signal) => {
    let maxVal = 0;
    for (let i = 0; i < signal.length; i++) {
      maxVal = Math.max(maxVal, Math.abs(signal[i]));
    }
    if (maxVal > 0) {
      for (let i = 0; i < signal.length; i++) {
        signal[i] /= maxVal;
      }
    }
    return signal;
  };

  const addSilence = (signal, sampleRate, silenceMs = 1) => {
    const silenceSamples = Math.floor(sampleRate * (silenceMs / 1000.0));
    const result = new Float32Array(signal.length + 2 * silenceSamples);
    result.set(signal, silenceSamples);
    return result;
  };

  const generateWave = (freq, durationMs, sampleRate, freqWidth) => {
    const numSamples = Math.floor(sampleRate * (durationMs / 1000.0));
    let signal = new Float32Array(numSamples);

    if (freqWidth === 0) {
      // Pure sine wave
      for (let i = 0; i < numSamples; i++) {
        const t = i / sampleRate;
        signal[i] = Math.sin(2 * Math.PI * freq * t);
      }
    } else {
      // Generate white noise
      for (let i = 0; i < numSamples; i++) {
        signal[i] = (Math.random() * 2 - 1);
      }

      // Pad to next power of 2 for FFT efficiency
      const paddedSize = Math.pow(2, Math.ceil(Math.log2(numSamples)));
      const paddedSignal = new Float32Array(paddedSize);
      paddedSignal.set(signal);

      // Apply FFT-based bandpass filter (matching Python implementation)
      // Create frequency array
      const freqs = new Float32Array(paddedSize);
      for (let i = 0; i < paddedSize; i++) {
        if (i <= paddedSize / 2) {
          freqs[i] = i * sampleRate / paddedSize;
        } else {
          freqs[i] = (i - paddedSize) * sampleRate / paddedSize;
        }
      }

      // Perform FFT on noise
      const fftResult = fft(paddedSignal);

      // Create bandpass filter (Gaussian centered at frequency)
      const bandpassFilter = new Float32Array(paddedSize);
      for (let i = 0; i < paddedSize; i++) {
        // Positive frequency component
        const diff1 = (freqs[i] - freq) / (freqWidth / 2);
        bandpassFilter[i] = Math.exp(-0.5 * diff1 * diff1);
        
        // Negative frequency component (mirror)
        const diff2 = (freqs[i] + freq) / (freqWidth / 2);
        bandpassFilter[i] += Math.exp(-0.5 * diff2 * diff2);
      }

      // Apply filter to FFT
      for (let i = 0; i < paddedSize; i++) {
        fftResult.real[i] *= bandpassFilter[i];
        fftResult.imag[i] *= bandpassFilter[i];
      }

      // Inverse FFT
      const filteredSignal = ifft(fftResult);
      
      // Extract original length
      signal = filteredSignal.slice(0, numSamples);
    }

    // Apply fade-in and fade-out
    const fadeIn = generateFade(1, sampleRate, true);
    const fadeOut = generateFade(1, sampleRate, false);
    
    for (let i = 0; i < fadeIn.length && i < signal.length; i++) {
      signal[i] *= fadeIn[i];
    }
    for (let i = 0; i < fadeOut.length && i < signal.length; i++) {
      signal[signal.length - fadeOut.length + i] *= fadeOut[i];
    }

    return normalizeSignal(signal);
  };

  // Optimized FFT implementation (Cooley-Tukey)
  const fft = (signal) => {
    const n = signal.length;
    
    // Must be power of 2
    if (n === 1) return { real: signal, imag: new Float32Array(1) };
    
    const real = new Float32Array(signal);
    const imag = new Float32Array(n);
    
    // Bit reversal
    let j = 0;
    for (let i = 0; i < n - 1; i++) {
      if (i < j) {
        [real[i], real[j]] = [real[j], real[i]];
      }
      let k = n >> 1;
      while (k <= j) {
        j -= k;
        k >>= 1;
      }
      j += k;
    }
    
    // Cooley-Tukey FFT
    for (let len = 2; len <= n; len <<= 1) {
      const halfLen = len >> 1;
      const angle = -2 * Math.PI / len;
      const wlenReal = Math.cos(angle);
      const wlenImag = Math.sin(angle);
      
      for (let i = 0; i < n; i += len) {
        let wReal = 1;
        let wImag = 0;
        
        for (let j = 0; j < halfLen; j++) {
          const evenIdx = i + j;
          const oddIdx = i + j + halfLen;
          
          const tReal = real[oddIdx] * wReal - imag[oddIdx] * wImag;
          const tImag = real[oddIdx] * wImag + imag[oddIdx] * wReal;
          
          real[oddIdx] = real[evenIdx] - tReal;
          imag[oddIdx] = imag[evenIdx] - tImag;
          real[evenIdx] += tReal;
          imag[evenIdx] += tImag;
          
          const nextWReal = wReal * wlenReal - wImag * wlenImag;
          const nextWImag = wReal * wlenImag + wImag * wlenReal;
          wReal = nextWReal;
          wImag = nextWImag;
        }
      }
    }
    
    return { real, imag };
  };

  // Inverse FFT implementation
  const ifft = (fftResult) => {
    const n = fftResult.real.length;
    
    // Conjugate the complex numbers
    const conjImag = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      conjImag[i] = -fftResult.imag[i];
    }
    
    // Create conjugated input
    const conjReal = new Float32Array(fftResult.real);
    
    // Forward FFT on conjugated input
    const result = fft(conjReal);
    
    // Conjugate output and scale
    const signal = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      signal[i] = result.real[i] / n;
    }
    
    return signal;
  };

  const playAudio = () => {
    setIsPlaying(true);
    
    const signal = generateWave(frequency, DURATION_MS, SAMPLE_RATE, width);
    const withSilence = addSilence(signal, SAMPLE_RATE);
    
    const audioContext = new (window.AudioContext || window.webkitAudioContext)();
    const buffer = audioContext.createBuffer(2, withSilence.length, SAMPLE_RATE);
    
    // Create stereo by copying to both channels
    buffer.getChannelData(0).set(withSilence);
    buffer.getChannelData(1).set(withSilence);
    
    const source = audioContext.createBufferSource();
    source.buffer = buffer;
    source.connect(audioContext.destination);
    source.onended = () => {
      setIsPlaying(false);
      audioContext.close();
    };
    source.start();
  };

  const saveAudio = () => {
    const signal = generateWave(frequency, DURATION_MS, SAMPLE_RATE, width);
    const withSilence = addSilence(signal, SAMPLE_RATE);
    
    // Convert to 16-bit PCM stereo
    const dataLength = withSilence.length * 2 * 2; // stereo * 2 bytes per sample
    const buffer = new ArrayBuffer(44 + dataLength);
    const view = new DataView(buffer);
    
    // WAV header
    const writeString = (offset, string) => {
      for (let i = 0; i < string.length; i++) {
        view.setUint8(offset + i, string.charCodeAt(i));
      }
    };
    
    writeString(0, 'RIFF');
    view.setUint32(4, 36 + dataLength, true);
    writeString(8, 'WAVE');
    writeString(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 2, true); // stereo
    view.setUint32(24, SAMPLE_RATE, true);
    view.setUint32(28, SAMPLE_RATE * 4, true);
    view.setUint16(32, 4, true);
    view.setUint16(34, 16, true);
    writeString(36, 'data');
    view.setUint32(40, dataLength, true);
    
    // Write stereo samples
    let offset = 44;
    for (let i = 0; i < withSilence.length; i++) {
      const sample = Math.max(-1, Math.min(1, withSilence[i]));
      const intSample = sample < 0 ? sample * 0x8000 : sample * 0x7FFF;
      view.setInt16(offset, intSample, true); // left
      view.setInt16(offset + 2, intSample, true); // right
      offset += 4;
    }
    
    const blob = new Blob([buffer], { type: 'audio/wav' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.style.display = 'none';
    a.href = url;
    a.download = `audio_${frequency}hz_${width}width.wav`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 100);
  };

  const handleFrequencyChange = (value) => {
    const num = Number(value);
    if (!isNaN(num)) {
      setFrequency(num);
    }
  };

  const handleWidthChange = (value) => {
    const num = Number(value);
    if (!isNaN(num)) {
      setWidth(num);
    }
  };

  const clampFrequency = () => {
    setFrequency(Math.max(20, Math.min(20000, frequency)));
  };

  const clampWidth = () => {
    setWidth(Math.max(0, Math.min(5000, width)));
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 to-slate-800 flex items-center justify-center p-8">
      <div className="bg-slate-800 rounded-2xl shadow-2xl p-8 w-full max-w-md border border-slate-700">
        <h1 className="text-3xl font-bold text-white mb-8 text-center">Audio Wave Generator</h1>
        
        <div className="space-y-6">
          {/* Frequency Control */}
          <div className="space-y-3">
            <label className="text-sm font-semibold text-slate-300 uppercase tracking-wide">
              Frequency (Hz)
            </label>
            <div className="flex gap-3 items-center">
              <input
                type="range"
                min="20"
                max="20000"
                value={frequency}
                onChange={(e) => handleFrequencyChange(e.target.value)}
                className="flex-1 h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-500"
              />
              <input
                type="number"
                min="20"
                max="20000"
                value={frequency}
                onChange={(e) => handleFrequencyChange(e.target.value)}
                onBlur={clampFrequency}
                className="w-24 bg-slate-700 text-white rounded-lg px-3 py-2 text-center border border-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Width Control */}
          <div className="space-y-3">
            <label className="text-sm font-semibold text-slate-300 uppercase tracking-wide">
              Width (Hz)
            </label>
            <div className="flex gap-3 items-center">
              <input
                type="range"
                min="0"
                max="5000"
                value={width}
                onChange={(e) => handleWidthChange(e.target.value)}
                className="flex-1 h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-green-500"
              />
              <input
                type="number"
                min="0"
                max="5000"
                value={width}
                onChange={(e) => handleWidthChange(e.target.value)}
                onBlur={clampWidth}
                className="w-24 bg-slate-700 text-white rounded-lg px-3 py-2 text-center border border-slate-600 focus:outline-none focus:ring-2 focus:ring-green-500"
              />
            </div>
          </div>

          {/* Buttons */}
          <div className="flex gap-4 pt-4">
            <button
              onClick={playAudio}
              disabled={isPlaying}
              className="flex-1 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-600 disabled:cursor-not-allowed text-white font-semibold py-3 px-6 rounded-lg flex items-center justify-center gap-2 transition-colors shadow-lg"
            >
              <Play size={20} />
              {isPlaying ? 'Playing...' : 'Play'}
            </button>
            <button
              onClick={saveAudio}
              className="flex-1 bg-green-600 hover:bg-green-700 text-white font-semibold py-3 px-6 rounded-lg flex items-center justify-center gap-2 transition-colors shadow-lg"
            >
              <Save size={20} />
              Save
            </button>
          </div>
        </div>

        {/* Info */}
        <div className="mt-8 text-center text-slate-400 text-sm">
          <p>Duration: {DURATION_MS}ms • Sample Rate: {SAMPLE_RATE}Hz</p>
          <p className="mt-1">Stereo Output</p>
        </div>
      </div>
    </div>
  );
};

export default AudioGenerator;