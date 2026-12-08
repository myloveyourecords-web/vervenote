import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, LiveServerMessage, Modality, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '35mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, hasGeminiKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  // Pre-recorded / uploaded / offline-queued audio transcription via gemini-3.5-transcribe
  app.post('/api/transcribe', async (req, res) => {
    try {
      const { audioBase64, mimeType, language } = req.body as {
        audioBase64?: string;
        mimeType?: string;
        language?: string;
      };

      if (!audioBase64 || !mimeType) {
        res.status(400).json({ error: 'Missing audioBase64 or mimeType.' });
        return;
      }

      const ai = getAiClient();
      const langInstruction =
        language && language !== 'auto'
          ? `The spoken language is expected to be ${language}. Transcribe verbatim in that language with natural punctuation and paragraph breaks. Do not translate.`
          : 'Automatically detect the spoken language(s) and transcribe verbatim in the original language(s) with natural punctuation and paragraph breaks. Do not translate.';

      // Primary: latest Gemini Flash model (gemini-4-hydrogen) for fast multimodal transcription
      let response;
      try {
        response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: audioBase64,
                },
              },
              {
                text: `${langInstruction} Return only the transcribed text.`,
              },
            ],
          },
        });
      } catch (flashErr) {
        console.warn('Transcription with gemini-4-hydrogen fell back to gemini-3.5-transcribe:', flashErr);
        response = await ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: audioBase64,
                },
              },
              {
                text: `${langInstruction} Return only the transcribed text.`,
              },
            ],
          },
        });
      }

      res.json({ text: (response.text ?? '').trim() });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Transcription failed.';
      console.error('Error in /api/transcribe:', error);
      res.status(500).json({ error: message });
    }
  });

  // Transcript cleanup, summary, or multi-language translation via gemini-4-hydrogen
  app.post('/api/refine', async (req, res) => {
    try {
      const { text, mode, targetLanguage, sourceLanguage } = req.body as {
        text?: string;
        mode?: 'cleanup' | 'summarize' | 'translate';
        targetLanguage?: string;
        sourceLanguage?: string;
      };

      if (!text || !text.trim()) {
        res.status(400).json({ error: 'Transcript text is empty.' });
        return;
      }

      const ai = getAiClient();
      let systemInstruction = '';
      let prompt = '';

      if (mode === 'cleanup') {
        systemInstruction =
          'You are a precision copy editor for voice dictation. Restore natural punctuation, capitalization, paragraph breaks, and remove filler stutters (like "um", "uh") while preserving the speaker\'s exact wording, meaning, and original language. Output only the cleaned text.';
        prompt = sourceLanguage && sourceLanguage !== 'auto'
          ? `Language hint: ${sourceLanguage}\n\nTranscript:\n${text}`
          : text;
      } else if (mode === 'summarize') {
        systemInstruction =
          'You create crisp, structured notes from voice transcripts. Output plain markdown with a 2-sentence overview followed by bulleted key takeaways and action items (if any). Match the language of the transcript unless requested otherwise.';
        prompt = text;
      } else if (mode === 'translate') {
        if (!targetLanguage) {
          res.status(400).json({ error: 'Target language is required for translation.' });
          return;
        }
        systemInstruction = `You are a native-level translator. Translate the following transcript accurately into ${targetLanguage}, preserving tone, formatting, and paragraph structure. Output only the translated text.`;
        prompt = text;
      } else {
        res.status(400).json({ error: 'Invalid refinement mode.' });
        return;
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      res.json({ result: (response.text ?? '').trim() });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Refinement failed.';
      console.error('Error in /api/refine:', error);
      res.status(500).json({ error: message });
    }
  });

  const server = http.createServer(app);

  // WebSocket server for real-time live audio transcription via gemini-3.5-transcribe-live
  const wss = new WebSocketServer({ noServer: true });

  wss.on('connection', async (clientWs: WebSocket, req: http.IncomingMessage) => {
    const reqUrl = new URL(req.url ?? '/ws/transcribe', `http://${req.headers.host ?? 'localhost'}`);
    const langParam = reqUrl.searchParams.get('lang') ?? 'auto';
    const languageCodes = langParam && langParam !== 'auto' ? [langParam] : [];

    let session: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
    let isClosed = false;

    try {
      const ai = getAiClient();
      session = await ai.live.connect({
        model: 'gemini-3.5-transcribe-live',
        config: {
          responseModalities: [Modality.TEXT],
          inputAudioTranscription: {
            languageCodes,
          },
        },
        callbacks: {
          onopen: () => {
            if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ type: 'ready' }));
            }
          },
          onmessage: (message: LiveServerMessage) => {
            if (isClosed || clientWs.readyState !== WebSocket.OPEN) return;
            const content = message.serverContent;
            if (content?.interimInputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  type: 'interim',
                  text: content.interimInputTranscription.text,
                })
              );
            }
            if (content?.inputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  type: 'final',
                  text: content.inputTranscription.text,
                })
              );
            }
          },
          onerror: (err: unknown) => {
            console.error('Gemini Live transcription error:', err);
            if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(
                JSON.stringify({
                  type: 'error',
                  message: err instanceof Error ? err.message : 'Live transcription stream error.',
                })
              );
            }
          },
          onclose: () => {
            if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ type: 'closed' }));
            }
          },
        },
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to connect live transcription.';
      console.error('Failed to initialize Gemini Live session:', error);
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify({ type: 'error', message: msg }));
        clientWs.close();
      }
      return;
    }

    clientWs.on('message', (raw) => {
      if (isClosed || !session) return;
      try {
        const parsed = JSON.parse(raw.toString()) as { audio?: string };
        if (parsed.audio) {
          session.sendRealtimeInput({
            audio: {
              data: parsed.audio,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
        }
      } catch (err) {
        console.error('Invalid WebSocket audio payload:', err);
      }
    });

    clientWs.on('close', () => {
      isClosed = true;
      if (session) {
        try {
          session.close();
        } catch {
          // ignore close errors
        }
        session = null;
      }
    });
  });

  server.on('upgrade', (req, socket, head) => {
    const pathname = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`).pathname;
    if (pathname === '/ws/transcribe') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server },
        ws: { server },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`VerveNote server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
