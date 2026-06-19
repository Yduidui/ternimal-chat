const express = require('express');
const http = require('http');
const socketIO = require('socket.io');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const io = socketIO(server);

const PORT = 3000;
const ACCESS_KEY = '137831';
const MAX_USERS = 2;

const users = new Map();
let userCount = 0;

const uploadsDir = path.join(__dirname, '..', 'uploads');
const audioDir = path.join(uploadsDir, 'audio');
fs.mkdirSync(uploadsDir, { recursive: true });
fs.mkdirSync(audioDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const isAudio = file.mimetype.startsWith('audio/');
    cb(null, isAudio ? audioDir : uploadsDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, Date.now() + '-' + Math.random().toString(36).substr(2, 9) + ext);
  }
});
const upload = multer({ storage, limits: { fileSize: 50 * 1024 * 1024 } });

app.use('/uploads', express.static(uploadsDir));

app.post('/upload', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file' });
  res.json({
    filename: req.file.filename,
    originalname: req.file.originalname,
    size: req.file.size,
    mimetype: req.file.mimetype,
    url: '/uploads/' + req.file.filename
  });
});

const messages = new Map();
let messageIdCounter = 0;
const selfDestructTimers = new Map();
const activePolls = new Map();

io.on('connection', (socket) => {
  console.log('New connection:', socket.id);

  socket.on('authenticate', (data) => {
    if (data.key !== ACCESS_KEY) {
      socket.emit('auth_result', { success: false, message: 'ACCESS DENIED' });
      return;
    }
    if (userCount >= MAX_USERS) {
      socket.emit('auth_result', { success: false, message: 'ROOM FULL' });
      return;
    }
    userCount++;
    const username = userCount === 1 ? '001' : '002';
    users.set(socket.id, username);
    socket.emit('auth_result', { success: true, username, userCount });
    socket.join('room-1');
    io.to('room-1').emit('user_count_update', { userCount });
    io.to('room-1').emit('system', {
      message: `${username} 已连接`,
      timestamp: new Date().toISOString()
    });
    console.log(`${username} joined. Total users: ${userCount}`);
  });

  socket.on('message', (data) => {
    const username = users.get(socket.id);
    if (!username) return;
    const msgId = ++messageIdCounter;
    const msgData = {
      id: msgId,
      username,
      text: data.text,
      timestamp: new Date().toISOString(),
      replyTo: data.replyTo || null,
      destroyIn: data.destroyIn || null,
      reactions: {}
    };
    messages.set(msgId, msgData);
    io.to('room-1').emit('message', msgData);
    if (data.destroyIn) {
      const ms = data.destroyIn * 1000;
      const timer = setTimeout(() => {
        io.to('room-1').emit('message_destroy', { id: msgId });
        messages.delete(msgId);
        selfDestructTimers.delete(msgId);
      }, ms);
      selfDestructTimers.set(msgId, timer);
    }
  });

  socket.on('file_message', (data) => {
    const username = users.get(socket.id);
    if (!username) return;
    const msgId = ++messageIdCounter;
    const msgData = {
      id: msgId,
      username,
      text: data.text || '',
      file: { filename: data.filename, originalname: data.originalname, size: data.size, mimetype: data.mimetype, url: data.url },
      timestamp: new Date().toISOString(),
      reactions: {}
    };
    messages.set(msgId, msgData);
    io.to('room-1').emit('message', msgData);
  });

  socket.on('typing_start', () => {
    const username = users.get(socket.id);
    if (!username) return;
    socket.to('room-1').emit('typing_start', { username });
  });

  socket.on('typing_stop', () => {
    const username = users.get(socket.id);
    if (!username) return;
    socket.to('room-1').emit('typing_stop', { username });
  });

  socket.on('message_received', (data) => {
    const username = users.get(socket.id);
    if (!username) return;
    io.to('room-1').emit('message_received', { messageId: data.messageId, username });
  });

  socket.on('message_read', (data) => {
    const username = users.get(socket.id);
    if (!username) return;
    io.to('room-1').emit('message_read', { messageId: data.messageId, username, timestamp: new Date().toISOString() });
  });

  socket.on('reaction', (data) => {
    const username = users.get(socket.id);
    if (!username) return;
    const msg = messages.get(data.messageId);
    if (!msg) return;
    if (!msg.reactions[data.emoji]) msg.reactions[data.emoji] = {};
    if (msg.reactions[data.emoji][username]) {
      delete msg.reactions[data.emoji][username];
      if (Object.keys(msg.reactions[data.emoji]).length === 0) delete msg.reactions[data.emoji];
    } else {
      msg.reactions[data.emoji][username] = true;
    }
    io.to('room-1').emit('reaction_update', { messageId: data.messageId, reactions: msg.reactions });
  });

  socket.on('poll_vote', (data) => {
    const username = users.get(socket.id);
    if (!username) return;
    const poll = activePolls.get(data.pollId);
    if (!poll) return;
    if (poll.voters[username]) return;
    poll.voters[username] = data.optionIndex;
    poll.votes[data.optionIndex] = (poll.votes[data.optionIndex] || 0) + 1;
    io.to('room-1').emit('poll_update', { pollId: data.pollId, votes: poll.votes, totalVotes: Object.keys(poll.voters).length });
  });

  socket.on('timer_complete', (data) => {
    io.to('room-1').emit('system', {
      message: `⏰ TIMER COMPLETE!`,
      timestamp: new Date().toISOString()
    });
  });

  socket.on('disconnect', () => {
    const username = users.get(socket.id);
    if (username) {
      userCount--;
      users.delete(socket.id);
      io.to('room-1').emit('user_count_update', { userCount });
      io.to('room-1').emit('typing_stop', { username });
      io.to('room-1').emit('system', {
        message: `${username} 已断开连接`,
        timestamp: new Date().toISOString()
      });
      console.log(`${username} left. Total users: ${userCount}`);
    }
  });
});

io.on('create_poll', (data) => {
  const pollId = Date.now();
  const poll = { options: data.options, votes: {}, voters: {}, createdBy: data.username };
  data.options.forEach((_, i) => poll.votes[i] = 0);
  activePolls.set(pollId, poll);
  io.to('room-1').emit('poll_created', { pollId, options: data.options, votes: poll.votes, createdBy: data.username });
});

server.listen(PORT, () => {
  console.log(`Terminal server running on port ${PORT}`);
});