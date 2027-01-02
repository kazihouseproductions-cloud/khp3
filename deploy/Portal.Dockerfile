FROM node:24-bookworm-slim
WORKDIR /opt/khp
COPY portal/protected.mjs portal/index.html portal/provision.mjs portal/service.mjs portal/attendance.mjs portal/organization.mjs portal/seed.mjs portal/task-work.mjs ./portal/
COPY portal/prebuilt/ ./portal/prebuilt/
COPY portal/media/files/inter-latin-wght-normal.woff2 ./portal/media/files/
COPY portal/creative/design/ ./portal/creative/design/
COPY portal/studio/theme.css portal/studio/thumbnail.mjs ./portal/studio/
COPY portal/studio/source/src/pdf/ ./portal/studio/source/src/pdf/
COPY portal/studio/source/modules/type/ ./portal/studio/source/modules/type/
ENV PORTAL_MODE=production PORTAL_STORE=/data PORTAL_PORT=4318 PORTAL_CONTAINER=1 PORTAL_BUILD=prebuilt NODE_ENV=production
USER node
EXPOSE 4318
HEALTHCHECK --interval=30s --timeout=6s --retries=3 CMD node -e "const req=require('node:http').get({host:'127.0.0.1',port:4318,path:'/health',headers:{host:new URL(process.env.PORTAL_ORIGIN||'https://portal.synology.me').host}},r=>process.exit(r.statusCode===200?0:1));req.on('error',()=>process.exit(1))"
CMD ["node","portal/protected.mjs"]
