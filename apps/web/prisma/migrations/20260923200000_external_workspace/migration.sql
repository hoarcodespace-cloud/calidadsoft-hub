CREATE TABLE "ExternalWorkspace" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExternalWorkspace_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ExternalWorkspace_projectId_idx" ON "ExternalWorkspace"("projectId");

CREATE UNIQUE INDEX "ExternalWorkspace_projectId_provider_key" ON "ExternalWorkspace"("projectId", "provider");

ALTER TABLE "ExternalWorkspace" ADD CONSTRAINT "ExternalWorkspace_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
