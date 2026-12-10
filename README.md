# AI Psychotest Assistant & ClearCue Teleprompter

**AI Psychotest Assistant & ClearCue Teleprompter** adalah aplikasi lokal terpadu berbasis web dan desktop (**Electron + Python FastAPI Sidecar**) yang menggabungkan dua sistem produktivitas berbasis AI dalam satu jendela aplikasi:

1. **Sistem AI Psychotest Assistant** — Membantu latihan dan pembelajaran soal psikotes maupun tes pengetahuan (verbal, numerik, logika, figural, dan lainnya) melalui tangkap layar langsung (*live screen capture*) atau unggah gambar, ekstraksi teks lokal menggunakan **RapidOCR (ONNX Runtime)**, serta analisis jawaban multimodal langkah demi langkah.
2. **Sistem ClearCue Teleprompter & Live Audio AI Q&A** — *Floating overlay* teleprompter transparan dengan auto-scroll 60fps, editor skrip Markdown multi-dokumen, *Presenter Mode (Click-Through Lock)*, **Privacy Shield** (tersembunyi dari Zoom/Meet/Teams/OBS), serta fitur **Push-to-Listen Live AI Q&A** untuk menangkap pertanyaan suara dari *System Audio* atau mikrofon dan menyajikan poin jawaban ringkas secara *streaming*.

Kedua sistem berbagi konfigurasi **Multi-Provider AI** yang tersinkronisasi penuh (**Google Gemini**, **Groq**, **OpenAI**, **OpenRouter**, dan **Anthropic Claude**) dengan penyimpanan API key terenkripsi melalui **OS `safeStorage`**.

> **Catatan Penggunaan:** Aplikasi ini ditujukan khusus untuk **keperluan latihan, presentasi, dan pembelajaran mandiri**, bukan untuk digunakan secara tidak sah pada ujian atau asesmen resmi yang melarang alat bantu.

---

## Tangkapan Layar Setiap Sistem

### 1. Sistem Psychotest — Mode Unggah Gambar (Analisis Soal Figural)
Menampilkan pratinjau gambar soal yang diunggah, ekstraksi OCR lokal beserta persentase keyakinan, klasifikasi jenis soal, serta jawaban dan penjelasan langkah demi langkah dari AI.

![Sistem Psychotest - Mode Unggah Gambar](docs/images/screenshot-unggah-gambar.jpg)

### 2. Sistem Psychotest — Mode Bagikan Layar / Pratinjau Langsung (Analisis Soal Verbal)
Menampilkan pratinjau tangkapan layar secara langsung (*live preview*), tombol **Ambil & Jawab** untuk menangkap *frame* layar aktif, pembacaan OCR lokal, serta hasil jawaban otomatis.

![Sistem Psychotest - Mode Bagikan Layar](docs/images/screenshot-bagikan-layar.jpg)

### 3. Sistem Konfigurasi AI Multi-Provider & Privacy Shield Terpadu
Satu menu pengaturan terpusat yang mendukung 5 penyedia AI (**Google Gemini**, **Groq**, **OpenAI**, **OpenRouter**, **Anthropic Claude**), pemilihan model preset maupun kustom, penghapusan/penggantian API key instan, serta fitur **Privacy Shield**.

![Sistem Pengaturan AI & Privasi Terpadu](docs/images/screenshot-pengaturan-ai.png)

### 4. Sistem ClearCue Teleprompter — Pembaca Skrip & Auto-Scroll Overlay
Mode *floating overlay* di bagian atas layar (sejajar arah pandang kamera) lengkap dengan kontrol pemutaran auto-scroll, kecepatan gulir (`px/detik`), ukuran huruf, opasitas jendela, status **Shielded**, editor skrip, dan kunci *Click-Through*.

![Sistem ClearCue Teleprompter - Pembaca Skrip](docs/images/screenshot-teleprompter-script.png)

### 5. Sistem Teleprompter — Push-to-Listen Live Audio AI Q&A
Menangkap ucapan dari *System Audio* (suara lawan bicara di rapat/wawancara) maupun mikrofon, mentranskripsikan pertanyaan secara otomatis, lalu menampilkan 3–4 poin jawaban padat (**Answer Q**) atau rangkuman beserta saran pertanyaan balik (**Summarize + Ask**).

![Sistem Teleprompter - Live Audio AI Q&A](docs/images/screenshot-teleprompter-live-qa.png)

### 6. Sistem Teleprompter — Pengaturan AI Terenkripsi (`safeStorage`) & Konteks Pembicara
Panel konfigurasi langsung di dalam Teleprompter yang tersinkronisasi dua arah dengan mode Psychotest, dilengkapi pengaturan sumber audio, bahasa jawaban, serta catatan latar belakang/CV pembicara agar jawaban AI relevan dengan pengalaman pengguna.

![Sistem Teleprompter - Pengaturan AI & Konteks CV](docs/images/screenshot-teleprompter-settings.png)

---

## Fitur Utama

### Mode Psychotest Assistant
- **Bagikan Layar (*Live Screen Capture*)**: Pilih layar penuh atau jendela aplikasi tertentu dengan pratinjau langsung tanpa harus bolak-balik mengambil *screenshot* manual.
- **Unggah Gambar (*Upload Screenshot*)**: Analisis berkas gambar soal lokal (`PNG`, `JPG/JPEG`, `WEBP` hingga 10 MB).
- **OCR Lokal Tanpa Kuota API**: Menggunakan **RapidOCR (`rapidocr-onnxruntime`)** yang berjalan 100% lokal di perangkat.
- **Mode Jawab Otomatis & Peninjauan Teks**: Mendukung pengiriman otomatis gambar + teks ke AI maupun koreksi teks manual sebelum dianalisis.
- **Analisis Multimodal (Gambar + Teks)**: Membaca pola visual figural, tabel, grafik, dan pilihan jawaban langsung dari gambar layar.

### Mode ClearCue Teleprompter & Live AI Q&A
- **Perpindahan Mode Instan (`Ctrl + Shift + M`)**: Berpindah mulus antara jendela kerja **Psychotest** dan *floating overlay* **Teleprompter** dalam satu aplikasi.
- **Auto-Scroll Halus & Garis Panduan Baca**: Kecepatan gulir (`10–200 px/detik`), ukuran font (`14–36 px`), margin horizontal, dan transparansi jendela (`25%–100%`) dapat diatur langsung.
- **Editor Skrip Markdown Multi-Dokumen**: Buat, ubah, simpan, dan kelola banyak naskah presentasi dengan format judul, *bold*, *italic*, dan daftar poin.
- **Push-to-Listen Live AI Q&A (`Ctrl + Shift + A`)**: Rekam pertanyaan dari *System Audio Loopback* (Windows) atau *Microphone*, transkripsikan menggunakan penyedia AI yang aktif, dan tampilkan poin jawaban secara *streaming*.
- **Dua Mode Respons AI Q&A**: **Answer Q** (poin jawaban singkat siap baca) dan **Summarize + Ask** (ringkasan penjelasan lawan bicara + rekomendasi pertanyaan lanjutan, termasuk rangkuman seluruh sesi).
- **Presenter Mode / Click-Through Lock (`Ctrl + Shift + L`)**: Mengunci jendela Teleprompter agar semua klik mouse menembus ke aplikasi di bawahnya, dilengkapi tombol *hover* **Unlock** cepat di sudut kanan atas.
- **Privacy Shield (`setContentProtection`)**: Menyembunyikan jendela aplikasi dari tangkap layar dan *screen sharing* (Zoom, Google Meet, Microsoft Teams, OBS).

### Dukungan Multi-Provider AI Terpadu
Cukup pilih satu penyedia AI pada menu pengaturan, masukkan API key penyedia tersebut, dan pilih modelnya — konfigurasi otomatis aktif di Psychotest maupun Teleprompter:
- **Google Gemini** (`gemini-3.5-flash-lite`, `gemini-2.5-flash-lite`, `gemini-2.5-flash`, `gemini-2.5-pro`, atau model kustom) — mendukung analisis gambar multimodal sekaligus transkripsi audio *native*.
- **Groq** (`Llama 4 Scout 17B Vision`, `Llama 4 Maverick 17B Vision`, `Llama 3.3 70B Versatile`, `Qwen 3 32B`, + Groq Whisper STT).
- **OpenAI** (`gpt-4.1-mini`, `gpt-4o-mini`, `gpt-4.1`, + OpenAI Whisper STT).
- **OpenRouter** (`google/gemini-2.5-flash`, `meta-llama/llama-4-scout`, `qwen/qwen2.5-vl-72b-instruct`, `openai/gpt-4o-mini`, dll.).
- **Anthropic Claude** (`claude-3-5-haiku-latest`, `claude-sonnet-4-20250514`).

---

## Alur Kerja Sistem

### A. Alur Sistem Psychotest
```mermaid
flowchart LR
    A["Pengguna"] --> B{"Sumber Soal"}
    B -->|Bagikan Layar| C["Tangkap Frame Layar"]
    B -->|Unggah Gambar| D["Pilih Berkas Gambar"]
    C --> E["Backend FastAPI (Validasi Gambar)"]
    D --> E
    E --> F["RapidOCR Lokal (Ekstraksi Teks)"]
    F --> G{"Jawab Otomatis Aktif?"}
    G -->|Tidak| H["Tinjau / Edit Teks Soal"]
    H --> I["Kirim Teks + Gambar ke Penyedia AI"]
    G -->|Ya| I
    I --> J["Tampilkan Jenis Soal, Jawaban & Penjelasan"]
```

### B. Alur Sistem Teleprompter & Live Audio AI Q&A
```mermaid
flowchart LR
    A["Tekan Listen / Ctrl+Shift+A"] --> B["Rekam System Audio / Mikrofon"]
    B --> C["Transkripsi Suara (Penyedia AI Aktif)"]
    C --> D{"Pilih Mode Tugas"}
    D -->|Answer Q| E["Streaming Poin Jawaban + Konteks CV"]
    D -->|Summarize + Ask| F["Ringkasan Poin Utama + Pertanyaan Balik"]
    E --> G["Tampil di Floating Overlay (Privacy Shield)"]
    F --> G
```

---

## Struktur Proyek

```text
AiPsychotestAssistant/
├── backend/                              # Server API lokal (FastAPI, RapidOCR, Multi-Provider LLM)
│   ├── app/
│   │   ├── main.py                       # Endpoint REST API (/api/health, /api/settings, /api/questions/*)
│   │   ├── config.py                     # Manajemen konfigurasi .env & multi-provider API key
│   │   ├── schemas/
│   │   │   └── questions.py              # Skema validasi request & response Pydantic
│   │   └── services/
│   │       ├── image_validation.py       # Validasi format, ukuran, dan resolusi gambar
│   │       ├── ocr.py                    # Ekstraksi teks lokal berbasis RapidOCR (ONNX)
│   │       └── llm.py                    # Integrasi Gemini, Groq, OpenAI, OpenRouter, & Anthropic
│   ├── tests/                            # Unit & API tests backend (Pytest)
│   ├── sidecar.py                        # Entry point backend sidecar untuk mode Desktop
│   ├── requirements.txt                  # Dependensi utama Python
│   ├── requirements-dev.txt              # Dependensi pengembangan & pengujian Python
│   └── .env.example                      # Contoh berkas konfigurasi environment
├── frontend/                             # Antarmuka pengguna terpadu (React 19 + TypeScript + Vite + Tailwind)
│   ├── src/
│   │   ├── api/                          # Klien HTTP lokal & katalog penyedia AI terpadu (settings.ts)
│   │   ├── components/
│   │   │   ├── ScreenPickerModal.tsx     # Pemilih jendela/layar di mode Desktop
│   │   │   ├── SettingsModal.tsx         # Modal Pengaturan AI & Privasi terpadu
│   │   │   └── teleprompter/             # Komponen sistem ClearCue Teleprompter
│   │   │       ├── TeleprompterWorkspace.tsx
│   │   │       ├── ControlBar.tsx
│   │   │       ├── PrompterView.tsx
│   │   │       ├── ScriptEditor.tsx
│   │   │       ├── AiSettingsDrawer.tsx
│   │   │       └── StatusBadge.tsx
│   │   ├── hooks/                        # Custom hooks (useScreenCapture, useAudioCapture, useAutoScroll)
│   │   ├── schemas/                      # Validasi respons API di sisi frontend
│   │   ├── store/                        # State management Zustand (useTeleprompterStore)
│   │   ├── styles/                       # Styling khusus overlay Teleprompter
│   │   ├── types/                        # Definisi tipe TypeScript (clearcue.ts, desktop.d.ts)
│   │   └── App.tsx                       # Shell utama penggabung mode Psychotest & Teleprompter
│   └── package.json
├── desktop/                              # Aplikasi Desktop Windows (Electron + electron-builder)
│   ├── src/
│   │   ├── main.cjs                      # Proses utama Electron, manajemen jendela, tray, IPC, & sidecar
│   │   ├── preload.cjs                   # Context bridge aman (desktopApi & clearCueAPI)
│   │   ├── aiService.cjs                 # Layanan transkripsi audio & streaming LLM multi-provider
│   │   ├── store.cjs                     # Penyimpanan pengaturan & enkripsi API key (OS safeStorage)
│   │   └── shortcuts.cjs                 # Registrasi pintasan keyboard global
│   ├── scripts/
│   │   └── build-backend.ps1             # Skrip bundling backend Python dengan PyInstaller
│   └── package.json
└── docs/
    └── images/                           # Tangkapan layar dokumentasi setiap sistem
        ├── screenshot-unggah-gambar.jpg
        ├── screenshot-bagikan-layar.jpg
        ├── screenshot-pengaturan-ai.png
        ├── screenshot-teleprompter-script.png
        ├── screenshot-teleprompter-live-qa.png
        └── screenshot-teleprompter-settings.png
```

---

## Persyaratan Sistem

- **Sistem Operasi**: Windows 10 / 11 (64-bit direkomendasikan untuk fitur Desktop, *System Audio Loopback*, dan *Privacy Shield*)
- **Node.js**: versi `20.19+` atau `22.12+`
- **Python**: versi `3.10+`
- **API Key Penyedia AI** (pilih salah satu sesuai kebutuhan):
  - **Google Gemini** — [Google AI Studio](https://aistudio.google.com/apikey) (*tersedia Free Tier*)
  - **Groq** — [Groq Console](https://console.groq.com/keys) (*tersedia Free Tier*)
  - **OpenRouter** — [OpenRouter Keys](https://openrouter.ai/keys)
  - **OpenAI** — [OpenAI Platform](https://platform.openai.com/api-keys)
  - **Anthropic Claude** — [Anthropic Console](https://console.anthropic.com/)

---

## Instalasi & Cara Menjalankan

### Opsi 1: Unduh Installer `.exe` / Portable dari GitHub Releases (Tanpa `git clone`)
Cara paling mudah untuk pengguna Windows — **tidak perlu menginstal Python, Node.js, maupun Git**:

1. Buka halaman **[GitHub Releases](https://github.com/bastianstyle/AiPsychotestAssistant/releases)**.
2. Unduh salah satu berkas berikut pada bagian **Assets**:
   - **`AI Psychotest Assistant Setup 0.1.0.exe`** — Installer standar Windows (membuat *shortcut* Desktop & Start Menu).
   - **`AI Psychotest Assistant 0.1.0.exe`** — Versi **Portable** (langsung klik dua kali untuk menjalankan tanpa instalasi).
3. *(Jika muncul peringatan Windows SmartScreen **"Windows protected your PC"**, klik **More info** lalu klik **Run anyway**).*
4. Setelah aplikasi terbuka, klik tombol **Pengaturan** untuk memilih penyedia AI dan memasukkan API Key Anda.

---

### Opsi 2: Menjalankan dari Kode Sumber — Aplikasi Desktop Terpadu (`git clone`)
Mode Desktop dari kode sumber untuk pengembangan penuh (Psychotest, Teleprompter *floating overlay*, *Privacy Shield*, *Click-Through Lock*, *System Audio Loopback*, dan *Python sidecar* otomatis).

1. **Clone repositori (atau unduh ZIP dari GitHub):**
   ```powershell
   git clone https://github.com/bastianstyle/AiPsychotestAssistant.git
   cd AiPsychotestAssistant
   ```

2. **Siapkan *virtual environment* Python pada folder `backend` (cukup sekali di awal):**
   ```powershell
   cd backend
   py -3 -m venv .venv
   .\.venv\Scripts\Activate.ps1
   python -m pip install -r requirements-dev.txt
   Copy-Item .env.example .env
   ```
   > Jika PowerShell memblokir eksekusi skrip aktivasi, jalankan terlebih dahulu:
   > `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass`

3. **Build antarmuka frontend dan jalankan aplikasi Desktop Electron:**
   ```powershell
   cd ..\frontend
   npm install
   npm run build

   cd ..\desktop
   npm install
   npm run dev
   ```
   Electron akan otomatis menyalakan backend FastAPI lokal dan membuka jendela aplikasi terpadu.

---

### Opsi 3: Menjalankan melalui Browser (Web Mode)
Cocok untuk pengembangan antarmuka cepat menggunakan *hot-reload* Vite. Buka dua terminal PowerShell:

**Terminal 1 — Backend FastAPI:**
```powershell
cd backend
.\.venv\Scripts\Activate.ps1
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

**Terminal 2 — Frontend Vite:**
```powershell
cd frontend
npm install
npm run dev
```
Buka alamat lokal yang muncul di terminal (umumnya `http://localhost:5173`).

---

### Membuat Installer Desktop Windows (`.exe`)
Untuk membundel frontend, backend Python (via PyInstaller), dan Electron menjadi installer mandiri (`.exe` NSIS & versi *portable*):

```powershell
cd desktop
npm run dist:win
```
Berkas hasil *build* akan tersimpan di direktori `desktop/dist/`.

---

## Panduan Cara Penggunaan

### 1. Mengatur Penyedia AI & API Key (Tersinkronisasi)
1. Klik tombol **Pengaturan** di kanan atas mode **Psychotest** (atau tombol **AI** pada toolbar mode **Teleprompter**).
2. Pilih **Penyedia AI** yang diinginkan (*Google Gemini*, *Groq*, *OpenAI*, *OpenRouter*, atau *Anthropic Claude*). Penyedia yang sudah memiliki API key aktif akan ditandai dengan centang (`✓`).
3. Masukkan **API Key** untuk penyedia tersebut, lalu pilih **Model** dari daftar preset (atau pilih *Model kustom lainnya…*).
4. Klik **Simpan**. Pengaturan ini otomatis berlaku untuk analisis soal di Psychotest sekaligus fitur *Live AI Q&A* di Teleprompter. Untuk mengganti atau menghapus key, cukup klik tombol **Hapus** di samping kolom key.

### 2. Menggunakan Sistem Psychotest Assistant
- **Lewat Bagikan Layar**:
  1. Pilih tab **Bagikan Layar**, lalu klik **Pilih Layar** dan tentukan jendela atau layar yang menampilkan latihan soal.
  2. Centang **Jawab otomatis dari layar** apabila ingin soal langsung dianalisis begitu cuplikan diambil.
  3. Klik **Ambil & Jawab** setiap kali berpindah ke soal berikutnya. Hasil OCR, klasifikasi soal, jawaban, dan penjelasan akan tampil di kartu **Hasil**.
  4. Gunakan tombol **Lock** (`Ctrl + Shift + L`) jika ingin menjaga jendela Psychotest tetap berada di atas layar (*always-on-top*) selagi mengklik browser di belakangnya.
- **Lewat Unggah Gambar**:
  1. Pilih tab **Unggah Gambar**, klik **Pilih Gambar**, lalu unggah tangkapan layar soal (`PNG`, `JPG`, `WEBP`).
  2. Tinjau atau perbaiki teks hasil OCR bila diperlukan, lalu klik tombol analisis untuk melihat pembahasan.

### 3. Menggunakan Sistem ClearCue Teleprompter & Live AI Q&A
1. Klik tombol **Teleprompter** di bagian kiri atas (atau tekan `Ctrl + Shift + M`) untuk beralih ke jendela *floating overlay*.
2. **Membaca & Mengelola Skrip**:
   - Klik **Scripts** untuk membuka editor skrip Markdown, menambah naskah baru, atau memilih naskah aktif.
   - Klik **Play** (`Ctrl + Shift + Space`) untuk memulai auto-scroll dan atur kecepatan gulir (`-` / `+`), ukuran teks (`A-` / `A+`), serta opasitas sesuai kenyamanan baca.
3. **Menggunakan Live Audio AI Q&A**:
   - Buka panel **AI** untuk memilih **Sumber Audio** (`System Audio` untuk menangkap suara penanya dari aplikasi meeting, atau `Microphone` untuk suara dari mikrofon) dan mengisi **Konteks Pembicara / Catatan CV** (opsional).
   - Klik tombol **Listen** (atau tekan `Ctrl + Shift + A`) saat lawan bicara mulai mengajukan pertanyaan, lalu tekan kembali `Ctrl + Shift + A` setelah selesai berbicara.
   - Jawaban poin demi poin akan muncul otomatis pada tab **AI Q&A**. Anda dapat berpindah antara **Answer Q** (jawaban langsung) dan **Summarize + Ask** (ringkasan penjelasan + ide pertanyaan balik).
4. **Mengaktifkan Mode Presentasi & Privasi**:
   - Pastikan lencana **Shielded** aktif agar overlay tidak ikut terekam saat melakukan *share screen*.
   - Klik **Lock** (`Ctrl + Shift + L`) agar jendela tidak menghalangi klik mouse. Untuk membuka kunci kembali, arahkan kursor ke tombol **Unlock** di pojok kanan atas overlay atau tekan `Ctrl + Shift + L`.

---

## Pintasan Keyboard Global (Mode Desktop)

| Pintasan | Fungsi |
| :--- | :--- |
| `Ctrl + Shift + M` | Beralih instan antara mode **Psychotest** dan **Teleprompter** |
| `Ctrl + Shift + H` | Menampilkan atau menyembunyikan jendela aplikasi ke *System Tray* |
| `Ctrl + Shift + L` | Mengaktifkan / menonaktifkan **Click-Through Lock** (*Presenter Mode*) |
| `Ctrl + Shift + Space` | **Play / Pause** auto-scroll skrip Teleprompter |
| `Ctrl + Shift + A` | Memulai / menghentikan perekaman **Push-to-Listen Live AI Q&A** |
| `Ctrl + Shift + Up / Down` | Menggeser posisi bacaan skrip ke atas / bawah secara manual |
| `Ctrl + Shift + Plus / -` | Menambah / mengurangi kecepatan auto-scroll secara langsung |

---

## Pengujian & Keamanan

### Menjalankan Pengujian
```powershell
# Unit & API tests Backend
cd backend
python -m pytest

# Linting, Unit tests, & Production build Frontend
cd ..\frontend
npm run lint
npm run test
npm run build
```

### Prinsip Keamanan Kredensial
- Pada mode Desktop, seluruh API key dienkripsi menggunakan **`safeStorage` tingkat sistem operasi** (DPAPI pada Windows) dan tidak pernah disimpan di kode sumber maupun repositori.
- Berkas `backend/.env` telah dikecualikan melalui `.gitignore` agar kunci rahasia tidak ikut terunggah ke GitHub.

---


