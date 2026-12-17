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
const audioProfileGrid = document.querySelector("#audio-profile-grid");
const cameraSize = document.querySelector("#camera-size");
const cameraMirror = document.querySelector("#camera-mirror");
const cameraPosition = document.querySelector("#camera-position");
const mediaMirror = document.querySelector("#media-mirror");
const mediaPosition = document.querySelector("#media-position");
const guestBackgroundMode = document.querySelector("#guest-background-mode");
const guestPosition = document.querySelector("#guest-position");
const cameraQuality = document.querySelector("#camera-quality");
const cameraFps = document.querySelector("#camera-fps");
const cameraLook = document.querySelector("#camera-look");
const backgroundFile = document.querySelector("#background-file");
const backgroundMode = document.querySelector("#background-mode");
const segmentationQuality = document.querySelector("#segmentation-quality");
const savedBackgrounds = document.querySelector("#saved-backgrounds");
const saveBackgroundButton = document.querySelector("#save-background");
const useBackgroundButton = document.querySelector("#use-background");
const removeBackgroundButton = document.querySelector("#remove-background");
const mediaFile = document.querySelector("#media-file");
const musicFile = document.querySelector("#music-file");
const savedMusic = document.querySelector("#saved-music");
const saveMusicButton = document.querySelector("#save-music");
const useMusicButton = document.querySelector("#use-music");
const removeMusicButton = document.querySelector("#remove-music");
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
let currentBackgroundBlob = null;
let currentBackgroundName = "";
let selectedBackgroundFiles = [];
let mediaObjectUrl = null;
let musicObjectUrl = null;
let currentMusicBlob = null;
let currentMusicName = "";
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
let guestSegmentation = null;
let segmentationReady = false;
let guestSegmentationReady = false;
let guestSegmentationInitializing = false;
let segmenting = false;
let guestSegmenting = false;
let personCutout = null;
let guestCutout = null;
let recorder = null;
let chunks = [];
let recordedBlob = null;
let recordedName = null;
let hostSocket = null;
let hostPeer = null;
let roomId = null;

const personCanvas = document.createElement("canvas");
const personContext = personCanvas.getContext("2d");
const guestCanvas = document.createElement("canvas");
const guestContext = guestCanvas.getContext("2d");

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

function drawCover(
  source,
  x,
  y,
  width,
  height,
  mirrorX = false,
  mirrorY = false,
  filter = "none"
) {
  const sourceWidth = source.videoWidth || source.naturalWidth || source.width;
  const sourceHeight = source.videoHeight || source.naturalHeight || source.height;
  if (!sourceWidth || !sourceHeight) return;

  const scale = Math.max(width / sourceWidth, height / sourceHeight);
  const drawWidth = sourceWidth * scale;
  const drawHeight = sourceHeight * scale;
  const drawX = x + (width - drawWidth) / 2;
  const drawY = y + (height - drawHeight) / 2;

  sceneContext.save();
  sceneContext.filter = filter;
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

function drawPreview(
  x,
  y,
  width,
  height,
  mirrorX = false,
  mirrorY = false,
  filter = "none"
) {
  if (preview.readyState < 2 || !preview.videoWidth || !preview.videoHeight) {
    return false;
  }
  drawCover(preview, x, y, width, height, mirrorX, mirrorY, filter);
  return true;
}

function drawCamera(x, y, width, height) {
  const mirrorX = cameraMirror.value === "horizontal";
  const mirrorY = cameraMirror.value === "vertical";
  const filters = {
    natural: "none",
    studio: "brightness(1.04) contrast(1.08) saturate(0.92)",
    vivid: "brightness(1.03) contrast(1.12) saturate(1.18)",
  };
  if (backgroundMode.value === "remove" && personCutout) {
    drawCover(
      personCutout,
      x,
      y,
      width,
      height,
      mirrorX,
      mirrorY,
      filters[cameraLook.value] || "none"
    );
    return true;
  }
  return drawPreview(
    x,
    y,
    width,
    height,
    mirrorX,
    mirrorY,
    filters[cameraLook.value] || "none"
  );
}

function drawMedia(x, y, width, height) {
  const mirrorX = mediaMirror.value === "horizontal";
  const mirrorY = mediaMirror.value === "vertical";
  if (mediaKind === "image" && mediaImage.complete && mediaImage.naturalWidth) {
    drawCover(mediaImage, x, y, width, height, mirrorX, mirrorY);
    return true;
  }
  if (
    mediaKind === "video" &&
    mediaVideo.readyState >= 2 &&
    mediaVideo.videoWidth &&
    mediaVideo.videoHeight
  ) {
    drawCover(mediaVideo, x, y, width, height, mirrorX, mirrorY);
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
  const source =
    guestBackgroundMode.value === "remove" && guestCutout
      ? guestCutout
      : guestVideo;
  drawCover(source, x, y, width, height);
  return true;
}

function onSegmentationResults(results) {
  if (!results.segmentationMask || !preview.videoWidth || !preview.videoHeight) return;
  personCanvas.width = preview.videoWidth;
  personCanvas.height = preview.videoHeight;
  personContext.clearRect(0, 0, personCanvas.width, personCanvas.height);
  personContext.drawImage(preview, 0, 0, personCanvas.width, personCanvas.height);
  personContext.globalCompositeOperation = "destination-in";
  personContext.filter =
    segmentationQuality.value === "clean"
      ? "blur(1.2px) contrast(1.28)"
      : "blur(0.55px) contrast(1.12)";
  personContext.drawImage(
    results.segmentationMask,
    0,
    0,
    personCanvas.width,
    personCanvas.height
  );
  personContext.filter = "none";
  personContext.globalCompositeOperation = "source-over";
  personCutout = personCanvas;
}

function onGuestSegmentationResults(results) {
  if (!results.segmentationMask || !guestVideo.videoWidth || !guestVideo.videoHeight) {
    return;
  }
  guestCanvas.width = guestVideo.videoWidth;
  guestCanvas.height = guestVideo.videoHeight;
  guestContext.clearRect(0, 0, guestCanvas.width, guestCanvas.height);
  guestContext.drawImage(guestVideo, 0, 0, guestCanvas.width, guestCanvas.height);
  guestContext.globalCompositeOperation = "destination-in";
  guestContext.filter =
    segmentationQuality.value === "clean"
      ? "blur(1.2px) contrast(1.28)"
      : "blur(0.55px) contrast(1.12)";
  guestContext.drawImage(
    results.segmentationMask,
    0,
    0,
    guestCanvas.width,
    guestCanvas.height
  );
  guestContext.filter = "none";
  guestContext.globalCompositeOperation = "source-over";
  guestCutout = guestCanvas;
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

async function initializeGuestSegmentation() {
  if (guestSegmentationReady) return true;
  if (guestSegmentationInitializing) return false;
  if (!window.SelfieSegmentation) {
    studioStatus.textContent = "O recorte do convidado nao foi carregado.";
    return false;
  }
  guestSegmentationInitializing = true;
  try {
    guestSegmentation = new window.SelfieSegmentation({
      locateFile: (file) =>
        `https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation@0.1.1675465747/${file}`,
    });
    guestSegmentation.setOptions({ modelSelection: 1 });
    guestSegmentation.onResults(onGuestSegmentationResults);
    await guestSegmentation.initialize();
    guestSegmentationReady = true;
    return true;
  } catch (error) {
    studioStatus.textContent =
      `Nao foi possivel iniciar o recorte do convidado: ${error.message}`;
    return false;
  } finally {
    guestSegmentationInitializing = false;
  }
}

async function segmentGuest() {
  if (
    guestBackgroundMode.value !== "remove" ||
    guestVideo.readyState < 2 ||
    guestSegmenting ||
    !guestSegmentationReady
  ) {
    return;
  }
  guestSegmenting = true;
  try {
    await guestSegmentation.send({ image: guestVideo });
  } catch (error) {
    studioStatus.textContent =
      `Falha ao recortar o convidado: ${error.message}`;
  } finally {
    guestSegmenting = false;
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
    const cameraAnchor =
      cameraPosition.value === "right"
        ? 0.74
        : cameraPosition.value === "center"
          ? 0.5
          : 0.26;
    const cameraX = width * cameraAnchor - cameraWidth / 2;
    const cameraY = height * 0.5 - cameraHeight / 2;
    drawCamera(cameraX, cameraY, cameraWidth, cameraHeight);
  } else if (layout === "side") {
    const scale = Number(cameraSize.value) / 100;
    const cameraWidth = width * 0.62 * scale;
    const cameraHeight = height * scale;
    const cameraAreaX =
      cameraPosition.value === "right" ? width * 0.38 : 0;
    const cameraX =
      cameraAreaX + Math.max(0, (width * 0.62 - cameraWidth) / 2);
    const cameraY = Math.max(0, (height - cameraHeight) / 2);
    drawCamera(cameraX, cameraY, cameraWidth, cameraHeight);
    const mediaPositionIndex = {
      left: 0,
      center: width * 0.31,
      right: width * 0.62,
    };
    const mediaX = mediaPositionIndex[mediaPosition.value] ?? width * 0.31;
    if (!drawMedia(mediaX, 0, width * 0.38, height) && backgroundImage) {
      drawCover(backgroundImage, mediaX, 0, width * 0.38, height);
    }
  } else if (layout === "grid") {
    const scale = Number(cameraSize.value) / 100;
    const cameraWidth = width * 0.5 * scale;
    const cameraHeight = height * scale;
    const cameraAreaX =
      cameraPosition.value === "right" ? width * 0.5 : 0;
    const cameraX =
      cameraAreaX + Math.max(0, (width * 0.5 - cameraWidth) / 2);
    const cameraY = Math.max(0, (height - cameraHeight) / 2);
    drawCamera(cameraX, cameraY, cameraWidth, cameraHeight);
    const guestPositionIndex = {
      left: 0,
      center: width * 0.25,
      right: width * 0.5,
    };
    const guestX = guestPositionIndex[guestPosition.value] ?? width * 0.25;
    if (
      !drawGuest(guestX, 0, width * 0.5, height) &&
      !drawMedia(guestX, 0, width * 0.5, height) &&
      backgroundImage
    ) {
      drawCover(backgroundImage, guestX, 0, width * 0.5, height);
    }
  } else {
    if (previewMode === "camera") {
      if (
        backgroundMode.value === "remove" &&
        backgroundImage
      ) {
        drawCover(backgroundImage, 0, 0, width, height);
      }
      drawCamera(0, 0, width, height);
    } else {
      drawPreview(0, 0, width, height);
    }
  }

  if (backgroundMode.value === "remove") segmentPreview();
  if (guestBackgroundMode.value === "remove") {
    if (!guestSegmentationReady) initializeGuestSegmentation();
    segmentGuest();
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

function updateAudioProfileButtons() {
  audioProfileGrid.querySelectorAll("[data-profile]").forEach((button) => {
    const active = button.dataset.profile === audioProfile.value;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
}

audioProfileGrid.querySelectorAll("[data-profile]").forEach((button) => {
  button.addEventListener("click", () => {
    audioProfile.value = button.dataset.profile;
    updateAudioProfileButtons();
    applyLiveAudioProfile();
  });
});

audioProfile.addEventListener("change", applyLiveAudioProfile);
audioLevel.addEventListener("change", applyLiveAudioProfile);
updateAudioProfileButtons();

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
  const selectedCamera = cameraSelect.value;
  const selectedMicrophone = microphoneSelect.value;
  const selectedCameraLabel = cameraSelect.selectedOptions[0]?.textContent;
  const selectedMicrophoneLabel =
    microphoneSelect.selectedOptions[0]?.textContent;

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

  const cameraOption = [...cameraSelect.options].find(
    (option) =>
      option.value === selectedCamera ||
      option.textContent === selectedCameraLabel
  );
  if (cameraOption) {
    cameraSelect.value = cameraOption.value;
  }
  const microphoneOption = [...microphoneSelect.options].find(
    (option) =>
      option.value === selectedMicrophone ||
      option.textContent === selectedMicrophoneLabel
  );
  if (microphoneOption) {
    microphoneSelect.value = microphoneOption.value;
  }
}

function getCameraConstraints() {
  const quality = cameraQuality.value === "1080"
    ? { width: { ideal: 1920 }, height: { ideal: 1080 } }
    : { width: { ideal: 1280 }, height: { ideal: 720 } };
  const frameRate = Number(cameraFps.value) || 30;
  return {
    ...quality,
    frameRate: { ideal: frameRate, max: frameRate },
  };
}

function setSceneResolution(width, height) {
  sceneCanvas.width = width || 1280;
  sceneCanvas.height = height || 720;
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
      video: {
        ...getCameraConstraints(),
        ...(cameraSelect.value
          ? { deviceId: { exact: cameraSelect.value } }
          : {}),
      },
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
    const videoSettings = mediaStream.getVideoTracks()[0]?.getSettings() || {};
    setSceneResolution(videoSettings.width, videoSettings.height);
    await applyLiveAudioProfile();
    await listDevices();
    studioStatus.textContent =
      `Camera ativa — ${videoSettings.width || 1280}x${videoSettings.height || 720} ` +
      `@${Math.round(videoSettings.frameRate || 30)} FPS · ` +
      `${audioProfile.options[audioProfile.selectedIndex].text}.`;
  } catch (error) {
    studioStatus.textContent = `Nao foi possivel ativar os dispositivos: ${error.message}`;
  }
}

cameraSelect.addEventListener("change", startMedia);
microphoneSelect.addEventListener("change", startMedia);
cameraQuality.addEventListener("change", startMedia);
cameraFps.addEventListener("change", startMedia);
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

function loadBackgroundBlob(blob, name) {
  if (!blob) return;
  currentBackgroundBlob = blob;
  currentBackgroundName = name || "fundo";
  if (backgroundObjectUrl) URL.revokeObjectURL(backgroundObjectUrl);
  backgroundObjectUrl = URL.createObjectURL(blob);
  const image = new Image();
  image.onload = () => {
    backgroundImage = image;
    saveBackgroundButton.disabled = false;
    studioStatus.textContent = "Imagem de fundo aplicada.";
  };
  image.onerror = () => {
    studioStatus.textContent = "Nao foi possivel abrir essa imagem.";
  };
  image.src = backgroundObjectUrl;
}

backgroundFile.addEventListener("change", () => {
  selectedBackgroundFiles = [...backgroundFile.files];
  if (selectedBackgroundFiles.length === 0) return;
  const file = selectedBackgroundFiles[0];
  loadBackgroundBlob(file, file.name);
});

async function loadSavedBackgrounds() {
  if (!window.MJRecordingStore) return;
  try {
    const backgrounds = await window.MJRecordingStore.listBackgrounds();
    savedBackgrounds.replaceChildren(
      new Option("Nenhum fundo salvo", "")
    );
    backgrounds
      .sort((a, b) => b.savedAt - a.savedAt)
      .forEach((background) => {
        savedBackgrounds.add(
          new Option(background.name || "Fundo salvo", background.key)
        );
      });
    updateSavedBackgroundButtons();
  } catch (error) {
    studioStatus.textContent =
      `Nao foi possivel carregar os fundos salvos: ${error.message}`;
  }
}

function updateSavedBackgroundButtons() {
  const hasSelection = Boolean(savedBackgrounds.value);
  useBackgroundButton.disabled = !hasSelection;
  removeBackgroundButton.disabled = !hasSelection;
}

savedBackgrounds.addEventListener("change", updateSavedBackgroundButtons);

saveBackgroundButton.addEventListener("click", async () => {
  const filesToSave = selectedBackgroundFiles.length > 0
    ? selectedBackgroundFiles
    : currentBackgroundBlob
      ? [{ blob: currentBackgroundBlob, name: currentBackgroundName }]
      : [];
  if (filesToSave.length === 0) return;
  saveBackgroundButton.disabled = true;
  try {
    await Promise.all(
      filesToSave.map((file) =>
        window.MJRecordingStore.saveBackground(
          file.blob || file,
          file.name || currentBackgroundName
        )
      )
    );
    await loadSavedBackgrounds();
    studioStatus.textContent =
      `${filesToSave.length} fundo(s) salvo(s) para reutilizar.`;
  } catch (error) {
    studioStatus.textContent = `Nao foi possivel salvar o fundo: ${error.message}`;
  } finally {
    saveBackgroundButton.disabled = !currentBackgroundBlob;
  }
});

useBackgroundButton.addEventListener("click", async () => {
  if (!savedBackgrounds.value) return;
  useBackgroundButton.disabled = true;
  try {
    const saved = await window.MJRecordingStore.getBackground(
      savedBackgrounds.value
    );
    if (!saved?.blob) throw new Error("Fundo salvo nao encontrado.");
    loadBackgroundBlob(saved.blob, saved.name);
    studioStatus.textContent = "Fundo salvo aplicado.";
  } catch (error) {
    studioStatus.textContent = `Nao foi possivel usar o fundo: ${error.message}`;
  } finally {
    updateSavedBackgroundButtons();
  }
});

removeBackgroundButton.addEventListener("click", async () => {
  if (!savedBackgrounds.value) return;
  removeBackgroundButton.disabled = true;
  try {
    await window.MJRecordingStore.removeBackground(savedBackgrounds.value);
    await loadSavedBackgrounds();
    studioStatus.textContent = "Fundo salvo excluido.";
  } catch (error) {
    studioStatus.textContent = `Nao foi possivel excluir o fundo: ${error.message}`;
  } finally {
    updateSavedBackgroundButtons();
  }
});

loadSavedBackgrounds();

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

function loadMusicBlob(blob, name) {
  if (!blob) return;
  currentMusicBlob = blob;
  currentMusicName = name || "musica";
  if (musicObjectUrl) URL.revokeObjectURL(musicObjectUrl);
  musicObjectUrl = URL.createObjectURL(blob);
  backgroundMusic.src = musicObjectUrl;
  backgroundMusic.load();
  musicToggle.disabled = false;
  saveMusicButton.disabled = false;
  musicToggle.textContent = "Reproduzir musica";
  studioStatus.textContent = "Musica de fundo carregada.";
}

musicFile.addEventListener("change", () => {
  const file = musicFile.files[0];
  if (!file) return;
  loadMusicBlob(file, file.name);
});

async function loadSavedMusic() {
  if (!window.MJRecordingStore) return;
  try {
    const musicItems = await window.MJRecordingStore.listMusic();
    savedMusic.replaceChildren(new Option("Nenhuma musica salva", ""));
    musicItems
      .sort((a, b) => b.savedAt - a.savedAt)
      .forEach((music) => {
        savedMusic.add(new Option(music.name || "Musica salva", music.key));
      });
    updateSavedMusicButtons();
  } catch (error) {
    studioStatus.textContent =
      `Nao foi possivel carregar as musicas: ${error.message}`;
  }
}

function updateSavedMusicButtons() {
  const hasSelection = Boolean(savedMusic.value);
  useMusicButton.disabled = !hasSelection;
  removeMusicButton.disabled = !hasSelection;
}

savedMusic.addEventListener("change", updateSavedMusicButtons);

saveMusicButton.addEventListener("click", async () => {
  if (!currentMusicBlob) return;
  saveMusicButton.disabled = true;
  try {
    await window.MJRecordingStore.saveMusic(currentMusicBlob, currentMusicName);
    await loadSavedMusic();
    studioStatus.textContent = "Musica salva para reutilizar.";
  } catch (error) {
    studioStatus.textContent = `Nao foi possivel salvar a musica: ${error.message}`;
  } finally {
    saveMusicButton.disabled = !currentMusicBlob;
  }
});

useMusicButton.addEventListener("click", async () => {
  if (!savedMusic.value) return;
  useMusicButton.disabled = true;
  try {
    const saved = await window.MJRecordingStore.getMusic(savedMusic.value);
    if (!saved?.blob) throw new Error("Musica salva nao encontrada.");
    loadMusicBlob(saved.blob, saved.name);
    studioStatus.textContent = "Musica salva aplicada.";
  } catch (error) {
    studioStatus.textContent = `Nao foi possivel usar a musica: ${error.message}`;
  } finally {
    updateSavedMusicButtons();
  }
});

removeMusicButton.addEventListener("click", async () => {
  if (!savedMusic.value) return;
  removeMusicButton.disabled = true;
  try {
    await window.MJRecordingStore.removeMusic(savedMusic.value);
    await loadSavedMusic();
    studioStatus.textContent = "Musica salva excluida.";
  } catch (error) {
    studioStatus.textContent = `Nao foi possivel excluir a musica: ${error.message}`;
  } finally {
    updateSavedMusicButtons();
  }
});

loadSavedMusic();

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
