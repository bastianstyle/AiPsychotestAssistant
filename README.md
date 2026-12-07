# AI Psychotest Assistant

**AI Psychotest Assistant** adalah aplikasi lokal untuk membantu latihan dan pembelajaran soal psikotes (verbal, numerik, logika, dan figural). Aplikasi ini menyediakan antarmuka modern berbasis web maupun desktop (Electron), mendukung tangkap layar (*screen sharing*) secara langsung maupun unggah gambar tangkapan layar, ekstraksi teks lokal menggunakan OCR, serta analisis jawaban dan penjelasan berbasis AI menggunakan **Google Gemini**.

> **Catatan Penggunaan:** Aplikasi ini ditujukan khusus untuk **keperluan latihan dan pembelajaran mandiri**, bukan untuk digunakan pada ujian, tes rekrutmen, atau asesmen resmi yang sedang berlangsung.

---

## Tangkapan Layar

### 1. Mode Unggah Gambar (Analisis Soal Figural)
Menampilkan pratinjau gambar soal yang diunggah, hasil pembacaan OCR dengan tingkat keyakinan, klasifikasi jenis soal, serta jawaban dan penjelasan dari AI.

![Mode Unggah Gambar - Soal Figural](docs/images/screenshot-unggah-gambar.jpg)

### 2. Mode Bagikan Layar / Pratinjau Langsung (Analisis Soal Verbal)
Menampilkan pratinjau layar secara langsung (*live preview*), tombol **Ambil & Jawab** untuk menangkap cuplikan layar, ekstraksi teks lokal, serta hasil jawaban latihan secara otomatis.

![Mode Bagikan Layar - Soal Verbal](docs/images/screenshot-bagikan-layar.jpg)

---

## Fitur Utama

- **Bagikan Layar (*Screen Capture*)**: Pilih jendela, tab browser, atau layar penuh dengan pratinjau langsung yang selalu terlihat selama sesi aktif.
- **Unggah Gambar (*Upload Screenshot*)**: Alternatif untuk menganalisis soal dari berkas gambar lokal (PNG, JPG/JPEG, WEBP hingga 10 MB).
- **OCR Lokal (Tanpa API Key)**: Menggunakan **RapidOCR (ONNX Runtime)** yang berjalan sepenuhnya di perangkat lokal untuk membaca teks dari gambar soal.
- **Koreksi Teks Manual**: Jika tingkat keyakinan OCR rendah, aplikasi otomatis menjeda analisis agar pengguna dapat meninjau atau memperbaiki teks terlebih dahulu.
- **Analisis AI Multimodal**: Menggunakan **Google Gemini** untuk membaca teks sekaligus memahami detail visual (seperti pola gambar pada soal figural), lalu memberikan jawaban latihan beserta penjelasannya.
- **Pengaturan Langsung di Aplikasi**: Konfigurasi `GOOGLE_API_KEY` dan pilihan model Gemini langsung dari menu **Pengaturan** tanpa harus mengedit berkas secara manual.
- **Versi Web & Desktop**: Dapat dijalankan di browser maupun sebagai aplikasi desktop Windows mandiri (Electron + Python Sidecar).

---

## Alur Kerja Sistem

```mermaid
flowchart LR
    A[Pengguna] --> B{Pilih Sumber Soal}
    B -->|Bagikan Layar| C[Ambil Cuplikan Frame]
    B -->|Unggah Gambar| D[Validasi Berkas Gambar]
    C --> E[Backend FastAPI\nValidasi Gambar]
    D --> E
    E --> F[RapidOCR Lokal\nEkstraksi Teks & Keyakinan]
    F --> G{Keyakinan OCR Cukup\n& Mode Otomatis Aktif?}
    G -->|Tidak| H[Pengguna Tinjau / Ubah Teks]
    H --> I[Kirim Teks + Gambar\nke Google Gemini]
    G -->|Ya| I
    I --> J[Tampilkan Jenis Soal,\nJawaban Latihan & Penjelasan]
```

### Penjelasan Alur:
1. **Input Soal**: Pengguna memilih **Bagikan Layar** (untuk menangkap satu *frame* dari layar aktif) atau **Unggah Gambar** dari komputer.
2. **Validasi Gambar**: Backend memeriksa ekstensi, tipe MIME, format asli gambar, ukuran berkas (maks. 10 MB), serta resolusi (maks. 10.000 px per sisi / 40 MP).
3. **Ekstraksi OCR Lokal**: Gambar diproses oleh `RapidOCR` di backend lokal (`127.0.0.1:8000`) untuk menghasilkan teks soal beserta persentase keyakinan OCR.
4. **Konfirmasi & Analisis AI**: Setelah pengguna mengaktifkan **Analisis otomatis (Mode Latihan)** (atau mengirim secara manual), teks hasil OCR dan gambar soal dikirim ke Google Gemini melalui backend.
5. **Hasil Latihan**: Aplikasi menampilkan jenis soal (misalnya *Verbal* atau *Figural*), jawaban latihan, serta penjelasan langkah demi langkah.

---

## Teknologi & Tools yang Digunakan

### Frontend
- **React 19** & **TypeScript** — Pembangunan antarmuka pengguna yang responsif dan terstruktur.
- **Vite** — *Build tool* dan *dev server* yang cepat (termasuk *proxy* `/api` ke backend).
- **Vitest** & **Oxlint** — Pengujian unit dan *linting* kode frontend.

### Backend
- **Python 3.10+** & **FastAPI** — REST API lokal (`127.0.0.1:8000`) untuk validasi gambar, OCR, pengaturan, dan komunikasi ke AI.
- **Uvicorn** — ASGI server untuk menjalankan FastAPI.
- **RapidOCR (`rapidocr-onnxruntime`)** & **Pillow / NumPy** — Pemrosesan gambar dan ekstraksi teks (OCR) secara lokal menggunakan model ONNX.
- **HTTPX** & **python-dotenv** — Klien HTTP asinkron untuk memanggil Google Gemini API dan manajemen konfigurasi `.env`.
- **Pytest** — Pengujian otomatis endpoint dan validasi backend.

### Aplikasi Desktop
- **Electron** & **electron-builder** — Membungkus antarmuka web menjadi aplikasi desktop Windows (`.exe` installer NSIS & versi *portable*).
- **PyInstaller** — Membundel backend Python sebagai *sidecar* mandiri yang otomatis dijalankan dan dihentikan oleh Electron.

### Layanan AI
- **Google Gemini API** — Analisis soal teks dan gambar (model bawaan: `gemini-3.5-flash-lite`, dapat diubah melalui menu **Pengaturan** atau `backend/.env`).

---

## Struktur Proyek

```text
AiPsychotestAssistant/
├── backend/                  # Server API lokal (FastAPI, RapidOCR, Google Gemini)
│   ├── app/
│   │   ├── main.py           # Endpoint API (/api/health, /api/settings, /api/questions/*)
│   │   ├── config.py         # Pengaturan environment & API key
│   │   ├── schemas/          # Skema request & response Pydantic
│   │   └── services/         # Validasi gambar, OCR lokal, dan integrasi LLM
│   ├── tests/                # Pengujian unit & API backend (pytest)
│   ├── sidecar.py            # Entry point backend untuk mode desktop
│   ├── requirements.txt      # Dependensi utama Python
│   └── .env.example          # Contoh konfigurasi environment
├── frontend/                 # Antarmuka web (React + TypeScript + Vite)
│   ├── src/
│   │   ├── api/              # Klien API ke backend lokal
│   │   ├── components/       # Komponen UI (ScreenPickerModal, SettingsModal, dll.)
│   │   ├── hooks/            # Custom hook tangkap layar (useScreenCapture)
│   │   └── schemas/          # Tipe data & validasi frontend
│   └── package.json
├── desktop/                  # Pembungkus aplikasi desktop (Electron)
│   ├── src/                  # Proses utama & preload Electron
│   ├── scripts/              # Skrip build sidecar PyInstaller
│   └── package.json
└── docs/
    └── images/               # Tangkapan layar aplikasi untuk dokumentasi
```

---

## Persyaratan Sistem

- **Node.js** versi `20.19+` (atau `22.12+`)
- **Python** versi `3.10+`
- **Google AI API Key** (didapatkan dari [Google AI Studio](https://aistudio.google.com/)) untuk mengaktifkan fitur analisis AI.

---

## Cara Menjalankan Proyek (Windows PowerShell)

### Opsi 1: Menjalankan Secara Lokal (Web Mode)

Buka dua terminal PowerShell dari folder utama proyek.

#### 1. Jalankan Backend
```powershell
cd backend
py -3 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements-dev.txt
Copy-Item .env.example .env
# Buka backend\.env lalu isi GOOGLE_API_KEY Anda (atau atur nanti lewat menu Pengaturan di aplikasi)
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

> Jika PowerShell memblokir aktivasi *virtual environment*, jalankan perintah berikut terlebih dahulu di terminal yang sama:
> `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass`

Pastikan backend berjalan dengan membuka `http://127.0.0.1:8000/api/health`.

#### 2. Jalankan Frontend
```powershell
cd frontend
npm install
npm run dev
```

Buka alamat lokal yang ditampilkan Vite (biasanya `http://localhost:5173`).

---

### Opsi 2: Menjalankan Aplikasi Desktop (Electron)

Electron akan menjalankan dan menghentikan backend Python secara otomatis.

```powershell
cd frontend
npm install
npm run build
cd ..\desktop
npm install
npm run dev
```

#### Membuat Installer Windows (`.exe`)
```powershell
cd desktop
npm run dist:win
```
Hasil *build* installer NSIS dan versi *portable* akan tersimpan di folder `desktop/dist/`. Pada mode terpaket, pengaturan API Key disimpan secara lokal di `%APPDATA%\AI Psychotest Assistant\.env`.

---

## Konfigurasi & Keamanan

- Simpan `GOOGLE_API_KEY` hanya di `backend/.env` (atau melalui menu **Pengaturan** di dalam aplikasi). Jangan pernah menaruh API Key di kode frontend atau mengunggah berkas `.env` ke repositori.
- Berkas `.env` sudah dikecualikan di `.gitignore` agar kredensial tetap aman.
- Gambar dan teks soal hanya dikirim ke Google Gemini setelah pengguna mengonfirmasi **Mode Latihan** dan menyetujui pengiriman data.

---

## Pengujian (*Testing*)

### Pengujian Backend
```powershell
cd backend
python -m pytest
```

### Pengujian & Pemeriksaan Frontend
```powershell
cd frontend
npm run build
npm run lint
npm run test
```
