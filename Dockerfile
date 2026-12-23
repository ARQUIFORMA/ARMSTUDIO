FROM node:22-alpine
WORKDIR /app
COPY package.json server.js ./
COPY lib lib
COPY public public
COPY seed seed
ENV NODE_ENV=production PORT=3000 DATA_DIR=/data
VOLUME /data
# Se ejecuta como root porque muchos alojamientos montan el disco permanente con ese propietario.
EXPOSE 3000
CMD ["node", "server.js"]
