FROM node:18-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . ./
# Container is reached via the published port; set API_KEY when exposing it.
ENV HOST=0.0.0.0
EXPOSE 5001
CMD ["node", "server.js"]
