# BIDWAR — IPL 2027 Auction

A live IPL auction app for group chats: create a room, pick your franchise,
bid against friends or CPU rivals, and settle the final squad.

## Stack

- **Backend**: NestJS + TypeORM + MySQL + Socket.IO (`src/`)
- **Frontend**: React (CRA) + the original BIDWAR UI markup/styles (`client/`)

## Local development

1. Backend: `npm install && npm run build && npm run start:prod` (default port `5003`).
2. Frontend: `cd client && npm install && npm run build && npm run serve:build`
   (or `npm run client` for the dev server; set `REACT_APP_API_BASE` in `client/.env`).

## Room URLs

Each auction room has its own URL:

```
http://localhost:3000/room/<ROOM_CODE>
```

The room code is shown at the top of the room and can be copied from the header
(`Copy code`) or via the invite link button (`Invite link`).

## Deploying

- Backend: Railway/Docker (`Dockerfile`, `railway.json`)
- Frontend: Vercel (`client/vercel.json`, `client/serve-build.js`)
# auction_game_backend
