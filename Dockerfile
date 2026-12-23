FROM node:20-slim

WORKDIR /app

COPY package.json server.js seed_from_excel.py data.xlsx README.md ./
COPY public ./public
COPY data/seed-template.json ./data/seed-template.json

ENV NODE_ENV=production
ENV PORT=3026
ENV STORAGE_DIR=/var/data

RUN mkdir -p /var/data/data /var/data/uploads

EXPOSE 3026

CMD ["node", "server.js"]
