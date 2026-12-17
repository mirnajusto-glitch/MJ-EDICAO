const form = document.querySelector("#editor-form");
const videoInput = document.querySelector("#video");
const fileName = document.querySelector("#file-name");
const status = document.querySelector("#status");
const results = document.querySelector("#results");
const submit = document.querySelector("#submit");
const captionsMode = document.querySelector("#captions-mode");
const captionsNote = document.querySelector("#captions-note");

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
  fileName.textContent = videoInput.files[0]?.name || "Nenhum arquivo selecionado";
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!videoInput.files[0]) {
    status.textContent = "Escolha um video antes de continuar.";
    return;
  }

  const formData = new FormData();
  formData.append("video", videoInput.files[0]);
  formData.append("cutLength", document.querySelector("#cut-length").value);
  formData.append("cutCount", document.querySelector("#cut-count").value);
  formData.append("quality", document.querySelector("#quality").value);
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
  status.textContent = "Processando video localmente...";

  try {
    const response = await fetch("/api/process", {
      method: "POST",
      body: formData,
    });
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Falha ao processar o video.");
    }

    status.textContent = `${data.cuts.length} cortes gerados de ${data.duration.toFixed(1)} segundos.`;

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
