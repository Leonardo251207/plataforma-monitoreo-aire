# Motor de Calculo 3D e Interpolacion IDW/Kriging (Ian - T18 AWS)
FROM python:3.12-slim
WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

COPY requirements.txt ./
# Dependencias de sistema que los wheels de rasterio/GDAL necesitan en slim
# (sin libexpat.so.1 el import de rasterio falla y el contenedor reinicia).
RUN apt-get update \
    && apt-get install -y --no-install-recommends libexpat1 libsqlite3-0 \
    && rm -rf /var/lib/apt/lists/* \
    && pip install --no-cache-dir -r requirements.txt

COPY app ./app
RUN mkdir -p /app/data/dem

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/health')" || exit 1

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
