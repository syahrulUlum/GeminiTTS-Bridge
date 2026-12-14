# Gemini TTS Bridge

CLI Node.js untuk mengubah teks menjadi audio WAV lewat Gemini TTS. Proyek ini tidak memakai dependency npm dan tidak punya `package.json`; cukup Node.js 18 atau lebih baru.

## Fitur

- Mode CLI dengan flag dan mode interaktif di terminal.
- Input teks lewat argumen `--text` atau pipe stdin.
- Style bicara bebas, misalnya `"ceria dan cepat"` atau `"tenang seperti pembaca berita"`.
- 30 voice bawaan dengan filter gender, pitch, kategori, dan pencarian bebas.
- Rantai fallback antarmodel untuk kuota habis, model tidak ada, server sibuk, koneksi putus, atau audio terpotong.
- Output WAV dengan sample rate mengikuti `mimeType` dari API.

## Persiapan

1. Pastikan Node.js 18+ sudah terpasang.

   ```bash
   node --version
   ```

2. Ambil API key Gemini dari https://aistudio.google.com/apikey.
3. Salin `.env.example` menjadi `.env`, lalu isi `GEMINI_API_KEY`.

   ```bash
   cp .env.example .env
   ```

   Di Windows PowerShell:

   ```powershell
   Copy-Item .env.example .env
   ```

`.env` dibaca dari folder script, bukan dari working directory. Jangan pernah commit file `.env` atau API key.

## Pemakaian

### Mode CLI

```bash
node gemini-tts.mjs --text "Halo dunia"
node gemini-tts.mjs --text "Halo" --voice Puck --style "ceria dan cepat"
node gemini-tts.mjs --text "Halo" --output catatan/bab1.wav
node gemini-tts.mjs --text "Halo" --model gemini-3.8-flash-tts
```

Tanpa `--output`, file disimpan ke `output/tts-YYYYMMDD-HHMMSS-xxxx.wav` dan folder `output/` dibuat otomatis. Nilai `--output` dipakai apa adanya; folder induknya juga dibuat otomatis.

`--model` mengunci satu model dan mematikan fallback. Tanpa flag itu, CLI mencoba model sesuai urutan di `GEMINI_MODELS`.

Jika teks diawali `--`, tulis dengan tanda sama dengan:

```bash
node gemini-tts.mjs --text="-- catatan penting"
```

### Input pipe

```bash
echo "Halo dari pipe" | node gemini-tts.mjs
```

Tanpa `--text`, stdin non-terminal dibaca sebagai teks. Teks berhenti di baris berisi `.` atau EOF; style dan voice memakai default dari `.env` atau environment. Bisa juga mengirim style dan voice lewat baris berikutnya setelah `.`.

### Mode interaktif

```bash
node gemini-tts.mjs
```

Mode ini muncul jika tidak ada `--text` dan stdin adalah terminal. Langkahnya:

1. Masukkan teks, boleh banyak baris, akhiri dengan baris berisi `.`.
2. Masukkan style, atau tekan Enter untuk memakai `GEMINI_STYLE` atau kosong.
3. Pilih voice dengan nomor, kata kunci pencarian, atau Enter untuk voice default.

### Melihat dan menyaring voice

```bash
node gemini-tts.mjs --list-voices
node gemini-tts.mjs --list-voices --filter hangat
node gemini-tts.mjs --list-voices --gender female
node gemini-tts.mjs --list-voices --pitch low
node gemini-tts.mjs --list-voices --category podcast
node gemini-tts.mjs --list-voices --gender female --pitch high
```

`--filter`, `--gender`, `--pitch`, dan `--category` hanya boleh dipakai bersama `--list-voices`.

- `--filter` mencari substring di semua kolom data voice, termasuk deskripsi, use case, dan style prompt.
- `--gender` mencocokkan `male` atau `female`.
- `--pitch` mencari substring, jadi `high` ikut menangkap `Medium-High`.
- `--category` mencari substring kategori, misalnya `podcast` untuk `Podcast & Percakapan`.

### Daftar opsi

| Opsi | Keterangan |
| --- | --- |
| `--text <teks>` | Teks yang akan dibacakan. Wajib di mode CLI. |
| `--style <gaya>` | Gaya bicara bebas. Opsional. |
| `--voice <nama>` | Nama atau id voice. Default: `Kore`. |
| `--output <file>` | Lokasi file WAV keluaran. |
| `--model <model>` | Pakai satu model saja, tanpa fallback. |
| `--list-voices` | Tampilkan 30 voice bawaan. |
| `--filter <kata>` | Cari di semua data voice. |
| `--gender <gender>` | Saring gender: `male` atau `female`. |
| `--pitch <pitch>` | Saring pitch, misalnya `high`, `medium`, `low`. |
| `--category <kata>` | Saring kategori voice. |
| `--self-test` | Jalankan pemeriksaan bawaan tanpa network. |
| `--help` | Tampilkan bantuan. |

## Variabel `.env`

| Key | Arti | Default |
| --- | --- | --- |
| `GEMINI_API_KEY` | API key Gemini. Wajib. | - |
| `GEMINI_VOICE` | Voice default. | `Kore` |
| `GEMINI_STYLE` | Style default. | kosong |
| `GEMINI_MODELS` | Daftar model berurutan. Format `[ a, b ]`, boleh multi-baris, atau dipisah koma. | `gemini-3.8-flash-tts`, `gemini-3.8-flash-lite-tts` |
| `GEMINI_MODEL` | Satu model, cara lama. Masih didukung. | - |

Urutan prioritas: flag CLI > environment shell > `.env` > default. Nilai kosong dianggap tidak diisi.

Rantai model pindah ke model berikutnya untuk error selain 400, 401, dan 403. Contohnya kuota habis (429), model tidak ada (404), server sibuk (5xx), koneksi putus, dan audio terpotong. Audio hanya disimpan jika `finishReason` adalah `STOP`.

## Pemeriksaan

```bash
node gemini-tts.mjs --self-test
```

Self-test memakai `fetch` palsu, jadi tidak memanggil API sungguhan. Jalankan sebelum menganggap pekerjaan selesai.

## Batasan

- Progress bar hanya estimasi dari panjang teks. API unary tidak melaporkan progres asli.
- Fallback bisa memakai kuota dua kali jika request pertama sudah diproses server sebelum koneksi putus.
- Progress bar hanya tampil saat stderr adalah terminal (TTY).
- Teks yang terlalu panjang bisa menghasilkan `finishReason` selain `STOP`; CLI akan gagal dan tidak menyimpan audio setengah jadi.

## Struktur proyek

| File | Isi |
| --- | --- |
| `gemini-tts.mjs` | Entry point: `main()`, parsing, mode interaktif, fallback, tulis file |
| `lib/args.mjs` | `parseArgs` dan `parseEnv`, termasuk daftar `[...]` multi-baris |
| `lib/config.mjs` | Default, `mergeEnv`, `resolveConfig`, `resolveModels`, nama file output |
| `lib/gemini.mjs` | HTTP ke Gemini, `extractAudio`, WAV, timeout, `canFallback`, rantai model |
| `lib/progress.mjs` | Progress bar dan estimasi waktu |
| `lib/voices.mjs` | Pencarian, filter, dan tabel voice |
| `lib/voices-data.mjs` | Data 30 voice bawaan |
| `lib/interactive.mjs` | Prompt teks, style, dan voice |
| `lib/ui.mjs` | Warna dan `truncate` |
| `lib/selftest.mjs` | Semua assert `--self-test` |
| `AGENTS.md` | Panduan untuk AI agent yang mengubah repo ini |

## Kontribusi

- Jangan menambah dependency npm atau `package.json`.
- Jangan pernah mencetak, menulis, atau meng-commit API key. `.env` dan `test.mjs` sudah ada di `.gitignore`.
- Tambahkan assert di `lib/selftest.mjs` untuk perilaku baru, lalu jalankan `node gemini-tts.mjs --self-test`.
- Pesan ke pengguna berbahasa Indonesia; identifier kode berbahasa Inggris.
