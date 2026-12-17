const preview = document.querySelector("#preview");
const placeholder = document.querySelector("#preview-placeholder");
const cameraSelect = document.querySelector("#camera-select");
const microphoneSelect = document.querySelector("#microphone-select");
const startPreview = document.querySelector("#start-preview");
const recordButton = document.querySelector("#record");
const shareScreenButton = document.querySelector("#share-screen");
const status = document.querySelector("#studio-status");
const downloadLink = document.querySelector("#download-recording");
const roomLink = document.querySelector("#room-link");
const copyRoomLink = document.querySelector("#copy-room-link");
const layoutSelect = document.querySelector("#layout-select");
const audioProfile = document.querySelector("#audio-profile");
const audioLevel = document.querySelector("#audio-level");

let mediaStream = null;
let screenStream = null;
let recorder = null;
let chunks = [];
let hostSocket = null;
let hostPeer = null;
let roomId = null;

function applyLiveAudioProfile() {
  if (!mediaStream) return;
  mediaStream.getAudioTracks().forEach((track) => {
    const constraints = {
      echoCancellation: true,
      noiseSuppression: audioProfile.value !== "natural",
      autoGainControl: audioProfile.value !== "natural",
    };
    track.applyConstraints(constraints).catch(() => {});
  });
  status.textContent =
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
  preview.className = `layout-${layoutSelect.value}`;
  status.textContent = `Layout aplicado: ${layoutSelect.options[layoutSelect.selectedIndex].text}.`;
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
    status.textContent = "Convidado conectado ao estúdio.";
  });
  if (mediaStream) {
    mediaStream.getTracks().forEach((track) => hostPeer.addTrack(track, mediaStream));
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
          status.textContent = result?.error || "Nao foi possivel abrir a sala.";
          return;
        }
        status.textContent = "Convite criado e sala pronta. Envie o link ao convidado.";
      });
    });
    hostSocket.on("peer-joined", async ({ role }) => {
      if (role !== "guest") return;
      createHostPeer();
      const offer = await hostPeer.createOffer();
      await hostPeer.setLocalDescription(offer);
      hostSocket.emit("offer", { roomId, offer });
      status.textContent = "Convidado entrou. Conectando...";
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
      status.textContent = "O convidado saiu da sala.";
    });
  } catch (error) {
    status.textContent = error.message;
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

  for (const camera of cameras) {
    cameraSelect.add(new Option(camera.label || "Camera", camera.deviceId));
  }
  for (const microphone of microphones) {
    microphoneSelect.add(new Option(microphone.label || "Microfone", microphone.deviceId));
  }
}

async function startMedia() {
  if (!navigator.mediaDevices?.getUserMedia) {
    status.textContent = "Este navegador nao suporta camera ou microfone.";
    return;
  }

  try {
    if (mediaStream) {
      mediaStream.getTracks().forEach((track) => track.stop());
    }

    mediaStream = await navigator.mediaDevices.getUserMedia({
      video: cameraSelect.value
        ? { deviceId: { exact: cameraSelect.value }, width: { ideal: 1280 }, height: { ideal: 720 } }
        : { width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: microphoneSelect.value
        ? { deviceId: { exact: microphoneSelect.value }, echoCancellation: true, noiseSuppression: true }
        : { echoCancellation: true, noiseSuppression: true },
    });

    preview.srcObject = mediaStream;
    preview.hidden = false;
    placeholder.hidden = true;
    recordButton.disabled = false;
    shareScreenButton.disabled = false;
    status.textContent = "Camera e microfone ativos.";
    await listDevices();
  } catch (error) {
    status.textContent = `Nao foi possivel ativar os dispositivos: ${error.message}`;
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
  const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
    ? "video/webm;codecs=vp9,opus"
    : "video/webm";
  recorder = new MediaRecorder(mediaStream, { mimeType });

  recorder.addEventListener("dataavailable", (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  });
  recorder.addEventListener("stop", () => {
    const blob = new Blob(chunks, { type: mimeType });
    const url = URL.createObjectURL(blob);
    downloadLink.href = url;
    downloadLink.download = `mj-estudio-${new Date().toISOString().replaceAll(":", "-")}.webm`;
    downloadLink.hidden = false;
    downloadLink.textContent = "Baixar gravacao";
    status.textContent = "Gravacao encerrada.";
  });

  recorder.start(1000);
  recordButton.textContent = "Encerrar gravacao";
  downloadLink.hidden = true;
  status.textContent = "Gravando no computador...";
});

shareScreenButton.addEventListener("click", async () => {
  if (!navigator.mediaDevices.getDisplayMedia) {
    status.textContent = "Este navegador nao suporta compartilhamento de tela.";
    return;
  }
  try {
    screenStream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: 30 } },
      audio: true,
    });
    preview.srcObject = screenStream;
    placeholder.hidden = true;
    status.textContent = "Tela compartilhada. Clique novamente para voltar a camera.";
  } catch (error) {
    status.textContent = `Compartilhamento cancelado: ${error.message}`;
  }
});
