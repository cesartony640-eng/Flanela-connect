
const socket = io();

const $ = id => document.getElementById(id);

const state = {
  joined: false,
  room: '',
  name: '',
  avatar: null,
  users: [],
  micOn: true,
  screenOn: false,
  audioStream: null,
  screenStream: null,
  peers: new Map(),
  pendingIce: new Map(),
  audioContext: null,
  analyser: null,
  speakingFrame: null,
  speaking: false
};

const rtcConfig = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

let toastTimer;

function toast(message) {
  const el = $('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

function initials(name) {
  return (name || '?').trim().slice(0, 1).toUpperCase();
}

function addSystem(text) {
  const el = document.createElement('div');
  el.className = 'message system';
  el.textContent = text;
  $('chat-messages').appendChild(el);
  scrollChat();
}

function scrollChat() {
  $('chat-messages').scrollTop = $('chat-messages').scrollHeight;
}

function createAvatar(user, extraClass = '') {
  const avatar = document.createElement('div');
  avatar.className = `avatar ${extraClass}`.trim();

  if (user?.speaking) {
    avatar.classList.add('speaking');
  }

  if (user?.avatar) {
    const img = document.createElement('img');
    img.src = user.avatar;
    img.alt = `Foto de ${user.name || 'usuário'}`;
    img.className = 'avatar-image';
    avatar.appendChild(img);
  } else {
    avatar.textContent = initials(user?.name);
  }

  return avatar;
}

function getUser(id) {
  return state.users.find(user => user.id === id) || {
    id,
    name: id === socket.id ? state.name : 'Amigo',
    avatar: id === socket.id ? state.avatar : null,
    speaking: false
  };
}

function renderUsers(users) {
  state.users = users || [];

  $('member-count').textContent = state.users.length;
  $('call-count').textContent =
    `${state.users.length} conectado${state.users.length === 1 ? '' : 's'}`;

  $('user-list').replaceChildren();

  if (!state.users.length) {
    $('user-list').innerHTML = '<div class="muted">Ninguém por aqui.</div>';
  } else {
    state.users.forEach(user => {
      const row = document.createElement('div');
      row.className = 'user-row';

      const avatar = createAvatar(user);

      const info = document.createElement('div');
      const strong = document.createElement('strong');
      strong.textContent = user.name;

      const status = document.createElement('div');
      status.className = 'online';
      status.textContent = '● Online';

      info.append(strong, status);
      row.append(avatar, info);

      $('user-list').append(row);
    });
  }

  const me = state.users.find(user => user.id === socket.id);

  if (me) {
    updateSidebarAvatar(me);
  }

  // Atualiza os avatares dos participantes que já estão na chamada.
  state.users.forEach(user => {
    const tile = $(`tile-${user.id}`);
    if (!tile) return;

    const oldAvatar = tile.querySelector('.avatar-overlay');
    if (oldAvatar) {
      oldAvatar.replaceWith(createAvatar(user, 'avatar-overlay'));
    }
  });
}

function updateSidebarAvatar(user) {
  const old = $('side-avatar');
  if (!old) return;

  const avatar = createAvatar(user, 'small');
  avatar.id = 'side-avatar';
  old.replaceWith(avatar);
}

function clearChat() {
  const box = $('chat-messages');

  box.innerHTML = `
    <div class="chat-empty">
      <div>✦</div>
      <strong>Comece a conversa</strong>
      <span>As mensagens da sala aparecem aqui.</span>
    </div>
  `;
}

function addMessage({ name, text, time }) {
  const empty = $('chat-messages').querySelector('.chat-empty');
  if (empty) empty.remove();

  const wrap = document.createElement('div');
  wrap.className = 'message';

  const head = document.createElement('div');
  head.className = 'message-head';

  const n = document.createElement('strong');
  n.textContent = name;

  const t = document.createElement('time');
  t.textContent = new Date(time || Date.now()).toLocaleTimeString(
    'pt-BR',
    { hour: '2-digit', minute: '2-digit' }
  );

  const p = document.createElement('p');
  p.textContent = text;

  head.append(n, t);
  wrap.append(head, p);

  $('chat-messages').append(wrap);
  scrollChat();
}

// AVATARES NAS TELAS DE CHAMADA

function makeTile(id, name, stream, isLocal = false) {
  let tile = $(`tile-${id}`);

  if (!tile) {
    tile = document.createElement('div');
    tile.className = 'video-tile';
    tile.id = `tile-${id}`;

    const video = document.createElement('video');
    video.autoplay = true;
    video.playsInline = true;
    video.id = `video-${id}`;

    if (isLocal) video.muted = true;

    const user = getUser(id);
    user.name = name;

    const avatar = createAvatar(user, 'avatar-overlay');
    const label = document.createElement('div');

    label.className = 'video-label';
    label.id = `label-${id}`;

    tile.append(video, avatar, label);
    $('video-grid').append(tile);
  }

  const video = $(`video-${id}`);

  if (video.srcObject !== stream) {
    video.srcObject = stream;
  }

  $(`label-${id}`).textContent = name + (isLocal ? ' (Você)' : '');

  return tile;
}

function removeTile(id) {
  const tile = $(`tile-${id}`);
  if (tile) tile.remove();

  if (!$('video-grid').children.length) {
    $('video-grid').innerHTML = `
      <div class="empty-tile">
        <div class="empty-icon">⌁</div>
        <strong>A sala está pronta</strong>
        <span>Seus amigos aparecem aqui quando entrarem.</span>
      </div>
    `;
  }
}

// FOTO DE PERFIL PNG OU GIF

const profileInput = $('profile-input');

if (profileInput) {
  profileInput.addEventListener('change', event => {
    const file = event.target.files[0];

    if (!file) return;

    if (!['image/png', 'image/gif'].includes(file.type)) {
      toast('Escolha uma imagem PNG ou GIF.');
      profileInput.value = '';
      return;
    }

    if (file.size > 4 * 1024 * 1024) {
      toast('A imagem precisa ter no máximo 500 KB.');
      profileInput.value = '';
      return;
    }

    const reader = new FileReader();

    reader.onload = () => {
      state.avatar = reader.result;

      const preview = $('profile-preview-img');
      const initial = $('profile-initial');

      preview.src = state.avatar;
      preview.hidden = false;

      if (initial) initial.hidden = true;

      const previewBox = $('profile-preview');
      if (previewBox) {
        previewBox.classList.toggle('has-image', true);
      }

      const me = state.users.find(user => user.id === socket.id);

      if (me) {
        me.avatar = state.avatar;
        updateSidebarAvatar(me);
        renderUsers(state.users);
      }

      if (state.joined) {
        socket.emit('profile-update', state.avatar);
      }

      toast('Foto de perfil selecionada!');
    };

    reader.onerror = () => toast('Não foi possível carregar essa imagem.');

    reader.readAsDataURL(file);
  });
}

const removeProfileButton = $('remove-profile');

if (removeProfileButton) {
  removeProfileButton.addEventListener('click', () => {
    state.avatar = null;

    if (profileInput) profileInput.value = '';

    const preview = $('profile-preview-img');
    const initial = $('profile-initial');

    if (preview) {
      preview.src = '';
      preview.hidden = true;
    }

    if (initial) initial.hidden = false;

    const previewBox = $('profile-preview');
    if (previewBox) {
      previewBox.classList.remove('has-image');
    }

    if (state.joined) {
      socket.emit('profile-update', null);

      const me = state.users.find(user => user.id === socket.id);
      if (me) me.avatar = null;

      renderUsers(state.users);
    }

    toast('Foto removida.');
  });
}

// DETECÇÃO AUTOMÁTICA DE VOZ

function stopVoiceDetection() {
  if (state.speakingFrame) {
    cancelAnimationFrame(state.speakingFrame);
    state.speakingFrame = null;
  }

  if (state.audioContext) {
    state.audioContext.close().catch(() => {});
    state.audioContext = null;
  }

  state.analyser = null;

  if (state.speaking) {
    state.speaking = false;
    socket.emit('speaking', false);
  }
}

async function startVoiceDetection() {
  stopVoiceDetection();

  if (!state.audioStream || !state.micOn) return;

  try {
    const AudioContextClass =
      window.AudioContext || window.webkitAudioContext;

    if (!AudioContextClass) return;

    state.audioContext = new AudioContextClass();

    const source = state.audioContext.createMediaStreamSource(
      state.audioStream
    );

    state.analyser = state.audioContext.createAnalyser();
    state.analyser.fftSize = 512;
    state.analyser.smoothingTimeConstant = 0.5;

    source.connect(state.analyser);

    const data = new Uint8Array(state.analyser.fftSize);
    let lastChange = 0;

    function detect() {
      if (!state.joined || !state.micOn || !state.analyser) return;

      state.analyser.getByteTimeDomainData(data);

      let sum = 0;

      for (let i = 0; i < data.length; i++) {
        const value = (data[i] - 128) / 128;
        sum += value * value;
      }

      const volume = Math.sqrt(sum / data.length);
      const now = Date.now();

      const isSpeaking = volume > 0.025;

      if (isSpeaking !== state.speaking && now - lastChange > 180) {
        state.speaking = isSpeaking;
        lastChange = now;

        socket.emit('speaking', isSpeaking);

        const me = state.users.find(user => user.id === socket.id);

        if (me) {
          me.speaking = isSpeaking;
          renderUsers(state.users);
        }
      }

      state.speakingFrame = requestAnimationFrame(detect);
    }

    detect();
  } catch (error) {
    console.warn('Erro na detecção de voz:', error);
  }
}

// MICROFONE

async function ensureAudio() {
  if (state.audioStream) return state.audioStream;

  try {
    state.audioStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      },
      video: false
    });

    return state.audioStream;
  } catch (error) {
    toast('Permita o acesso ao microfone para entrar na voz.');
    throw error;
  }
}

// WEBRTC

function getPeer(id, name) {
  if (state.peers.has(id)) return state.peers.get(id);

  const pc = new RTCPeerConnection(rtcConfig);
  const stream = new MediaStream();

  const peer = {
    pc,
    stream,
    name,
    videoSender: null
  };

  state.peers.set(id, peer);

  const audio = state.audioStream;

  if (audio) {
    audio.getAudioTracks().forEach(track => {
      pc.addTrack(track, audio);
    });
  }

  const transceiver = pc.addTransceiver('video', {
    direction: 'sendrecv'
  });

  peer.videoSender = transceiver.sender;

  pc.ontrack = event => {
    event.streams?.[0]?.getTracks().forEach(track => {
      if (!stream.getTracks().some(x => x.id === track.id)) {
        stream.addTrack(track);
      }
    });

    if (!event.streams || !event.streams.length) {
      if (!stream.getTracks().some(x => x.id === event.track.id)) {
        stream.addTrack(event.track);
      }
    }

    makeTile(id, name, stream);
  };

  pc.onicecandidate = event => {
    if (event.candidate) {
      socket.emit('webrtc-ice', {
        to: id,
        data: event.candidate
      });
    }
  };

  pc.onconnectionstatechange = () => {
    if (['failed', 'closed', 'disconnected'].includes(pc.connectionState)) {
      if (pc.connectionState !== 'disconnected') {
        closePeer(id);
      }
    }
  };

  return peer;
}

async function offerTo(id, name) {
  const peer = getPeer(id, name);

  try {
    const offer = await peer.pc.createOffer();
    await peer.pc.setLocalDescription(offer);

    socket.emit('webrtc-offer', {
      to: id,
      data: peer.pc.localDescription
    });
  } catch (error) {
    console.error('offer', error);
    toast('Não foi possível iniciar conexão com um participante.');
  }
}

async function applyIce(id, candidate) {
  const peer = state.peers.get(id);

  if (!peer || !peer.pc.remoteDescription) {
    if (!state.pendingIce.has(id)) {
      state.pendingIce.set(id, []);
    }

    state.pendingIce.get(id).push(candidate);
    return;
  }

  try {
    await peer.pc.addIceCandidate(new RTCIceCandidate(candidate));
  } catch (error) {
    console.warn('ICE candidate', error);
  }
}

async function flushIce(id) {
  const list = state.pendingIce.get(id) || [];
  state.pendingIce.delete(id);

  for (const candidate of list) {
    await applyIce(id, candidate);
  }
}

function closePeer(id) {
  const peer = state.peers.get(id);

  if (peer) {
    peer.pc.ontrack = null;
    peer.pc.close();
    state.peers.delete(id);
  }

  state.pendingIce.delete(id);
  removeTile(id);
}

// ENTRAR NA SALA

async function join(name, room) {
  try {
    await ensureAudio();
  } catch {
    return;
  }

  state.name = name;
  state.room = room;
  state.joined = true;

  socket.emit('join-room', { name, room });

  $('welcome').classList.add('hidden');
  $('call-area').classList.remove('hidden');

  $('side-name').textContent = name;
  $('side-room').textContent = room;

  $('room-title').textContent = room
    .replace(/[-_]/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase());

  $('connection-status').textContent = 'Conectando';
  $('copy-invite').disabled = false;
  $('chat-input').disabled = false;
  $('send-btn').disabled = false;

  $('mic-btn').classList.add('active');
  $('mic-btn').querySelector('small').textContent = 'Microfone';

  $('video-grid').innerHTML = '';

  const local = new MediaStream(state.audioStream.getAudioTracks());

  makeTile(socket.id, name, local, true);

  const localUser = {
    id: socket.id,
    name,
    avatar: state.avatar,
    speaking: false
  };

  renderUsers([localUser]);

  if (state.avatar) {
    socket.emit('profile-update', state.avatar);
  }

  startVoiceDetection();
}

// SAIR DA SALA

function leave() {
  if (!state.joined) return;

  stopVoiceDetection();

  state.peers.forEach((_, id) => closePeer(id));

  state.audioStream?.getTracks().forEach(track => track.stop());
  state.screenStream?.getTracks().forEach(track => track.stop());

  state.audioStream = null;
  state.screenStream = null;
  state.joined = false;
  state.screenOn = false;

  state.micOn = true;
  state.speaking = false;

  socket.disconnect();
  socket.connect();

  $('welcome').classList.remove('hidden');
  $('call-area').classList.add('hidden');

  $('copy-invite').disabled = true;
  $('chat-input').disabled = true;
  $('send-btn').disabled = true;

  $('connection-status').textContent = 'Desconectado';

  $('screen-btn').classList.remove('active');
  $('mic-btn').classList.remove('active');

  $('video-grid').innerHTML = '';

  renderUsers([]);
  clearChat();
}

// FORMULÁRIO DE ENTRADA

$('join-form').addEventListener('submit', event => {
  event.preventDefault();

  const name = $('name-input').value.trim();

  const room = $('room-input').value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 32);

  if (!name || !room) {
    toast('Preencha seu nome e a sala.');
    return;
  }

  join(name, room);
});

// CHAT

$('chat-form').addEventListener('submit', event => {
  event.preventDefault();

  const text = $('chat-input').value.trim();

  if (!text || !state.joined) return;

  socket.emit('chat-message', text);
  $('chat-input').value = '';
});

// BOTÃO DO MICROFONE

$('mic-btn').addEventListener('click', async () => {
  if (!state.audioStream) return;

  state.micOn = !state.micOn;

  state.audioStream.getAudioTracks().forEach(track => {
    track.enabled = state.micOn;
  });

  $('mic-btn').classList.toggle('active', state.micOn);

  $('mic-btn').querySelector('small').textContent =
    state.micOn ? 'Microfone' : 'Mudo';

  if (state.micOn) {
    startVoiceDetection();
  } else {
    stopVoiceDetection();
  }

  toast(state.micOn ? 'Microfone ligado' : 'Microfone mutado');
});

// COMPARTILHAMENTO DE TELA

$('screen-btn').addEventListener('click', async () => {
  if (!state.joined) return;

  if (!state.screenOn) {
    try {
      state.screenStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 30 },
        audio: true
      });

      const track = state.screenStream.getVideoTracks()[0];

      if (!track) {
        toast('Não foi possível compartilhar essa tela.');
        return;
      }

      state.screenOn = true;

      makeTile(
        `screen-${socket.id}`,
        `${state.name} • Tela`,
        state.screenStream,
        true
      );

      for (const [id, peer] of state.peers) {
        await peer.videoSender.replaceTrack(track);

        const offer = await peer.pc.createOffer();
        await peer.pc.setLocalDescription(offer);

        socket.emit('webrtc-offer', {
          to: id,
          data: peer.pc.localDescription
        });
      }

      track.onended = stopScreen;

      $('screen-btn').classList.add('active');
      $('screen-btn').querySelector('small').textContent = 'Parar tela';

      toast('Compartilhamento iniciado');
    } catch (error) {
      toast('Compartilhamento cancelado ou indisponível.');
    }
  } else {
    stopScreen();
  }
});

async function stopScreen() {
  if (!state.screenOn) return;

  state.screenOn = false;

  state.screenStream?.getTracks().forEach(track => track.stop());
  state.screenStream = null;

  removeTile(`screen-${socket.id}`);

  for (const [id, peer] of state.peers) {
    await peer.videoSender.replaceTrack(null);

    const offer = await peer.pc.createOffer();
    await peer.pc.setLocalDescription(offer);

    socket.emit('webrtc-offer', {
      to: id,
      data: peer.pc.localDescription
    });
  }

  $('screen-btn').classList.remove('active');
  $('screen-btn').querySelector('small').textContent = 'Compartilhar';

  toast('Compartilhamento encerrado');
}

// SAIR

$('leave-btn').addEventListener('click', leave);

// COPIAR CONVITE

$('copy-invite').addEventListener('click', async () => {
  const url = new URL(location.href);
  url.searchParams.set('room', state.room);

  try {
    await navigator.clipboard.writeText(url.toString());
    toast('Convite copiado!');
  } catch {
    toast(url.toString());
  }
});

// EVENTOS DO SOCKET

socket.on('connect', () => {
  $('connection-status').textContent =
    state.joined ? 'Reconectado' : 'Desconectado';

  if (state.joined) {
    socket.emit('join-room', {
      name: state.name,
      room: state.room
    });
  }
});

socket.on('room-joined', ({ room, users }) => {
  state.room = room;

  $('connection-status').textContent = 'Conectado';

  const allUsers = [
    ...(users || []),
    {
      id: socket.id,
      name: state.name,
      avatar: state.avatar,
      speaking: false
    }
  ];

  renderUsers(allUsers);

  users?.forEach(user => {
    getPeer(user.id, user.name);
  });

  if (state.avatar) {
    socket.emit('profile-update', state.avatar);
  }

  addSystem(`Você entrou em ${room}.`);
});

socket.on('peer-joined', ({ id, name }) => {
  addSystem(`${name} entrou na sala.`);
  offerTo(id, name);
});

socket.on('users-updated', users => {
  renderUsers(users);
});

socket.on('peer-left', ({ id, name }) => {
  closePeer(id);
  addSystem(`${name} saiu da sala.`);
});

socket.on('profile-updated', ({ id, avatar }) => {
  const user = state.users.find(item => item.id === id);

  if (user) {
    user.avatar = avatar;
    renderUsers(state.users);
  }
});

// ATUALIZA A BORDA QUANDO ALGUÉM FALA

socket.on('speaking-updated', ({ id, speaking }) => {
  const user = state.users.find(item => item.id === id);

  if (!user) return;

  user.speaking = speaking;
  renderUsers(state.users);
});

socket.on('chat-message', addMessage);
socket.on('system-message', addSystem);

// SINALIZAÇÃO WEBRTC

socket.on('webrtc-offer', async ({ from, data }) => {
  const user = state.users.find(item => item.id === from);

  const peer = getPeer(from, user?.name || 'Amigo');
  
  try {
    await peer.pc.setRemoteDescription(
      new RTCSessionDescription(data)
    );

    await flushIce(from);

    const answer = await peer.pc.createAnswer();
    await peer.pc.setLocalDescription(answer);

    socket.emit('webrtc-answer', {
      to: from,
      data: peer.pc.localDescription
    });
  } catch (error) {
    console.error('answer', error);
  }
});

socket.on('webrtc-answer', async ({ from, data }) => {
  const peer = state.peers.get(from);
  if (!peer) return;

  try {
    await peer.pc.setRemoteDescription(
      new RTCSessionDescription(data)
    );

    await flushIce(from);
  } catch (error) {
    console.error('remote answer', error);
  }
});

socket.on('webrtc-ice', ({ from, data }) => {
  applyIce(from, data);
});

// CONVITE POR LINK

const inviteRoom = new URLSearchParams(location.search).get('room');

if (inviteRoom) {
  $('room-input').value = inviteRoom;
}
