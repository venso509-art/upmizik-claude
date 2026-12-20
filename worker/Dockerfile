# =====================================================================
# UpMizik: worker ki fè videyo pataj yo (TikTok/Reels) ak ffmpeg
# Nan Coolify: yon lòt aplikasyon nan menm repo a,
#   Base Directory = /worker, Dockerfile = Dockerfile, pa gen domèn.
# =====================================================================
FROM node:20-alpine

RUN apk add --no-cache ffmpeg \
 && addgroup -S worker && adduser -S worker -G worker

WORKDIR /app
COPY package.json *.mjs ./
RUN node --test render.test.mjs

ENV NODE_ENV=production HEALTH_PORT=8080
USER worker
EXPOSE 8080
HEALTHCHECK --interval=60s --timeout=5s --start-period=30s \
  CMD wget -qO- http://127.0.0.1:8080/ >/dev/null || exit 1
CMD ["node", "index.mjs"]
