# AGENTS.md

Panduan untuk AI agent yang mengubah repo ini.

## Proyek

CLI Node untuk mengubah teks menjadi audio lewat Gemini TTS. Dua mode: flag CLI
dan mode interaktif. Output WAV di folder `output/`.

## Aturan keras

- **Tanpa dependency npm dan tanpa `package.json`.** Hanya modul bawaan Node
  (`fetch`, `node:fs`, `node:path`, `node:stream`, `node:readline/promises`,
  `node:crypto`, `node:assert`). Node 18+.
- **Jangan pernah mencetak, menulis, atau meng-commit API key.** Key ada di
  `.env` (di-ignore). `.env.example` berisi placeholder saja.
- **Pesan ke pengguna berbahasa Indonesia; identifier kode berbahasa Inggris.**
- **Jangan memanggil API sungguhan di test.** Semua test jalan di `--self-test`
  tanpa network; `fetch` di-stub lalu dikembalikan (`globalThis.fetch`).
- Jangan commit file `.wav`, folder `output/`, `docs/`, atau `.superpowers/`
  (semua sudah ada di `.gitignore`).
- Jangan mengubah `test.mjs`. File itu eksperimen user dan berisi key asli.

## Perintah

### Membuat audio

```bash
node gemini-tts.mjs --text "Halo dunia"
node gemini-tts.mjs --text "Halo" --voice Puck --style "ceria dan cepat"
node gemini-tts.mjs --text "Halo" --output catatan/bab1.wav
node gemini-tts.mjs --text "Halo" --model gemini-3.8-flash-tts
```

- `--text` wajib di mode CLI. Teks yang diawali `--` harus ditulis
  `--text="-- catatan"`, kalau tidak parser mengira itu flag.
- `--style` teks bebas, tidak divalidasi. Di `lib/gemini.mjs:81` nilainya
  ditempel jadi `Bacakan dengan gaya <style>: <text>`. Kosong = dibaca apa
  adanya tanpa instruksi gaya. Contoh: `"ceria dan cepat"`, `"tenang seperti
  pembaca berita"`, `"berbisik"`. Gaya yang aneh tidak ditolak API, hanya
  hasilnya mungkin tidak sesuai.
- `--voice` mencocokkan nama atau id, tidak peka huruf besar (`kore` = `Kore`).
  Nama salah → exit 1 + saran `--list-voices`.
- `--output` dipakai apa adanya, folder induknya dibuat otomatis. Default:
  `output/tts-YYYYMMDD-HHMMSS-xxxx.wav` (urut berdasarkan nama).
- `--model` mengunci satu model dan mematikan fallback. Tanpa flag ini rantai
  `GEMINI_MODELS` yang dipakai.

Teks juga bisa masuk lewat pipe: `echo "Halo" | node gemini-tts.mjs`. Semua
baris pipe dibaca sebagai teks (berhenti di baris `.` atau EOF), lalu style dan
voice memakai default dari env.

### Mode interaktif

```bash
node gemini-tts.mjs
```

Muncul kalau tidak ada `--text` dan stdin adalah terminal. Tiga langkah:
1. Teks: boleh banyak baris, akhiri dengan baris berisi `.`.
2. Style: Enter memakai `GEMINI_STYLE`, atau kosong.
3. Voice: nomor, kata kunci (daftar menyempit), atau Enter untuk default.

### Melihat dan menyaring voice

`--filter`, `--gender`, `--pitch`, `--category` adalah **penyaring tabel
`--list-voices`**. Tanpa `--list-voices` keempatnya ditolak dengan pesan
"hanya dipakai bersama --list-voices".

```bash
node gemini-tts.mjs --list-voices                     # 30 voice, semua kolom
node gemini-tts.mjs --list-voices --filter hangat     # cari di semua kolom
node gemini-tts.mjs --list-voices --gender female     # 14 voice
node gemini-tts.mjs --list-voices --pitch low         # 10 voice (Low + Low-Medium)
node gemini-tts.mjs --list-voices --category podcast  # 5 voice
node gemini-tts.mjs --list-voices --gender female --pitch high   # bisa digabung
```

- `--filter` mencocokkan substring di id, nama, gender, style, pitch, kategori,
  deskripsi, dan use case.
- `--gender` harus persis: `male` atau `female`.
- `--pitch` substring, jadi `high` ikut menangkap `Medium-High`. Nilai yang ada:
  `High`, `Medium-High`, `Medium`, `Low-Medium`, `Low`.
- `--category` substring dari kategori, bukan pencarian bebas (`--category
  podcast` hanya melihat kolom kategori; `--filter podcast` ikut melihat
  deskripsi dan use case, hasilnya bisa beda).
- Kategori: `Asisten & Layanan Pelanggan`, `Iklan & Promosi`, `Berita &
  Informatif`, `Edukasi & Penjelasan`, `Podcast & Percakapan`, `Narasi &
  Storytelling`.
- Tidak ada hasil → `Tidak ada voice yang cocok.`

### Pemeriksaan

```bash
node gemini-tts.mjs --self-test   # wajib lulus sebelum pekerjaan dianggap selesai
node gemini-tts.mjs --help
```

## Variabel `.env`

| Key | Arti | Default |
|---|---|---|
| `GEMINI_API_KEY` | API key, wajib | – |
| `GEMINI_VOICE` | voice default | `Kore` |
| `GEMINI_STYLE` | style default | kosong |
| `GEMINI_MODELS` | daftar model berurutan | dua model bawaan |
| `GEMINI_MODEL` | satu model (cara lama) | – |

Presedensi: **flag CLI > environment shell > `.env` > default**. Nilai kosong
dianggap tidak diisi. `.env` dibaca dari folder script, bukan working directory.

## Peta file

| File | Isi |
|---|---|
| `gemini-tts.mjs` | entry: `main()`, parsing, mode interaktif, fallback, tulis file |
| `lib/args.mjs` | `parseArgs` dan `parseEnv` (termasuk list `[...]` multi-baris) |
| `lib/config.mjs` | default, `mergeEnv`, `resolveConfig`, `resolveModels`, nama file output |
| `lib/gemini.mjs` | HTTP ke Gemini, `extractAudio`, WAV, timeout, `canFallback`, rantai model |
| `lib/progress.mjs` | progress bar + estimasi waktu (hanya saat stderr TTY) |
| `lib/voices.mjs` | pencarian, filter, tabel voice |
| `lib/voices-data.mjs` | 30 voice statis (data user, jangan dikarang) |
| `lib/interactive.mjs` | prompt teks/style/voice |
| `lib/ui.mjs` | warna, `truncate` |
| `lib/selftest.mjs` | semua assert `--self-test` |

## Cara menambah opsi CLI

1. `lib/args.mjs`: tambah ke `VALUE_FLAGS` (butuh nilai) atau `BOOLEAN_FLAGS`.
2. `lib/config.mjs`: baca di `resolveConfig` dengan presedensi
   **CLI > env > default**.
3. `gemini-tts.mjs`: pakai nilainya, dan tambahkan barisnya di `HELP`.
4. `lib/selftest.mjs`: tambah assert untuk parsing dan presedensi.
5. Jalankan `node gemini-tts.mjs --self-test`.

## Perilaku yang sudah ditentukan

- `.env` dibaca dari folder script (`new URL('.env', import.meta.url)`), bukan
  dari working directory. Nilai environment yang tidak kosong menang.
- `GEMINI_MODELS` adalah daftar berurutan (format `[ a, b ]`, satu per baris,
  atau dipisah koma).
- Rantai model pindah otomatis untuk **semua error kecuali 400/401/403**
  (kuota, 404, 5xx, koneksi putus, audio terpotong). Lihat `canFallback`.
- Output default `output/tts-YYYYMMDD-HHMMSS-xxxx.wav` (urut berdasarkan nama).
  Folder dibuat otomatis. `--output` dipakai apa adanya.
- WAV memakai sample rate dari `mimeType` API, bukan 24000 hardcode.
- `finishReason` selain `STOP` dianggap gagal (jangan simpan audio separuh).

## Batasan yang diketahui

- Progress hanya estimasi dari panjang teks; API unary tidak melaporkan progres.
  Jangan klaim sebagai progress asli.
- Fallback bisa memakai kuota dua kali jika request pertama sudah diproses
  server sebelum koneksi putus.

## Selesai berarti

`node gemini-tts.mjs --self-test` lulus, dan perilaku baru dijelaskan di `HELP`
serta punya assert di `lib/selftest.mjs`.
