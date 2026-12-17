require("dotenv").config();

const express = require("express");
const multer = require("multer");
const fs = require("fs");
const fsp = fs.promises;
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const { execFile } = require("child_process");
const { promisify } = require("util");
const ffmpeg = require("ffmpeg-static");
const http = require("http");
const { Server } = require("socket.io");

const execFileAsync = promisify(execFile);
const app = express();
app.set("trust proxy", 1);
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: false },
});
const port = process.env.PORT || 3000;
const sessionCookie = "mj_session";
const sessionDurationMs = 8 * 60 * 60 * 1000;
const loginAttempts = new Map();
const rooms = new Map();
const processingJobs = new Map();
let activeProcessingJobId = null;
const defaultPythonPath =
  "C:\\Users\\pensa\\AppData\\Local\\Programs\\Python\\Python312\\python.exe";
const uploadDir = path.join(__dirname, "uploads");
const outputDir = path.join(__dirname, "outputs");

fs.mkdirSync(uploadDir, { recursive: true });
fs.mkdirSync(outputDir, { recursive: true });

const upload = multer({
  dest: uploadDir,
  limits: { fileSize: 4 * 1024 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    cb(null, /\.(mp4|mov|mkv|avi|webm)$/i.test(file.originalname));
  },
});

app.use(express.json({ limit: "1mb" }));

function readCookie(request, name) {
  const cookies = request.headers.cookie || "";
  const entry = cookies.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : "";
}

function securitySettingsReady() {
  return Boolean(
    process.env.APP_PASSWORD &&
    process.env.APP_PASSWORD.length >= 16 &&
    process.env.SESSION_SECRET &&
    process.env.SESSION_SECRET.length >= 32
  );
}

function signSession(expiration) {
  return crypto
    .createHmac("sha256", process.env.SESSION_SECRET)
    .update(String(expiration))
    .digest("base64url");
}

function hasValidSession(request) {
  if (!securitySettingsReady()) return false;
  const [expirationText, suppliedSignature] = readCookie(request, sessionCookie).split(".");
  const expiration = Number(expirationText);
  if (!Number.isSafeInteger(expiration) || expiration <= Date.now() || !suppliedSignature) {
    return false;
  }
  const expected = signSession(expiration);
  const suppliedBuffer = Buffer.from(suppliedSignature);
  const expectedBuffer = Buffer.from(expected);
  return suppliedBuffer.length === expectedBuffer.length &&
    crypto.timingSafeEqual(suppliedBuffer, expectedBuffer);
}

function isPublicPath(pathname) {
  return [
    "/login.html",
    "/login.js",
    "/styles.css",
    "/guest.html",
    "/guest.js",
    "/api/login",
    "/api/logout",
  ].includes(pathname);
}

app.use((req, res, next) => {
  if (isPublicPath(req.path)) return next();
  if (hasValidSession(req)) return next();
  if (req.path.startsWith("/api/") || req.path.startsWith("/outputs/")) {
    res.status(401).json({ error: "Entre na sua conta para continuar." });
    return;
  }
  res.redirect("/login.html");
});

app.post("/api/login", (req, res) => {
  if (!securitySettingsReady()) {
    res.status(503).json({
      error: "Acesso fechado. Configure APP_PASSWORD (16+ caracteres) e SESSION_SECRET (32+ caracteres) no servidor.",
    });
    return;
  }

  const now = Date.now();
  const key = req.ip || req.socket.remoteAddress || "unknown";
  const attempts = loginAttempts.get(key);
  if (attempts && attempts.resetAt > now && attempts.count >= 5) {
    res.status(429).json({ error: "Muitas tentativas. Aguarde 15 minutos e tente novamente." });
    return;
  }

  const supplied = typeof req.body.password === "string" ? req.body.password : "";
  const suppliedHash = crypto.createHash("sha256").update(supplied).digest();
  const expectedHash = crypto.createHash("sha256").update(process.env.APP_PASSWORD).digest();
  if (!crypto.timingSafeEqual(suppliedHash, expectedHash)) {
    const current = attempts && attempts.resetAt > now
      ? attempts
      : { count: 0, resetAt: now + 15 * 60 * 1000 };
    current.count += 1;
    loginAttempts.set(key, current);
    res.status(401).json({ error: "Senha incorreta." });
    return;
  }

  loginAttempts.delete(key);
  const expiration = Date.now() + sessionDurationMs;
  const signature = signSession(expiration);
  res.cookie(sessionCookie, `${expiration}.${signature}`, {
    httpOnly: true,
    secure: req.secure,
    sameSite: "strict",
    path: "/",
    maxAge: sessionDurationMs,
  });
  res.json({ ok: true });
});

app.post("/api/logout", (_req, res) => {
  const sessionToken = readCookie(_req, sessionCookie);
  for (const room of rooms.values()) {
    if (!room.hostSocketId) continue;
    const hostSocket = io.sockets.sockets.get(room.hostSocketId);
    if (hostSocket && readCookie(hostSocket.request, sessionCookie) === sessionToken) {
      hostSocket.disconnect(true);
    }
  }
  res.clearCookie(sessionCookie, {
    httpOnly: true,
    secure: _req.secure,
    sameSite: "strict",
    path: "/",
  });
  res.json({ ok: true });
});

app.use(express.static(path.join(__dirname, "public")));
app.use(
  "/outputs",
  (req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cache-Control", "private, no-store");
    next();
  },
  express.static(outputDir)
);

function getPythonPath() {
  if (process.env.PYTHON_PATH) return process.env.PYTHON_PATH;
  return process.platform === "win32" ? defaultPythonPath : "python3";
}

function isWhisperAvailable() {
  if (process.env.WHISPER_ENABLED === "true") return true;
  if (process.env.WHISPER_ENABLED === "false") return false;
  return process.platform === "win32" && fs.existsSync(getPythonPath());
}

app.get("/api/capabilities", (_req, res) => {
  res.json({ captionsAvailable: isWhisperAvailable() });
});

app.post("/api/rooms", (_req, res) => {
  const now = Date.now();
  for (const [id, room] of rooms) {
    if (room.expiresAt <= now) rooms.delete(id);
  }
  const roomId = crypto.randomBytes(24).toString("hex");
  rooms.set(roomId, {
    createdAt: now,
    expiresAt: now + 4 * 60 * 60 * 1000,
    hostSocketId: null,
    guestSocketId: null,
  });
  res.json({ roomId, expiresAt: now + 4 * 60 * 60 * 1000 });
});

app.get("/api/integrations/:platform", (req, res) => {
  const names = {
    facebook: "Facebook",
    instagram: "Instagram",
    youtube: "YouTube",
    tiktok: "TikTok",
    kwai: "Kwai",
  };
  const platform = req.params.platform;
  const name = names[platform];
  if (!name) {
    res.status(400).json({ message: "Plataforma nao reconhecida." });
    return;
  }

  res.json({
    configured: false,
    url: "",
    message:
      `A integracao oficial do ${name} precisa das credenciais OAuth do desenvolvedor. ` +
      "Nenhuma senha sera solicitada pelo MJ Estudio.",
  });
});

async function probeDuration(file) {
  let output = "";
  try {
    const result = await execFileAsync(ffmpeg, ["-i", file, "-f", "null", "-"]);
    output = `${result.stderr || ""}\n${result.stdout || ""}`;
  } catch (error) {
    output = `${error.stderr || ""}\n${error.stdout || ""}`;
  }

  const durationMatch = output.match(/Duration:\s*(\d+):(\d+):([\d.]+)/);
  if (!durationMatch) {
    throw new Error("Nao foi possivel ler a duracao do video.");
  }
  return (
    Number(durationMatch[1]) * 3600 +
    Number(durationMatch[2]) * 60 +
    Number(durationMatch[3])
  );
}

function seconds(value) {
  return Math.max(0, Number(value));
}

async function detectHighlights(file, duration) {
  const candidates = [];

  try {
    const { stdout, stderr } = await execFileAsync(ffmpeg, [
      "-i",
      file,
      "-filter_complex",
      "select='gt(scene,0.35)',metadata=print",
      "-an",
      "-f",
      "null",
      "-",
    ], { maxBuffer: 1024 * 1024 * 10 });
    const output = `${stdout || ""}\n${stderr || ""}`;
    for (const match of output.matchAll(/pts_time:([0-9.]+)/g)) {
      candidates.push(Number(match[1]));
    }
  } catch (_) {}

  try {
    const { stdout, stderr } = await execFileAsync(ffmpeg, [
      "-i",
      file,
      "-af",
      "silencedetect=noise=-35dB:d=0.7",
      "-f",
      "null",
      "-",
    ], { maxBuffer: 1024 * 1024 * 10 });
    const output = `${stdout || ""}\n${stderr || ""}`;
    const segments = [];
    let segmentStart = null;
    for (const line of output.split(/\r?\n/)) {
      const start = line.match(/silence_start:\s*([0-9.]+)/);
      const end = line.match(/silence_end:\s*([0-9.]+)/);
      if (start) {
        if (segmentStart !== null) {
          segments.push([segmentStart, Number(start[1])]);
        } else {
          segments.push([0, Number(start[1])]);
        }
        segmentStart = null;
      }
      if (end) {
        segmentStart = Number(end[1]);
      }
    }
    if (segmentStart !== null) {
      segments.push([segmentStart, duration]);
    }
    for (const [start, end] of segments) {
      if (end - start >= 2) {
        candidates.push(start + (end - start) * 0.5);
      }
    }
  } catch (_) {}

  return candidates
    .filter((value) => Number.isFinite(value) && value > 0 && value < duration)
    .sort((a, b) => a - b)
    .filter((value, index, values) => index === 0 || value - values[index - 1] >= 3);
}

async function transcribeVideo(file, workDir) {
  if (!isWhisperAvailable()) {
    throw new Error("Legendas automaticas ainda nao estao disponiveis nesta hospedagem.");
  }
  const python = getPythonPath();
  const ffmpegDir = path.dirname(ffmpeg);
  const env = {
    ...process.env,
    PATH: `${ffmpegDir};${process.env.PATH || ""}`,
  };
  await execFileAsync(python, [
    "-m",
    "whisper",
    file,
    "--model",
    "tiny",
    "--language",
    "pt",
    "--output_format",
    "json",
    "--output_dir",
    workDir,
  ], { maxBuffer: 1024 * 1024 * 20, env });

  const baseName = path.basename(file);
  const possibleNames = [
    path.join(workDir, `${baseName}.json`),
    path.join(workDir, `${path.parse(baseName).name}.json`),
  ];
  possibleNames.push(...(await fsp.readdir(workDir))
    .filter((name) => name.endsWith(".json"))
    .map((name) => path.join(workDir, name)));

  for (const jsonPath of [...new Set(possibleNames)]) {
    if (!fs.existsSync(jsonPath)) continue;
    const data = JSON.parse(await fsp.readFile(jsonPath, "utf8"));
    return (data.segments || []).map((segment) => ({
      start: Number(segment.start),
      end: Number(segment.end),
      text: String(segment.text || "").trim(),
    }));
  }
  throw new Error("O reconhecimento nao encontrou um arquivo de legenda.");
}

function escapeDrawText(value) {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'")
    .replace(/:/g, "\\:")
    .replace(/%/g, "\\%")
    .replace(/\r?\n/g, " ");
}

async function renderCut(
  input,
  start,
  duration,
  output,
  quality,
  captionSegments = [],
  captionStyle = "classic",
  captionPosition = "bottom",
  beautyMode = "none",
  skinTone = "none",
  voiceMode = "none",
  voiceEffect = "none",
  outputFormat = "vertical"
) {
  const bitrate = quality === "low" ? "900k" : quality === "high" ? "2500k" : "1500k";
  const preset = quality === "low" ? "ultrafast" : quality === "high" ? "fast" : "veryfast";
  const beautyFilters = [];
  if (beautyMode === "natural") {
    beautyFilters.push("gblur=sigma=2:steps=2");
  } else if (beautyMode === "studio") {
    beautyFilters.push("gblur=sigma=3:steps=2");
  }
  if (skinTone === "warm") {
    beautyFilters.push("colorbalance=rs=.06:gs=.02:bs=-.05");
  } else if (skinTone === "cool") {
    beautyFilters.push("colorbalance=rs=-.04:gs=.01:bs=.06");
  }
  const formatFilters = {
    vertical: ["scale=-2:1280", "crop=720:1280"],
    square: ["scale=720:720:force_original_aspect_ratio=increase", "crop=720:720"],
    landscape: ["scale=1280:720:force_original_aspect_ratio=increase", "crop=1280:720"],
  };
  const baseFilter = [
    ...(formatFilters[outputFormat] || formatFilters.vertical),
    "setsar=1",
    "fps=30",
    ...beautyFilters,
  ].join(",");
  const styleOptions =
    captionStyle === "clean"
      ? "fontcolor=white:fontsize=36:font=Arial:borderw=3:bordercolor=black@0.9"
      : captionStyle === "highlight"
        ? "fontcolor=#a7e4ba:fontsize=38:font=Arial:borderw=2:bordercolor=black@0.95:box=1:boxcolor=#0b100d@0.9:boxborderw=14"
        : "fontcolor=white:fontsize=36:font=Arial:borderw=2:bordercolor=black@0.9:box=1:boxcolor=black@0.78:boxborderw=14";
  const position =
    captionPosition === "top"
      ? "y=110"
      : captionPosition === "center"
        ? "y=(h-text_h)/2"
        : "y=h-150";
  const captionFilters = captionSegments
    .filter((segment) => segment.end > start && segment.start < start + duration)
    .map((segment) => {
      const localStart = Math.max(0, segment.start - start);
      const localEnd = Math.min(duration, segment.end - start);
      const text = escapeDrawText(segment.text);
      return (
        `drawtext=text='${text}'` +
        `:${styleOptions}:x=(w-text_w)/2:${position}` +
        `:enable='between(t,${localStart.toFixed(2)},${localEnd.toFixed(2)})'`
      );
    });
  const videoFilter = [baseFilter, ...captionFilters].join(",");
  const audioFilters = [];
  if (voiceMode === "clean") {
    audioFilters.push("highpass=f=80", "lowpass=f=15000", "afftdn=nf=-25");
  } else if (voiceMode === "studio") {
    audioFilters.push(
      "highpass=f=70",
      "lowpass=f=17000",
      "afftdn=nf=-20",
      "acompressor=threshold=-18dB:ratio=3:attack=5:release=80",
      "equalizer=f=3000:t=q:w=1:g=2"
    );
  } else if (voiceMode === "podcast") {
    audioFilters.push(
      "highpass=f=90",
      "lowpass=f=14000",
      "afftdn=nf=-22",
      "acompressor=threshold=-20dB:ratio=4:attack=8:release=100",
      "equalizer=f=120:t=q:w=1:g=-2",
      "equalizer=f=2800:t=q:w=1:g=2"
    );
  }
  if (voiceEffect === "warm") {
    audioFilters.push("aecho=0.7:0.18:45|90:0.18|0.12");
  } else if (voiceEffect === "room") {
    audioFilters.push("aecho=0.8:0.25:70|130:0.20|0.12");
  } else if (voiceEffect === "radio") {
    audioFilters.push(
      "highpass=f=300",
      "lowpass=f=3400",
      "volume=1.8",
      "alimiter=limit=0.95"
    );
  }
  const audioFilter = audioFilters.length > 0
    ? audioFilters.join(",")
    : "anull";

  await execFileAsync(ffmpeg, [
    "-y",
    "-ss",
    start.toFixed(3),
    "-i",
    input,
    "-t",
    duration.toFixed(3),
    "-vf",
    videoFilter,
    "-c:v",
    "libx264",
    "-preset",
    preset,
    "-b:v",
    bitrate,
    "-af",
    audioFilter,
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-movflags",
    "+faststart",
    output,
  ]);
}

async function processVideoJob(job) {
  const { id: jobId, inputPath, jobDir, settings } = job;
  job.status = "processing";
  job.phase = "Preparando video";
  job.progress = 2;
  fs.mkdirSync(jobDir, { recursive: true });

  try {
    const duration = await probeDuration(inputPath);
    if (!Number.isFinite(duration) || duration <= 0) {
      throw new Error("Nao foi possivel ler a duracao do video.");
    }

    const rangeStart = settings.rangeStart === undefined
      ? 0
      : Number(settings.rangeStart);
    const rangeEnd = settings.rangeEnd === undefined
      ? duration
      : Number(settings.rangeEnd);
    if (
      !Number.isFinite(rangeStart) ||
      !Number.isFinite(rangeEnd) ||
      rangeStart < 0 ||
      rangeEnd <= rangeStart ||
      rangeEnd > duration
    ) {
      throw new Error("O inicio e o fim do trecho devem estar dentro da duracao do video.");
    }
    const rangeDuration = rangeEnd - rangeStart;
    const targetSeconds = Math.min(
      60,
      Math.max(15, seconds(settings.cutLength || 15))
    );
    const quality = ["low", "medium", "high"].includes(settings.quality)
      ? settings.quality
      : "low";
    const requestedCount = Math.max(
      1,
      Math.min(12, Math.floor(seconds(settings.cutCount || 3)))
    );
    const outputFormat = ["vertical", "square", "landscape"].includes(settings.outputFormat)
      ? settings.outputFormat
      : "vertical";
    let captionSegments = [];
    if (settings.captionsMode === "whisper") {
      job.phase = "Transcrevendo audio";
      job.progress = 8;
      try {
        captionSegments = await transcribeVideo(inputPath, jobDir);
      } catch (error) {
        throw new Error(`Falha ao gerar legendas: ${error.message}`);
      }
    }

    const count = Math.min(
      requestedCount,
      Math.max(1, Math.floor(rangeDuration / targetSeconds))
    );
    const selectionMode = settings.selectionMode === "balanced" ? "balanced" : "equal";
    let candidateStarts = [];

    if (selectionMode === "balanced") {
      job.phase = "Analisando cenas e audio";
      job.progress = 12;
      const highlights = await detectHighlights(inputPath, duration);
      const highlightsInRange = highlights.filter(
        (highlight) => highlight >= rangeStart && highlight <= rangeEnd
      );
      if (highlightsInRange.length > 0) {
        for (let index = 0; index < count; index += 1) {
          const desiredIndex = Math.floor(
            (index + 0.5) * highlightsInRange.length / count
          );
          candidateStarts.push(
            highlightsInRange[Math.min(desiredIndex, highlightsInRange.length - 1)]
          );
        }
      }
    }

    if (candidateStarts.length < count) {
      const step = rangeDuration / (count + 1);
      candidateStarts = Array.from({ length: count }, (_value, index) =>
        rangeStart + step * (index + 1)
      );
    }

    const cuts = [];
    for (let index = 0; index < count; index += 1) {
      job.phase = `Exportando corte ${index + 1} de ${count}`;
      job.progress = 20 + Math.floor((index / count) * 75);
      const desiredStart = candidateStarts[index] - targetSeconds / 2;
      const desiredDuration = Math.min(targetSeconds, rangeDuration);
      const start = Math.min(
        Math.max(rangeStart, desiredStart),
        Math.max(rangeStart, rangeEnd - desiredDuration)
      );
      const actualDuration = Math.min(desiredDuration, rangeEnd - start);
      const fileName = `corte-${String(index + 1).padStart(2, "0")}.mp4`;
      const output = path.join(jobDir, fileName);
      await renderCut(
        inputPath,
        start,
        actualDuration,
        output,
        quality,
        captionSegments,
        settings.captionStyle || "classic",
        settings.captionPosition || "bottom",
        settings.beautyMode || "none",
        settings.skinTone || "none",
        settings.voiceMode || "none",
        settings.voiceEffect || "none",
        outputFormat
      );
      cuts.push({
        title: `Corte ${index + 1}`,
        start: Number(start.toFixed(2)),
        duration: Number(actualDuration.toFixed(2)),
        file: `/outputs/${jobId}/${fileName}`,
      });
    }

    await fsp.unlink(inputPath).catch(() => {});
    job.status = "done";
    job.phase = "Cortes prontos";
    job.progress = 100;
    job.result = {
      duration: Number(duration.toFixed(2)),
      range: {
        start: Number(rangeStart.toFixed(2)),
        end: Number(rangeEnd.toFixed(2)),
      },
      format: outputFormat,
      cuts,
    };
  } catch (error) {
    await fsp.unlink(inputPath).catch(() => {});
    await fsp.rm(jobDir, { recursive: true, force: true }).catch(() => {});
    job.status = "failed";
    job.phase = "Falha no processamento";
    job.error = error.message || "Falha ao processar o video.";
  } finally {
    if (activeProcessingJobId === jobId) activeProcessingJobId = null;
  }
}

app.post("/api/process", (req, res, next) => {
  upload.single("video")(req, res, (error) => {
    if (!error) return next();
    const statusCode = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    res.status(statusCode).json({
      error: statusCode === 413
        ? "O video excede o limite de envio."
        : error.message,
    });
  });
}, async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: "Envie um video MP4, MOV, MKV, AVI ou WEBM." });
    return;
  }

  if (activeProcessingJobId) {
    await fsp.unlink(req.file.path).catch(() => {});
    res.status(409).json({
      error: "Outro video esta sendo processado. Aguarde a conclusao antes de enviar outro.",
    });
    return;
  }

  const jobId = crypto.randomBytes(8).toString("hex");
  const job = {
    id: jobId,
    inputPath: req.file.path,
    jobDir: path.join(outputDir, jobId),
    settings: { ...req.body },
    status: "queued",
    phase: "Na fila",
    progress: 0,
    createdAt: Date.now(),
  };
  processingJobs.set(jobId, job);
  activeProcessingJobId = jobId;
  res.status(202).json({ jobId, status: job.status });
  setImmediate(() => {
    processVideoJob(job);
  });
});

app.get("/api/jobs/:jobId", (req, res) => {
  const job = processingJobs.get(req.params.jobId);
  if (!job) {
    res.status(404).json({ error: "Este processamento nao existe ou expirou." });
    return;
  }
  res.json({
    jobId: job.id,
    status: job.status,
    phase: job.phase,
    progress: job.progress,
    error: job.error,
    result: job.result,
  });
});

io.on("connection", (socket) => {
  socket.on("join", (payload, acknowledge = () => {}) => {
    const roomId = payload?.roomId;
    const role = payload?.role;
    const reply = typeof acknowledge === "function" ? acknowledge : () => {};
    const room = rooms.get(roomId);
    if (!room || room.expiresAt <= Date.now()) {
      reply({ ok: false, error: "Este convite expirou ou nao e valido." });
      return;
    }
    if (role === "host" && !hasValidSession(socket.request)) {
      reply({ ok: false, error: "Entre como administradora para abrir o estúdio." });
      return;
    }
    if (role === "host" && room.hostSocketId && room.hostSocketId !== socket.id) {
      reply({ ok: false, error: "O estúdio desta sala já está conectado." });
      return;
    }
    if (role === "guest" && !room.hostSocketId) {
      reply({ ok: false, error: "A anfitria ainda nao abriu o estudio." });
      return;
    }
    if (role === "guest" && room.guestSocketId && room.guestSocketId !== socket.id) {
      reply({ ok: false, error: "Esta sala ja possui um convidado." });
      return;
    }
    if (role !== "host" && role !== "guest") {
      reply({ ok: false, error: "Tipo de acesso invalido." });
      return;
    }

    if (role === "host") room.hostSocketId = socket.id;
    else room.guestSocketId = socket.id;
    socket.join(roomId);
    socket.data.roomId = roomId;
    socket.data.role = role;
    socket.to(roomId).emit("peer-joined", { role });
    reply({ ok: true });
  });

  socket.on("offer", (payload) => {
    const roomId = payload?.roomId;
    const offer = payload?.offer;
    const room = rooms.get(roomId);
    if (
      socket.data.role === "host" &&
      hasValidSession(socket.request) &&
      socket.data.roomId === roomId &&
      offer &&
      room?.guestSocketId
    ) {
      socket.to(roomId).emit("offer", offer);
    }
  });

  socket.on("answer", (payload) => {
    const roomId = payload?.roomId;
    const answer = payload?.answer;
    const room = rooms.get(roomId);
    if (
      socket.data.role === "guest" &&
      socket.data.roomId === roomId &&
      answer &&
      room?.hostSocketId
    ) {
      socket.to(roomId).emit("answer", answer);
    }
  });

  socket.on("ice", (payload) => {
    const roomId = payload?.roomId;
    const candidate = payload?.candidate;
    if (socket.data.roomId === roomId && candidate && typeof candidate === "object") {
      socket.to(roomId).emit("ice", { candidate });
    }
  });

  socket.on("audio-profile", (payload) => {
    const roomId = payload?.roomId;
    const profile = payload?.profile;
    const level = payload?.level;
    const validProfiles = [
      "natural",
      "echo",
      "stereo",
      "open",
      "studio",
      "podcast",
      "live",
    ];
    if (
      socket.data.role === "host" &&
      hasValidSession(socket.request) &&
      socket.data.roomId === roomId &&
      validProfiles.includes(profile) &&
      Number.isFinite(level) &&
      level >= 50 &&
      level <= 150
    ) {
      socket.to(roomId).emit("audio-profile", { profile, level });
    }
  });

  socket.on("disconnect", () => {
    if (socket.data.roomId) {
      const room = rooms.get(socket.data.roomId);
      if (room?.hostSocketId === socket.id) room.hostSocketId = null;
      if (room?.guestSocketId === socket.id) room.guestSocketId = null;
      socket.to(socket.data.roomId).emit("peer-left");
    }
  });
});

const onListening = () => {
  console.log(`Pasta Edicao rodando em http://localhost:${port}`);
};

if (process.env.HOST) {
  server.listen(port, process.env.HOST, onListening);
} else {
  server.listen(port, onListening);
}
