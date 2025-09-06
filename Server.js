import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';
import fetch from 'node-fetch'; // pastikan sudah install: npm install node-fetch

// --- Setup path ---
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const upload = multer({ dest: 'uploads/' });
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// ------------------
// Routing halaman
// ------------------
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'Beranda', 'Beranda.html'));
});

app.get('/Kalender', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'Kalender', 'Kalender.html'));
});

app.get('/ChatAI', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'ChatAI', 'ChatAI.html')); // typo fix
});

app.get('/Media', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'Media', 'Media.html'));
});

// ------------------
// Fungsi panggil Gemini (non-stream)
// ------------------
async function callGemini(prompt) {
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/google/gemini-2.5-pro-exp-03-25:generateContent?key=${process.env.GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [{ text: prompt }]
            }
          ]
        })
      }
    );

    console.log("STATUS:", response.status);
    const data = await response.json();
    console.log("RAW RESPONSE:", data);

    return data?.candidates?.[0]?.content?.parts?.[0]?.text || '[Bot tidak memberikan jawaban]';
  } catch (err) {
    console.error('Gemini API Error:', err);
    return '[Terjadi kesalahan saat memproses permintaan]';
  }
}

// ------------------
// API Chat teks
// ------------------
app.post('/api/chat', async (req, res) => {
  const { message = '' } = req.body;
  const reply = await callGemini(message);
  res.json({ reply });
});

// ------------------
// API Upload gambar (Gemini Vision)
// ------------------
app.post('/api/upload', upload.single('chart'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'File tidak diterima' });
  const filePath = req.file.path;

  try {
    const imageData = fs.readFileSync(filePath);
    const base64Image = imageData.toString('base64');

    const prompt = "Analisis chart ini: berikan Support/Resistance, Entry, SL, TP, Risk:Reward, dan arah trading (BUY/SELL) sesuai pola, SMC, ICT.";

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/google/gemini-2.5-pro-exp-03-25:generateContent?key=${process.env.GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { text: prompt },
                {
                  inline_data: {
                    mime_type: 'image/png',
                    data: base64Image
                  }
                }
              ]
            }
          ]
        })
      }
    );

    fs.unlinkSync(filePath); // hapus file setelah diproses

    const data = await response.json();
    console.log("VISION RAW:", data);

    const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text || '[Bot tidak memberikan jawaban]';

    res.json({ reply });
  } catch (err) {
    try { fs.unlinkSync(filePath); } catch (e) {}
    console.error("UPLOAD ERROR:", err);
    res.status(500).json({ error: 'Gagal memproses gambar.' });
  }
});

// ------------------
// Jalankan HTTP + WebSocket server
// ------------------
const server = app.listen(PORT, () => {
  console.log(`✅ Server jalan di http://localhost:${PORT}`);
});

const wss = new WebSocketServer({ server });

wss.on('connection', (ws) => {
  console.log('🔌 Client WebSocket terhubung');

  ws.on('message', async (msg) => {
    const userPrompt = msg.toString();
    console.log('👤 Prompt dari user:', userPrompt);

    try {
      const reply = await callGemini(userPrompt);
      ws.send(JSON.stringify({ type: 'final', text: reply }));
    } catch (err) {
      console.error('❌ WebSocket Error:', err);
      ws.send('[ERROR]');
    }
  });
});
