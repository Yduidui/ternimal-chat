# Terminal Chat v2.0

一个复古终端风格的实时聊天应用，采用 CRT 扫描线和 Matrix 数字雨视觉效果。

Terminal Chat 是一个轻量级的点对点聊天室，模拟经典终端界面。用户通过访问密钥登录后，可以与另一名用户进行实时文字聊天。支持文件传输、语音录制、表情包、投票、阅后即焚等功能。整个界面采用深色背景、绿色荧光字体、扫描线覆盖层，营造出黑客电影般的沉浸式体验。

## Features

- 🔐 Access key authentication
- 👥 Max 2 concurrent users
- 💬 Real-time messaging via Socket.IO
- 📎 File upload support (50MB limit)
- 🎤 Audio recording
- 😀 Emoji picker
- 📊 Polls
- ⏱️ Self-destructing messages
- 👍 Message reactions
- ⌨️ Typing indicators
- 🖥️ CRT/Matrix visual effects

## Tech Stack

- **Backend**: Node.js, Express, Socket.IO, Multer
- **Frontend**: HTML, CSS, Vanilla JavaScript
- **Deployment**: Nginx reverse proxy

## Quick Start

### 1. Install dependencies

```bash
cd server
npm install
```

### 2. Start the server

```bash
npm start
```

Server runs on `http://localhost:3000`

### 3. Open browser

Navigate to `http://localhost:3000` and enter access key: `137831`

## Nginx Deployment

Copy `nginx.conf` to `/etc/nginx/conf.d/` and reload:

```bash
sudo cp nginx.conf /etc/nginx/conf.d/terminal-chat.conf
sudo nginx -t
sudo systemctl reload nginx
```

## Project Structure

```
terminal-chat/
├── frontend/
│   ├── index.html
│   ├── css/style.css
│   └── js/app.js
├── server/
│   ├── server.js
│   └── package.json
├── nginx.conf
└── README.md
```

## License

MIT
