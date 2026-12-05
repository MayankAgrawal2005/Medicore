FROM node:22-alpine
WORKDIR /app
COPY package.json server.js ./
USER node
EXPOSE 8082

HEALTHCHECK --interval=10s --timeout=5s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:8082/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
