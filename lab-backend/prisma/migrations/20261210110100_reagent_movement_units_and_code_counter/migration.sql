ALTER TABLE "MovimientoReactivo"
  ADD COLUMN "cantidadOriginal" DECIMAL(65,30),
  ADD COLUMN "unidadOriginal" "UnidadReactivo";

CREATE TABLE "ReactivoCodigoCounter" (
  "id" TEXT NOT NULL,
  "lastValue" BIGINT NOT NULL,
  CONSTRAINT "ReactivoCodigoCounter_pkey" PRIMARY KEY ("id")
);

INSERT INTO "ReactivoCodigoCounter" ("id", "lastValue")
SELECT
  'singleton',
  COALESCE(MAX(substring("codigo" FROM '^REAC-([0-9]+)$')::BIGINT), 0)
FROM "Reactivo"
WHERE "codigo" ~ '^REAC-[0-9]+$';
