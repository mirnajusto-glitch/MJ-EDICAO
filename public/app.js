const form = document.querySelector("#editor-form");
const videoInput = document.querySelector("#video");
const fileName = document.querySelector("#file-name");
const status = document.querySelector("#status");
const results = document.querySelector("#results");
const submit = document.querySelector("#submit");
const processingProgress = document.querySelector("#processing-progress");
const captionsMode = document.querySelector("#captions-mode");
const captionsNote = document.querySelector("#captions-note");
const sourcePreview = document.querySelector("#source-preview");
const sourceVideo = document.querySelector("#source-video");
const sourceTime = document.querySelector("#source-time");
const timeline = document.querySelector("#timeline");
const trimStart = document.querySelector("#trim-start");
const trimEnd = document.querySelector("#trim-end");
let sourceObjectUrl = null;
let selectedFile = null;

function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return "00:00";
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = Math.floor(seconds % 60);
  return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

function updateTimeline() {
  if (!Number.isFinite(sourceVideo.duration)) return;
  timeline.value = sourceVideo.currentTime;
  sourceTime.textContent =
    `${formatTime(sourceVideo.currentTime)} / ${formatTime(sourceVideo.duration)}`;
}

fetch("/api/capabilities")
  .then((response) => {
    if (!response.ok) throw new Error("Nao foi possivel consultar os recursos do app.");
    return response.json();
  })
  .then((capabilities) => {
    if (!capabilities.captionsAvailable) {
      captionsMode.querySelector('[value="whisper"]').disabled = true;
      captionsMode.querySelector('[value="whisper"]').textContent =
        "Legendas automaticas — em breve";
      captionsNote.textContent =
        "A transcricao automatica ainda nao esta habilitada nesta hospedagem.";
    }
  })
  .catch((error) => {
    captionsNote.textContent = error.message;
  });

function loadSourceFile(file) {
  selectedFile = file || null;
  fileName.textContent = file?.name || "Nenhum arquivo selecionado";
  if (sourceObjectUrl) URL.revokeObjectURL(sourceObjectUrl);
  sourceObjectUrl = null;
  sourceVideo.pause();
  sourceVideo.removeAttribute("src");
  sourcePreview.hidden = !file;

  if (!file) return;
  sourceObjectUrl = URL.createObjectURL(file);
  sourceVideo.src = sourceObjectUrl;
  sourceVideo.addEventListener("loadedmetadata", () => {
    timeline.max = sourceVideo.duration;
    timeline.value = 0;
    trimStart.max = sourceVideo.duration;
    trimStart.value = 0;
    trimEnd.max = sourceVideo.duration;
    trimEnd.value = sourceVideo.duration.toFixed(1);
    updateTimeline();
  }, { once: true });
  sourceVideo.addEventListener("error", () => {
    status.textContent = "Nao foi possivel abrir a pre-visualizacao deste video.";
  }, { once: true });
}

videoInput.addEventListener("change", () => {
  loadSourceFile(videoInput.files[0]);
});

async function loadPendingRecording() {
  if (!new URLSearchParams(window.location.search).has("editRecording")) return;
  if (!window.MJRecordingStore) {
    status.textContent = "Nao foi possivel acessar a gravacao do estúdio.";
    return;
  }

  try {
    const pending = await window.MJRecordingStore.get();
    if (!pending?.blob) {
      status.textContent = "Nenhuma gravacao encontrada para editar.";
      return;
    }
    const file = new File(
      [pending.blob],
      pending.name || "gravacao-do-estudio.webm",
      { type: pending.blob.type || "video/webm" }
    );
    loadSourceFile(file);
    await window.MJRecordingStore.remove();
    status.textContent = "Gravacao do estúdio pronta para editar.";
  } catch (error) {
    status.textContent = `Nao foi possivel abrir a gravacao: ${error.message}`;
  }
}

loadPendingRecording();

sourceVideo.addEventListener("timeupdate", updateTimeline);
timeline.addEventListener("input", () => {
  sourceVideo.currentTime = Number(timeline.value);
});
document.querySelector("#mark-start").addEventListener("click", () => {
  trimStart.value = sourceVideo.currentTime.toFixed(1);
});
document.querySelector("#mark-end").addEventListener("click", () => {
  trimEnd.value = sourceVideo.currentTime.toFixed(1);
});

document.querySelectorAll(".tool-button").forEach((button) => {
  button.addEventListener("click", () => {
    const target = document.querySelector(`#${button.dataset.target}`);
    target?.scrollIntoView({ behavior: "smooth", block: "center" });
    if (button.dataset.target === "trim-controls") trimStart.focus({ preventScroll: true });
    else target?.focus({ preventScroll: true });
  });
});

window.addEventListener("beforeunload", () => {
  if (sourceObjectUrl) URL.revokeObjectURL(sourceObjectUrl);
});

function uploadVideo(formData) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", "/api/process");
    request.upload.addEventListener("progress", (event) => {
      if (!event.lengthComputable) return;
      const progress = Math.round((event.loaded / event.total) * 100);
      status.textContent = `Enviando video: ${progress}%`;
    });
    request.addEventListener("load", () => {
      let data;
      try {
        data = JSON.parse(request.responseText);
      } catch {
        reject(new Error("O servidor retornou uma resposta invalida."));
        return;
      }
      if (request.status < 200 || request.status >= 300) {
        reject(new Error(data.error || "Nao foi possivel iniciar o processamento."));
        return;
      }
      resolve(data);
    });
    request.addEventListener("error", () => {
      reject(new Error("A conexao foi interrompida durante o envio do video."));
    });
    request.addEventListener("abort", () => {
      reject(new Error("O envio do video foi cancelado."));
    });
    request.send(formData);
  });
}

async function waitForJob(jobId) {
  while (true) {
    const response = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`);
    const job = await response.json();
    if (!response.ok) {
      throw new Error(job.error || "Nao foi possivel consultar o processamento.");
    }

    processingProgress.value = job.progress || 0;
    status.textContent = `${job.phase || "Processando"} — ${job.progress || 0}%`;

    if (job.status === "done") return job.result;
    if (job.status === "failed") throw new Error(job.error || "Falha ao processar o video.");
    await new Promise((resolve) => window.setTimeout(resolve, 1500));
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!selectedFile) {
    status.textContent = "Escolha um video antes de continuar.";
    return;
  }

  const rangeStart = Number(trimStart.value);
  const rangeEnd = Number(trimEnd.value);
  if (
    !Number.isFinite(rangeStart) ||
    !Number.isFinite(rangeEnd) ||
    rangeStart < 0 ||
    rangeEnd <= rangeStart ||
    rangeEnd > sourceVideo.duration
  ) {
    status.textContent = "Confira o inicio e o fim do trecho antes de gerar os cortes.";
    return;
  }

  const formData = new FormData();
  formData.append("video", selectedFile);
  formData.append("rangeStart", rangeStart);
  formData.append("rangeEnd", rangeEnd);
  formData.append("cutLength", document.querySelector("#cut-length").value);
  formData.append("cutCount", document.querySelector("#cut-count").value);
  formData.append("quality", document.querySelector("#quality").value);
  formData.append("outputFormat", document.querySelector("#output-format").value);
  formData.append("selectionMode", document.querySelector("#selection-mode").value);
  formData.append("captionsMode", document.querySelector("#captions-mode").value);
  formData.append("captionStyle", document.querySelector("#caption-style").value);
  formData.append("captionPosition", document.querySelector("#caption-position").value);
  formData.append("beautyMode", document.querySelector("#beauty-mode").value);
  formData.append("skinTone", document.querySelector("#skin-tone").value);
  formData.append("voiceMode", document.querySelector("#voice-mode").value);
  formData.append("voiceEffect", document.querySelector("#voice-effect").value);

  submit.disabled = true;
  results.replaceChildren();
  processingProgress.hidden = false;
  processingProgress.value = 0;
  status.textContent = "Preparando envio do video...";

  try {
    const acceptedJob = await uploadVideo(formData);
    const data = await waitForJob(acceptedJob.jobId);

    status.textContent =
      `${data.cuts.length} cortes gerados no trecho ` +
      `${data.range.start}s–${data.range.end}s.`;
    processingProgress.value = 100;

    for (const cut of data.cuts) {
      const card = document.createElement("article");
      card.className = "cut";
      card.innerHTML = `
        <video src="${cut.file}" controls preload="metadata"></video>
        <h2>${cut.title}</h2>
        <p>Inicio: ${cut.start}s · Duracao: ${cut.duration}s</p>
        <a href="${cut.file}" download>Clique para baixar</a>
        <button type="button" class="share-cut">Compartilhar corte</button>
      `;
      card.querySelector(".share-cut").addEventListener("click", async () => {
        try {
          const response = await fetch(cut.file);
          if (!response.ok) throw new Error("Nao foi possivel preparar o corte.");
          const blob = await response.blob();
          const file = new File([blob], `${cut.title}.mp4`, {
            type: blob.type || "video/mp4",
          });
          if (
            !navigator.share ||
            (navigator.canShare && !navigator.canShare({ files: [file] }))
          ) {
            throw new Error(
              "Este navegador nao permite compartilhar arquivos. Use o download."
            );
          }
          await navigator.share({
            title: cut.title,
            text: "Corte criado no MJ Edição",
            files: [file],
          });
        } catch (error) {
          if (error.name !== "AbortError") status.textContent = error.message;
        }
      });
      results.append(card);
    }
  } catch (error) {
    status.textContent = error.message;
    processingProgress.hidden = true;
  } finally {
    submit.disabled = false;
  }
});
