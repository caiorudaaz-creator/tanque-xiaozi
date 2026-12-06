package br.tanque.amiguinho;

import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;
import android.media.MediaCodec;
import android.media.MediaFormat;
import android.util.Log;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

/**
 * Toca a voz do XiaoZhi direto no Android: pacotes Opus -> MediaCodec -> AudioTrack, numa thread propria.
 * Assim a voz nao depende da pagina (desenho dos olhos, camera...) e nao engasga.
 * Junta ~0,25 s antes de comecar cada fala para aguentar atrasos da rede.
 */
class Voz implements Runnable {
    private static final String TAG = "Voz";
    private static final int PREBUFFER_PACOTES = 4;      // 4 x 60 ms
    private final LinkedBlockingQueue<byte[]> fila = new LinkedBlockingQueue<>();
    private volatile boolean rodando = true, limpar = false;
    volatile boolean aceita = true;                     // falso enquanto o app esta so ouvindo
    volatile float nivel = 0;
    private volatile long escritos = 0;                 // amostras escritas no AudioTrack desde o ultimo flush
    private volatile int sampleRate = 24000;
    private volatile boolean decodificando = false, mudouConfig = true;
    private MediaCodec codec;
    private AudioTrack track;
    private int trackRate = 0;
    private long pts = 0;
    private final Thread thread;
    volatile String erro = null;

    Voz() {
        thread = new Thread(this, "voz-xiaozhi");
        thread.setPriority(Thread.MAX_PRIORITY);
        thread.start();
    }

    void config(int sr) {
        if (sr != sampleRate) { sampleRate = sr; mudouConfig = true; }
    }

    void recebe(byte[] pacote) {
        if (aceita && rodando) fila.offer(pacote);
    }

    void para() {
        fila.clear();
        limpar = true;
    }

    boolean tocando() {
        if (!fila.isEmpty() || decodificando) return true;
        AudioTrack t = track;
        if (t == null) return false;
        try {
            long tocados = t.getPlaybackHeadPosition() & 0xFFFFFFFFL;
            return escritos - tocados > trackRate / 50;   // falta mais de 20 ms pra tocar
        } catch (Exception e) { return false; }
    }

    void fim() {
        rodando = false;
        thread.interrupt();
    }

    private void prepara() throws Exception {
        if (codec != null) { try { codec.stop(); } catch (Exception ignored) { } codec.release(); codec = null; }
        MediaFormat f = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_OPUS, 48000, 1);
        ByteBuffer head = ByteBuffer.allocate(19).order(ByteOrder.LITTLE_ENDIAN);
        head.put("OpusHead".getBytes("US-ASCII")).put((byte) 1).put((byte) 1).putShort((short) 0)
            .putInt(sampleRate).putShort((short) 0).put((byte) 0);
        head.flip();
        f.setByteBuffer("csd-0", head);
        f.setByteBuffer("csd-1", (ByteBuffer) ByteBuffer.allocate(8).order(ByteOrder.LITTLE_ENDIAN).putLong(0).flip());
        f.setByteBuffer("csd-2", (ByteBuffer) ByteBuffer.allocate(8).order(ByteOrder.LITTLE_ENDIAN).putLong(80_000_000L).flip());
        codec = MediaCodec.createDecoderByType(MediaFormat.MIMETYPE_AUDIO_OPUS);
        codec.configure(f, null, null, 0);
        codec.start();
        pts = 0;
        mudouConfig = false;
    }

    private void garanteTrack(int rate, int canais) {
        if (track != null && rate == trackRate) return;
        if (track != null) { try { track.stop(); } catch (Exception ignored) { } track.release(); }
        int cfg = canais == 2 ? AudioFormat.CHANNEL_OUT_STEREO : AudioFormat.CHANNEL_OUT_MONO;
        int min = AudioTrack.getMinBufferSize(rate, cfg, AudioFormat.ENCODING_PCM_16BIT);
        int tam = Math.max(min * 4, rate * 2 * canais / 2);   // ~0,5 s
        track = new AudioTrack.Builder()
                .setAudioAttributes(new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
                .setAudioFormat(new AudioFormat.Builder().setSampleRate(rate).setChannelMask(cfg)
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT).build())
                .setBufferSizeInBytes(tam)
                .setTransferMode(AudioTrack.MODE_STREAM)
                .build();
        trackRate = rate;
        escritos = 0;
        track.play();
    }

    @Override
    public void run() {
        MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
        boolean ocioso = true;
        int canais = 1, rate = 48000;
        while (rodando) {
            try {
                if (limpar) {
                    limpar = false; fila.clear();
                    if (track != null) { track.pause(); track.flush(); track.play(); escritos = 0; }
                    mudouConfig = true; ocioso = true; nivel = 0;
                }
                if (mudouConfig || codec == null) prepara();
                byte[] p = fila.poll(30, TimeUnit.MILLISECONDS);
                if (p == null) {
                    rate = drena(info, rate);   // o que ainda esta saindo do decodificador
                    if (!tocandoTrack()) { ocioso = true; nivel *= 0.7f; }
                    decodificando = false;
                    continue;
                }
                if (ocioso) {   // comeco de fala: junta uns pacotes antes de tocar
                    long ate = System.currentTimeMillis() + 300;
                    while (fila.size() < PREBUFFER_PACOTES - 1 && System.currentTimeMillis() < ate && !limpar) Thread.sleep(10);
                    ocioso = false;
                }
                decodificando = true;
                alimenta(p);
                byte[] q;
                while ((q = fila.poll()) != null && !limpar) {
                    alimenta(q);
                    rate = drena(info, rate);
                }
                rate = drena(info, rate);
                decodificando = false;
            } catch (InterruptedException e) {
                break;
            } catch (Exception e) {
                erro = e.toString();
                Log.w(TAG, "erro na voz", e);
                mudouConfig = true;
                decodificando = false;
                try { Thread.sleep(50); } catch (InterruptedException ie) { break; }
            }
        }
        try { if (codec != null) { codec.stop(); codec.release(); } } catch (Exception ignored) { }
        try { if (track != null) { track.stop(); track.release(); } } catch (Exception ignored) { }
    }

    private boolean tocandoTrack() {
        if (track == null) return false;
        long tocados = track.getPlaybackHeadPosition() & 0xFFFFFFFFL;
        return escritos - tocados > 0;
    }

    private void alimenta(byte[] p) {
        int i = codec.dequeueInputBuffer(20_000);
        if (i < 0) return;   // decodificador cheio: perde um pacote (raro)
        ByteBuffer b = codec.getInputBuffer(i);
        b.clear(); b.put(p);
        codec.queueInputBuffer(i, 0, p.length, pts, 0);
        pts += 60_000;
    }

    private int drena(MediaCodec.BufferInfo info, int rate) {
        while (true) {
            int o = codec.dequeueOutputBuffer(info, 5_000);
            if (o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                MediaFormat f = codec.getOutputFormat();
                rate = f.getInteger(MediaFormat.KEY_SAMPLE_RATE);
                int canais = f.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
                garanteTrack(rate, canais);
                continue;
            }
            if (o < 0) return rate;
            ByteBuffer out = codec.getOutputBuffer(o);
            if (info.size > 0 && out != null) {
                garanteTrack(rate, 1);
                byte[] pcm = new byte[info.size];
                out.position(info.offset); out.get(pcm, 0, info.size);
                // nivel para os olhos pulsarem
                int pico = 0;
                for (int k = 0; k + 1 < pcm.length; k += 16) {
                    int v = Math.abs((short) ((pcm[k] & 0xFF) | (pcm[k + 1] << 8)));
                    if (v > pico) pico = v;
                }
                nivel = Math.max(nivel * 0.6f, pico / 32768f);
                track.write(pcm, 0, pcm.length);
                escritos += pcm.length / 2;
            }
            codec.releaseOutputBuffer(o, false);
        }
    }
}
