const socket = io();
let myUsername = null;
let currentTheme = localStorage.getItem('terminal-theme') || 'matrix';
let isRecording = false;
let mediaRecorder = null;
let audioChunks = [];
let typingTimeout = null;
let replyToId = null;

const canvas = document.getElementById('matrix-bg');
const ctx = canvas.getContext('2d');

function resizeCanvas() { canvas.width = window.innerWidth; canvas.height = window.innerHeight; }
resizeCanvas();
window.addEventListener('resize', resizeCanvas);

const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789@#$%^&*()_+-=[]{}|;:,.<>?';
const fontSize = 14;
let columns = Math.floor(canvas.width / fontSize);
let drops = Array(columns).fill(1);

function drawMatrix() {
  ctx.fillStyle = 'rgba(10, 10, 10, 0.05)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--green').trim() || '#00ff41';
  ctx.font = fontSize + 'px monospace';
  for (let i = 0; i < drops.length; i++) {
    const text = chars[Math.floor(Math.random() * chars.length)];
    ctx.fillText(text, i * fontSize, drops[i] * fontSize);
    if (drops[i] * fontSize > canvas.height && Math.random() > 0.975) drops[i] = 0;
    drops[i]++;
  }
}
setInterval(drawMatrix, 50);

document.documentElement.setAttribute('data-theme', currentTheme);

const bootLines = [
  { text: '[SYSTEM BOOT] Initializing kernel modules...', type: 'ok', delay: 300 },
  { text: '[OK] Network interface: eth0 established', type: 'ok', delay: 600 },
  { text: '[OK] Encryption protocol: AES-256-GCM', type: 'ok', delay: 900 },
  { text: '[OK] TLS handshake: VERIFIED', type: 'ok', delay: 1200 },
  { text: '[OK] Firewall rules: LOADED', type: 'ok', delay: 1500 },
  { text: '[OK] Secure channel: ACTIVE', type: 'ok', delay: 1800 },
  { text: '[WARN] External access detected', type: 'warn', delay: 2200 },
  { text: '[OK] Threat level: MONITORING', type: 'ok', delay: 2500 },
  { text: '', type: 'ok', delay: 2800 },
  { text: '> SYSTEM READY.', type: 'ok', delay: 3000 },
];

const bootLog = document.getElementById('boot-log');
const keyInputArea = document.getElementById('key-input-area');
const keyInput = document.getElementById('key-input');
const authMessage = document.getElementById('auth-message');
let bootIndex = 0;

function showBootLine() {
  if (bootIndex >= bootLines.length) { keyInputArea.classList.remove('hidden'); keyInput.focus(); return; }
  const line = bootLines[bootIndex];
  const div = document.createElement('div');
  div.className = 'boot-line ' + line.type;
  div.textContent = line.text;
  bootLog.appendChild(div);
  bootIndex++;
  setTimeout(showBootLine, line.delay - (bootIndex > 1 ? bootLines[bootIndex - 2].delay : 0));
}
setTimeout(showBootLine, 500);

keyInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { const key = keyInput.value.trim(); if (key) socket.emit('authenticate', { key }); }
});

socket.on('auth_result', (data) => {
  authMessage.classList.remove('hidden', 'denied', 'success');
  if (data.success) {
    myUsername = data.username;
    authMessage.textContent = '> ACCESS GRANTED.';
    authMessage.classList.add('success');
    setTimeout(() => {
      document.getElementById('login-screen').classList.remove('active');
      document.getElementById('chat-screen').classList.add('active');
      document.getElementById('username-prompt').textContent = myUsername + '@terminal:~$ ';
      const flash = document.createElement('div'); flash.className = 'flash active'; document.body.appendChild(flash);
      setTimeout(() => flash.remove(), 300);
      addSystemMessage('CONNECTION ESTABLISHED.');
      document.getElementById('status-text').textContent = 'CONNECTED';
      document.getElementById('user-count').textContent = data.userCount || '1';
    }, 800);
  } else {
    authMessage.textContent = '> ' + data.message + '. TERMINATING...';
    authMessage.classList.add('denied');
    keyInput.value = '';
    const terminal = document.querySelector('.terminal-window');
    terminal.style.animation = 'shake 0.5s';
    setTimeout(() => terminal.style.animation = '', 500);
  }
});

socket.on('user_count_update', (data) => {
  document.getElementById('user-count').textContent = data.userCount;
});

const msgInput = document.getElementById('msg-input');
const messagesDiv = document.getElementById('messages');

function formatTime(isoString) {
  const d = new Date(isoString);
  return d.toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
}

function escapeHtml(text) { const div = document.createElement('div'); div.textContent = text; return div.innerHTML; }

function renderCodeBlock(code) {
  let highlighted = escapeHtml(code);
  highlighted = highlighted.replace(/\/\/.*$/gm, '<span class="code-comment">$&</span>');
  highlighted = highlighted.replace(/\/\*[\s\S]*?\*\//g, '<span class="code-comment">$&</span>');
  highlighted = highlighted.replace(/\b(function|const|let|var|if|else|return|for|while|class|import|export|default|from|new|this|async|await|try|catch|throw|switch|case|break|continue|typeof|instanceof|in|of|null|undefined|true|false)\b/g, '<span class="code-keyword">$&</span>');
  highlighted = highlighted.replace(/(["'`])(?:(?!\1|\\).|\\.)*\1/g, '<span class="code-string">$&</span>');
  highlighted = highlighted.replace(/\b(\d+\.?\d*)\b/g, '<span class="code-number">$&</span>');
  return '<pre class="code-block"><code>' + highlighted + '</code></pre>';
}

function renderMessageText(text) {
  let rendered = escapeHtml(text);
  rendered = rendered.replace(/```([\s\S]*?)```/g, (_, code) => renderCodeBlock(code));
  rendered = rendered.replace(/`([^`]+)`/g, '<code class="inline-code">$1</code>');
  return rendered;
}

function scrollToBottom() {
  if (!messagesDiv) return;
  // Use setTimeout to ensure DOM has updated
  setTimeout(() => {
    messagesDiv.scrollTop = messagesDiv.scrollHeight;
  }, 10);
}

function addMessage(data) {
  const div = document.createElement('div');
  div.className = 'message';
  div.dataset.id = data.id;
  let replyHtml = '';
  if (data.replyTo) {
    const orig = messagesMap.get(data.replyTo);
    if (orig) {
      replyHtml = '<div class="reply-quote">┌─ 引用 ' + orig.username + ' ─<br>│ ' + escapeHtml(orig.text).substring(0, 80) + '<br>└────────────────────────</div>';
    }
  }
  let fileHtml = '';
  if (data.file) {
    if (data.file.mimetype && data.file.mimetype.startsWith('image/')) {
      fileHtml = '<div class="file-message"><img src="' + data.file.url + '" class="file-image" alt="image"></div>';
    } else {
      const sizeStr = data.file.size > 1048576 ? (data.file.size / 1048576).toFixed(1) + 'MB' : (data.file.size / 1024).toFixed(1) + 'KB';
      fileHtml = '<div class="file-message">[FILE] ' + escapeHtml(data.file.originalname) + ' (' + sizeStr + ') <a href="' + data.file.url + '" target="_blank" class="download-link">[DOWNLOAD]</a></div>';
    }
  }
  let destroyHtml = '';
  if (data.destroyIn) {
    destroyHtml = ' <span class="destroy-badge" data-msgid="' + data.id + '" data-seconds="' + data.destroyIn + '">🔥 ' + data.destroyIn + 's</span>';
  }
  const reactionsHtml = '<div class="reactions" data-msgid="' + data.id + '"></div><div class="reaction-picker hidden" data-msgid="' + data.id + '">👍❤️🔥😂👎</div>';
  div.innerHTML = '<span class="timestamp">[' + formatTime(data.timestamp) + ']</span> <span class="username user-' + data.username + '">' + data.username + '</span> <span class="text">> ' + renderMessageText(data.text) + '</span>' + destroyHtml + fileHtml + replyHtml + '<span class="msg-actions"><button class="action-btn quote-btn" data-msgid="' + data.id + '">QUOTE</button><button class="action-btn react-btn" data-msgid="' + data.id + '">REACT</button></span>' + reactionsHtml + '<div class="read-status" data-msgid="' + data.id + '"></div>';
  messagesDiv.appendChild(div);
  scrollToBottom();
  messagesMap.set(data.id, data);
  if (data.username !== myUsername) {
    socket.emit('message_received', { messageId: data.id });
  }
  div.querySelector('.quote-btn').addEventListener('click', () => { replyToId = data.id; msgInput.focus(); });
  div.querySelector('.react-btn').addEventListener('click', (e) => {
    const picker = e.target.closest('.message').querySelector('.reaction-picker');
    picker.classList.toggle('hidden');
  });
  div.querySelector('.reaction-picker').addEventListener('click', (e) => {
    if (e.target.textContent.trim()) { socket.emit('reaction', { messageId: data.id, emoji: e.target.textContent.trim() }); e.target.classList.add('hidden'); }
  });
}

const messagesMap = new Map();

function addSystemMessage(text) {
  const div = document.createElement('div');
  div.className = 'message system';
  div.textContent = '[SYSTEM] ' + text;
  messagesDiv.appendChild(div);
  scrollToBottom();
}

socket.on('message', (data) => { addMessage(data); });

socket.on('message_destroy', (data) => {
  const el = messagesDiv.querySelector('[data-id="' + data.id + '"]');
  if (el) { el.classList.add('destroying'); setTimeout(() => el.remove(), 500); }
});

socket.on('message_read', (data) => {
  const el = messagesDiv.querySelector('.read-status[data-msgid="' + data.messageId + '"]');
  if (el) el.innerHTML = '<span class="read-text">[✓✓] READ ' + new Date(data.timestamp).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) + '</span>';
});

socket.on('message_received', (data) => {
  const el = messagesDiv.querySelector('.read-status[data-msgid="' + data.messageId + '"]');
  if (el) el.innerHTML = '<span class="received-text">[✓✓] DELIVERED</span>';
});

socket.on('typing_start', (data) => {
  document.getElementById('typing-indicator').textContent = data.username + ' 正在输入...';
  document.getElementById('typing-indicator').classList.remove('hidden');
});

socket.on('typing_stop', (data) => {
  const el = document.getElementById('typing-indicator');
  if (el.textContent.includes(data.username)) { el.classList.add('hidden'); el.textContent = ''; }
});

socket.on('reaction_update', (data) => {
  const container = messagesDiv.querySelector('.reactions[data-msgid="' + data.messageId + '"]');
  if (!container) return;
  container.innerHTML = '';
  for (const [emoji, users] of Object.entries(data.reactions)) {
    const count = Object.keys(users).length;
    const badge = document.createElement('span');
    badge.className = 'reaction-badge';
    badge.textContent = emoji + count;
    container.appendChild(badge);
  }
});

socket.on('poll_created', (data) => {
  addSystemMessage('📊 POLL CREATED by ' + data.createdBy);
  const div = document.createElement('div');
  div.className = 'poll-container';
  div.dataset.pollId = data.pollId;
  let optionsHtml = '';
  data.options.forEach((opt, i) => {
    optionsHtml += '<div class="poll-option"><span class="poll-label">' + (i + 1) + '. ' + escapeHtml(opt) + '</span><div class="poll-bar"><div class="poll-fill" data-index="' + i + '" style="width:0%"></div></div><span class="poll-count" data-index="' + i + '">0</span></div>';
  });
  div.innerHTML = '<div class="poll-box">' + optionsHtml + '</div><div class="poll-actions">投票: /vote ' + data.pollId + ' &lt;选项号&gt;</div>';
  messagesDiv.appendChild(div);
  messagesDiv.scrollTop = messagesDiv.scrollHeight;
  activePolls.set(data.pollId, data);
});

socket.on('poll_update', (data) => {
  const container = messagesDiv.querySelector('.poll-container[data-poll-id="' + data.pollId + '"]');
  if (!container) return;
  const poll = activePolls.get(data.pollId);
  if (!poll) return;
  const total = data.totalVotes || 1;
  poll.options.forEach((_, i) => {
    const count = data.votes[i] || 0;
    const pct = Math.round((count / total) * 100);
    container.querySelector('.poll-fill[data-index="' + i + '"]').style.width = pct + '%';
    container.querySelector('.poll-count[data-index="' + i + '"]').textContent = count;
  });
});

socket.on('system', (data) => { addSystemMessage(data.message); });
socket.on('connect', () => { if (myUsername) document.getElementById('status-text').textContent = 'CONNECTED'; });
socket.on('disconnect', () => { document.getElementById('status-text').textContent = 'DISCONNECTED'; addSystemMessage('连接已断开'); });

function sendMessage() {
  let text = msgInput.value.trim();
  if (!text) return;
  if (replyToId) {
    const orig = messagesMap.get(replyToId);
    if (orig) text = '> 引用 ' + orig.username + ': ' + orig.text.substring(0, 50) + '...\n' + text;
    replyToId = null;
  }
  const destroyMatch = text.match(/^\/destroy\s+(\d+)(s|m)\s+(.*)/);
  if (destroyMatch) {
    let secs = parseInt(destroyMatch[1]);
    if (destroyMatch[2] === 'm') secs *= 60;
    socket.emit('message', { text: destroyMatch[3], destroyIn: secs });
    msgInput.value = '';
    return;
  }
  if (text.startsWith('/')) {
    handleCommand(text);
    msgInput.value = '';
    return;
  }
  socket.emit('message', { text });
  msgInput.value = '';
  socket.emit('typing_stop');
}

function handleCommand(text) {
  const parts = text.split(' ');
  const cmd = parts[0].toLowerCase();

  if (cmd === '/help') {
    addSystemMessage('可用命令:\n/theme <名称> - 切换主题\n/dice - 掷骰子\n/coin - 翻硬币');
    return;
  }
  if (cmd === '/theme') {
    const theme = parts[1] || 'matrix';
    currentTheme = theme;
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('terminal-theme', theme);
    addSystemMessage('THEME LOADED: ' + theme);
    return;
  }
  if (cmd === '/dice') {
    const result = Math.floor(Math.random() * 6) + 1;
    const faces = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
    addSystemMessage('🎲 DICE: ' + faces[result - 1] + ' (' + result + ')');
    return;
  }
  if (cmd === '/coin') {
    const result = Math.random() < 0.5 ? 'HEADS' : 'TAILS';
    addSystemMessage('🪙 COIN: ' + result);
    return;
  }
  if (cmd !== '/') {
    addSystemMessage('未知命令: ' + cmd + ' (输入 /help 查看可用命令)');
  }
}

msgInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { sendMessage(); return; }
  socket.emit('typing_start');
  clearTimeout(typingTimeout);
  typingTimeout = setTimeout(() => socket.emit('typing_stop'), 2000);
});

document.addEventListener('click', () => {
  if (document.getElementById('chat-screen').classList.contains('active')) msgInput.focus();
});

const emojiBtn = document.getElementById('emoji-btn');
const emojiPanel = document.getElementById('emoji-panel');
if (emojiBtn) {
  emojiBtn.addEventListener('click', (e) => { e.stopPropagation(); emojiPanel.classList.toggle('hidden'); });
  emojiPanel.addEventListener('click', (e) => {
    if (e.target.classList.contains('emoji-item')) { msgInput.value += e.target.textContent; msgInput.focus(); emojiPanel.classList.add('hidden'); }
  });
}
document.addEventListener('click', (e) => { if (!emojiPanel.contains(e.target) && e.target !== emojiBtn) emojiPanel.classList.add('hidden'); });

const uploadBtn = document.getElementById('upload-btn');
const fileInput = document.getElementById('file-input');
if (uploadBtn) {
  uploadBtn.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const formData = new FormData();
    formData.append('file', file);
    try {
      const res = await fetch('/upload', { method: 'POST', body: formData });
      const data = await res.json();
      socket.emit('file_message', { text: '', filename: data.filename, originalname: data.originalname, size: data.size, mimetype: data.mimetype, url: data.url });
    } catch (err) { addSystemMessage('上传失败: ' + err.message); }
    fileInput.value = '';
  });
}

const micBtn = document.getElementById('mic-btn');
if (micBtn) {
  micBtn.addEventListener('click', async () => {
    if (isRecording) {
      mediaRecorder.stop();
      micBtn.classList.remove('recording');
      isRecording = false;
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaRecorder = new MediaRecorder(stream);
      audioChunks = [];
      mediaRecorder.ondataavailable = (e) => audioChunks.push(e.data);
      mediaRecorder.onstop = async () => {
        const blob = new Blob(audioChunks, { type: 'audio/webm' });
        const file = new File([blob], 'voice-' + Date.now() + '.webm', { type: 'audio/webm' });
        const formData = new FormData();
        formData.append('file', file);
        try {
          const res = await fetch('/upload', { method: 'POST', body: formData });
          const data = await res.json();
          socket.emit('file_message', { text: '[AUDIO]', filename: data.filename, originalname: data.originalname, size: data.size, mimetype: data.mimetype, url: data.url });
        } catch (err) { addSystemMessage('语音上传失败'); }
        stream.getTracks().forEach(t => t.stop());
      };
      mediaRecorder.start();
      micBtn.classList.add('recording');
      isRecording = true;
    } catch (err) { addSystemMessage('麦克风访问失败'); }
  });
}

const activePolls = new Map();

// Command Autocomplete
const COMMANDS = [
  { cmd: '/help', desc: '显示帮助', params: null },
  { cmd: '/theme', desc: '切换主题', params: ['matrix', 'cyberpunk', 'minimal', 'retro', 'ocean'] },
  { cmd: '/dice', desc: '掷骰子', params: null },
  { cmd: '/coin', desc: '翻硬币', params: null }
];

const suggestionsEl = document.getElementById('command-suggestions');
let selectedCmd = null;
let selectedIndex = 0;

function showSuggestions() {
  if (!suggestionsEl) return;
  suggestionsEl.innerHTML = '';
  const input = msgInput.value.trim();
  
  if (!input.startsWith('/')) { suggestionsEl.classList.add('hidden'); return; }
  
  const parts = input.split(' ');
  
  // Level 2: Show params if command selected
  if (selectedCmd && selectedCmd.params) {
    selectedCmd.params.forEach((param, i) => {
      const div = document.createElement('div');
      div.className = 'suggestion-item' + (i === selectedIndex ? ' selected' : '');
      div.innerHTML = '<span class="suggestion-param">' + escapeHtml(param) + '</span><span class="suggestion-desc">' + selectedCmd.desc + '</span>';
      div.addEventListener('click', () => selectParam(param));
      div.addEventListener('mouseenter', () => { selectedIndex = i; updateSelection(); });
      suggestionsEl.appendChild(div);
    });
    suggestionsEl.classList.remove('hidden');
    return;
  }
  
  // Level 1: Show commands
  const cmdPart = parts[0].toLowerCase();
  const filtered = COMMANDS.filter(c => c.cmd.startsWith(cmdPart));
  
  if (filtered.length === 0) { suggestionsEl.classList.add('hidden'); return; }
  
  filtered.forEach((cmd, i) => {
    const div = document.createElement('div');
    div.className = 'suggestion-item' + (i === selectedIndex ? ' selected' : '');
    div.innerHTML = '<span class="suggestion-cmd">' + escapeHtml(cmd.cmd) + '</span><span class="suggestion-desc">' + escapeHtml(cmd.desc) + '</span>';
    div.addEventListener('click', () => selectCommand(cmd));
    div.addEventListener('mouseenter', () => { selectedIndex = i; updateSelection(); });
    suggestionsEl.appendChild(div);
  });
  suggestionsEl.classList.remove('hidden');
}

function updateSelection() {
  if (!suggestionsEl) return;
  const items = suggestionsEl.querySelectorAll('.suggestion-item');
  items.forEach((item, i) => item.classList.toggle('selected', i === selectedIndex));
}

function selectCommand(cmd) {
  selectedCmd = cmd;
  selectedIndex = 0;
  msgInput.value = cmd.cmd + ' ';
  msgInput.focus();
  
  if (cmd.params && cmd.params.length > 0) {
    showSuggestions();
  } else {
    suggestionsEl.classList.add('hidden');
  }
}

function selectParam(param) {
  msgInput.value = selectedCmd.cmd + ' ' + param + ' ';
  selectedCmd = null;
  selectedIndex = 0;
  suggestionsEl.classList.add('hidden');
  msgInput.focus();
}

msgInput.addEventListener('input', (e) => {
  const val = msgInput.value;
  if (!val.startsWith('/')) { selectedCmd = null; }
  
  // Reset to level 1 if user deleted the space after command
  if (selectedCmd && val.split(' ').length <= 1) { selectedCmd = null; }
  
  if (val.startsWith('/') && val.length > 0) {
    selectedIndex = 0;
    showSuggestions();
  } else {
    suggestionsEl.classList.add('hidden');
  }
});

msgInput.addEventListener('keydown', (e) => {
  if (!suggestionsEl || suggestionsEl.classList.contains('hidden')) {
    if (e.key === 'Enter') { sendMessage(); return; }
    socket.emit('typing_start');
    clearTimeout(typingTimeout);
    typingTimeout = setTimeout(() => socket.emit('typing_stop'), 2000);
    return;
  }
  
  const items = suggestionsEl.querySelectorAll('.suggestion-item');
  const count = items.length;
  
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    selectedIndex = (selectedIndex + 1) % count;
    updateSelection();
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    selectedIndex = (selectedIndex - 1 + count) % count;
    updateSelection();
  } else if (e.key === 'Enter' || e.key === 'Tab') {
    e.preventDefault();
    if (selectedIndex >= 0 && selectedIndex < count) {
      if (selectedCmd && selectedCmd.params && msgInput.value.split(' ').length >= 2) {
        const param = items[selectedIndex].querySelector('.suggestion-param').textContent;
        selectParam(param);
      } else {
        const cmdText = items[selectedIndex].querySelector('.suggestion-cmd').textContent.trim();
        const cmd = COMMANDS.find(c => c.cmd === cmdText);
        if (cmd) selectCommand(cmd);
      }
    }
  } else if (e.key === 'Escape') {
    suggestionsEl.classList.add('hidden');
    selectedCmd = null;
  }
});

document.addEventListener('click', (e) => {
  if (suggestionsEl && !suggestionsEl.contains(e.target) && e.target !== msgInput) {
    suggestionsEl.classList.add('hidden');
  }
});