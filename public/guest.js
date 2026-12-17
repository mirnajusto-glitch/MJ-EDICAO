const preview = document.querySelector("#guest-preview");
const placeholder = document.querySelector("#guest-placeholder");
const joinButton = document.querySelector("#join-room");
const status = document.querySelector("#guest-status");
const roomId = new URLSearchParams(window.location.search).get("room");

let socket = null;
let peer = null;
let stream = null;
let globalAudioProfile = "natural";
let globalAudioLevel = 100;

function createPeer() {
  peer = new RTCPeerConnection({
    iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
  });
  peer.addEventListener("icecandidate", (event) => {
    if (event.candidate) {
      socket.emit("ice", { roomId, candidate: event.candidate });
    }
  });
  peer.addEventListener("track", (event) => {
    preview.srcObject = event.streams[0];
  });
  if (stream) {
    stream.getTracks().forEach((track) => peer.addTrack(track, stream));
  }
  return peer;
}

joinButton.addEventListener("click", async () => {
  if (!roomId) {
    status.textContent = "Link invalido: o codigo da sala nao foi encontrado.";
    return;
  }
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: { echoCancellation: true, noiseSuppression: true },
    });
    preview.srcObject = stream;
    placeholder.hidden = true;

    socket = io();
    socket.emit("join", { roomId, role: "guest" }, (result) => {
      if (!result?.ok) {
        stream.getTracks().forEach((track) => track.stop());
        preview.srcObject = null;
        placeholder.hidden = false;
        status.textContent = result?.error || "Nao foi possivel entrar na sala.";
      }
    });
    socket.on("audio-profile", ({ profile, level }) => {
      globalAudioProfile = profile;
      globalAudioLevel = level;
      stream?.getAudioTracks().forEach((track) => {
        track.applyConstraints({
          echoCancellation: true,
          noiseSuppression: profile !== "natural",
          autoGainControl: profile !== "natural",
        }).catch(() => {});
      });
      status.textContent =
        `Perfil recebido do administrador: ${profile} · nivel ${level}%.`;
    });
    socket.on("offer", async (offer) => {
      createPeer();
      await peer.setRemoteDescription(offer);
      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);
      socket.emit("answer", { roomId, answer });
    });
    socket.on("ice", async ({ candidate }) => {
      if (peer && candidate) await peer.addIceCandidate(candidate);
    });
    status.textContent = "Solicitando acesso a sala...";
  } catch (error) {
    status.textContent = `Nao foi possivel entrar: ${error.message}`;
  }
});
