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
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: false },
});
const port = process.env.PORT || 3000;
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
  const python = "C:\\Users\\pensa\\AppData\\Local\\Programs\\Python\\Python312\\python.exe";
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
  voiceEffect = "none"
) {
  const bitrate = quality === "low" ? "900k" : quality === "high" ? "2500k" : "1500k";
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
  const baseFilter = [
    "scale=-2:1280",
    "crop=720:1280",
    "setsar=1",
    "fps=30",
    ...beautyFilters,
  ].join(",");
  const styleOptions =
    captionStyle === "clean"
      ? "fontcolor=white:fontsize=36:font=Arial"
      : captionStyle === "highlight"
        ? "fontcolor=#ff91bf:fontsize=38:font=Arial:box=1:boxcolor=black@0.82:boxborderw=14"
        : "fontcolor=white:fontsize=34:font=Arial:box=1:boxcolor=black@0.72:boxborderw=14";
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
    audioFilters.push("highpass=f=300", "lowpass=f=3400", "overdrive=gain=8");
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
    "fast",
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

app.post("/api/process", upload.single("video"), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: "Envie um arquivo de video MP4, MOV, MKV, AVI ou WEBM." });
    return;
  }

  const jobId = crypto.randomBytes(8).toString("hex");
  const jobDir = path.join(outputDir, jobId);
  fs.mkdirSync(jobDir, { recursive: true });

  try {
    const duration = await probeDuration(req.file.path);
    if (!Number.isFinite(duration) || duration <= 0) {
      throw new Error("Nao foi possivel ler a duracao do video.");
    }

    const targetSeconds = Math.min(
      60,
      Math.max(15, seconds(req.body.cutLength || 30))
    );
    const quality = ["low", "medium", "high"].includes(req.body.quality)
      ? req.body.quality
      : "medium";
    const requestedCount = Math.max(
      1,
      Math.min(12, Math.floor(seconds(req.body.cutCount || 6)))
    );
    let captionSegments = [];
    if (req.body.captionsMode === "whisper") {
      try {
        captionSegments = await transcribeVideo(req.file.path, jobDir);
      } catch (error) {
        throw new Error(`Falha ao gerar legendas: ${error.message}`);
      }
    }

    const usableCount = Math.min(requestedCount, Math.floor(duration / targetSeconds));
    const count = Math.max(1, usableCount);
    const cuts = [];
    const selectionMode = req.body.selectionMode === "equal" ? "equal" : "balanced";
    let candidateStarts = [];

    if (selectionMode === "balanced") {
      const highlights = await detectHighlights(req.file.path, duration);
      if (highlights.length > 0) {
        for (let index = 0; index < count; index += 1) {
          const desiredIndex = Math.floor(
            (index + 0.5) * highlights.length / count
          );
          candidateStarts.push(highlights[Math.min(desiredIndex, highlights.length - 1)]);
        }
      }
    }

    if (candidateStarts.length < count) {
      const step = duration / (count + 1);
      candidateStarts = Array.from({ length: count }, (_value, index) =>
        step * (index + 1)
      );
    }

    for (let index = 0; index < count; index += 1) {
      const desiredStart = candidateStarts[index] - targetSeconds / 2;
      const desiredDuration = Math.min(targetSeconds, duration);
      const start = Math.min(
        Math.max(0, desiredStart),
        Math.max(0, duration - desiredDuration)
      );
      const actualDuration = Math.min(desiredDuration, duration - start);
      const fileName = `corte-${String(index + 1).padStart(2, "0")}.mp4`;
      const output = path.join(jobDir, fileName);
      await renderCut(
        req.file.path,
        start,
        actualDuration,
        output,
        quality,
        captionSegments,
        req.body.captionStyle || "classic",
        req.body.captionPosition || "bottom",
        req.body.beautyMode || "none",
        req.body.skinTone || "none",
        req.body.voiceMode || "none",
        req.body.voiceEffect || "none"
      );
      cuts.push({
        title: `Corte ${index + 1}`,
        start: Number(start.toFixed(2)),
        duration: Number(actualDuration.toFixed(2)),
        file: `/outputs/${jobId}/${fileName}`,
      });
    }

    await fsp.unlink(req.file.path).catch(() => {});
    res.json({ jobId, duration: Number(duration.toFixed(2)), cuts });
  } catch (error) {
    await fsp.unlink(req.file.path).catch(() => {});
    await fsp.rm(jobDir, { recursive: true, force: true }).catch(() => {});
    res.status(500).json({
      error: error.message || "Falha ao processar o video.",
    });
  }
});

io.on("connection", (socket) => {
  socket.on("join", ({ roomId, role }) => {
    if (!roomId) return;
    socket.join(roomId);
    socket.data.roomId = roomId;
    socket.data.role = role;
    socket.to(roomId).emit("peer-joined", { role });
  });

  socket.on("offer", ({ roomId, offer }) => {
    socket.to(roomId).emit("offer", offer);
  });

  socket.on("answer", ({ roomId, answer }) => {
    socket.to(roomId).emit("answer", answer);
  });

  socket.on("ice", ({ roomId, candidate }) => {
    socket.to(roomId).emit("ice", { candidate });
  });

  socket.on("audio-profile", ({ roomId, profile, level }) => {
    socket.to(roomId).emit("audio-profile", { profile, level });
  });

  socket.on("disconnect", () => {
    if (socket.data.roomId) {
      socket.to(socket.data.roomId).emit("peer-left");
    }
  });
});

server.listen(port, () => {
  console.log(`Pasta Edicao rodando em http://localhost:${port}`);
});
