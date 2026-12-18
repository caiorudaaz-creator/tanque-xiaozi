package br.tanque.amiguinho;

import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;
import android.media.MediaCodec;
import android.media.MediaFormat;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

/**
 * Toca a voz do XiaoZhi no Android: pacotes Opus de 60 ms -> MediaCodec -> AudioTrack, numa thread so dela.
 * No comeco de cada fala junta 4 pacotes (0,24 s) para aguentar atrasos da rede.
 */
final class Voz implements Runnable {
    private static final int JUNTA = 4;
    private final LinkedBlockingQueue<byte[]> fila = new LinkedBlockingQueue<>();
    private final Thread thread = new Thread(this, "voz");
    private volatile boolean vivo = true, limpa = false;
    volatile boolean aceita = true;
    volatile boolean segura = false;   // o app cortou a resposta da IA: a proxima fala dela nao toca ate o app liberar
    volatile float nivel = 0;
    volatile String erro = null;
    private volatile boolean ocupado = false;
    private volatile long escritas = 0;
    private MediaCodec codec;
    private AudioTrack saida;
    private int taxaSaida = 0;
    private long tempo = 0;

    Voz() { thread.setPriority(Thread.MAX_PRIORITY); thread.start(); }

    void recebe(byte[] pacote) { if (aceita && vivo) fila.offer(pacote); }
    void cala() { fila.clear(); limpa = true; }
    void fim() { vivo = false; thread.interrupt(); }

    boolean tocando() {
        if (!fila.isEmpty() || ocupado) return true;
        AudioTrack t = saida;
        if (t == null) return false;
        try { return escritas - (t.getPlaybackHeadPosition() & 0xFFFFFFFFL) > taxaSaida / 50; }
        catch (Exception e) { return false; }
    }

    private void abreCodec() throws Exception {
        if (codec != null) { try { codec.stop(); } catch (Exception ignorado) { } codec.release(); }
        MediaFormat f = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_OPUS, 48000, 1);
        ByteBuffer cab = ByteBuffer.allocate(19).order(ByteOrder.LITTLE_ENDIAN);
        cab.put("OpusHead".getBytes("US-ASCII")).put((byte) 1).put((byte) 1).putShort((short) 0).putInt(48000).putShort((short) 0).put((byte) 0);
        cab.flip();
        f.setByteBuffer("csd-0", cab);
        f.setByteBuffer("csd-1", (ByteBuffer) ByteBuffer.allocate(8).order(ByteOrder.LITTLE_ENDIAN).putLong(0).flip());
        f.setByteBuffer("csd-2", (ByteBuffer) ByteBuffer.allocate(8).order(ByteOrder.LITTLE_ENDIAN).putLong(80_000_000L).flip());
        codec = MediaCodec.createDecoderByType(MediaFormat.MIMETYPE_AUDIO_OPUS);
        codec.configure(f, null, null, 0);
        codec.start();
        tempo = 0;
    }

    private void abreSaida(int taxa, int canais) {
        if (saida != null && taxa == taxaSaida) return;
        if (saida != null) { try { saida.stop(); } catch (Exception ignorado) { } saida.release(); }
        int mascara = canais == 2 ? AudioFormat.CHANNEL_OUT_STEREO : AudioFormat.CHANNEL_OUT_MONO;
        int minimo = AudioTrack.getMinBufferSize(taxa, mascara, AudioFormat.ENCODING_PCM_16BIT);
        saida = new AudioTrack.Builder()
                .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
                .setAudioFormat(new AudioFormat.Builder().setSampleRate(taxa).setChannelMask(mascara)
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT).build())
                .setBufferSizeInBytes(Math.max(minimo * 4, taxa * canais))
                .setTransferMode(AudioTrack.MODE_STREAM).build();
        taxaSaida = taxa;
        escritas = 0;
        saida.play();
    }

    @Override
    public void run() {
        MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
        boolean parado = true;
        int taxa = 48000, canais = 1;
        while (vivo) {
            try {
                if (codec == null) abreCodec();
                if (limpa) {
                    limpa = false;
                    fila.clear();
                    if (saida != null) { saida.pause(); saida.flush(); saida.play(); escritas = 0; }
                    abreCodec();
                    parado = true;
                    nivel = 0;
                }
                byte[] p = fila.poll(30, TimeUnit.MILLISECONDS);
                if (p == null) {
                    int[] tc = drena(info, taxa, canais); taxa = tc[0]; canais = tc[1];
                    ocupado = false;
                    if (!tocando()) { parado = true; nivel *= 0.7f; }
                    continue;
                }
                ocupado = true;
                if (parado) {
                    long ate = System.currentTimeMillis() + 300;
                    while (fila.size() < JUNTA - 1 && System.currentTimeMillis() < ate && !limpa) Thread.sleep(10);
                    parado = false;
                }
                for (byte[] q = p; q != null && !limpa; q = fila.poll()) {
                    entra(q);
                    int[] tc = drena(info, taxa, canais); taxa = tc[0]; canais = tc[1];
                }
                ocupado = false;
            } catch (InterruptedException e) {
                break;
            } catch (Exception e) {
                erro = e.toString();
                ocupado = false;
                codec = null;
                try { Thread.sleep(50); } catch (InterruptedException ie) { break; }
            }
        }
        try { if (codec != null) { codec.stop(); codec.release(); } } catch (Exception ignorado) { }
        try { if (saida != null) { saida.stop(); saida.release(); } } catch (Exception ignorado) { }
    }

    private void entra(byte[] p) {
        int i = codec.dequeueInputBuffer(20_000);
        if (i < 0) return;
        ByteBuffer b = codec.getInputBuffer(i);
        if (b == null) return;
        b.clear();
        b.put(p);
        codec.queueInputBuffer(i, 0, p.length, tempo, 0);
        tempo += 60_000;
    }

    private int[] drena(MediaCodec.BufferInfo info, int taxa, int canais) {
        while (true) {
            int o = codec.dequeueOutputBuffer(info, 5_000);
            if (o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                MediaFormat f = codec.getOutputFormat();
                taxa = f.getInteger(MediaFormat.KEY_SAMPLE_RATE);
                canais = f.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
                continue;
            }
            if (o < 0) return new int[]{taxa, canais};
            ByteBuffer out = codec.getOutputBuffer(o);
            if (info.size > 0 && out != null) {
                abreSaida(taxa, canais);
                byte[] pcm = new byte[info.size];
                out.position(info.offset);
                out.get(pcm, 0, info.size);
                int pico = 0;
                for (int k = 0; k + 1 < pcm.length; k += 16) {
                    int v = Math.abs((short) ((pcm[k] & 0xFF) | (pcm[k + 1] << 8)));
                    if (v > pico) pico = v;
                }
                nivel = Math.max(nivel * 0.6f, pico / 32768f);
                saida.write(pcm, 0, pcm.length);
                escritas += pcm.length / 2 / canais;
            }
            codec.releaseOutputBuffer(o, false);
        }
    }
}
