# Frontend Web React + Vite + Terrain3D (Santos - T19 AWS / Nginx)
FROM node:22-alpine AS builder
WORKDIR /workspace

COPY frontend/package*.json ./frontend/
RUN cd frontend && npm ci

COPY frontend ./frontend
COPY terrain-3d ./terrain-3d

ARG VITE_API_URL=http://localhost:4000/api/v1
ARG VITE_CALC_URL=http://localhost:8000/api/v1/calc
ARG VITE_USE_MOCK=false
ENV VITE_API_URL=$VITE_API_URL
ENV VITE_CALC_URL=$VITE_CALC_URL
ENV VITE_USE_MOCK=$VITE_USE_MOCK

RUN cd frontend && npm run build

FROM nginx:1.27-alpine AS runner
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /workspace/frontend/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
