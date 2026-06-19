# Terminal Chat v2.0

A retro terminal-style real-time chat application with CRT aesthetic.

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
