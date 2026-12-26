FROM node:22-bookworm-slim

WORKDIR /app
COPY server/index.mjs ./server/index.mjs

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=8787
ENV DB_PATH=/data/neko-flow-social.sqlite3

RUN mkdir -p /data
EXPOSE 8787
CMD ["node", "server/index.mjs"]
