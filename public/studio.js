const preview = document.querySelector("#preview");
const guestVideo = document.querySelector("#guest-video");
const sceneCanvas = document.querySelector("#scene-canvas");
const sceneContext = sceneCanvas.getContext("2d");
const mediaVideo = document.querySelector("#media-video");
const mediaImage = document.querySelector("#media-image");
const placeholder = document.querySelector("#preview-placeholder");
const cameraSelect = document.querySelector("#camera-select");
const microphoneSelect = document.querySelector("#microphone-select");
const startPreview = document.querySelector("#start-preview");
const recordButton = document.querySelector("#record");
const shareScreenButton = document.querySelector("#share-screen");
const studioStatus = document.querySelector("#studio-status");
const downloadLink = document.querySelector("#download-recording");
const editRecordingButton = document.querySelector("#edit-recording");
const roomLink = document.querySelector("#room-link");
const copyRoomLink = document.querySelector("#copy-room-link");
const layoutSelect = document.querySelector("#layout-select");
const audioProfile = document.querySelector("#audio-profile");
const audioLevel = document.querySelector("#audio-level");
const cameraSize = document.querySelector("#camera-size");
const cameraMirror = document.querySelector("#camera-mirror");
const backgroundFile = document.querySelector("#background-file");
const backgroundMode = document.querySelector("#background-mode");
const mediaFile = document.querySelector("#media-file");
const musicFile = document.querySelector("#music-file");
const musicToggle = document.querySelector("#music-toggle");
const musicVolume = document.querySelector("#music-volume");
const backgroundMusic = new Audio();
backgroundMusic.loop = true;
backgroundMusic.preload = "metadata";

let mediaStream = null;
let screenStream = null;
let previewMode = "camera";
let backgroundImage = null;
let mediaKind = null;
let backgroundObjectUrl = null;
let mediaObjectUrl = null;
let musicObjectUrl = null;
let audioContext = null;
let mixDestination = null;
let micSource = null;
let musicSource = null;
let micGain = null;
let musicGain = null;
let micHighPass = null;
let micLowPass = null;
let micCompressor = null;
let micPresence = null;
let micLowTone = null;
let audioSourceStream = null;
let selfieSegmentation = null;
let segmentationReady = false;
let segmenting = false;
let personCutout = null;
let recorder = null;
let chunks = [];
let recordedBlob = null;
let recordedName = null;
let hostSocket = null;
let hostPeer = null;
let roomId = null;

const personCanvas = document.createElement("canvas");
const personContext = personCanvas.getContext("2d");

function getAudioProfileConstraints() {
  const profiles = {
    natural: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 1,
    },
    echo: {
      echoCancellation: true,
      noiseSuppression: false,
      autoGainControl: true,
      channelCount: 1,
    },
    stereo: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 2,
    },
    open: {
      echoCancellation: false,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
    },
    studio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 2,
    },
    podcast: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
    },
    live: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 2,
    },
  };
  return profiles[audioProfile.value] || profiles.natural;
}

function drawCover(source, x, y, width, height, mirrorX = false, mirrorY = false) {
  const sourceWidth = source.videoWidth || source.naturalWidth || source.width;
  const sourceHeight = source.videoHeight || source.naturalHeight || source.height;
  if (!sourceWidth || !sourceHeight) return;

  const scale = Math.max(width / sourceWidth, height / sourceHeight);
  const drawWidth = sourceWidth * scale;
  const drawHeight = sourceHeight * scale;
  const drawX = x + (width - drawWidth) / 2;
  const drawY = y + (height - drawHeight) / 2;

  sceneContext.save();
  sceneContext.beginPath();
  sceneContext.rect(x, y, width, height);
  sceneContext.clip();
  sceneContext.translate(
    x + (mirrorX ? width : 0),
    y + (mirrorY ? height : 0)
  );
  sceneContext.scale(mirrorX ? -1 : 1, mirrorY ? -1 : 1);
  const localDrawX = mirrorX ? x + width - drawX : drawX - x;
  const localDrawY = mirrorY ? y + height - drawY : drawY - y;
  sceneContext.drawImage(
    source,
    localDrawX,
    localDrawY,
    drawWidth,
    drawHeight
  );
  sceneContext.restore();
}

function drawPreview(x, y, width, height, mirrorX = false, mirrorY = false) {
  if (preview.readyState < 2 || !preview.videoWidth || !preview.videoHeight) {
    return false;
  }
  drawCover(preview, x, y, width, height, mirrorX, mirrorY);
  return true;
}

function drawCamera(x, y, width, height) {
  const mirrorX = cameraMirror.value === "horizontal";
  const mirrorY = cameraMirror.value === "vertical";
  return drawPreview(x, y, width, height, mirrorX, mirrorY);
}

function drawMedia(x, y, width, height) {
  if (mediaKind === "image" && mediaImage.complete && mediaImage.naturalWidth) {
    drawCover(mediaImage, x, y, width, height);
    return true;
  }
  if (
    mediaKind === "video" &&
    mediaVideo.readyState >= 2 &&
    mediaVideo.videoWidth &&
    mediaVideo.videoHeight
  ) {
    drawCover(mediaVideo, x, y, width, height);
    return true;
  }
  return false;
}

function drawGuest(x, y, width, height) {
  if (
    guestVideo.readyState < 2 ||
    !guestVideo.videoWidth ||
    !guestVideo.videoHeight
  ) {
    return false;
  }
  drawCover(guestVideo, x, y, width, height);
  return true;
}

function onSegmentationResults(results) {
  if (!results.segmentationMask || !preview.videoWidth || !preview.videoHeight) return;
  personCanvas.width = preview.videoWidth;
  personCanvas.height = preview.videoHeight;
  personContext.clearRect(0, 0, personCanvas.width, personCanvas.height);
  personContext.drawImage(preview, 0, 0, personCanvas.width, personCanvas.height);
  personContext.globalCompositeOperation = "destination-in";
  personContext.drawImage(
    results.segmentationMask,
    0,
    0,
    personCanvas.width,
    personCanvas.height
  );
  personContext.globalCompositeOperation = "source-over";
  personCutout = personCanvas;
}

async function initializeSegmentation() {
  if (segmentationReady) return true;
  if (!window.SelfieSegmentation) {
    studioStatus.textContent = "O recorte automatico nao foi carregado.";
    return false;
  }

  try {
    selfieSegmentation = new window.SelfieSegmentation({
      locateFile: (file) =>
        `https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation@0.1.1675465747/${file}`,
    });
    selfieSegmentation.setOptions({ modelSelection: 1 });
    selfieSegmentation.onResults(onSegmentationResults);
    await selfieSegmentation.initialize();
    segmentationReady = true;
    studioStatus.textContent = "Recorte automatico pronto.";
    return true;
  } catch (error) {
    studioStatus.textContent = `Nao foi possivel iniciar o recorte: ${error.message}`;
    return false;
  }
}

async function segmentPreview() {
  if (segmenting || preview.readyState < 2) return;
  if (!segmentationReady && !(await initializeSegmentation())) return;

  segmenting = true;
  try {
    await selfieSegmentation.send({ image: preview });
  } catch (error) {
    studioStatus.textContent = `Falha ao recortar o fundo: ${error.message}`;
  } finally {
    segmenting = false;
  }
}

function drawScene() {
  const width = sceneCanvas.width;
  const height = sceneCanvas.height;
  sceneContext.clearRect(0, 0, width, height);
  sceneContext.fillStyle = "#070d09";
  sceneContext.fillRect(0, 0, width, height);

  const layout = layoutSelect.value;
  if (layout === "background") {
    if (backgroundImage) drawCover(backgroundImage, 0, 0, width, height);
    const scale = Number(cameraSize.value) / 100;
    const cameraWidth = width * 0.42 * scale;
    const cameraHeight = height * 0.76 * scale;
    const cameraX = width * 0.74 - cameraWidth / 2;
    const cameraY = height * 0.5 - cameraHeight / 2;
    if (backgroundMode.value === "remove" && personCutout) {
      drawCover(personCutout, cameraX, cameraY, cameraWidth, cameraHeight);
    } else {
      drawCamera(cameraX, cameraY, cameraWidth, cameraHeight);
    }
    if (backgroundMode.value === "remove") segmentPreview();
  } else if (layout === "side") {
    const scale = Number(cameraSize.value) / 100;
    const cameraWidth = width * 0.62 * scale;
    const cameraHeight = height * scale;
    const cameraX = Math.max(0, (width * 0.62 - cameraWidth) / 2);
    const cameraY = Math.max(0, (height - cameraHeight) / 2);
    drawCamera(cameraX, cameraY, cameraWidth, cameraHeight);
    const mediaX = width * 0.62;
    if (!drawMedia(mediaX, 0, width * 0.38, height) && backgroundImage) {
      drawCover(backgroundImage, mediaX, 0, width * 0.38, height);
    }
  } else if (layout === "grid") {
    const scale = Number(cameraSize.value) / 100;
    const cameraWidth = width * 0.5 * scale;
    const cameraHeight = height * scale;
    const cameraX = Math.max(0, (width * 0.5 - cameraWidth) / 2);
    const cameraY = Math.max(0, (height - cameraHeight) / 2);
    drawCamera(cameraX, cameraY, cameraWidth, cameraHeight);
    const guestX = width * 0.5;
    if (
      !drawGuest(guestX, 0, width * 0.5, height) &&
      !drawMedia(guestX, 0, width * 0.5, height) &&
      backgroundImage
    ) {
      drawCover(backgroundImage, guestX, 0, width * 0.5, height);
    }
  } else {
    if (previewMode === "camera") {
      drawCamera(0, 0, width, height);
    } else {
      drawPreview(0, 0, width, height);
    }
  }

  requestAnimationFrame(drawScene);
}

function resetAudioMix() {
  if (micSource) {
    micSource.disconnect();
    micSource = null;
  }
  audioSourceStream = null;
}

function createMicFilters() {
  if (micHighPass) return;
  micHighPass = audioContext.createBiquadFilter();
  micLowPass = audioContext.createBiquadFilter();
  micCompressor = audioContext.createDynamicsCompressor();
  micPresence = audioContext.createBiquadFilter();
  micLowTone = audioContext.createBiquadFilter();

  micHighPass.type = "highpass";
  micLowPass.type = "lowpass";
  micPresence.type = "peaking";
  micLowTone.type = "peaking";
  micPresence.frequency.value = 3000;
  micPresence.Q.value = 1;
  micLowTone.frequency.value = 120;
  micLowTone.Q.value = 1;
}

function applyAudioProfileToGraph() {
  if (!audioContext || !micGain || !mixDestination) return;
  createMicFilters();

  micGain.disconnect();
  micHighPass.disconnect();
  micLowPass.disconnect();
  micCompressor.disconnect();
  micPresence.disconnect();
  micLowTone.disconnect();

  const profile = audioProfile.value;
  const studioProfile = profile === "studio" || profile === "live";
  const podcastProfile = profile === "podcast";
  const cleanProfile = profile === "echo" || profile === "open";

  micHighPass.frequency.value =
    podcastProfile ? 90 : studioProfile ? 70 : cleanProfile ? 80 : 20;
  micLowPass.frequency.value =
    podcastProfile ? 14000 : studioProfile ? 17000 : cleanProfile ? 15000 : 20000;
  micCompressor.threshold.value =
    podcastProfile ? -20 : studioProfile ? -18 : cleanProfile ? -24 : 0;
  micCompressor.ratio.value =
    podcastProfile ? 4 : studioProfile ? 3 : cleanProfile ? 2 : 1;
  micCompressor.attack.value = podcastProfile ? 0.008 : 0.005;
  micCompressor.release.value = podcastProfile ? 0.1 : 0.08;
  micPresence.gain.value = studioProfile ? 2 : podcastProfile ? 2 : 0;
  micLowTone.gain.value = podcastProfile ? -2 : 0;

  if (profile === "natural" || profile === "stereo") {
    micGain.connect(mixDestination);
    return;
  }

  micGain.connect(micHighPass);
  micHighPass.connect(micLowPass);
  micLowPass.connect(micCompressor);
  if (studioProfile || podcastProfile) {
    micCompressor.connect(micLowTone);
    micLowTone.connect(micPresence);
    micPresence.connect(mixDestination);
  } else {
    micCompressor.connect(mixDestination);
  }
}

function ensureAudioMix() {
  if (!mediaStream && !backgroundMusic.src) return null;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;

  if (!audioContext) audioContext = new AudioContextClass();
  if (!mixDestination) mixDestination = audioContext.createMediaStreamDestination();
  if (!micGain) {
    micGain = audioContext.createGain();
    micGain.connect(mixDestination);
  }
  createMicFilters();
  if (!musicGain) {
    musicGain = audioContext.createGain();
    musicGain.connect(mixDestination);
  }

  if (mediaStream && audioSourceStream !== mediaStream) {
    if (micSource) micSource.disconnect();
    micSource = audioContext.createMediaStreamSource(mediaStream);
    micSource.connect(micGain);
    audioSourceStream = mediaStream;
  }
  if (backgroundMusic.src && !musicSource) {
    musicSource = audioContext.createMediaElementSource(backgroundMusic);
    musicSource.connect(musicGain);
  }

  micGain.gain.value = Number(audioLevel.value) / 100;
  musicGain.gain.value = Number(musicVolume.value) / 100;
  audioContext.resume();
  applyAudioProfileToGraph();
  return mixDestination.stream;
}

function getSceneStream() {
  const canvasStream = sceneCanvas.captureStream(30);
  const stream = new MediaStream(canvasStream.getVideoTracks());

  if (mediaStream || backgroundMusic.src) {
    const mixedStream = ensureAudioMix();
    mixedStream?.getAudioTracks().forEach((track) => stream.addTrack(track));
  } else if (mediaStream) {
    mediaStream.getAudioTracks().forEach((track) => stream.addTrack(track));
  }
  return stream;
}

function updateCameraSizeLabel() {
  const label = cameraSize.closest("label");
  const textNode = label?.firstChild;
  if (textNode) textNode.textContent = `Tamanho da camera — ${cameraSize.value}%`;
}

cameraSize.addEventListener("input", updateCameraSizeLabel);
updateCameraSizeLabel();

async function applyLiveAudioProfile() {
  if (!mediaStream) return;
  const constraints = getAudioProfileConstraints();
  try {
    await Promise.all(
      mediaStream.getAudioTracks().map((track) => track.applyConstraints(constraints))
    );
  } catch (error) {
    studioStatus.textContent =
      `O navegador nao aceitou este perfil de audio: ${error.message}`;
    return;
  }
  if (micGain) micGain.gain.value = Number(audioLevel.value) / 100;
  applyAudioProfileToGraph();
  studioStatus.textContent =
    `Perfil global aplicado: ${audioProfile.options[audioProfile.selectedIndex].text} · ` +
    `nivel ${audioLevel.value}%.`;
  hostSocket?.emit("audio-profile", {
    roomId,
    profile: audioProfile.value,
    level: Number(audioLevel.value),
  });
}

audioProfile.addEventListener("change", applyLiveAudioProfile);
audioLevel.addEventListener("change", applyLiveAudioProfile);

layoutSelect.addEventListener("change", () => {
  studioStatus.textContent = `Layout aplicado: ${layoutSelect.options[layoutSelect.selectedIndex].text}.`;
});

backgroundMode.addEventListener("change", async () => {
  if (backgroundMode.value === "remove") {
    studioStatus.textContent = "Preparando recorte automatico...";
    await initializeSegmentation();
  } else {
    personCutout = null;
    studioStatus.textContent = "Fundo original mantido.";
  }
});

function createHostPeer() {
  hostPeer = new RTCPeerConnection({
    iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
  });
  hostPeer.addEventListener("icecandidate", (event) => {
    if (event.candidate) {
      hostSocket.emit("ice", { roomId, candidate: event.candidate });
    }
  });
  hostPeer.addEventListener("track", (event) => {
    if (event.streams[0]) {
      guestVideo.srcObject = event.streams[0];
      guestVideo.play().catch(() => {});
    }
    studioStatus.textContent = "Convidado conectado ao estúdio.";
  });
  const sceneStream = getSceneStream();
  if (sceneStream) {
    sceneStream.getTracks().forEach((track) => hostPeer.addTrack(track, sceneStream));
  }
  return hostPeer;
}

copyRoomLink.addEventListener("click", async () => {
  copyRoomLink.disabled = true;
  try {
    const response = await fetch("/api/rooms", { method: "POST" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Nao foi possivel criar o convite.");

    roomId = data.roomId;
    const url = new URL("/guest.html", window.location.origin);
    url.searchParams.set("room", roomId);
    roomLink.value = url.toString();
    try {
      await navigator.clipboard.writeText(url.toString());
    } catch {}

    hostSocket?.disconnect();
    hostSocket = io();
    hostSocket.on("connect", () => {
      hostSocket.emit("join", { roomId, role: "host" }, (result) => {
        if (!result?.ok) {
          studioStatus.textContent = result?.error || "Nao foi possivel abrir a sala.";
          return;
        }
        studioStatus.textContent = "Convite criado e sala pronta. Envie o link ao convidado.";
      });
    });
    hostSocket.on("peer-joined", async ({ role }) => {
      if (role !== "guest") return;
      createHostPeer();
      const offer = await hostPeer.createOffer();
      await hostPeer.setLocalDescription(offer);
      hostSocket.emit("offer", { roomId, offer });
      studioStatus.textContent = "Convidado entrou. Conectando...";
    });
    hostSocket.on("answer", async (answer) => {
      if (hostPeer) await hostPeer.setRemoteDescription(answer);
    });
    hostSocket.on("ice", async ({ candidate }) => {
      if (hostPeer && candidate && hostPeer.remoteDescription) {
        await hostPeer.addIceCandidate(candidate);
      }
    });
    hostSocket.on("peer-left", () => {
      studioStatus.textContent = "O convidado saiu da sala.";
    });
  } catch (error) {
    studioStatus.textContent = error.message;
  } finally {
    copyRoomLink.disabled = false;
  }
});

async function listDevices() {
  const devices = await navigator.mediaDevices.enumerateDevices();
  const cameras = devices.filter((device) => device.kind === "videoinput");
  const microphones = devices.filter((device) => device.kind === "audioinput");

  cameraSelect.replaceChildren();
  microphoneSelect.replaceChildren();
  cameraSelect.add(new Option("Camera padrao", ""));
  microphoneSelect.add(new Option("Microfone padrao", ""));

  for (const camera of cameras) {
    cameraSelect.add(new Option(camera.label || "Camera", camera.deviceId));
  }
  for (const microphone of microphones) {
    microphoneSelect.add(new Option(microphone.label || "Microfone", microphone.deviceId));
  }
}

async function startMedia() {
  if (!navigator.mediaDevices?.getUserMedia) {
    studioStatus.textContent = "Este navegador nao suporta camera ou microfone.";
    return;
  }

  try {
    await listDevices();
    if (mediaStream) {
      mediaStream.getTracks().forEach((track) => track.stop());
    }
    resetAudioMix();

    mediaStream = await navigator.mediaDevices.getUserMedia({
      video: cameraSelect.value
        ? { deviceId: { exact: cameraSelect.value }, width: { ideal: 1280 }, height: { ideal: 720 } }
        : { width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: {
        ...(microphoneSelect.value
          ? { deviceId: { exact: microphoneSelect.value } }
          : {}),
        ...getAudioProfileConstraints(),
      },
    });

    preview.srcObject = mediaStream;
    previewMode = "camera";
    preview.hidden = true;
    preview.play().catch(() => {});
    placeholder.hidden = true;
    recordButton.disabled = false;
    shareScreenButton.disabled = false;
    studioStatus.textContent = "Camera e microfone ativos.";
    await applyLiveAudioProfile();
    await listDevices();
  } catch (error) {
    studioStatus.textContent = `Nao foi possivel ativar os dispositivos: ${error.message}`;
  }
}

cameraSelect.addEventListener("change", startMedia);
microphoneSelect.addEventListener("change", startMedia);
startPreview.addEventListener("click", startMedia);

recordButton.addEventListener("click", () => {
  if (recorder?.state === "recording") {
    recorder.stop();
    recordButton.textContent = "Iniciar gravacao local";
    return;
  }

  if (!mediaStream) return;

  chunks = [];
  const sceneStream = getSceneStream();
  const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
    ? "video/webm;codecs=vp9,opus"
    : "video/webm";
  recorder = new MediaRecorder(sceneStream, { mimeType });

  recorder.addEventListener("dataavailable", (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  });
  recorder.addEventListener("stop", () => {
    const blob = new Blob(chunks, { type: mimeType });
    recordedBlob = blob;
    recordedName = `mj-estudio-${new Date().toISOString().replaceAll(":", "-")}.webm`;
    const url = URL.createObjectURL(blob);
    downloadLink.href = url;
    downloadLink.download = recordedName;
    downloadLink.hidden = false;
    downloadLink.textContent = "Baixar gravacao";
    editRecordingButton.hidden = false;
    studioStatus.textContent = "Gravacao encerrada.";
  });

  recorder.start(1000);
  recordButton.textContent = "Encerrar gravacao";
  downloadLink.hidden = true;
  studioStatus.textContent = "Gravando no computador...";
});

editRecordingButton.addEventListener("click", async () => {
  if (!recordedBlob) return;
  editRecordingButton.disabled = true;
  try {
    await window.MJRecordingStore.save(recordedBlob, recordedName);
    window.location.href = "/studio.html?editRecording=1";
  } catch (error) {
    studioStatus.textContent = `Nao foi possivel enviar a gravacao para edicao: ${error.message}`;
  } finally {
    editRecordingButton.disabled = false;
  }
});

shareScreenButton.addEventListener("click", async () => {
  if (!navigator.mediaDevices.getDisplayMedia) {
    studioStatus.textContent = "Este navegador nao suporta compartilhamento de tela.";
    return;
  }
  try {
    screenStream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: 30 } },
      audio: true,
    });
    preview.srcObject = screenStream;
    previewMode = "screen";
    preview.hidden = true;
    preview.play().catch(() => {});
    layoutSelect.value = "fullscreen";
    placeholder.hidden = true;
    studioStatus.textContent = "Tela compartilhada.";
  } catch (error) {
    studioStatus.textContent = `Compartilhamento cancelado: ${error.message}`;
  }
});

backgroundFile.addEventListener("change", () => {
  const file = backgroundFile.files[0];
  if (!file) return;
  if (backgroundObjectUrl) URL.revokeObjectURL(backgroundObjectUrl);
  backgroundObjectUrl = URL.createObjectURL(file);
  const image = new Image();
  image.onload = () => {
    backgroundImage = image;
    studioStatus.textContent = "Imagem de fundo aplicada.";
  };
  image.onerror = () => {
    studioStatus.textContent = "Nao foi possivel abrir essa imagem.";
  };
  image.src = backgroundObjectUrl;
});

mediaFile.addEventListener("change", () => {
  const file = mediaFile.files[0];
  if (!file) return;
  if (mediaObjectUrl) URL.revokeObjectURL(mediaObjectUrl);
  mediaObjectUrl = URL.createObjectURL(file);

  if (file.type.startsWith("image/")) {
    mediaKind = "image";
    mediaImage.src = mediaObjectUrl;
    mediaVideo.pause();
    mediaVideo.removeAttribute("src");
    mediaVideo.load();
  } else {
    mediaKind = "video";
    mediaVideo.src = mediaObjectUrl;
    mediaVideo.play().catch(() => {});
    mediaImage.removeAttribute("src");
  }
  studioStatus.textContent = "Imagem ou video ao lado carregado.";
});

musicFile.addEventListener("change", () => {
  const file = musicFile.files[0];
  if (!file) return;
  if (musicObjectUrl) URL.revokeObjectURL(musicObjectUrl);
  musicObjectUrl = URL.createObjectURL(file);
  backgroundMusic.src = musicObjectUrl;
  backgroundMusic.load();
  musicToggle.disabled = false;
  musicToggle.textContent = "Reproduzir musica";
  studioStatus.textContent = "Musica de fundo carregada.";
});

musicToggle.addEventListener("click", async () => {
  try {
    if (backgroundMusic.paused) {
      await backgroundMusic.play();
      musicToggle.textContent = "Pausar musica";
      studioStatus.textContent = "Musica de fundo tocando.";
    } else {
      backgroundMusic.pause();
      musicToggle.textContent = "Reproduzir musica";
      studioStatus.textContent = "Musica de fundo pausada.";
    }
  } catch (error) {
    studioStatus.textContent = `Nao foi possivel reproduzir a musica: ${error.message}`;
  }
});

musicVolume.addEventListener("input", () => {
  const volume = Number(musicVolume.value) / 100;
  backgroundMusic.volume = 1;
  if (musicGain) musicGain.gain.value = volume;
});

window.addEventListener("beforeunload", () => {
  if (backgroundObjectUrl) URL.revokeObjectURL(backgroundObjectUrl);
  if (mediaObjectUrl) URL.revokeObjectURL(mediaObjectUrl);
  if (musicObjectUrl) URL.revokeObjectURL(musicObjectUrl);
});

drawScene();
