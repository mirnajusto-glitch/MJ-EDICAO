const form = document.querySelector("#editor-form");
const videoInput = document.querySelector("#video");
const fileName = document.querySelector("#file-name");
const status = document.querySelector("#status");
const results = document.querySelector("#results");
const submit = document.querySelector("#submit");
const captionsMode = document.querySelector("#captions-mode");
const captionsNote = document.querySelector("#captions-note");
const sourcePreview = document.querySelector("#source-preview");
const sourceVideo = document.querySelector("#source-video");
const sourceTime = document.querySelector("#source-time");
const timeline = document.querySelector("#timeline");
const trimStart = document.querySelector("#trim-start");
const trimEnd = document.querySelector("#trim-end");
let sourceObjectUrl = null;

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

videoInput.addEventListener("change", () => {
  const file = videoInput.files[0];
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
});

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

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!videoInput.files[0]) {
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
  formData.append("video", videoInput.files[0]);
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
  status.textContent = "Enviando e processando o video. Isso pode levar alguns minutos...";

  try {
    const response = await fetch("/api/process", {
      method: "POST",
      body: formData,
    });
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Falha ao processar o video.");
    }

    status.textContent =
      `${data.cuts.length} cortes gerados no trecho ` +
      `${data.range.start}s–${data.range.end}s.`;

    for (const cut of data.cuts) {
      const card = document.createElement("article");
      card.className = "cut";
      card.innerHTML = `
        <video src="${cut.file}" controls preload="metadata"></video>
        <h2>${cut.title}</h2>
        <p>Inicio: ${cut.start}s · Duracao: ${cut.duration}s</p>
        <a href="${cut.file}" download>Clique para baixar</a>
      `;
      results.append(card);
    }
  } catch (error) {
    status.textContent = error.message;
  } finally {
    submit.disabled = false;
  }
});
