package br.tanque.amiguinho;

import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

/** Arquivos que sobrevivem a desinstalar o app: copia da memoria (Downloads/Amiguinho) e fotos (Pictures/Amiguinho). */
final class Arquivos {
    private static final String MEMORIA = "memoria_amiguinho.json";
    private final Context c;

    Arquivos(Context c) { this.c = c; }

    private Uri achaMemoria() {
        if (Build.VERSION.SDK_INT < 29) return null;
        Uri col = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
        try (Cursor k = c.getContentResolver().query(col, new String[]{MediaStore.MediaColumns._ID},
                MediaStore.MediaColumns.DISPLAY_NAME + "=? AND " + MediaStore.MediaColumns.RELATIVE_PATH + "=?",
                new String[]{MEMORIA, Environment.DIRECTORY_DOWNLOADS + "/Amiguinho/"}, null)) {
            if (k != null && k.moveToFirst()) return ContentUris.withAppendedId(col, k.getLong(0));
        } catch (Exception ignorado) { }
        return null;
    }

    private File memoriaAntiga() {
        File d = new File(c.getExternalFilesDir(null), "Amiguinho");
        d.mkdirs();
        return new File(d, MEMORIA);
    }

    /** Grava a copia da memoria. Devolve onde ficou ou "" se nao deu. */
    String guardaMemoria(String json) {
        try {
            byte[] b = json.getBytes("UTF-8");
            if (Build.VERSION.SDK_INT >= 29) {
                ContentResolver cr = c.getContentResolver();
                Uri u = achaMemoria();
                if (u == null) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.MediaColumns.DISPLAY_NAME, MEMORIA);
                    v.put(MediaStore.MediaColumns.MIME_TYPE, "application/json");
                    v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Amiguinho/");
                    u = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                }
                if (u == null) return "";
                try (OutputStream o = cr.openOutputStream(u, "wt")) { if (o == null) return ""; o.write(b); }
                return "Downloads/Amiguinho/" + MEMORIA;
            }
            File f = memoriaAntiga();
            try (FileOutputStream o = new FileOutputStream(f)) { o.write(b); }
            return f.getAbsolutePath();
        } catch (Exception e) {
            return "";
        }
    }

    /** Le a copia da memoria, se o app ainda consegue ver o arquivo. "" se nao achou. */
    String leMemoria() {
        try {
            Uri u = achaMemoria();
            if (u != null) try (InputStream in = c.getContentResolver().openInputStream(u)) { return in == null ? "" : Redes.le(in); }
            File f = memoriaAntiga();
            if (f.exists()) try (InputStream in = new FileInputStream(f)) { return Redes.le(in); }
        } catch (Exception ignorado) { }
        return "";
    }

    String guardaFoto(byte[] jpg, String nome) {
        try {
            String arq = nome.replaceAll("[^A-Za-z0-9_-]", "_") + "_" + System.currentTimeMillis() + ".jpg";
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues v = new ContentValues();
                v.put(MediaStore.Images.Media.DISPLAY_NAME, arq);
                v.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
                v.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Amiguinho");
                Uri u = c.getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
                if (u == null) return "";
                try (OutputStream o = c.getContentResolver().openOutputStream(u)) { if (o == null) return ""; o.write(jpg); }
                return "Pictures/Amiguinho/" + arq;
            }
            File d = new File(c.getExternalFilesDir(Environment.DIRECTORY_PICTURES), "Amiguinho");
            d.mkdirs();
            File f = new File(d, arq);
            try (FileOutputStream o = new FileOutputStream(f)) { o.write(jpg); }
            return f.getAbsolutePath();
        } catch (Exception e) {
            return "";
        }
    }
}
